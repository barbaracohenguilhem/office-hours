import assert from 'node:assert/strict';
import test from 'node:test';
import type { StudioProject } from '../src/studio-contract.ts';
import { StudioEngine } from '../src/studio-engine.ts';

function setup() {
  const e = new StudioEngine();
  e.state.cash = 10000;
  e.state.delivered = 2;
  assert.equal(e.act({ type: 'place', kind: 'meeting', col: 2, row: 2, rotation: 0 }).ok, true);
  assert.equal(e.act({ type: 'hire', id: 'maya' }).ok, true);
  e.state.projects[0].status = 'delivered';
  const brief = e.state.briefs.find((b) => b.flagship)!;
  assert.equal(
    e.act({ type: 'bid', briefId: brief.id, scope: 'full', approach: 'balanced' }).ok,
    true,
  );
  const p = e.state.projects.find((p) => p.brief.flagship)!;
  for (const w of e.state.workers) e.act({ type: 'assign', workerId: w.id, projectId: p.id });
  return { e, p };
}
function advance(e: StudioEngine, p: StudioProject) {
  for (let i = 0; i < 2000; i++) {
    if (p.production!.stages.some((s) => s.status === 'approval') || p.status === 'review') return;
    if (e.state.phase === 'review') assert.equal(e.act({ type: 'next-day' }).ok, true);
    if (e.state.incident) {
      const option = e.state.incident.options.find((o) =>
        ['boundaries', 'shrug', 'restore', 'craft-day', 'decline', 'defer'].includes(o.id),
      )!;
      e.act({ type: 'incident', optionId: option.id });
    }
    e.tick(5);
  }
  assert.fail('production failed to reach approval');
}
function sign(e: StudioEngine, p: StudioProject) {
  if (e.state.minute > 450) {
    e.tick(480);
    assert.equal(e.act({ type: 'next-day' }).ok, true);
  }
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  e.tick(30);
}
function gate(p: StudioProject, index = 0, quality = 90) {
  const stage = p.production!.stages[index];
  stage.workDone = stage.workTotal;
  stage.qualityWeight = stage.workTotal;
  stage.qualitySum = quality * stage.workTotal;
  stage.status = 'approval';
  p.workDone = p.production!.stages.reduce((n, s) => n + s.workDone, 0);
}

test('fourth offer is optional, requires a table and leaves signed legacy work unchanged', () => {
  const e = new StudioEngine();
  assert.equal(e.state.briefs.filter((b) => !b.flagship).length, 3);
  const b = e.state.briefs[3];
  assert.ok(b.flagship);
  assert.equal(b.work, 240);
  assert.equal(b.fee, 2400);
  assert.equal(b.deadlineDays, 4);
  assert.equal(e.previewBid(b.id, 'full', 'balanced')!.wins, false);
  assert.equal(
    e.act({ type: 'bid', briefId: b.id, scope: 'full', approach: 'balanced' }).ok,
    false,
  );
  assert.equal(e.state.projects[0].production, undefined);
  const raw = JSON.parse(e.save());
  raw.briefs = raw.briefs.slice(0, 3);
  delete raw.careers;
  const load = new StudioEngine(raw);
  assert.equal(load.state.briefs.length, 3);
  assert.equal(load.state.projects[0].production, undefined);
  load.tick(480);
  load.act({ type: 'next-day' });
  assert.equal(load.state.briefs.length, 4);
});

test('discovery uses analysis, stops all work at approval, and pays nothing before a timed signature', () => {
  const { e, p } = setup();
  e.tick(60);
  assert.ok(p.workDone > 12 && p.workDone < 13);
  assert.equal(e.state.careers.find((c) => c.workerId === 'maya')!.work.design, 0);
  assert.ok(e.state.careers.find((c) => c.workerId === 'maya')!.work.analysis > 6);
  advance(e, p);
  assert.equal(p.production!.stages[0].status, 'approval');
  const done = p.workDone,
    cash = e.state.cash,
    work = e.state.careers.find((c) => c.workerId === 'maya')!.work.analysis;
  e.tick(20);
  assert.equal(p.workDone, done);
  assert.equal(e.state.careers.find((c) => c.workerId === 'maya')!.work.analysis, work);
  assert.equal(e.act({ type: 'manual', projectId: p.id, quality: 1 }).ok, false);
  assert.equal(e.act({ type: 'deliver', projectId: p.id }).ok, false);
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  assert.equal(e.state.cash, cash);
  e.tick(29);
  assert.equal(e.state.cash, cash);
  e.tick(1);
  assert.equal(e.state.cash, cash + 480);
  assert.equal(e.state.delivered, 2);
  assert.equal(p.production!.change?.status, 'pending');
  const held = p.workDone;
  e.tick(20);
  assert.equal(p.workDone, held);
});

