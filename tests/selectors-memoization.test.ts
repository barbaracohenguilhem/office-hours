import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, COWORKERS } from '../src/simulation.ts';
import { FloorEngine } from '../src/floor-engine.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { AfterHours } from '../src/after-hours.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { PersonalLife } from '../src/personal-life.ts';
import { introduceFeature } from '../src/discovery.ts';
import { advanceFirstDay } from '../src/first-day.ts';
import { latestReaction } from '../src/world-reactions.ts';
import {
  HudDomCache,
  selectMobileAction,
  applyHudUpdate,
  applyFloorSpeechUpdate,
  type DomElementLike,
  type HudElements,
  type HudUpdateInput,
} from '../src/hud-dom.ts';

function setupOffice() {
  const sim = new Simulation();
  advanceFirstDay(sim.state.firstDay, 'skip');
  introduceFeature(sim.state, 'equipment');
  introduceFeature(sim.state, 'contracts');
  introduceFeature(sim.state, 'ambitions');
  introduceFeature(sim.state, 'elections');
  sim.bumpRevision();
  const life = new OfficeLife(sim);
  const floor = new FloorEngine(sim);
  const pressure = new OfficePressure(sim);
  const evenings = new AfterHours(sim);
  const politics = new OfficePolitics(sim);
  const personal = new PersonalLife(sim);
  sim.setOfficeSync(() => {
    life.sync();
    floor.sync();
    pressure.sync();
    evenings.sync();
    politics.sync();
    personal.sync();
  });
  return { sim, life, floor, pressure, evenings, politics, personal };
}

test('Simulation.revision skips no-op sub-minute ticks and bumps on minute transitions and actions', () => {
  const { sim } = setupOffice();
  const rev0 = sim.revision;
  // Advance by 0.1s (less than 1 minute, no need threshold crossed)
  sim.tick(0.1);
  assert.equal(sim.revision, rev0, 'fractional minute tick without threshold crossing should not bump revision');
  // Advance past next integer minute
  sim.tick(2.0);
  assert.ok(sim.revision > rev0, 'crossing an integer minute should bump revision');
  const rev1 = sim.revision;
  sim.act('water');
  assert.ok(sim.revision > rev1, 'performing an action should bump revision');
});

test('Subsystem getSnapshot() returns memoized references when unchanged and invalidates on minute transition and act()', () => {
  const { sim, life, floor, pressure, evenings, politics } = setupOffice();
  // Move into Day 2 so pressure contracts & incidents are active
  sim.endDay();
  sim.goHome();
  sim.nextDay();
  sim.tick(120); // advance to ~10:00

  // Memoization: consecutive calls without state changes return identical object references
  const lifeSnap1 = life.getSnapshot();
  const lifeSnap2 = life.getSnapshot();
  assert.strictEqual(lifeSnap1, lifeSnap2, 'OfficeLife.getSnapshot() should be memoized');

  const floorSnap1 = floor.getSnapshot();
  const floorSnap2 = floor.getSnapshot();
  assert.strictEqual(floorSnap1, floorSnap2, 'FloorEngine.getSnapshot() should be memoized');

  const pressureSnap1 = pressure.getSnapshot();
  const pressureSnap2 = pressure.getSnapshot();
  assert.strictEqual(pressureSnap1, pressureSnap2, 'OfficePressure.getSnapshot() should be memoized');

  const eveningsSnap1 = evenings.getSnapshot();
  const eveningsSnap2 = evenings.getSnapshot();
  assert.strictEqual(eveningsSnap1, eveningsSnap2, 'AfterHours.getSnapshot() should be memoized');

  const politicsSnap1 = politics.getSnapshot();
  const politicsSnap2 = politics.getSnapshot();
  assert.strictEqual(politicsSnap1, politicsSnap2, 'OfficePolitics.getSnapshot() should be memoized');

  // Sub-minute tick that does not cross an integer minute keeps memoized snapshots
  const prevMin = Math.floor(sim.state.minute);
  sim.tick(0.05);
  assert.equal(Math.floor(sim.state.minute), prevMin);
  assert.strictEqual(life.getSnapshot(), lifeSnap1, 'OfficeLife snapshot stays memoized within same minute');
  assert.strictEqual(floor.getSnapshot(), floorSnap1, 'FloorEngine snapshot stays memoized within same minute');
  assert.strictEqual(pressure.getSnapshot(), pressureSnap1, 'OfficePressure snapshot stays memoized within same minute');

  // Minute transition invalidates snapshots
  sim.tick(2.0);
  assert.notStrictEqual(life.getSnapshot(), lifeSnap1, 'OfficeLife snapshot invalidates on minute transition');
  assert.notStrictEqual(floor.getSnapshot(), floorSnap1, 'FloorEngine snapshot invalidates on minute transition');
  assert.notStrictEqual(pressure.getSnapshot(), pressureSnap1, 'OfficePressure snapshot invalidates on minute transition');

  // Direct act() invalidates snapshot immediately
  const lifeBeforeAct = life.getSnapshot();
  const deptRes = life.act({ type: 'department', department: 'operations' });
  assert.equal(deptRes.ok, true);
  assert.notStrictEqual(life.getSnapshot(), lifeBeforeAct, 'OfficeLife snapshot invalidates after act()');
  assert.equal(life.getDepartment(), 'operations');

  const pressureBeforeAct = pressure.getSnapshot();
  const diffRes = pressure.act({ type: 'difficulty', difficulty: 'demanding' });
  assert.equal(diffRes.ok, true);
  assert.notStrictEqual(pressure.getSnapshot(), pressureBeforeAct, 'OfficePressure snapshot invalidates after act()');
});

