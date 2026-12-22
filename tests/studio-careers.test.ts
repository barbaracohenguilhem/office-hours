import assert from 'node:assert/strict';
import test from 'node:test';
import {
  actStaffRequest,
  openCareerRequests,
  recordCareerRest,
  recordCareerTraining,
  recordCareerWork,
  restoreCareers,
  settleCareerRequests,
  syncCareers,
} from '../src/studio-careers.ts';
import type { StudioData, StudioSkill, StudioWorker } from '../src/studio-contract.ts';

const events: { title: string; text: string; kind: string }[] = [];
const emit = (title: string, text: string, kind: string) => events.push({ title, text, kind });
function person(id: string): StudioWorker {
  return {
    id,
    name: id,
    role: 'Specialist',
    color: '#aaa',
    trait: '',
    skills: { design: 8, analysis: 8, engineering: 8, people: 8 },
    salary: 100,
    hireFee: 100,
    morale: 50,
    fatigue: 20,
    projectId: null,
    deskId: 'desk',
    onBreak: false,
    founder: id === 'founder',
    warningDays: 0,
  };
}
function state(ids = ['founder', 'maya']): StudioData {
  events.length = 0;
  const s = {
    careers: [],
    workers: ids.map(person),
    life: { alumni: [], sessions: [] },
    day: 1,
    minute: 0,
    phase: 'playing',
    cash: 1000,
  } as unknown as StudioData;
  syncCareers(s);
  return s;
}
const career = (s: StudioData, id: string) => s.careers.find((c) => c.workerId === id)!;
const worker = (s: StudioData, id: string) => s.workers.find((w) => w.id === id)!;
const open = (s: StudioData) => {
  s.day++;
  openCareerRequests(s, emit);
};
const copy = (s: StudioData) => {
  const r = JSON.parse(JSON.stringify(s));
  r.careers = restoreCareers(r, r.careers);
  return r as StudioData;
};

test('migration starts actual-activity counters at zero and hires get the current day', () => {
  const s = state();
  s.day = 30;
  s.careers = restoreCareers(s, undefined);
  assert.equal(career(s, 'maya').joinedDay, 30);
  assert.equal(career(s, 'maya').completedDay, 0);
  assert.deepEqual(career(s, 'maya').work, { design: 0, analysis: 0, engineering: 0, people: 0 });
  assert.equal(career(s, 'maya').training, 0);
  assert.equal(career(s, 'maya').rest, 0);
  openCareerRequests(s, emit);
  assert.equal(career(s, 'maya').request, null);
  open(s);
  assert.equal(career(s, 'maya').request?.dueDay, 33);
  assert.equal(career(s, 'founder').request, null);
  s.workers.push(person('theo'));
  syncCareers(s);
  assert.equal(career(s, 'theo').joinedDay, 31);
});

test('all eight people have authored ambitions, personal specialties and suitable requests', () => {
  const ids = ['maya', 'theo', 'jules', 'leon', 'imani', 'noah', 'sora', 'eli'],
    s = state(['founder', ...ids]);
  open(s);
  assert.equal(new Set(s.careers.map((c) => c.ambition)).size, 9);
  for (const id of ids) {
    const c = career(s, id);
    assert.equal(c.target, 120);
    assert.ok(c.description.length > 40);
    assert.ok(c.request?.body);
    assert.equal(c.request?.skill, c.skill);
  }
  assert.deepEqual(
    ids.map((id) => career(s, id).request?.kind),
    ['training', 'ownership', 'rest', 'ownership', 'training', 'training', 'rest', 'ownership'],
  );
});

test('ambitions require specialty work and pay their skill and morale reward only once across reload', () => {
  const s = state(),
    maya = worker(s, 'maya');
  recordCareerWork(s, maya, 'analysis', 200, emit);
  assert.equal(career(s, 'maya').completedDay, 0);
  for (const amount of [-1, 0, NaN, Infinity]) recordCareerWork(s, maya, 'design', amount, emit);
  recordCareerWork(s, maya, 'design', 119, emit);
  assert.equal(maya.morale, 50);
  recordCareerWork(s, maya, 'design', 1, emit);
  assert.equal(maya.morale, 58);
  assert.equal(maya.skills.design, 8.25);
  assert.equal(career(s, 'maya').completedDay, 1);
  const loaded = copy(s),
    lm = worker(loaded, 'maya');
  recordCareerWork(loaded, lm, 'design', 120, emit);
  assert.equal(lm.skills.design, 8.25);
  assert.equal(lm.morale, 58);
  assert.equal(events.filter((x) => x.title.includes('recognizable')).length, 1);
});