test('full legal flagship cycle signs three phases and pays precisely its adjusted fee once', () => {
  const { e, p } = setup();
  advance(e, p);
  sign(e, p);
  const firstPaid = p.production!.paid;
  assert.equal(firstPaid, 480);
  const deadline = p.deadline;
  assert.equal(e.act({ type: 'scope-change', projectId: p.id, choice: 'paid' }).ok, true);
  assert.equal(p.fee, 2800);
  assert.equal(p.workTotal, 270);
  assert.equal(p.deadline, deadline + 120);
  assert.equal(e.act({ type: 'scope-change', projectId: p.id, choice: 'paid' }).ok, false);
  advance(e, p);
  sign(e, p);
  assert.equal(p.production!.paid, 480 + 840);
  advance(e, p);
  sign(e, p);
  assert.equal(p.status, 'review');
  assert.equal(p.production!.paid, 1320);
  const cash = e.state.cash;
  assert.equal(e.act({ type: 'deliver', projectId: p.id }).ok, true);
  assert.equal(e.state.cash, cash + 1480);
  assert.equal(e.state.revenue, 2800);
  assert.equal(p.production!.paid, 2800);
  assert.equal(e.state.delivered, 3);
  assert.equal(e.act({ type: 'deliver', projectId: p.id }).ok, false);
});

test('scope alternatives trade actual work, fees, trust and deadlines exactly once', () => {
  for (const choice of ['protect', 'absorb'] as const) {
    const { e, p } = setup();
    gate(p);
    sign(e, p);
    const c = e.state.life.clients[0],
      trust = c.trust,
      deadline = p.deadline;
    assert.equal(e.act({ type: 'scope-change', projectId: p.id, choice }).ok, true);
    assert.equal(p.workTotal, choice === 'absorb' ? 270 : 240);
    assert.equal(p.fee, 2400);
    assert.equal(p.deadline, deadline);
    assert.equal(c.trust, trust + (choice === 'absorb' ? 5 : -3));
    assert.equal(e.act({ type: 'scope-change', projectId: p.id, choice }).ok, false);
  }
});

test('quality reviews, revisions and concessions are bounded and cannot change an active review', () => {
  const { e, p } = setup();
  gate(p, 0, 60);
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, false);
  const s = p.production!.stages[0];
  assert.equal(e.act({ type: 'stage-revise', projectId: p.id }).ok, true);
  assert.equal(s.workTotal, 60);
  assert.equal(s.qualityWeight, 48 * 0.45);
  assert.equal(s.status, 'working');
  gate(p, 0, 66);
  const fee = p.fee;
  assert.equal(e.act({ type: 'stage-concede', projectId: p.id }).ok, true);
  assert.equal(s.requiredQuality, 65);
  assert.equal(p.fee, fee - Math.round(fee * 0.08));
  assert.equal(e.state.life.clients[0].trust, 46);
  assert.equal(e.act({ type: 'stage-concede', projectId: p.id }).ok, false);
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  assert.equal(e.act({ type: 'stage-revise', projectId: p.id }).ok, false);
  e.tick(30);
  assert.equal(s.status, 'signed');
});

test('a review persists through reload without early or duplicated milestone payments', () => {
  const { e, p } = setup();
  gate(p);
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  e.tick(10);
  const cash = e.state.cash;
  const load = new StudioEngine(e.save()),
    project = load.state.projects.find((x) => x.id === p.id)!;
  assert.equal(load.state.life.sessions[0].kind, 'project-review');
  assert.equal(load.state.cash, cash);
  load.tick(20);
  assert.equal(load.state.cash, cash + 480);
  assert.equal(project.production!.stages[0].status, 'signed');
  const again = new StudioEngine(load.save());
  again.tick(1);
  assert.equal(again.state.cash, cash + 480);
  assert.equal(again.state.revenue, 480);
  assert.equal(
    again.state.briefs.some((b) => b.id === p.brief.id),
    false,
  );
});

