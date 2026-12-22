import assert from 'node:assert/strict';
import test from 'node:test';
import { FloorEngine } from '../src/floor-engine.ts';
import { floorWorkPenalty } from '../src/floor-state.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { pressureWorkPenalty } from '../src/pressure-state.ts';
import { Simulation } from '../src/simulation.ts';
import { WorkdayBridge } from '../src/workday-bridge.ts';

function createGame(saved?: unknown, options?: { dayOneLocked?: boolean }) {
  const sim = new Simulation(saved);
  if (options?.dayOneLocked) {
    sim.state.discovery = { unlocked: [], deferred: {} };
    sim.state.officeLife = undefined;
    sim.state.pressure = undefined;
    sim.state.floor = undefined;
  }
  const life = new OfficeLife(sim);
  const politics = new OfficePolitics(sim);
  const pressure = new OfficePressure(sim);
  const floor = new FloorEngine(sim);
  sim.setOfficeSync(() => {
    life.sync();
    politics.sync();
    pressure.sync();
    floor.sync();
  });
  const desk = new WorkdayBridge({
    office: life,
    pressure,
    floor,
    getState: () => sim.state,
    getActionCost: (action) => sim.getActionCost(action),
  });
  return { sim, life, politics, pressure, floor, desk };
}

function advanceDay(sim: Simulation) {
  if (sim.state.phase === 'office') sim.endDay();
  sim.goHome();
  sim.nextDay();
  if (sim.state.phase === 'ending') sim.continueEndless();
}

test('Day 1 hides locked commissions and floor incidents while allowing difficulty changes', () => {
  const g = createGame(undefined, { dayOneLocked: true });
  const snap1 = g.desk.getSnapshot();

  assert.equal(snap1.contractsKnown, false);
  assert.equal(snap1.equipmentKnown, false);
  assert.equal(snap1.activeCommissions.length, 0);
  assert.equal(snap1.floorIncident, null);
  assert.ok(snap1.dailyTasks.length > 0, 'Daily tasks should appear in Today’s Queue on Day 1');

  // Changing difficulty on Day 1 must work immediately without a contracts gate
  const res = g.pressure.act({ type: 'difficulty', difficulty: 'relaxed' });
  assert.equal(res.ok, true);
  assert.equal(g.desk.getSnapshot().pressure.pendingDifficulty, 'relaxed');

  // Pending difficulty applies on Day 2 rollover even while contracts remain locked
  advanceDay(g.sim);
  const snap2 = g.desk.getSnapshot();
  assert.equal(snap2.contractsKnown, false);
  assert.equal(snap2.pressure.difficulty, 'relaxed');
  assert.equal(snap2.pressure.pendingDifficulty, null);
});

test('Combined shift capacity forecast sums daily, commission, and floor work against available time', () => {
  const g = createGame();
  g.floor.sync();
  g.pressure.sync();

  // Trigger a floor incident to verify floor repair time is included in the forecast
  g.sim.tick(3);
  const incident = g.floor.getSnapshot().active;
  const before = g.desk.getSnapshot();
  assert.equal(before.contractsKnown, true);
  assert.equal(before.equipmentKnown, true);
  assert.equal(
    before.capacity.committedMinutes,
    before.capacity.dailyTaskMinutes +
      before.capacity.commissionMinutes +
      before.capacity.floorRepairMinutes,
  );
  assert.equal(
    before.capacity.bufferMinutes,
    before.capacity.availableMinutes - before.capacity.committedMinutes,
  );
  assert.ok(before.capacity.dailyTaskMinutes > 0, 'Daily tasks should contribute minutes');
  assert.ok(before.capacity.commissionMinutes > 0, 'Active commission should contribute minutes');
  assert.ok(incident, 'Ticking should spawn an active floor incident');
  assert.ok(
    before.capacity.floorRepairMinutes > 0,
    'Active floor incident should contribute minutes',
  );

  // Scheduling a focus block reserves calendar time and enables focus bonus
  const focusRes = g.life.act({ type: 'focus' });
  assert.equal(focusRes.ok, true);
  const after = g.desk.getSnapshot();
  assert.equal(after.quality.focusScheduled, true);
  assert.equal(after.quality.focusBonus, 0.08);
});