test('Narrow read-only selectors match full getSnapshot() fields', () => {
  const { sim, life, floor, pressure, evenings } = setupOffice();
  sim.endDay();
  sim.goHome();
  sim.nextDay();
  sim.tick(180);

  // FloorEngine.getActiveIncident() vs getSnapshot().active
  const activeIncident = floor.getActiveIncident();
  const floorSnap = floor.getSnapshot();
  assert.deepEqual(activeIncident, floorSnap.active, 'FloorEngine.getActiveIncident() must match getSnapshot().active');
  if (activeIncident) {
    assert.strictEqual(floor.getActiveIncident(), activeIncident, 'FloorEngine.getActiveIncident() should be memoized');
  }

  // OfficeLife narrow selectors vs getSnapshot()
  const lifeSnap = life.getSnapshot();
  assert.equal(life.getDepartment(), lifeSnap.department);
  assert.equal(
    life.getUnreadMessageCount(),
    lifeSnap.messages.filter((m) => !m.read).length,
  );
  const expectedDelegated = new Set(lifeSnap.tasks.filter((t) => t.delegated).map((t) => t.id));
  assert.deepEqual(life.getDelegatedTaskIds(), expectedDelegated);
  for (const coworker of COWORKERS) {
    const routine = life.getCoworkerRoutine(coworker.id);
    const snapCoworker = lifeSnap.coworkers.find((c) => c.id === coworker.id);
    assert.ok(routine && snapCoworker);
    assert.equal(routine.station, snapCoworker.station);
    assert.equal(routine.activity, snapCoworker.activity);
  }

  // OfficePressure narrow selectors vs getSnapshot()
  const pressureSnap = pressure.getSnapshot();
  assert.equal(pressure.getWorkDifficulty(), pressureSnap.active ? pressureSnap.difficulty : 'standard');
  const hudAlert = pressure.getHudAlert();
  assert.equal(hudAlert.active, pressureSnap.active);
  assert.equal(hudAlert.overloaded, pressureSnap.workload.overloaded);
  assert.equal(hudAlert.hasAlert, pressureSnap.workload.overloaded || pressureSnap.warnings.length > 0);
  assert.equal(hudAlert.fatigue, pressureSnap.fatigue);
  assert.equal(hudAlert.qualityPenalty, pressureSnap.qualityPenalty);

  // AfterHours narrow selectors vs getSnapshot()
  const eveningSnap = evenings.getSnapshot();
  assert.equal(evenings.getArea(), eveningSnap.area);
  assert.deepEqual(evenings.getActiveAppointment(), eveningSnap.appointment);
});

test('latestReaction() finds newest matching reaction without mutating entries', () => {
  const { sim } = setupOffice();
  sim.state.reactions = {
    serial: 3,
    entries: [
      { id: 'r1', day: 1, target: 'maya', speaker: 'Maya', line: 'First line', cause: 'help', detail: 'detail 1', metric: 'trust', delta: 4, read: false },
      { id: 'r2', day: 1, target: 'jules', speaker: 'Jules', line: 'Jules line', cause: 'print', detail: 'detail 2', metric: 'trust', delta: 3, read: false },
      { id: 'r3', day: 2, target: 'maya', speaker: 'Maya', line: 'Newest line', cause: 'repair', detail: 'detail 3', metric: 'trust', delta: 5, read: false },
    ],
  };
  const orderBefore = sim.state.reactions.entries.map((e) => e.id);
  const found = latestReaction(sim.state, 'maya');
  assert.equal(found?.id, 'r3');
  assert.equal(latestReaction(sim.state, 'jules')?.id, 'r2');
  assert.equal(latestReaction(sim.state, 'team'), undefined);
  assert.deepEqual(
    sim.state.reactions.entries.map((e) => e.id),
    orderBefore,
    'latestReaction() must not mutate entries array',
  );
});

