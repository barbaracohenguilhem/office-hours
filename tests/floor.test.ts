import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLOOR_DEFINITIONS, FLOOR_STATIONS, FloorEngine } from '../src/floor-engine.ts';
import { floorReservedNpc, floorWorkPenalty, sanitizeFloor } from '../src/floor-state.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { Simulation } from '../src/simulation.ts';

function game(saved?: unknown) {
  const sim = new Simulation(saved),
    life = new OfficeLife(sim),
    pressure = new OfficePressure(sim),
    floor = new FloorEngine(sim);
  sim.setOfficeSync(() => {
    life.sync();
    pressure.sync();
    floor.sync();
  });
  return { sim, life, pressure, floor };
}
type Game = ReturnType<typeof game>;
function current(g: Game) {
  const a = g.floor.getSnapshot().active;
  assert.ok(a);
  return a;
}
function moveStep(g: Game) {
  const a = current(g);
  return g.floor.act({
    type: 'step',
    eventId: a.id,
    position: FLOOR_STATIONS[a.station],
    department: 'studio',
  });
}
function repair(g: Game, quality = 0.9) {
  const a = current(g);
  return g.floor.act({
    type: 'repair',
    eventId: a.id,
    quality,
    position: FLOOR_STATIONS[a.station],
    department: 'studio',
  });
}
function begin(g: Game) {
  g.sim.tick(3);
  return current(g);
}
function finish(g: Game) {
  assert.equal(moveStep(g).ok, true);
  assert.equal(moveStep(g).ok, true);
  assert.equal(repair(g).ok, true);
}

test('a fresh or legacy floor starts in the present, with a visible printer problem and no historical penalties', () => {
  const fresh = game();
  assert.equal(fresh.floor.getSnapshot().active, null);
  assert.equal(begin(fresh).scenario, 'printer');
  const old = game({
    version: 1,
    tasks: [],
    money: 30,
    day: 12,
    minute: 805,
    phase: 'office',
    xp: 650,
  });
  assert.equal(old.floor.data.misses, 0);
  assert.equal(old.floor.data.serviceHealth, 92);
  assert.equal(old.floor.getSnapshot().active, null);
  assert.equal(begin(old).started, 808);
  const late = game({ version: 1, tasks: [], money: 30, day: 12, minute: 990, phase: 'office' });
  late.sim.tick(10);
  assert.equal(late.floor.data.active, null);
  assert.equal(late.floor.data.misses, 0);
});

test('all six scenarios require real pickup, delivery and successful calibration, and pay once', () => {
  for (const def of FLOOR_DEFINITIONS) {
    const g = game();
    begin(g);
    g.floor.data.active!.scenario = def.id;
    g.floor.data.active!.deadline = 850;
    const a = current(g),
      xp = g.sim.state.xp;
    assert.equal(repair(g).ok, false);
    assert.equal(
      g.floor.act({ type: 'step', eventId: a.id, position: { x: 99, z: 99 }, department: 'studio' })
        .ok,
      false,
    );
    assert.equal(
      g.floor.act({
        type: 'step',
        eventId: a.id,
        position: FLOOR_STATIONS[a.station],
        department: 'operations',
      }).ok,
      false,
    );
    assert.equal(moveStep(g).ok, true);
    assert.equal(current(g).carrying, true);
    assert.equal(current(g).station, def.target);
    assert.equal(moveStep(g).ok, true);
    assert.equal(current(g).carrying, false);
    assert.equal(current(g).step, 2);
    assert.equal(repair(g, 0.64).ok, true);
    assert.equal(current(g).attempts, 1);
    assert.equal(g.floor.data.successes, 0);
    assert.equal(repair(g, 0.87).ok, true);
    assert.equal(g.floor.data.active, null);
    assert.equal(g.floor.data.successes, 1);
    assert.equal(g.floor.data.servicePoints, 1);
    assert.ok(g.sim.state.xp > xp);
    const once = g.sim.state.xp;
    assert.equal(
      g.floor.act({
        type: 'repair',
        eventId: a.id,
        quality: 1,
        position: FLOOR_STATIONS[def.target],
        department: 'studio',
      }).ok,
      false,
    );
    assert.equal(g.sim.state.xp, once);
    assert.equal(g.floor.data.history.length, 1);
  }
});

test('pickup, attempts, health and rewards survive a real save and reload', () => {
  const g = game();
  begin(g);
  moveStep(g);
  const saved = JSON.parse(g.sim.save());
  const resumed = game(saved);
  assert.equal(current(resumed).step, 1);
  assert.equal(current(resumed).carrying, true);
  moveStep(resumed);
  repair(resumed, 0.2);
  const retried = game(JSON.parse(resumed.sim.save()));
  assert.equal(current(retried).step, 2);
  assert.equal(current(retried).attempts, 1);
  assert.equal(retried.floor.data.serviceHealth, 90);
  repair(retried, 1);
  const closed = game(JSON.parse(retried.sim.save()));
  assert.equal(closed.floor.data.active, null);
  assert.equal(closed.floor.data.successes, 1);
  assert.equal(closed.floor.data.servicePoints, 1);
  assert.equal(closed.floor.data.history.length, 1);
});