test('Combined work quality breakdown aggregates fatigue, office reliability, needs, and focus', () => {
  const g = createGame();
  g.sim.state.pressure!.fatigue = 80;
  g.sim.state.energy = 20;
  g.sim.state.hunger = 20;
  g.sim.state.stress = 80;
  g.sim.state.social = 15;
  assert.equal(g.life.act({ type: 'focus' }).ok, true);

  // Lower office reliability so floorWorkPenalty is non-zero
  g.floor.data.serviceHealth = 50;

  const snap = g.desk.getSnapshot();
  const expectedFatigue = pressureWorkPenalty(g.sim.state.pressure);
  const expectedFloor = floorWorkPenalty(g.sim.state.floor);

  assert.equal(expectedFatigue, 0.12);
  assert.ok(expectedFloor > 0);
  assert.equal(snap.quality.fatiguePenalty, expectedFatigue);
  assert.equal(snap.quality.floorPenalty, expectedFloor);
  assert.ok(Math.abs(snap.quality.needsPenalty - 0.4) < 1e-9);
  assert.equal(snap.quality.focusBonus, 0.08);
  assert.ok(
    Math.abs(
      snap.quality.totalPenalty -
        (snap.quality.fatiguePenalty + snap.quality.floorPenalty + snap.quality.needsPenalty),
    ) < 1e-9,
  );
  assert.ok(
    Math.abs(
      snap.quality.totalBonus -
        (snap.quality.focusBonus + snap.quality.policyBonus + snap.quality.supportBonus),
    ) < 1e-9,
  );
});

test('Cross-system delegation reservations update colleague availability across all queue items', () => {
  const g = createGame();
  g.sim.state.xp = 610;
  g.sim.state.officeLife!.colleagues.theo.trust = 90;
  g.sim.state.officeLife!.budget = 200;

  const core = g.pressure.getSnapshot().projects.find((p) => !p.stretch && p.status === 'active')!;
  const beforeSnap = g.desk.getSnapshot();
  const theoBefore = beforeSnap.coworkers.find((c) => c.id === 'theo')!;
  assert.equal(theoBefore.available, true);

  // Delegate commission stage to Theo
  const delCommission = g.pressure.act({
    type: 'delegate',
    projectId: core.id,
    stageId: 'stage-1',
    npcId: 'theo',
  });
  assert.equal(delCommission.ok, true);

  const midSnap = g.desk.getSnapshot();
  const theoMid = midSnap.coworkers.find((c) => c.id === 'theo')!;
  assert.equal(theoMid.available, false);
  assert.ok(midSnap.activeAssignments.some((a) => a.npcId === 'theo' && a.kind === 'commission'));

  // Daily task inline delegation should now mark Theo as unavailable
  const dailyItem = midSnap.dailyTasks.find((t) => !t.done && t.delegationOptions.length > 0)!;
  const theoOption = dailyItem.delegationOptions.find((o) => o.npcId === 'theo')!;
  assert.equal(theoOption.available, false);

  // Delegate a daily task to Jules and verify Jules becomes unavailable
  const dailyTask =
    g.sim.state.tasks.find((t) => !t.done && t.action === 'archive') ||
    g.sim.state.tasks.find((t) => !t.done)!;
  const delDaily = g.life.act({ type: 'delegate', taskId: dailyTask.id, npcId: 'jules' });
  assert.equal(delDaily.ok, true);

  const afterSnap = g.desk.getSnapshot();
  const julesAfter = afterSnap.coworkers.find((c) => c.id === 'jules')!;
  assert.equal(julesAfter.available, false);
  assert.ok(afterSnap.activeAssignments.some((a) => a.npcId === 'jules' && a.kind === 'daily'));
});

test('WorkdayBridge preserves backward compatibility across saved OfficeLife v2, Pressure v4, and Floor v1 data', () => {
  const g = createGame();
  g.pressure.act({ type: 'difficulty', difficulty: 'standard' });
  const rawSave = JSON.parse(g.sim.save());

  // Verify schema versions remain intact
  assert.equal(rawSave.officeLife.version, 2);
  assert.equal(rawSave.pressure.version, 4);
  assert.equal(rawSave.floor.version, 1);

  const resumed = createGame(rawSave);
  const snap = resumed.desk.getSnapshot();
  assert.equal(snap.pressure.pendingDifficulty, 'standard');
  assert.equal(resumed.sim.state.officeLife!.budget, rawSave.officeLife.budget);
  assert.ok(snap.dailyTasks.length > 0);
  assert.ok(snap.coworkers.length > 0);
});