test('selectMobileAction() preserves priority order and respects delegated tasks without full snapshots', () => {
  const { sim, life } = setupOffice();
  const firstTask = sim.state.tasks[0];
  const secondTask = sim.state.tasks[1];
  assert.ok(firstTask && secondTask);

  // Normal office task
  const choice1 = selectMobileAction({
    state: sim.state,
    walkingMoment: null,
    discovery: null,
    issue: null,
    delegated: life.getDelegatedTaskIds(),
  });
  assert.equal(choice1.kind, 'task');
  assert.equal(choice1.label, firstTask.title);

  // First task delegated -> picks second task
  const choice2 = selectMobileAction({
    state: sim.state,
    walkingMoment: null,
    discovery: null,
    issue: null,
    delegated: new Set([firstTask.id]),
  });
  assert.equal(choice2.kind, 'task');
  assert.equal(choice2.label, secondTask.title);

  // Low hunger takes precedence over normal tasks
  sim.state.hunger = 15;
  const choiceLunch = selectMobileAction({
    state: sim.state,
    walkingMoment: null,
    discovery: null,
    issue: null,
    delegated: new Set(),
  });
  assert.equal(choiceLunch.kind, 'lunch');
  assert.equal(choiceLunch.label, 'Take a proper lunch');
  sim.state.hunger = 80;

  // All tasks delegated -> falls back to clock out
  const allDelegated = new Set(sim.state.tasks.map((t) => t.id));
  const choiceLeave = selectMobileAction({
    state: sim.state,
    walkingMoment: null,
    discovery: null,
    issue: null,
    delegated: allDelegated,
  });
  assert.equal(choiceLeave.kind, 'leave');
  assert.equal(choiceLeave.label, 'Clock out for the evening');

  // Home phase
  sim.endDay();
  sim.goHome();
  const choiceHome = selectMobileAction({
    state: sim.state,
    walkingMoment: null,
    discovery: null,
    issue: null,
    delegated: new Set(),
  });
  assert.equal(choiceHome.kind, 'home');
  assert.equal(choiceHome.label, 'Make time for dinner');
});

interface MockElement extends DomElementLike {
  htmlWrites: number;
  textWrites: number;
  hiddenWrites: number;
  styleWrites: number;
  attrWrites: number;
  classWrites: number;
  attrs: Record<string, string>;
  classes: Set<string>;
}

function makeMockElement(): MockElement {
  let _html = '';
  let _text: string | null = '';
  let _hidden: boolean | string = false;
  const attrs: Record<string, string> = {};
  const classes = new Set<string>();
  const el: MockElement = {
    htmlWrites: 0,
    textWrites: 0,
    hiddenWrites: 0,
    styleWrites: 0,
    attrWrites: 0,
    classWrites: 0,
    attrs,
    classes,
    get innerHTML() {
      return _html;
    },
    set innerHTML(v: string) {
      el.htmlWrites++;
      _html = v;
    },
    get textContent() {
      return _text;
    },
    set textContent(v: string | null) {
      el.textWrites++;
      _text = v;
    },
    get hidden() {
      return _hidden;
    },
    set hidden(v: boolean | string) {
      el.hiddenWrites++;
      _hidden = v;
    },
    style: new Proxy({} as Record<string, string>, {
      set(target, prop: string, val: string) {
        el.styleWrites++;
        target[prop] = val;
        return true;
      },
    }),
    classList: {
      toggle(token: string, force?: boolean) {
        el.classWrites++;
        const next = force === undefined ? !classes.has(token) : force;
        if (next) classes.add(token);
        else classes.delete(token);
        return next;
      },
    },
    setAttribute(name: string, value: string) {
      el.attrWrites++;
      attrs[name] = value;
    },
    removeAttribute(name: string) {
      el.attrWrites++;
      delete attrs[name];
    },
  };
  return el;
}

