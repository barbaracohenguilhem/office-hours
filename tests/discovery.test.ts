import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deferDiscovery,
  discoveryReady,
  FEATURES,
  featureKnown,
  introduceFeature,
  nextDiscovery,
  restoreDiscovery,
} from '../src/discovery.ts';
import { FloorEngine } from '../src/floor-engine.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { Simulation } from '../src/simulation.ts';

function setup() {
  const sim = new Simulation();
  sim.state.discovery = { unlocked: [], deferred: {} };
  const life = new OfficeLife(sim),
    politics = new OfficePolitics(sim),
    pressure = new OfficePressure(sim),
    floor = new FloorEngine(sim);
  sim.setOfficeSync(() => {
    life.sync();
    politics.sync();
    pressure.sync();
    floor.sync();
  });
  return { sim, life, politics, pressure, floor };
}

test('new stories discover systems in context, not all at once', () => {
  const { sim } = setup(),
    s = sim.state;
  s.firstDay = { step: 'walk' };
  s.minute = 600;
  assert.equal(nextDiscovery(s), undefined);
  s.firstDay.step = 'complete';
  s.minute = 578;
  assert.equal(nextDiscovery(s), undefined);
  s.tasks[0].done = true;
  s.tasks[1].done = true;
  assert.equal(nextDiscovery(s), 'equipment');
  assert.equal(discoveryReady(s, 'contracts'), false);
  assert.equal(discoveryReady(s, 'elections'), false);
  s.phase = 'home';
  s.minute = 1080;
  assert.equal(nextDiscovery(s), 'ambitions');
  s.day = 2;
  s.phase = 'office';
  s.minute = 540;
  s.discovery!.unlocked.push('equipment');
  assert.equal(nextDiscovery(s), 'contracts');
  s.day = 3;
  s.discovery!.unlocked.push('contracts');
  assert.equal(nextDiscovery(s), 'elections');
});

test('ignored invitations never generate hidden penalties or commitments', () => {
  const { sim, politics, pressure, floor } = setup(),
    s = sim.state;
  const standing = pressure.getSnapshot().standing;
  for (let day = 1; day <= 9; day++) {
    s.day = day;
    s.minute = 960;
    politics.sync();
    pressure.sync();
    floor.sync();
  }
  assert.equal(pressure.getSnapshot().active, false);
  assert.equal(s.pressure!.projects.length, 0);
  assert.equal(s.pressure!.fatigue, 0);
  assert.equal(s.pressure!.standing, standing);
  assert.equal(s.politics!.history.length, 0);
  assert.equal(s.politics!.director, null);
  assert.equal(politics.getEncounter(), null);
  assert.equal(floor.data.spawned, 0);
  assert.equal(floor.data.misses, 0);
  assert.equal(pressure.act({ type: 'stretch' }).ok, false);
  assert.equal(politics.act({ type: 'apply' }).ok, false);
  assert.equal(
    floor.act({ type: 'step', eventId: 'missing', position: { x: 0, z: 0 }, department: 'studio' })
      .ok,
    false,
  );
});

test('contracts start with a full deadline after a late introduction, never retroactively', () => {
  const { sim, pressure } = setup(),
    s = sim.state;
  s.day = 5;
  s.minute = 970;
  pressure.sync();
  assert.equal(introduceFeature(s, 'contracts'), true);
  pressure.sync();
  assert.equal(s.pressure!.startsDay, 6);
  assert.equal(s.pressure!.projects.length, 0);
  const restored = new Simulation(JSON.parse(sim.save())),
    restoredPressure = new OfficePressure(restored);
  restored.state.day = 6;
  restored.state.minute = 540;
  restoredPressure.sync();
  const project = restored.state.pressure!.projects[0];
  assert.equal(project.acceptedDay, 6);
  assert.equal(project.deadlineDay, 8);
  assert.equal(project.status, 'active');
  const before = JSON.stringify(restored.state.pressure);
  assert.equal(introduceFeature(restored.state, 'contracts'), false);
  assert.equal(JSON.stringify(restored.state.pressure), before);
});