test('reserved review workers cannot be reassigned and the last meeting table stays in place', () => {
  const { e, p } = setup();
  gate(p);
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  const table = e.state.furniture.find((f) => f.kind === 'meeting')!;
  assert.equal(e.act({ type: 'sell', id: table.id }).ok, false);
  assert.equal(e.act({ type: 'dismiss', id: 'maya' }).ok, false);
  assert.equal(e.act({ type: 'assign', workerId: 'founder', projectId: null }).ok, false);
  e.tick(30);
  assert.equal(e.state.workers[0].projectId, p.id);
  assert.equal(e.act({ type: 'sell', id: table.id }).ok, true);
});

test('manual work credits only the current unfinished phase and cannot spill through its gate', () => {
  const { e, p } = setup();
  const stage = p.production!.stages[0];
  stage.workDone = stage.workTotal - 1;
  stage.qualityWeight = stage.workDone;
  stage.qualitySum = 90 * stage.workDone;
  const before = e.state.careers.find((c) => c.workerId === 'founder')!.work.analysis;
  assert.equal(e.act({ type: 'manual', projectId: p.id, quality: 1 }).ok, true);
  assert.equal(stage.status, 'approval');
  assert.equal(p.production!.stages[1].workDone, 0);
  assert.equal(e.state.careers.find((c) => c.workerId === 'founder')!.work.analysis, before);
  assert.equal(p.manualDay, 1);
});

test('manual completion at closing settles its contribution before overnight fatigue recovery', () => {
  const { e, p } = setup();
  for (const w of e.state.workers) w.projectId = null;
  e.state.minute = 420;
  const founder = e.state.workers[0];
  founder.fatigue = 50;
  assert.equal(e.act({ type: 'manual', projectId: p.id, quality: 1 }).ok, true);
  assert.equal(e.state.phase, 'review');
  assert.ok(p.production!.stages[0].workDone > 20);
  assert.ok(Math.abs(founder.fatigue - 31) < 1e-6);
  assert.equal(e.state.reviews.length, 1);
});

test('deadline expiration cancels client reviews without paying at or beyond the deadline', () => {
  const { e, p } = setup();
  gate(p);
  p.deadline = 30;
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, false);
  p.deadline = 40;
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  p.deadline = 15;
  const cash = e.state.cash;
  e.tick(30);
  assert.equal(p.status, 'lost');
  assert.equal(e.state.life.sessions.length, 0);
  assert.equal(e.state.cash, cash);
  assert.equal(e.state.revenue, 0);
  assert.equal(e.state.missed, 1);
});

test('negotiated discounts affect only unpaid fees and never retract an earned milestone', () => {
  const { e, p } = setup();
  gate(p);
  sign(e, p);
  const cash = e.state.cash;
  assert.equal(p.production!.paid, 480);
  assert.equal(e.act({ type: 'negotiate', projectId: p.id }).ok, true);
  assert.equal(p.fee, 480 + Math.round(1920 * 0.9));
  assert.equal(p.production!.paid, 480);
  assert.equal(e.state.cash, cash);
  const loaded = new StudioEngine(e.save());
  assert.equal(loaded.act({ type: 'negotiate', projectId: p.id }).ok, false);
});

test('all signed phases are accepted even when conceded phase targets make aggregate quality lower', () => {
  const { e, p } = setup();
  for (const s of p.production!.stages) {
    s.status = 'signed';
    s.workDone = s.workTotal;
    s.qualityWeight = s.workTotal;
    s.qualitySum = s.workTotal * 60;
  }
  p.production!.paid = 1200;
  p.workDone = p.workTotal;
  p.qualitySum = p.workTotal * 60;
  p.qualityWeight = p.workTotal;
  p.status = 'review';
  const cash = e.state.cash;
  assert.equal(e.act({ type: 'deliver', projectId: p.id }).ok, true);
  assert.equal(e.state.cash, cash + 1200);
  assert.equal(e.state.reputation, 40);
});