function makeMockHudElements(): { els: HudElements; all: MockElement[] } {
  const all: MockElement[] = [];
  const mk = () => {
    const e = makeMockElement();
    all.push(e);
    return e;
  };
  const els: HudElements = {
    mobileNext: mk(),
    innerThought: mk(),
    floorButton: mk(),
    lifeButton: mk(),
    lifeButtonSpan: mk(),
    projectsButton: mk(),
    projectAlert: mk(),
    promotionButton: mk(),
    tasksButtonSpan: mk(),
    dayLabel: mk(),
    timeLabel: mk(),
    dayProgressFill: mk(),
    phaseLabel: mk(),
    speedButton: mk(),
    playerLabel: mk(),
    profileInitial: mk(),
    careerLabel: mk(),
    moneyLabel: mk(),
    objectiveButton: mk(),
    objectiveText: mk(),
    objectiveMeta: mk(),
    taskCount: mk(),
    mailCount: mk(),
    computerButtonSpan: mk(),
    needs: {
      energy: { value: mk(), bar: mk(), wrap: mk() },
      hunger: { value: mk(), bar: mk(), wrap: mk() },
      stress: { value: mk(), bar: mk(), wrap: mk() },
      social: { value: mk(), bar: mk(), wrap: mk() },
    },
    pauseButton: mk(),
    saveLabel: mk(),
    fatigueChip: mk(),
    fatigueValue: mk(),
    fatiguePenalty: mk(),
  };
  return { els, all };
}

test('applyHudUpdate() and applyFloorSpeechUpdate() skip all innerHTML and DOM writes on unchanged ticks', () => {
  const { sim, life, floor, pressure, evenings, personal } = setupOffice();
  const cache = new HudDomCache();
  const { els, all } = makeMockHudElements();
  const speech = makeMockElement();

  const buildInput = (): HudUpdateInput => ({
    state: sim.state,
    openingActive: false,
    modalOpen: false,
    paused: false,
    speed: 1,
    walkingMoment: null,
    visit: null,
    mood: personal.mood,
    department: life.getDepartment(),
    delegated: life.getDelegatedTaskIds(),
    unreadMessages: life.getUnreadMessageCount(),
    eveningArea: evenings.getArea(),
    appointment: evenings.getActiveAppointment(),
    workloadAlert: pressure.getHudAlert(),
    issue: floor.getActiveIncident(),
    discovery: null,
    careerTitle: sim.getCareer().title,
    moneyText: `$${Math.round(sim.state.money)}`,
    pauseIconHtml: '<svg>pause</svg>',
    saveLabel: 'Saved on this device',
  });

  // First tick populates DOM
  applyHudUpdate(cache, els, buildInput());
  applyFloorSpeechUpdate(cache, speech, true, 300, 220, 'Maya', 'The projector needs a spare adapter.');

  assert.equal((els.timeLabel as MockElement).innerHTML, '09:00<small>AM</small>');
  assert.equal((els.phaseLabel as MockElement).textContent, 'MERIDIAN STUDIO');
  assert.equal((els.mobileNext as MockElement).textContent, sim.state.tasks[0].title);
  assert.equal(speech.htmlWrites, 1);

  const snapshotWriteCounts = () => ({
    html: all.reduce((n, e) => n + e.htmlWrites, 0) + speech.htmlWrites,
    text: all.reduce((n, e) => n + e.textWrites, 0),
    style: all.reduce((n, e) => n + e.styleWrites, 0) + speech.styleWrites,
    hidden: all.reduce((n, e) => n + e.hiddenWrites, 0) + speech.hiddenWrites,
    attr: all.reduce((n, e) => n + e.attrWrites, 0),
    cls: all.reduce((n, e) => n + e.classWrites, 0),
  });

  const before = snapshotWriteCounts();

  // 10 consecutive unchanged ticks must perform ZERO DOM writes
  for (let i = 0; i < 10; i++) {
    applyHudUpdate(cache, els, buildInput());
    applyFloorSpeechUpdate(cache, speech, true, 300, 220, 'Maya', 'The projector needs a spare adapter.');
  }

  const afterUnchanged = snapshotWriteCounts();
  assert.deepEqual(afterUnchanged, before, 'unchanged ticks must perform 0 innerHTML and 0 DOM property writes');

  // Changing minute updates #time-label and #day-progress-fill without touching unrelated innerHTML
  sim.state.minute = 541;
  applyHudUpdate(cache, els, buildInput());
  assert.equal((els.timeLabel as MockElement).innerHTML, '09:01<small>AM</small>');
  assert.equal((els.timeLabel as MockElement).htmlWrites, 2);
  assert.equal((els.innerThought as MockElement).htmlWrites, 1, 'unchanged innerThought must not rewrite innerHTML');
  assert.equal((els.pauseButton as MockElement).htmlWrites, 1, 'unchanged pauseButton must not rewrite innerHTML');

  // Changing floor speech body updates speech.innerHTML once
  applyFloorSpeechUpdate(cache, speech, true, 300, 220, 'Maya', 'Got the adapter—heading to the meeting room.');
  assert.equal(speech.htmlWrites, 2);
});
