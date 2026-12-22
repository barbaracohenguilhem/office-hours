import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioEngine } from '../src/studio-engine.ts';
import { StudioDraftSession } from '../src/studio-draft.ts';

test('apply-layout commits additions, moves, and removals atomically with exact cash and stable deskIds', () => {
  const engine = new StudioEngine();
  assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
  const founderDeskBefore = engine.state.workers.find(w => w.id === 'founder')!.deskId;
  const mayaDeskBefore = engine.state.workers.find(w => w.id === 'maya')!.deskId;
  assert.ok(founderDeskBefore);
  assert.ok(mayaDeskBefore);

  const cashBefore = engine.state.cash;
  const draft = new StudioDraftSession(engine.state.furniture);

  // Move founder's desk, sell starter coffee station ($130 -> $78 credit), add a plant ($65) and a lounge ($290)
  assert.equal(draft.move('desk-founder', 0, 0, 0, engine.state.expansion).ok, true);
  const removed = draft.remove('coffee-start');
  assert.equal(removed.ok, true);
  assert.equal(removed.wasDraft, false);
  assert.equal(removed.refund, 78);
  assert.equal(removed.loss, 52);

  const placedPlant = draft.place('plant', 5, 0, 0, engine.state.expansion);
  assert.equal(placedPlant.ok, true);
  const placedLounge = draft.place('lounge', 3, 3, 0, engine.state.expansion);
  assert.equal(placedLounge.ok, true);

  const summary = draft.getSummary(engine.getSnapshot());
  assert.equal(summary.validation.ok, true);
  assert.equal(summary.addedCost, 65 + 290);
  assert.equal(summary.soldCredit, 78);
  assert.equal(summary.soldLoss, 52);
  assert.equal(summary.netCost, 65 + 290 - 78);

  // Engine state must still be untouched before applying
  assert.equal(engine.state.cash, cashBefore);
  assert.equal(engine.state.furniture.length, 3);

  const res = engine.act({ type: 'apply-layout', furniture: draft.furniture });
  assert.equal(res.ok, true);
  assert.equal(engine.state.cash, cashBefore - (65 + 290 - 78));
  assert.equal(engine.state.furniture.length, 4);
  assert.equal(engine.state.furniture.find(f => f.id === 'desk-founder')?.col, 0);
  assert.equal(engine.state.furniture.find(f => f.id === 'desk-founder')?.row, 0);
  assert.equal(engine.state.furniture.some(f => f.id === 'coffee-start'), false);

  // Existing worker desk assignments remain stable for unremoved desks
  assert.equal(engine.state.workers.find(w => w.id === 'founder')!.deskId, founderDeskBefore);
  assert.equal(engine.state.workers.find(w => w.id === 'maya')!.deskId, mayaDeskBefore);

  // Newly added items receive authoritative furniture-N IDs (not draft-N)
  assert.equal(engine.state.furniture.some(f => f.id.startsWith('draft-')), false);
  assert.equal(new Set(engine.state.furniture.map(f => f.id)).size, engine.state.furniture.length);
});