test('large time jumps never create a cascade of unseen failures', () => {
  const g = game();
  g.sim.tick(250);
  const a = current(g);
  assert.equal(a.started, 790);
  assert.equal(g.floor.data.misses, 0);
  g.sim.tick(200);
  assert.equal(g.floor.data.misses, 1);
  assert.equal(g.floor.data.active, null);
  g.floor.sync();
  g.floor.sync();
  assert.equal(g.floor.data.misses, 1);
  const skipped = game();
  skipped.sim.tick(479);
  assert.equal(skipped.floor.data.misses, 0);
  assert.equal(skipped.floor.data.active, null);
});

test('leaving early and changing days close out once, with core work remaining available', () => {
  const g = game();
  begin(g);
  const health = g.floor.data.serviceHealth;
  g.sim.endDay();
  assert.equal(g.floor.data.misses, 1);
  assert.equal(g.floor.data.serviceHealth, health - 9);
  g.floor.sync();
  g.sim.goHome();
  g.floor.sync();
  assert.equal(g.floor.data.misses, 1);
  g.sim.nextDay();
  g.floor.sync();
  assert.equal(g.floor.data.misses, 1);
  assert.equal(g.floor.data.active, null);
  assert.equal(begin(g).day, 2);
  assert.equal(g.sim.act('inbox', 1).ok, true);
});

test('the day has two incidents for a new hire and at most three after earning a tier', () => {
  const hire = game();
  hire.sim.state.day = 3;
  hire.floor.sync();
  begin(hire);
  finish(hire);
  hire.sim.tick(65);
  finish(hire);
  hire.sim.tick(65);
  // Two rescues unlock a tier, but this is a career change earned during the day.
  assert.equal(hire.floor.getSnapshot().tier, 1);
  assert.ok(current(hire));
  finish(hire);
  hire.sim.tick(100);
  assert.equal(hire.floor.data.spawned, 3);
  assert.equal(hire.floor.data.active, null);
  const normal = game();
  begin(normal);
  finish(normal);
  normal.sim.tick(65);
  finish(normal);
  normal.sim.tick(120);
  assert.equal(normal.floor.data.spawned, 2);
  assert.equal(normal.floor.data.active, null);
});

test('trusted coworker help reserves capacity, takes time and never duplicates the player handover', () => {
  const g = game();
  const a = begin(g);
  const c = g.sim.state.officeLife!.colleagues.jules;
  c.trust = 45;
  const budget = g.sim.state.officeLife!.budget;
  assert.equal(
    g.floor.act({ type: 'help', eventId: a.id, npcId: 'jules', mode: 'carry', payment: 'budget' })
      .ok,
    true,
  );
  assert.equal(g.sim.state.officeLife!.budget, budget - 8);
  assert.equal(floorReservedNpc(g.floor.data, 'jules'), true);
  assert.equal(moveStep(g).ok, false);
  g.sim.tick(11);
  assert.equal(current(g).step, 0);
  g.sim.tick(1);
  assert.equal(current(g).step, 1);
  assert.equal(floorReservedNpc(g.floor.data, 'jules'), false);
  g.floor.sync();
  assert.equal(current(g).step, 1);
  assert.equal(
    g.floor.act({ type: 'help', eventId: a.id, npcId: 'jules', mode: 'extend', payment: 'favor' })
      .ok,
    false,
  );
  moveStep(g);
  repair(g);
  assert.equal(g.floor.data.successes, 1);
});

test('help respects trust, overlapping reservations, affordability and favor cost', () => {
  const g = game();
  const a = begin(g);
  const action = {
    type: 'help' as const,
    eventId: a.id,
    npcId: 'maya' as const,
    mode: 'extend' as const,
    payment: 'budget' as const,
  };
  assert.equal(g.floor.act(action).ok, false);
  const c = g.sim.state.officeLife!.colleagues.maya;
  c.trust = 50;
  g.sim.state.officeLife!.delegated.push({
    taskId: 'reserved',
    day: 1,
    title: 'Reserved work',
    npcId: 'maya',
    due: 900,
    status: 'working',
    quality: 0.8,
  });
  assert.equal(g.floor.act(action).ok, false);
  g.sim.state.officeLife!.delegated = [];
  g.sim.state.pressure!.jobs.push({
    id: 'reserved',
    projectId: 'p',
    stageId: 's',
    npcId: 'maya',
    day: 1,
    dueDay: 1,
    dueMinute: 900,
    status: 'working',
    quality: 0.8,
  });
  assert.equal(g.floor.act(action).ok, false);
  g.sim.state.pressure!.jobs = [];
  g.sim.state.officeLife!.budget = 0;
  assert.equal(g.floor.act(action).ok, false);
  const relationship = g.sim.state.relations.maya,
    trust = c.trust;
  assert.equal(g.floor.act({ ...action, payment: 'favor' }).ok, true);
  assert.equal(g.sim.state.relations.maya, relationship - 3);
  assert.equal(c.trust, trust - 1);
  g.life.sync();
  assert.equal(c.trust, trust - 1);
  const deadline = current(g).deadline;
  g.sim.tick(12);
  assert.equal(current(g).deadline, deadline + 35);
});

