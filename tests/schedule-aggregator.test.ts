import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AfterHours } from '../src/after-hours.ts';
import { restoreDiary } from '../src/evening-diary.ts';
import { FloorEngine } from '../src/floor-engine.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import {
  aggregateSchedule,
  computeReservedShiftMinutes,
  parseClockMinutes,
} from '../src/schedule-aggregator.ts';
import { Simulation } from '../src/simulation.ts';

function buildUnlockedWorld(day = 3, minute = 600) {
  const sim = new Simulation();
  sim.state.day = day;
  sim.state.minute = minute;
  sim.state.phase = 'office';
  sim.state.discovery = {
    unlocked: ['equipment', 'ambitions', 'contracts', 'elections'],
    deferred: {},
  };
  const life = new OfficeLife(sim);
  const pressure = new OfficePressure(sim);
  const politics = new OfficePolitics(sim);
  const floor = new FloorEngine(sim);
  const evenings = new AfterHours(sim);
  sim.state.pressure!.startsDay = 2;
  sim.state.pressure!.nextOfferDay = 2;
  pressure.sync();
  politics.sync();
  floor.sync();
  evenings.sync();
  return { sim, life, pressure, politics, floor, evenings };
}

test('aggregateSchedule merges all five subsystems with multi-day deadlines, timers, and jump targets', () => {
  const { sim, life, pressure, politics, floor, evenings } = buildUnlockedWorld(3, 600);
  // Invite Maya for tonight (18:30-22:00)
  const invite = evenings.act({ type: 'invite', npcId: 'maya' });
  assert.equal(invite.ok, true);

  // Ensure floor has either an active incident or a nextIncidentIn countdown
  const floorSnap = floor.getSnapshot();
  const officeSnap = life.getSnapshot();
  const pressureSnap = pressure.getSnapshot();
  const politicsSnap = politics.getSnapshot();
  const eveningSnap = evenings.getSnapshot();

  assert.equal(pressureSnap.active, true);
  assert.ok(pressureSnap.projects.some((p) => p.status === 'active'));
  assert.ok(eveningSnap.appointment !== null);

  const schedule = aggregateSchedule({
    office: officeSnap,
    pressure: pressureSnap,
    politics: politicsSnap,
    floor: floorSnap,
    evening: eveningSnap,
    gates: { contracts: true, elections: true, equipment: true, ambitions: true },
  });

  // Core office events present on today
  const todayEntries = schedule.byDay[sim.state.day];
  assert.ok(todayEntries.some((e) => e.source === 'office' && e.kind === 'Team routine'));
  assert.ok(todayEntries.some((e) => e.source === 'office' && e.kind === 'Personal'));

  // Client commission deadline on future day includes capacityLabel and projects jump target
  const activeProject = pressureSnap.projects.find((p) => p.status === 'active')!;
  const projectEntry = schedule.entries.find((e) => e.id === `project-${activeProject.id}`);
  assert.ok(projectEntry);
  assert.equal(projectEntry.day, activeProject.deadlineDay);
  assert.equal(projectEntry.blocking, false);
  assert.equal(projectEntry.actionTarget, 'projects');
  assert.ok(projectEntry.detail.includes(activeProject.capacityLabel));
  assert.ok(schedule.days.includes(activeProject.deadlineDay));

  // Director selection deadline on endDay at 15:00 + overheard windows today
  const verdictEntry = schedule.entries.find(
    (e) => e.id === `politics-deadline-${politicsSnap.cycle}`,
  );
  assert.ok(verdictEntry);
  assert.equal(verdictEntry.day, politicsSnap.endDay);
  assert.equal(verdictEntry.start, '15:00');
  assert.equal(verdictEntry.blocking, false);
  assert.equal(verdictEntry.actionTarget, 'politics');
  assert.ok(schedule.days.includes(politicsSnap.endDay));

  const overheardEntries = todayEntries.filter(
    (e) => e.source === 'politics' && e.kind === 'Overheard window',
  );
  assert.ok(overheardEntries.length >= 1);
  assert.ok(overheardEntries.every((e) => e.blocking === false && e.actionTarget === 'politics'));

  // Floor incident or nextIncidentIn timer
  const floorEntries = todayEntries.filter((e) => e.source === 'floor');
  assert.equal(floorEntries.length, 1);
  assert.equal(floorEntries[0].blocking, false);
  assert.equal(floorEntries[0].actionTarget, 'floor');

  // Evening appointment 18:30-22:00 with no-show penalty note
  const eveningEntry = todayEntries.find((e) => e.source === 'evening');
  assert.ok(eveningEntry);
  assert.equal(eveningEntry.start, '18:30');
  assert.equal(eveningEntry.end, '22:00');
  assert.equal(eveningEntry.blocking, false);
  assert.equal(eveningEntry.actionTarget, 'evening');
  assert.match(eveningEntry.detail, /6 trust and 4 closeness/);
});