test('apply-layout rejects invalid walkability, insufficient cash, desk shortages, and locked meeting tables without partial mutation', () => {
  // 1. Invalid walkability (blocking lower-left entrance at 0,4)
  {
    const engine = new StudioEngine();
    const beforeSave = engine.save();
    const bad = [...engine.state.furniture, { id: 'draft-1', kind: 'plant' as const, col: 0, row: 4, rotation: 0 as const }];
    const res = engine.act({ type: 'apply-layout', furniture: bad });
    assert.equal(res.ok, false);
    assert.equal(engine.save(), beforeSave);
  }

  // 2. Insufficient cash
  {
    const engine = new StudioEngine();
    engine.state.cash = 100;
    const beforeSave = engine.save();
    const expensive = [...engine.state.furniture, { id: 'draft-1', kind: 'server' as const, col: 0, row: 0, rotation: 0 as const }];
    const res = engine.act({ type: 'apply-layout', furniture: expensive });
    assert.equal(res.ok, false);
    assert.equal(engine.save(), beforeSave);
  }

  // 3. Desk shortage (< workers.length)
  {
    const engine = new StudioEngine();
    assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
    const beforeSave = engine.save();
    const noSpare = engine.state.furniture.filter(f => f.id !== 'desk-spare');
    const res = engine.act({ type: 'apply-layout', furniture: noSpare });
    assert.equal(res.ok, false);
    assert.equal(engine.save(), beforeSave);
  }

  // 4. Locked meeting table during active mediation session
  {
    const engine = new StudioEngine();
    assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
    assert.equal(engine.act({ type: 'place', kind: 'meeting', col: 3, row: 2, rotation: 0 }).ok, true);
    assert.equal(engine.act({ type: 'bond-session', workerA: 'founder', workerB: 'maya' }).ok, true);
    const beforeSave = engine.save();
    const withoutMeeting = engine.state.furniture.filter(f => f.kind !== 'meeting');
    const res = engine.act({ type: 'apply-layout', furniture: withoutMeeting });
    assert.equal(res.ok, false);
    assert.equal(engine.save(), beforeSave);
  }

  // 5. Locked meeting table during active story moment at meeting table
  {
    const engine = new StudioEngine();
    assert.equal(engine.act({ type: 'place', kind: 'meeting', col: 3, row: 2, rotation: 0 }).ok, true);
    engine.state.stories!.moments.push({
      id: 'moment-test',
      storyId: 'story-test',
      title: 'Client check-in',
      workerIds: ['founder'],
      place: 'meeting',
      starts: 0,
      ends: 120,
    });
    const beforeSave = engine.save();
    const withoutMeeting = engine.state.furniture.filter(f => f.kind !== 'meeting');
    const res = engine.act({ type: 'apply-layout', furniture: withoutMeeting });
    assert.equal(res.ok, false);
    assert.equal(engine.save(), beforeSave);
  }

  // 6. Rejects mutated kind for an existing baseline ID and duplicate IDs
  {
    const engine = new StudioEngine();
    const beforeSave = engine.save();
    const mutatedKind = engine.state.furniture.map(f => (f.id === 'coffee-start' ? { ...f, kind: 'server' as const } : f));
    assert.equal(engine.act({ type: 'apply-layout', furniture: mutatedKind }).ok, false);
    assert.equal(engine.save(), beforeSave);

    const dupIds = [...engine.state.furniture, { id: 'coffee-start', kind: 'coffee' as const, col: 0, row: 0, rotation: 0 as const }];
    assert.equal(engine.act({ type: 'apply-layout', furniture: dupIds }).ok, false);
    assert.equal(engine.save(), beforeSave);
  }
});

test('StudioDraftSession refunds 100% for newly drafted items, supports undo/redo, and leaves engine untouched', () => {
  const engine = new StudioEngine();
  const initialCash = engine.state.cash;
  const draft = new StudioDraftSession(engine.state.furniture);

  assert.equal(draft.isDirty(), false);
  assert.equal(draft.canUndo(), false);
  assert.equal(draft.canRedo(), false);

  // Place two plants in continuous multi-place
  const p1 = draft.place('plant', 0, 2, 0, engine.state.expansion);
  assert.equal(p1.ok, true);
  const p2 = draft.place('plant', 1, 2, 0, engine.state.expansion);
  assert.equal(p2.ok, true);

  let summary = draft.getSummary(engine.getSnapshot());
  assert.equal(summary.netCost, 130);
  assert.equal(summary.projectedCash, initialCash - 130);
  assert.equal(draft.isDirty(), true);

  // Remove the newly drafted plant -> 100% refund ($65), not 60%
  const rem = draft.remove(p2.id!);
  assert.equal(rem.ok, true);
  assert.equal(rem.wasDraft, true);
  assert.equal(rem.refund, 65);
  assert.equal(rem.loss, 0);

  summary = draft.getSummary(engine.getSnapshot());
  assert.equal(summary.netCost, 65);
  assert.equal(summary.projectedCash, initialCash - 65);

  // Undo the removal -> both plants are back
  assert.equal(draft.undo(), true);
  assert.equal(draft.furniture.length, 5);
  assert.equal(draft.getSummary(engine.getSnapshot()).netCost, 130);

  // Undo second placement -> 1 plant
  assert.equal(draft.undo(), true);
  assert.equal(draft.furniture.length, 4);
  assert.equal(draft.getSummary(engine.getSnapshot()).netCost, 65);

  // Redo second placement -> 2 plants
  assert.equal(draft.redo(), true);
  assert.equal(draft.furniture.length, 5);
  assert.equal(draft.getSummary(engine.getSnapshot()).netCost, 130);

  // Engine state was never modified
  assert.equal(engine.state.cash, initialCash);
  assert.equal(engine.state.furniture.length, 3);
});