test('a colleague remembers previous rescues and autonomously covers the player once', () => {
  const g = game();
  begin(g);
  finish(g);
  g.sim.tick(65);
  const a = current(g);
  const c = g.sim.state.officeLife!.colleagues[a.npcId];
  c.trust = 65;
  moveStep(g);
  const helped = current(g);
  assert.equal(helped.assistant?.payment, 'initiative');
  assert.equal(helped.assistant?.remaining, 30);
  assert.equal(floorReservedNpc(g.floor.data, a.npcId), true);
  const deadline = helped.deadline;
  const resumed = game(JSON.parse(g.sim.save()));
  assert.equal(current(resumed).assistant?.payment, 'initiative');
  resumed.sim.tick(30);
  assert.equal(current(resumed).deadline, Math.min(1015, deadline + 35));
  assert.equal(current(resumed).assistant, null);
  resumed.floor.sync();
  assert.equal(current(resumed).deadline, Math.min(1015, deadline + 35));
});

test('earned upgrades spend points once and alter deadline, puzzle difficulty and the scene', () => {
  const g = game();
  g.sim.state.xp = 135;
  g.sim.state.pressure!.difficulty = 'demanding';
  g.floor.data.servicePoints = 2;
  const a = begin(g);
  assert.equal(a.puzzle.difficulty, 'demanding');
  assert.equal(g.floor.act({ type: 'upgrade', id: 'print-care' }).ok, true);
  assert.equal(g.floor.data.servicePoints, 0);
  assert.equal(current(g).deadline, a.deadline + 30);
  assert.equal(current(g).puzzle.difficulty, 'standard');
  assert.deepEqual(g.floor.getScene().upgrades, ['print-care']);
  assert.equal(g.floor.act({ type: 'upgrade', id: 'print-care' }).ok, false);
  const resumed = game(JSON.parse(g.sim.save()));
  assert.deepEqual(resumed.floor.data.upgrades, ['print-care']);
  assert.equal(resumed.floor.data.servicePoints, 0);
  g.floor.data.successes = 9;
  assert.equal(g.floor.getSnapshot().tier, 3);
  g.floor.data.successes = 0;
  g.sim.state.xp = 980;
  assert.equal(g.floor.getSnapshot().tier, 3);
});

test('invalid scores and remote actions cannot advance the repair or drain resources', () => {
  const g = game();
  begin(g);
  moveStep(g);
  moveStep(g);
  const time = g.sim.state.minute,
    energy = g.sim.state.energy;
  for (const score of [NaN, Infinity, -1, 1.1]) assert.equal(repair(g, score).ok, false);
  const a = current(g);
  assert.equal(
    g.floor.act({
      type: 'repair',
      eventId: a.id,
      quality: 1,
      position: { x: NaN, z: 0 },
      department: 'studio',
    }).ok,
    false,
  );
  assert.equal(g.sim.state.minute, time);
  assert.equal(g.sim.state.energy, energy);
  assert.equal(current(g).attempts, 0);
});

test('corrupt saves are bounded and completed IDs cannot reappear as active incidents', () => {
  const g = game();
  const a = begin(g);
  finish(g);
  const dirty = {
    ...g.floor.data,
    serviceHealth: -500,
    servicePoints: Infinity,
    successes: -1,
    upgrades: ['print-care', 'print-care', 'bad'],
    active: a,
  };
  const clean = sanitizeFloor(dirty, 1, 'office', 600);
  assert.equal(clean.serviceHealth, 25);
  assert.equal(clean.servicePoints, 0);
  assert.equal(clean.successes, 0);
  assert.deepEqual(clean.upgrades, ['print-care']);
  assert.equal(clean.active, null);
  assert.ok(floorWorkPenalty({ ...clean, active: { ...a, step: 2 }, serviceHealth: 25 }) <= 0.06);
  assert.equal(floorWorkPenalty({ ...clean, phase: 'home' }), 0);
});