test('Theo grants a full selection window after long deferral and saves it', () => {
  const { sim, politics } = setup(),
    s = sim.state;
  s.day = 8;
  s.minute = 990;
  politics.sync();
  assert.equal(introduceFeature(s, 'elections'), true);
  politics.sync();
  assert.equal(s.politics!.cycle.startDay, 9);
  assert.equal(s.politics!.cycle.endDay, 13);
  assert.equal(s.politics!.history.length, 0);
  const restored = new Simulation(JSON.parse(sim.save()));
  new OfficePolitics(restored);
  assert.equal(restored.state.politics!.cycle.endDay, 13);
  assert.equal(restored.state.politics!.cycle.startDay, 9);
  assert.equal(featureKnown(restored.state, 'elections'), true);
});

test('early introductions start now, and Jules gives a fresh repair window', () => {
  const { sim, pressure, politics, floor } = setup(),
    s = sim.state;
  s.day = 3;
  s.minute = 540;
  assert.equal(introduceFeature(s, 'contracts'), true);
  pressure.sync();
  assert.equal(s.pressure!.projects[0].acceptedDay, 3);
  assert.equal(introduceFeature(s, 'elections'), true);
  politics.sync();
  assert.equal(s.politics!.cycle.endDay, 7);
  s.minute = 600;
  floor.sync();
  assert.equal(introduceFeature(s, 'equipment'), true);
  floor.sync();
  assert.equal(floor.data.active, null);
  sim.tick(4);
  floor.sync();
  assert.ok(floor.data.active);
  assert.equal(floor.data.active.deadline - floor.data.active.started, 120);
});

test('deferrals and unlocks survive reload; only a new shift reoffers an ignored scene', () => {
  const { sim } = setup(),
    s = sim.state;
  s.minute = 600;
  assert.equal(nextDiscovery(s), 'equipment');
  deferDiscovery(s, 'equipment');
  const restored = new Simulation(JSON.parse(sim.save()));
  assert.equal(nextDiscovery(restored.state), undefined);
  restored.state.day = 2;
  restored.state.minute = 540;
  assert.equal(nextDiscovery(restored.state), 'equipment');
  assert.equal(introduceFeature(restored.state, 'equipment'), true);
  assert.equal(nextDiscovery(restored.state), 'contracts');
  assert.equal(
    introduceFeature(restored.state, 'ambitions'),
    false,
    'home scene cannot activate at work',
  );
});

test('legacy saves keep all systems and accepted deadlines unchanged', () => {
  const sim = new Simulation();
  new OfficeLife(sim);
  const pressure = new OfficePressure(sim);
  const politics = new OfficePolitics(sim);
  const raw = JSON.parse(sim.save()),
    restored = new Simulation(raw);
  for (const id of FEATURES) assert.equal(featureKnown(restored.state, id), true);
  assert.equal(restored.state.discovery, undefined);
  assert.equal(
    restored.state.pressure!.projects[0].deadlineDay,
    raw.pressure.projects[0].deadlineDay,
  );
  assert.equal(restored.state.politics!.cycle.endDay, politics.getSnapshot().endDay);
  assert.equal(pressure.getSnapshot().active, true);
  assert.equal(restoreDiscovery({}, 1), undefined);
  assert.deepEqual(
    restoreDiscovery(
      {
        unlocked: ['bogus', 'equipment', 'equipment'],
        deferred: { contracts: 99, elections: -1, ambitions: 1 },
      },
      1,
    ),
    { unlocked: ['equipment'], deferred: { ambitions: 1 } },
  );
});

test('optional invitations never cover an accepted live repair countdown', () => {
  const { sim, floor } = setup(),
    s = sim.state;
  s.day = 2;
  s.minute = 540;
  introduceFeature(s, 'equipment');
  floor.sync();
  sim.tick(4);
  floor.sync();
  assert.ok(floor.data.active);
  assert.equal(discoveryReady(s, 'contracts'), true);
  assert.equal(nextDiscovery(s), undefined);
});