test('next-day requests are idempotent and use a seven-day cooldown', () => {
  const s = state();
  open(s);
  const first = career(s, 'maya').request;
  openCareerRequests(s, emit);
  assert.strictEqual(career(s, 'maya').request, first);
  assert.equal(actStaffRequest(s, 'maya', 'decline', emit).ok, true);
  s.day = 8;
  openCareerRequests(s, emit);
  assert.equal(career(s, 'maya').request?.status, 'declined');
  s.day = 9;
  openCareerRequests(s, emit);
  assert.equal(career(s, 'maya').request?.status, 'open');
  assert.equal(career(s, 'maya').request?.dueDay, 11);
  const loaded = copy(s);
  openCareerRequests(loaded, emit);
  assert.equal(loaded.careers.length, 2);
  assert.equal(career(loaded, 'maya').request?.openedDay, 9);
});

test('ownership promises credit only new specialty work after the pledge and reward once', () => {
  const s = state(['founder', 'theo']),
    theo = worker(s, 'theo');
  recordCareerWork(s, theo, 'analysis', 20, emit);
  open(s);
  recordCareerWork(s, theo, 'analysis', 10, emit);
  assert.equal(actStaffRequest(s, 'theo', 'promise', emit).ok, true);
  const c = career(s, 'theo');
  assert.equal(c.request?.baseline, 30);
  assert.equal(c.request?.target, 60);
  assert.equal(theo.morale, 52);
  assert.equal(actStaffRequest(s, 'theo', 'raise', emit).ok, false);
  recordCareerWork(s, theo, 'design', 100, emit);
  recordCareerWork(s, theo, 'analysis', 29, emit);
  assert.equal(c.request?.status, 'promised');
  const loaded = copy(s),
    lt = worker(loaded, 'theo');
  recordCareerWork(loaded, lt, 'analysis', 1, emit);
  assert.equal(career(loaded, 'theo').request?.status, 'kept');
  assert.equal(lt.morale, 62);
  recordCareerWork(loaded, lt, 'analysis', 1, emit);
  loaded.day = 4;
  settleCareerRequests(loaded, emit);
  assert.equal(lt.morale, 62);
});

test('training promises require a completed specialty session and never reuse earlier learning', () => {
  const s = state(),
    maya = worker(s, 'maya');
  recordCareerTraining(s, maya, 'design', emit);
  open(s);
  actStaffRequest(s, 'maya', 'promise', emit);
  assert.equal(career(s, 'maya').request?.baseline, 1);
  assert.equal(career(s, 'maya').request?.target, 2);
  recordCareerTraining(s, maya, 'analysis', emit);
  assert.equal(career(s, 'maya').training, 1);
  assert.equal(career(s, 'maya').request?.status, 'promised');
  recordCareerTraining(s, maya, 'design', emit);
  assert.equal(career(s, 'maya').request?.status, 'kept');
  assert.equal(maya.morale, 62);
  const loaded = copy(s);
  settleCareerRequests(loaded, emit);
  assert.equal(worker(loaded, 'maya').morale, 62);
  assert.equal(career(loaded, 'maya').training, 2);
});

test('rest promises require 90 actual break minutes, including partial progress through a reload', () => {
  const s = state(['founder', 'jules']),
    jules = worker(s, 'jules');
  open(s);
  actStaffRequest(s, 'jules', 'promise', emit);
  recordCareerRest(s, jules, 200, emit);
  assert.equal(career(s, 'jules').rest, 0);
  jules.onBreak = true;
  recordCareerRest(s, jules, 40, emit);
  const loaded = copy(s),
    lj = worker(loaded, 'jules');
  recordCareerRest(loaded, lj, 49, emit);
  assert.equal(career(loaded, 'jules').request?.status, 'promised');
  recordCareerRest(loaded, lj, 1, emit);
  assert.equal(career(loaded, 'jules').request?.status, 'kept');
  assert.equal(lj.morale, 62);
});

