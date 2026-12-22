import assert from 'node:assert/strict';
import test from 'node:test';
import { StudioEngine } from '../src/studio-engine.ts';
import {
  actStudioStory,
  getActiveStudioMoment,
  getStudioStoryViews,
  restoreStudioStories,
  studioStoryActivity,
  studioStoryBusy,
  studioStoryCandidateReason,
  tickStudioStories,
} from '../src/studio-stories.ts';
import type { StudioStory } from '../src/studio-stories-contract.ts';

const emit = () => {};
function setup() {
  const e = new StudioEngine();
  e.state.cash = 10000;
  assert.ok(e.act({ type: 'hire', id: 'maya' }).ok);
  e.act({ type: 'assign', workerId: 'maya', projectId: 'starter-project' });
  return e;
}
function arc(e: StudioEngine, kind: StudioStory['kind']) {
  return e.state.stories!.arcs.find((a) => a.kind === kind)!;
}
function day(e: StudioEngine) {
  e.tick(480);
  if (e.state.phase === 'review') e.act({ type: 'next-day' });
  e.tick(16);
}
function decision(e: StudioEngine, kind: StudioStory['kind']) {
  for (let n = 0; n < 8; n++) {
    const a = arc(e, kind);
    if (a?.status === 'decision') return a;
    day(e);
  }
  assert.fail(`No ${kind} decision`);
}
function answer(e: StudioEngine, a: StudioStory, id: string) {
  const r = e.act({ type: 'story-choice', storyId: a.id, choiceId: id });
  assert.equal(r.ok, true, r.message);
}
function fixture(
  e: StudioEngine,
  kind: StudioStory['kind'],
  extra: Partial<StudioStory> = {},
): StudioStory {
  const a: StudioStory = {
    id: `story-${kind}-${e.state.serial++}`,
    kind,
    step: 0,
    status: 'decision',
    workerId: 'maya',
    partnerId: null,
    projectId: 'starter-project',
    client: 'Common Ground Café',
    rival: 'Form Bureau',
    startedDay: e.state.day,
    nextAt: 0,
    dueAt: e.state.day * 480 + 480,
    path: [],
    memories: [],
    baseline: 20,
    skill: 'design',
    ...extra,
  };
  e.state.stories!.arcs.push(a);
  return a;
}