test('malformed production restores a bounded sequential graph and never awards money on load', () => {
  const { e, p } = setup(),
    raw = JSON.parse(e.save()),
    x = raw.projects.find((x: any) => x.id === p.id);
  x.production.paid = 1e40;
  x.production.stages[0].status = 'working';
  x.production.stages[0].workDone = -100;
  x.production.stages[0].qualitySum = Infinity;
  x.production.stages[1].status = 'signed';
  x.production.stages[2].status = 'signed';
  x.production.stages[2].workTotal = 1e50;
  raw.life.sessions = [
    {
      id: 'bad-review',
      kind: 'project-review',
      projectId: p.id,
      stageId: 'handover',
      workerIds: ['founder'],
      starts: 0,
      ends: 30,
    },
  ];
  const load = new StudioEngine(raw),
    restored = load.state.projects.find((x) => x.id === p.id)!;
  assert.equal(load.state.cash, e.state.cash);
  assert.equal(load.state.revenue, 0);
  assert.deepEqual(
    restored.production!.stages.map((s) => s.status),
    ['working', 'locked', 'locked'],
  );
  assert.equal(restored.production!.paid, restored.fee);
  assert.equal(load.state.life.sessions.length, 0);
  assert.ok(restored.workTotal <= 5400);
  assert.ok(restored.workDone >= 0);
});

test('raising salary changes actual wages and survives active and alumni reloads', () => {
  const { e } = setup();
  e.tick(480);
  assert.equal(e.act({ type: 'next-day' }).ok, true);
  const career = e.state.careers.find((c) => c.workerId === 'maya')!;
  assert.equal(career.request?.status, 'open');
  assert.equal(e.act({ type: 'staff-request', workerId: 'maya', choice: 'raise' }).ok, true);
  const salary = 121,
    load = new StudioEngine(e.save());
  assert.equal(load.state.workers.find((w) => w.id === 'maya')!.salary, salary);
  assert.equal(load.getSnapshot().dailyBurn, 85 + salary);
  assert.equal(load.act({ type: 'dismiss', id: 'maya' }).ok, true);
  const alumni = new StudioEngine(load.save());
  assert.equal(alumni.getSnapshot().candidates.find((w) => w.id === 'maya')!.salary, salary);
  assert.equal(alumni.act({ type: 'hire', id: 'maya' }).ok, true);
  assert.match(alumni.state.logs[0].text, /\$121 per day/);
});

test('incidents add work only to the unsigned phase and cancel a review that no longer covers the work', () => {
  const { e, p } = setup();
  gate(p);
  sign(e, p);
  assert.equal(e.act({ type: 'scope-change', projectId: p.id, choice: 'protect' }).ok, true);
  gate(p, 1);
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  const discovery = JSON.stringify(p.production!.stages[0]),
    paid = p.production!.paid;
  const old = p.production!.stages[1].workTotal;
  e.state.incident = {
    id: 'fixture-incident',
    title: 'Rebuild',
    body: '',
    expires: 480,
    options: [{ id: 'rebuild', label: 'Rebuild', detail: '18 work' }],
  };
  assert.equal(e.act({ type: 'incident', optionId: 'rebuild' }).ok, true);
  assert.equal(p.production!.stages[1].workTotal, old + 18);
  assert.equal(p.production!.stages[1].status, 'working');
  assert.equal(e.state.life.sessions.length, 0);
  assert.equal(JSON.stringify(p.production!.stages[0]), discovery);
  assert.equal(p.production!.paid, paid);
  e.tick(30);
  assert.equal(p.production!.paid, paid);
});

test('training and rest promises use actual completion and survive checkpoint reloads', () => {
  const { e } = setup();
  e.tick(480);
  e.act({ type: 'next-day' });
  assert.equal(e.act({ type: 'staff-request', workerId: 'maya', choice: 'promise' }).ok, true);
  assert.equal(e.act({ type: 'train', workerId: 'maya', skill: 'design' }).ok, true);
  e.tick(59);
  assert.equal(e.state.careers.find((c) => c.workerId === 'maya')!.request?.status, 'promised');
  const reload = new StudioEngine(e.save());
  reload.tick(1);
  assert.equal(reload.state.careers.find((c) => c.workerId === 'maya')!.request?.status, 'kept');
  assert.equal(reload.state.careers.find((c) => c.workerId === 'maya')!.training, 1);
  assert.equal(reload.act({ type: 'staff-request', workerId: 'maya', choice: 'raise' }).ok, false);
});

