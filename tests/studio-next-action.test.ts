import test from 'node:test';
import assert from 'node:assert/strict';
import { StudioEngine } from '../src/studio-engine.ts';
import { computeStudioNextAction, computeStudioPulse } from '../src/studio-next-action.ts';

test('computeStudioNextAction prioritizes scope holds over generic project continuation', () => {
  const engine = new StudioEngine();
  const s = engine.state;
  const project = s.projects[0];
  project.production = {
    version: 1,
    paid: 480,
    change: {
      title: 'A second launch format',
      body: 'Client requests extra scope.',
      work: 30,
      fee: 400,
      status: 'pending',
    },
    stages: [
      { id: 'discovery', title: 'Discovery', description: '', skill: 'analysis', workTotal: 40, workDone: 40, qualitySum: 3200, qualityWeight: 40, requiredQuality: 70, status: 'signed', revisions: 0, conceded: false },
      { id: 'making', title: 'Production', description: '', skill: 'design', workTotal: 120, workDone: 0, qualitySum: 0, qualityWeight: 0, requiredQuality: 75, status: 'working', revisions: 0, conceded: false },
      { id: 'handover', title: 'Handover', description: '', skill: 'people', workTotal: 40, workDone: 0, qualitySum: 0, qualityWeight: 0, requiredQuality: 72, status: 'locked', revisions: 0, conceded: false },
    ],
  };

  const target = computeStudioNextAction(engine.getSnapshot(), { id: 'story-1', title: 'A quiet word' });
  assert.equal(target.kind, 'panel');
  assert.equal(target.panel, 'projects');
  assert.match(target.label, /^Scope decision · /);
});

test('computeStudioNextAction prioritizes milestone approvals when no client review session is running', () => {
  const engine = new StudioEngine();
  const project = engine.state.projects[0];
  project.production = {
    version: 1,
    paid: 0,
    change: null,
    stages: [
      { id: 'discovery', title: 'Discovery', description: '', skill: 'analysis', workTotal: 40, workDone: 40, qualitySum: 3200, qualityWeight: 40, requiredQuality: 70, status: 'approval', revisions: 0, conceded: false },
      { id: 'making', title: 'Production', description: '', skill: 'design', workTotal: 120, workDone: 0, qualitySum: 0, qualityWeight: 0, requiredQuality: 75, status: 'locked', revisions: 0, conceded: false },
      { id: 'handover', title: 'Handover', description: '', skill: 'people', workTotal: 40, workDone: 0, qualitySum: 0, qualityWeight: 0, requiredQuality: 72, status: 'locked', revisions: 0, conceded: false },
    ],
  };

  const target = computeStudioNextAction(engine.getSnapshot(), null);
  assert.equal(target.kind, 'panel');
  assert.equal(target.panel, 'projects');
  assert.match(target.label, /^Approve Discovery · /);
});

test('computeStudioNextAction surfaces ready deliveries and urgent due pulse alerts', () => {
  const engine = new StudioEngine();
  engine.state.projects[0].status = 'review';
  const readyTarget = computeStudioNextAction(engine.getSnapshot(), null);
  assert.equal(readyTarget.kind, 'panel');
  assert.equal(readyTarget.panel, 'projects');
  assert.match(readyTarget.label, /^Deliver · /);

  // Restore active project and add a due-today promise for a hired worker
  engine.state.projects[0].status = 'active';
  assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
  const mayaCareer = engine.state.careers.find(c => c.workerId === 'maya')!;
  mayaCareer.request = {
    id: 'req-maya',
    kind: 'training',
    title: 'Design workshop',
    body: 'Maya wants a design workshop.',
    openedDay: 1,
    dueDay: 1,
    status: 'promised',
    baseline: 0,
    target: 1,
    skill: 'design',
  };

  const pulse = computeStudioPulse(engine.getSnapshot(), false);
  assert.ok(pulse);
  assert.equal(pulse.urgent, true);
  assert.equal(pulse.panel, 'team');
  assert.equal(pulse.tab, 'ambitions');
  assert.match(pulse.text, /Maya: promise due · today/);

  const urgentTarget = computeStudioNextAction(engine.getSnapshot(), { id: 'story-1', title: 'A quiet word' });
  assert.equal(urgentTarget.kind, 'panel');
  assert.equal(urgentTarget.panel, 'team');
  assert.equal(urgentTarget.tab, 'ambitions');
  assert.match(urgentTarget.label, /Maya: promise due · today/);
});

test('computeStudioNextAction falls back to active project rather than generic flagship market notice', () => {
  const engine = new StudioEngine();
  const target = computeStudioNextAction(engine.getSnapshot(), null);
  assert.equal(target.kind, 'panel');
  assert.equal(target.panel, 'projects');
  assert.match(target.label, /^Continue · An identity for the neighbourhood/);
});