test('credit needs actual work, reserves the real speakers for fifteen minutes, then releases them independently of the choice', () => {
  const e = setup();
  e.tick(60);
  assert.equal(arc(e, 'credit'), undefined);
  for (let n = 0; n < 20 && !arc(e, 'credit'); n++) e.tick(5);
  const a = arc(e, 'credit');
  assert.ok(a);
  assert.ok(a.baseline >= 15);
  assert.deepEqual(getActiveStudioMoment(e.state)!.workerIds, ['maya', 'founder']);
  assert.ok(studioStoryBusy(e.state, 'maya'));
  assert.ok(!e.act({ type: 'assign', workerId: 'maya', projectId: null }).ok);
  const progress = e.state.projects[0].workDone;
  e.tick(14);
  assert.equal(e.state.projects[0].workDone, progress);
  e.tick(2);
  assert.equal(studioStoryBusy(e.state, 'maya'), false);
  assert.equal(a.status, 'decision');
  assert.ok(e.state.projects[0].workDone > progress);
});
test('three credit chapters remember public authorship and do not repeat rewards across reload', () => {
  let e = setup();
  e.tick(90);
  const a = arc(e, 'credit'),
    w = e.state.workers.find((w) => w.id === 'maya')!,
    before = w.morale;
  answer(e, a, 'name-author');
  assert.equal(w.morale, before + 7);
  assert.equal(e.act({ type: 'story-choice', storyId: a.id, choiceId: 'name-author' }).ok, false);
  e = new StudioEngine(e.save());
  const next = decision(e, 'credit');
  assert.equal(next.step, 1);
  answer(e, next, 'correct-record');
  day(e);
  assert.equal(arc(e, 'credit').status, 'resolved');
  assert.equal(e.state.stories!.culture.voice, 3);
  assert.match(
    getStudioStoryViews(e.state).find((v) => v.kind === 'credit')!.lines[0].text,
    /point to/,
  );
});
test('public authorship creates a named rival offer whose permanent salary changes real payroll once', () => {
  let e = setup();
  e.tick(90);
  answer(e, arc(e, 'credit'), 'name-author');
  answer(e, decisionAfterDay(e, 'credit'), 'correct-record');
  day(e);
  const a = decision(e, 'offer');
  assert.equal(a.rival, 'Form Bureau');
  assert.ok(a.path.includes('visible-author'));
  const cash = e.state.cash;
  answer(e, a, 'counteroffer');
  assert.equal(e.state.cash, cash - 180);
  assert.equal(e.state.workers.find((w) => w.id === 'maya')!.salary, 124);
  assert.equal(e.getSnapshot().dailyBurn, 209);
  assert.equal(e.act({ type: 'story-choice', storyId: a.id, choiceId: 'counteroffer' }).ok, false);
  e = new StudioEngine(e.save());
  answer(e, decisionAfterDay(e, 'offer'), 'confirm-stay');
  day(e);
  assert.equal(arc(e, 'offer').status, 'resolved');
  assert.equal(e.state.workers.find((w) => w.id === 'maya')!.salary, 124);
});
function decisionAfterDay(e: StudioEngine, kind: StudioStory['kind']) {
  day(e);
  return decision(e, kind);
}
test('cheap coauthorship requires this person’s credit and enough culture, not another worker’s reputation', () => {
  const e = setup(),
    a = fixture(e, 'offer', { path: ['uncredited-specialist'] });
  e.state.stories!.culture = { care: 5, voice: 8, craft: 0 };
  assert.equal(e.act({ type: 'story-choice', storyId: a.id, choiceId: 'coauthor' }).ok, false);
  a.path = ['visible-author'];
  assert.ok(e.act({ type: 'story-choice', storyId: a.id, choiceId: 'coauthor' }).ok);
  assert.equal(e.state.workers.find((w) => w.id === 'maya')!.salary, 113);
});
test('a planned departure preserves work and alumni, and prevents instant rehire for four days', () => {
  let e = setup(),
    a = fixture(e, 'offer');
  e.tick(10);
  const progress = e.state.projects[0].workDone;
  answer(e, a, 'leave');
  assert.ok(e.state.workers.some((w) => w.id === 'maya'));
  day(e);
  assert.equal(
    e.state.workers.some((w) => w.id === 'maya'),
    false,
  );
  assert.ok(e.state.projects[0].workDone >= progress);
  assert.ok(e.state.life.alumni.some((w) => w.id === 'maya'));
  assert.match(studioStoryCandidateReason(e.state, 'maya')!, /4 more/);
  assert.equal(e.act({ type: 'hire', id: 'maya' }).ok, false);
  e = new StudioEngine(e.save());
  assert.equal(e.act({ type: 'hire', id: 'maya' }).ok, false);
  for (let i = 0; i < 4; i++) day(e);
  assert.equal(studioStoryCandidateReason(e.state, 'maya'), null);
  assert.ok(e.act({ type: 'hire', id: 'maya' }).ok);
});
test('client evidence reserves actual time, survives reload, then reopens the same decision immediately', () => {
  let e = setup();
  const a = fixture(e, 'client', { step: 1, path: ['publish-claim'] });
  const w = e.state.workers.find((w) => w.id === 'maya')!,
    cash = e.state.cash;
  answer(e, a, 'follow-through');
  assert.equal(e.state.cash, cash - 80);
  assert.ok(studioStoryBusy(e.state, 'maya'));
  assert.match(studioStoryActivity(e.state, 'maya')!.title, /evidence/);
  const work = e.state.projects[0].contributions?.maya ?? 0;
  e.tick(59);
  assert.equal(e.state.projects[0].contributions?.maya ?? 0, work);
  assert.equal(a.status, 'waiting');
  e = new StudioEngine(e.save());
  e.tick(1);
  const restored = arc(e, 'client');
  assert.ok(restored.path.includes('audit-complete'));
  assert.equal(restored.status, 'decision');
  assert.equal(studioStoryBusy(e.state, 'maya'), false);
  assert.equal(
    e.act({ type: 'story-choice', storyId: a.id, choiceId: 'follow-through' }).ok,
    false,
  );
  const reputation = e.state.reputation;
  answer(e, restored, 'show-proof');
  assert.equal(e.state.reputation, reputation);
  day(e);
  assert.equal(arc(e, 'client').status, 'resolved');
  assert.equal(e.state.reputation, reputation + 2);
});
test('client outcome cannot be claimed from low-quality work without proof, while honest limits never become a fabricated defect', () => {
  const e = setup(),
    a = fixture(e, 'client', { step: 1, path: ['publish-claim'] });
  const client = e.state.life.clients[0],
    before = client.trust;
  assert.equal(e.act({ type: 'story-choice', storyId: a.id, choiceId: 'show-proof' }).ok, false);
  answer(e, a, 'set-limits');
  day(e);
  assert.equal(client.trust, before + 3);
  assert.equal(e.state.revenue, 0);
});
test('a new delivery queues aftercare, but loading legacy completed projects never creates old liabilities', () => {
  const e = setup();
  e.tick(240);
  assert.ok(e.act({ type: 'deliver', projectId: 'starter-project' }).ok);
  assert.ok(arc(e, 'client'));
  const raw = JSON.parse(e.save());
  delete raw.stories;
  const load = new StudioEngine(raw);
  assert.equal(load.state.stories!.arcs.length, 0);
  load.tick(1);
  assert.equal(arc(load, 'client'), undefined);
  assert.ok(arc(load, 'credit'));
});
test('protected mentoring holds both workers, charges once and grants learning only at minute ninety', () => {
  let e = setup();
  const a = fixture(e, 'mentorship', { partnerId: 'founder' }),
    skill = e.state.workers[0].skills.design,
    cash = e.state.cash;
  answer(e, a, 'protect-time');
  assert.equal(e.state.cash, cash - 60);
  assert.equal(e.act({ type: 'story-choice', storyId: a.id, choiceId: 'protect-time' }).ok, false);
  const work = e.state.projects[0].workDone;
  e.tick(89);
  assert.equal(e.state.projects[0].workDone, work);
  assert.equal(e.state.workers[0].skills.design, skill);
  e = new StudioEngine(e.save());
  e.tick(1);
  assert.equal(e.state.workers[0].skills.design, skill + 0.5);
  assert.equal(studioStoryBusy(e.state, 'founder'), false);
  assert.ok(arc(e, 'mentorship').path.includes('lesson-complete'));
  const again = new StudioEngine(e.save());
  again.tick(1);
  assert.equal(again.state.workers[0].skills.design, skill + 0.5);
});
test('mentoring requires new applied work, not an old contribution or assignment click', () => {
  const e = setup();
  e.tick(20);
  e.state.stories!.arcs = [];
  e.state.stories!.moments = [];
  const a = fixture(e, 'mentorship', { partnerId: 'founder' });
  answer(e, a, 'protect-time');
  e.tick(90);
  assert.equal(a.step, 1);
  assert.equal(
    e.act({ type: 'assign', workerId: 'founder', projectId: 'starter-project' }).ok,
    true,
  );
  assert.equal(a.step, 1);
  e.tick(100);
  assert.equal(a.step, 2);
  assert.equal(a.status, 'waiting');
  day(e);
  assert.equal(a.status, 'resolved');
  assert.match(a.memories.at(-1)!.title, /survived/);
});
test('story sessions reject overlap, insufficient funds and crossing closing without changing state', () => {
  const e = setup(),
    client = fixture(e, 'client', { step: 1, path: ['publish-claim'] }),
    mentor = fixture(e, 'mentorship', { partnerId: 'founder' });
  answer(e, client, 'follow-through');
  const cash = e.state.cash;
  assert.equal(
    e.act({ type: 'story-choice', storyId: mentor.id, choiceId: 'protect-time' }).ok,
    false,
  );
  assert.equal(e.state.cash, cash);
  e.tick(60);
  e.state.minute = 400;
  assert.equal(
    e.act({ type: 'story-choice', storyId: mentor.id, choiceId: 'protect-time' }).ok,
    false,
  );
  e.state.minute = 100;
  e.state.cash = 59;
  assert.equal(
    e.act({ type: 'story-choice', storyId: mentor.id, choiceId: 'protect-time' }).ok,
    false,
  );
});
test('an unanswered decision expires once and never reserves staff until its deadline', () => {
  const e = setup();
  e.tick(90);
  const a = arc(e, 'credit');
  e.tick(20);
  assert.equal(studioStoryBusy(e.state, 'maya'), false);
  a.dueAt = (e.state.day - 1) * 480 + e.state.minute + 1;
  const w = e.state.workers.find((w) => w.id === 'maya')!,
    morale = w.morale;
  e.tick(1);
  assert.equal(a.status, 'resolved');
  assert.equal(w.morale, morale - 3);
  const load = new StudioEngine(e.save());
  load.tick(1);
  assert.equal(load.state.workers.find((w) => w.id === 'maya')!.morale, morale - 3);
});
test('one chapter per day and two concurrent decisions suppress the generic opening-day incident', () => {
  const e = setup();
  e.state.day = 2;
  e.state.minute = 0;
  e.tick(90);
  assert.ok(arc(e, 'credit'));
  e.tick(100);
  assert.equal(e.state.incident, null);
  assert.equal(e.state.stories!.arcs.filter((a) => a.status === 'decision').length, 1);
  assert.equal(e.state.stories!.lastStartedDay, 2);
});
test('restore bounds IDs, culture, memories and reservations without granting any reward', () => {
  const e = setup(),
    cash = e.state.cash,
    raw = {
      version: 1,
      culture: { care: Infinity, voice: 999, craft: -999 },
      lastStartedDay: 999,
      arcs: [
        { id: '__proto__', kind: 'offer', workerId: 'maya' },
        ...Array.from({ length: 60 }, (_, i) => ({
          id: `story-credit-${100 + i}`,
          kind: 'credit',
          workerId: 'maya',
          status: 'decision',
          step: 99,
          startedDay: 1,
          dueAt: 999999,
          memories: [{ text: 'x'.repeat(5000) }],
        })),
      ],
      moments: [{ storyId: 'story-credit-100', workerIds: ['maya'], starts: 0, ends: 999 }],
    };
  const d = restoreStudioStories(raw, e.state);
  assert.equal(d.arcs.length, 1);
  assert.equal(d.arcs.filter((a) => a.status === 'decision').length, 1);
  assert.deepEqual(d.culture, { care: 0, voice: 8, craft: -8 });
  assert.equal(d.moments.length, 0);
  assert.equal(e.state.cash, cash);
  assert.ok(d.arcs.every((a) => a.step <= 2 && a.memories[0].text.length <= 700));
});
test('mentorship waits until day 3, avoids duplicate pairs, and story ticks short-circuit at the 48-arc cap', () => {
  const e = setup();
  // Prevent credit arc from firing for Maya so mentorship check is exercised directly.
  fixture(e, 'credit', { status: 'resolved', step: 2, startedDay: 1 });
  e.state.projects[0].contributions = { maya: 25, founder: 10 };
  e.state.careers.find((c) => c.workerId === 'founder')!.work.design = 10;
  e.state.day = 2;
  e.state.minute = 60;
  e.state.stories!.lastStartedDay = 0;
  tickStudioStories(e.state, emit);
  assert.equal(arc(e, 'mentorship'), undefined);
  e.state.day = 3;
  e.state.minute = 60;
  e.state.stories!.lastStartedDay = 0;
  tickStudioStories(e.state, emit);
  const m = arc(e, 'mentorship');
  assert.ok(m);
  assert.equal(m.workerId, 'maya');
  assert.equal(m.partnerId, 'founder');
  assert.equal(m.skill, 'design');
  assert.equal(m.status, 'decision');
  // Fill up to 48 arcs and ensure tickStudioStories short-circuits without adding more.
  while (e.state.stories!.arcs.length < 48)
    fixture(e, 'client', {
      status: 'resolved',
      step: 2,
      client: `Client-${e.state.stories!.arcs.length}`,
    });
  e.state.day = 4;
  e.state.minute = 60;
  e.state.stories!.lastStartedDay = 0;
  tickStudioStories(e.state, emit);
  assert.equal(e.state.stories!.arcs.length, 48);
});