test('a review ending on a fractional closing clock pays once before the daily ledger', () => {
  const { e, p } = setup();
  gate(p);
  e.state.minute = 449.99999999999994;
  assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
  const cash = e.state.cash;
  e.tick(480 - e.state.minute);
  assert.equal(e.state.minute, 480);
  assert.equal(e.state.phase, 'review');
  assert.equal(e.state.reviews.length, 1);
  assert.equal(e.state.reviews[0].revenue, 480);
  assert.equal(e.state.cash, cash + 480 - 190);
  const saved = new StudioEngine(e.save());
  saved.tick(30);
  assert.equal(saved.state.cash, e.state.cash);
  assert.equal(saved.state.revenue, 480);
});

test('a fresh studio earns the flagship unlock through two real deliveries, then finishes every signed phase across reloads', () => {
  let e = new StudioEngine();
  const locked = e.state.briefs.find((b) => b.flagship)!,
    initialCash = e.state.cash;
  assert.equal(
    e.act({ type: 'bid', briefId: locked.id, scope: 'full', approach: 'balanced' }).ok,
    false,
  );
  assert.equal(e.state.cash, initialCash);
  assert.ok(e.state.briefs.some((b) => b.id === locked.id));
  assert.equal(e.act({ type: 'place', kind: 'meeting', col: 2, row: 2, rotation: 0 }).ok, true);
  assert.equal(e.act({ type: 'hire', id: 'maya' }).ok, true);
  assert.equal(e.act({ type: 'assign', workerId: 'maya', projectId: 'starter-project' }).ok, true);
  const starter = e.state.projects[0];
  while (starter.status === 'active') e.tick(5);
  assert.equal(e.act({ type: 'deliver', projectId: starter.id }).ok, true);
  const brief = e.state.briefs.find((b) => !b.flagship && b.skill === 'design')!;
  assert.equal(
    e.act({ type: 'bid', briefId: brief.id, scope: 'full', approach: 'balanced' }).ok,
    true,
  );
  const focused = e.state.projects.find((p) => p.brief.id === brief.id)!;
  for (const w of e.state.workers) e.act({ type: 'assign', workerId: w.id, projectId: focused.id });
  while (focused.status === 'active') e.tick(5);
  assert.equal(e.act({ type: 'deliver', projectId: focused.id }).ok, true);
  assert.equal(e.state.delivered, 2);
  assert.equal(e.state.day, 1);
  assert.equal(
    e.act({ type: 'bid', briefId: locked.id, scope: 'full', approach: 'balanced' }).ok,
    true,
  );
  let p = e.state.projects.find((p) => p.brief.flagship)!;
  const projectId = p.id;
  for (const w of e.state.workers) e.act({ type: 'assign', workerId: w.id, projectId: p.id });
  const earnedBefore = e.state.revenue;
  for (let index = 0; index < 3; index++) {
    advance(e, p);
    if (e.state.minute > 450) {
      e.tick(480);
      e.act({ type: 'next-day' });
    }
    assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, true);
    assert.equal(e.act({ type: 'stage-review', projectId: p.id }).ok, false);
    e.tick(10);
    e = new StudioEngine(e.save());
    p = e.state.projects.find((p) => p.id === projectId)!;
    e.tick(20);
    assert.equal(p.production!.stages[index].status, 'signed');
    if (index === 0)
      assert.equal(e.act({ type: 'scope-change', projectId: p.id, choice: 'paid' }).ok, true);
  }
  assert.equal(p.status, 'review');
  assert.equal(e.act({ type: 'deliver', projectId: p.id }).ok, true);
  assert.equal(p.fee, 2800);
  assert.equal(e.state.revenue - earnedBefore, 2800);
  assert.equal(p.production!.paid, 2800);
  assert.equal(e.state.delivered, 3);
  assert.ok(e.state.cash > 0);
  assert.equal(e.act({ type: 'deliver', projectId: p.id }).ok, false);
});