test('aggregateSchedule respects feature discovery gates and hides locked subsystems', () => {
  const { life, pressure, politics, floor, evenings } = buildUnlockedWorld(3, 600);
  evenings.act({ type: 'invite', npcId: 'maya' });

  const gated = aggregateSchedule({
    office: life.getSnapshot(),
    pressure: pressure.getSnapshot(),
    politics: politics.getSnapshot(),
    floor: floor.getSnapshot(),
    evening: evenings.getSnapshot(),
    gates: { contracts: false, elections: false, equipment: false, ambitions: false },
  });

  assert.deepEqual(gated.days, [3]);
  assert.equal(gated.upcomingExternalCount, 0);
  assert.ok(gated.entries.every((e) => e.source === 'office'));
});

test('aggregateSchedule includes active floor incident countdown when an incident is live', () => {
  const { sim, life, floor } = buildUnlockedWorld(3, 600);
  // Advance until a floor incident spawns
  for (let i = 0; i < 12 && !floor.getSnapshot().active; i++) {
    sim.state.minute += 20;
    floor.sync();
  }
  const snap = floor.getSnapshot();
  assert.ok(snap.active, 'expected an active floor incident');

  const schedule = aggregateSchedule({
    office: life.getSnapshot(),
    floor: snap,
    gates: { equipment: true },
  });

  const activeEntry = schedule.byDay[sim.state.day].find((e) => e.source === 'floor');
  assert.ok(activeEntry);
  assert.equal(activeEntry.kind, 'Floor incident');
  assert.equal(activeEntry.title, snap.active.title);
  assert.equal(activeEntry.blocking, false);
  assert.equal(activeEntry.actionTarget, 'floor');
  assert.ok(activeEntry.detail.includes(snap.active.instruction));
});

test('computeReservedShiftMinutes is invariant to adding client, politics, floor, and evening entries', () => {
  const { life, pressure, politics, floor, evenings } = buildUnlockedWorld(3, 570); // 09:30
  evenings.act({ type: 'invite', npcId: 'maya' });

  const officeSnap = life.getSnapshot();
  const now = parseClockMinutes(officeSnap.time);

  const officeOnly = aggregateSchedule({
    office: officeSnap,
    gates: { contracts: false, elections: false, equipment: false, ambitions: false },
  });
  const unified = aggregateSchedule({
    office: officeSnap,
    pressure: pressure.getSnapshot(),
    politics: politics.getSnapshot(),
    floor: floor.getSnapshot(),
    evening: evenings.getSnapshot(),
    gates: { contracts: true, elections: true, equipment: true, ambitions: true },
  });

  assert.ok(unified.entries.length > officeOnly.entries.length);

  const reservedBefore = computeReservedShiftMinutes(officeOnly.entries, now, officeSnap.day);
  const reservedAfter = computeReservedShiftMinutes(unified.entries, now, officeSnap.day);
  assert.equal(reservedAfter, reservedBefore);

  // Also verify exact match against legacy Meridian Sheets formula
  const legacyIntervals = officeSnap.calendar
    .filter(
      (e) =>
        ![
          'Team routine',
          'Delegated',
          'Delivered',
          'resolved',
          'missed',
          'Focus',
          'Shift',
        ].includes(e.kind),
    )
    .map((e) => [
      Math.max(now, parseClockMinutes(e.start)),
      Math.min(1020, parseClockMinutes(e.end)),
    ])
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((a, b) => a[0] - b[0]);
  let legacyReserved = 0;
  let lastEnd = now;
  for (const [start, end] of legacyIntervals) {
    legacyReserved += Math.max(0, end - Math.max(start, lastEnd));
    lastEnd = Math.max(lastEnd, end);
  }
  assert.equal(reservedAfter, legacyReserved);
});

test('restoreDiary retains up to 60 distinct ordered days for multi-day diary navigation', () => {
  const raw = Array.from({ length: 65 }, (_, i) => ({
    day: i + 1,
    accomplishment: `Finished task on day ${i + 1}`,
    connection: `Spoke with Maya on day ${i + 1}`,
    tomorrow: `Plan for day ${i + 2}`,
  }));
  const restored = restoreDiary(raw, 65);
  assert.equal(restored.length, 60);
  assert.equal(restored[0].day, 6);
  assert.equal(restored.at(-1)!.day, 65);
});