test('promises can be completed at their deadline, but not after it', () => {
  const s = state(['theo']);
  open(s);
  actStaffRequest(s, 'theo', 'promise', emit);
  s.day = 4;
  recordCareerWork(s, worker(s, 'theo'), 'analysis', 30, emit);
  settleCareerRequests(s, emit);
  assert.equal(career(s, 'theo').request?.status, 'kept');
  const late = state(['theo']);
  open(late);
  actStaffRequest(late, 'theo', 'promise', emit);
  late.day = 5;
  recordCareerWork(late, worker(late, 'theo'), 'analysis', 30, emit);
  assert.equal(career(late, 'theo').request?.status, 'promised');
  settleCareerRequests(late, emit);
  assert.equal(career(late, 'theo').request?.status, 'broken');
  assert.equal(worker(late, 'theo').morale, 38);
});

test('ignoring and breaking a request carry distinct one-time morale penalties', () => {
  const s = state(['maya', 'theo']);
  open(s);
  actStaffRequest(s, 'theo', 'promise', emit);
  s.day = 3;
  settleCareerRequests(s, emit);
  assert.equal(worker(s, 'maya').morale, 50);
  assert.equal(worker(s, 'theo').morale, 52);
  s.day = 4;
  settleCareerRequests(s, emit);
  assert.equal(worker(s, 'maya').morale, 42);
  assert.equal(worker(s, 'theo').morale, 38);
  const loaded = copy(s);
  settleCareerRequests(loaded, emit);
  assert.equal(worker(loaded, 'maya').morale, 42);
  assert.equal(worker(loaded, 'theo').morale, 38);
  assert.equal(worker(loaded, 'theo').warningDays, 0);
  assert.equal(loaded.workers.length, 2);
});

test('raises are permanent recurring costs and cannot be charged twice', () => {
  const s = state(),
    maya = worker(s, 'maya');
  maya.salary = 105;
  open(s);
  assert.equal(actStaffRequest(s, 'maya', 'raise', emit).ok, true);
  assert.equal(maya.salary, 121);
  assert.equal(maya.morale, 60);
  assert.equal(s.cash, 1000);
  assert.equal(actStaffRequest(s, 'maya', 'raise', emit).ok, false);
  assert.equal(maya.salary, 121);
  const loaded = copy(s);
  assert.equal(worker(loaded, 'maya').salary, 121);
  assert.equal(career(loaded, 'maya').request?.status, 'raised');
  loaded.day = 4;
  settleCareerRequests(loaded, emit);
  assert.equal(worker(loaded, 'maya').morale, 60);
});

test('career history survives departure and rehire without resetting ambition or promise baselines', () => {
  const s = state(),
    maya = worker(s, 'maya');
  recordCareerWork(s, maya, 'design', 25, emit);
  open(s);
  actStaffRequest(s, 'maya', 'promise', emit);
  s.workers = s.workers.filter((w) => w.id !== 'maya');
  s.life.alumni.push(maya);
  s.day = 3;
  const loaded = copy(s);
  assert.equal(career(loaded, 'maya').joinedDay, 1);
  assert.equal(career(loaded, 'maya').work.design, 25);
  loaded.workers.push(loaded.life.alumni.pop()!);
  syncCareers(loaded);
  assert.equal(loaded.careers.filter((c) => c.workerId === 'maya').length, 1);
  assert.equal(career(loaded, 'maya').request?.status, 'promised');
  recordCareerTraining(loaded, worker(loaded, 'maya'), 'design', emit);
  assert.equal(career(loaded, 'maya').request?.status, 'kept');
});

test('rehire reconciles a request that expired during absence once, preserving current-day promises', () => {
  const s = state(['maya', 'theo']),
    maya = worker(s, 'maya');
  open(s);
  actStaffRequest(s, 'maya', 'promise', emit);
  s.workers = s.workers.filter((w) => w.id !== 'maya');
  s.life.alumni.push(maya);
  s.day = 5;
  const loaded = copy(s),
    returned = loaded.life.alumni.pop()!;
  loaded.workers.push(returned);
  syncCareers(loaded, emit);
  assert.equal(career(loaded, 'maya').request?.status, 'broken');
  assert.equal(returned.morale, 38);
  assert.equal(career(loaded, 'theo').request?.status, 'broken');
  assert.equal(worker(loaded, 'theo').morale, 42);
  syncCareers(loaded, emit);
  settleCareerRequests(loaded, emit);
  assert.equal(returned.morale, 38);
  assert.equal(worker(loaded, 'theo').morale, 42);
  loaded.day = 9;
  openCareerRequests(loaded, emit);
  assert.equal(career(loaded, 'maya').request?.status, 'open');
  assert.equal(actStaffRequest(loaded, 'maya', 'promise', emit).ok, true);
  loaded.day = 11;
  syncCareers(loaded, emit);
  assert.equal(career(loaded, 'maya').request?.status, 'promised');
  recordCareerTraining(loaded, returned, 'design', emit);
  assert.equal(career(loaded, 'maya').request?.status, 'kept');
});

test('malformed restores reject unknown/prototype IDs and rebuild authored limits and deadlines', () => {
  const s = state();
  s.day = 5;
  s.careers = restoreCareers(s, [
    { workerId: '__proto__' },
    { workerId: 'unknown' },
    {
      workerId: 'maya',
      joinedDay: -20,
      target: -1,
      skill: 'hacking',
      work: { design: Infinity, analysis: -20, engineering: 1e50 },
      rest: NaN,
      training: -5,
      completedDay: Infinity,
      lastRequestDay: -5,
      request: {
        kind: 'training',
        status: 'promised',
        openedDay: 3,
        dueDay: 5000,
        baseline: -90,
        target: -90,
        title: 'forged',
      },
    },
    { workerId: 'maya' },
  ]);
  assert.equal(s.careers.length, 2);
  const c = career(s, 'maya');
  assert.equal(c.joinedDay, 1);
  assert.equal(c.target, 120);
  assert.equal(c.skill, 'design');
  assert.equal(c.work.design, 0);
  assert.equal(c.work.analysis, 0);
  assert.equal(c.work.engineering, 1e9);
  assert.equal(c.rest, 0);
  assert.equal(c.training, 0);
  assert.equal(c.request?.dueDay, 5);
  assert.equal(c.request?.target, 1);
  assert.equal(c.request?.title, 'Room to refine the craft');
  assert.equal(c.lastRequestDay, 3);
  assert.equal(c.request?.skill, 'design');
});

test('maxed training personalities receive feasible ownership requests', () => {
  const s = state(),
    maya = worker(s, 'maya');
  maya.skills.design = 10;
  open(s);
  const request = career(s, 'maya').request!;
  assert.equal(request.kind, 'ownership');
  assert.equal(request.target, 30);
  assert.match(request.title, /expertise/);
  const loaded = copy(s);
  assert.equal(career(loaded, 'maya').request?.kind, 'ownership');
  assert.equal(actStaffRequest(loaded, 'maya', 'promise', emit).ok, true);
  recordCareerWork(loaded, worker(loaded, 'maya'), 'design', 30, emit);
  assert.equal(career(loaded, 'maya').request?.status, 'kept');
});

test('phase, missing-worker and salary-cap gates leave state unchanged', () => {
  const s = state();
  open(s);
  s.phase = 'review';
  const before = JSON.stringify(s);
  assert.equal(actStaffRequest(s, 'maya', 'promise', emit).ok, false);
  assert.equal(JSON.stringify(s), before);
  s.phase = 'playing';
  assert.equal(actStaffRequest(s, 'founder', 'raise', emit).ok, false);
  assert.equal(actStaffRequest(s, 'ghost', 'raise', emit).ok, false);
  worker(s, 'maya').salary = 100000;
  assert.equal(actStaffRequest(s, 'maya', 'raise', emit).ok, false);
  assert.equal(career(s, 'maya').request?.status, 'open');
  assert.equal(actStaffRequest(s, 'maya', 'decline', emit).ok, true);
  assert.equal(worker(s, 'maya').morale, 45);
  assert.equal(actStaffRequest(s, 'maya', 'decline', emit).ok, false);
});

test('restored completed counters cannot produce a duplicate ambition reward', () => {
  const s = state();
  s.careers = restoreCareers(s, [{ workerId: 'maya', work: { design: 120 }, completedDay: 0 }]);
  recordCareerWork(s, worker(s, 'maya'), 'design', 1, emit);
  assert.equal(career(s, 'maya').completedDay, 1);
  assert.equal(worker(s, 'maya').morale, 50);
  assert.equal(worker(s, 'maya').skills.design, 8);
});

test('finite counter limits cannot turn malformed records into free fulfilled promises', () => {
  const s = state(['theo']);
  career(s, 'theo').work.analysis = 1e9;
  open(s);
  assert.equal(actStaffRequest(s, 'theo', 'promise', emit).ok, false);
  assert.equal(worker(s, 'theo').morale, 50);
  const c = career(s, 'theo');
  c.request!.status = 'promised';
  const loaded = copy(s);
  recordCareerWork(loaded, worker(loaded, 'theo'), 'analysis', 1, emit);
  assert.equal(career(loaded, 'theo').request?.status, 'promised');
  assert.equal(worker(loaded, 'theo').morale, 50);
});
