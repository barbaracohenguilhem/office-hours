import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AfterHours } from '../src/after-hours.ts';
import { EVENING_CHAPTERS } from '../src/after-hours-content.ts';
import { sanitizeAfterHours } from '../src/after-hours-state.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { Simulation } from '../src/simulation.ts';

function game(saved?: unknown) {
  const sim = new Simulation(saved),
    life = new OfficeLife(sim),
    politics = new OfficePolitics(sim),
    pressure = new OfficePressure(sim),
    evening = new AfterHours(sim);
  sim.setOfficeSync(() => {
    life.sync();
    politics.sync();
    pressure.sync();
    evening.sync();
  });
  return { sim, life, politics, pressure, evening };
}
type Game = ReturnType<typeof game>;
function home(g: Game) {
  g.sim.endDay();
  g.sim.goHome();
  assert.equal(g.sim.state.phase, 'home');
}
function ready(g: Game, npcId: 'maya' | 'theo' | 'jules' | 'leon' = 'maya') {
  g.sim.state.money = 1000;
  assert.equal(g.evening.act({ type: 'invite', npcId }).ok, true);
  home(g);
  assert.equal(g.evening.act({ type: 'travel', area: 'neighborhood' }).ok, true);
  if (g.sim.state.minute < 1110) assert.equal(g.evening.act({ type: 'wait' }).ok, true);
  return g.evening.getSnapshot().appointment!;
}
function next(g: Game) {
  g.evening.closeEvening();
  g.sim.nextDay();
  if (g.sim.state.phase === 'ending') g.sim.continueEndless();
}

test('an office invitation becomes a kept evening, updates shared trust once, then follows up next morning', () => {
  const g = game(),
    a = ready(g),
    c = a.chapter.choices[0],
    s = g.sim.state;
  const relation = s.relations.maya,
    trust = s.officeLife!.colleagues.maya.trust,
    money = s.money,
    minute = s.minute;
  assert.equal(g.evening.act({ type: 'choice', choiceId: c.id, venue: a.venue }).ok, true);
  assert.equal(s.minute, minute + c.minutes);
  assert.equal(s.money, money - c.cost);
  assert.equal(s.relations.maya, relation + c.relation);
  assert.equal(s.officeLife!.colleagues.maya.trust, trust + c.trust);
  assert.equal(s.afterHours!.kept, 1);
  assert.equal(s.afterHours!.chapters.maya, 1);
  assert.equal(g.evening.act({ type: 'choice', choiceId: c.id, venue: a.venue }).ok, false);
  g.life.sync();
  g.evening.sync();
  assert.equal(s.officeLife!.colleagues.maya.trust, trust + c.trust);
  assert.equal(s.money, money - c.cost);
  const resumed = game(JSON.parse(g.sim.save()));
  assert.equal(resumed.sim.state.afterHours!.kept, 1);
  next(resumed);
  const id = `followup-${a.id}`;
  assert.equal(resumed.sim.state.officeLife!.chats.filter((x) => x.id === id).length, 1);
  resumed.evening.sync();
  resumed.sim.save();
  assert.equal(resumed.sim.state.afterHours!.memories.filter((x) => x.id === id).length, 1);
  assert.equal(resumed.sim.state.afterHours!.followups.length, 0);
});

test('conversation requires home phase, neighborhood, matching venue and the arrival window', () => {
  const g = game();
  g.sim.state.money = 1000;
  assert.equal(g.evening.act({ type: 'invite', npcId: 'maya' }).ok, true);
  const a = g.evening.getSnapshot().appointment!,
    choiceId = a.chapter.choices[0].id;
  assert.equal(g.evening.act({ type: 'choice', choiceId, venue: a.venue }).ok, false);
  home(g);
  assert.equal(g.evening.act({ type: 'choice', choiceId, venue: a.venue }).ok, false);
  g.evening.act({ type: 'travel', area: 'neighborhood' });
  assert.equal(g.evening.act({ type: 'choice', choiceId, venue: a.venue }).ok, false);
  g.evening.act({ type: 'wait' });
  assert.equal(g.evening.act({ type: 'choice', choiceId, venue: 'park' }).ok, false);
  assert.equal(g.sim.state.afterHours!.kept, 0);
  assert.equal(g.sim.state.afterHours!.chapters.maya, 0);
  assert.equal(g.evening.act({ type: 'choice', choiceId, venue: a.venue }).ok, true);
});

test('early cancellation is harmless, later cancellation is lighter than not showing up, and neither repeats', () => {
  const early = game();
  early.evening.act({ type: 'invite', npcId: 'maya' });
  const initial = early.sim.state.officeLife!.colleagues.maya.trust;
  assert.equal(early.evening.act({ type: 'cancel' }).ok, true);
  assert.equal(early.sim.state.officeLife!.colleagues.maya.trust, initial);
  assert.equal(early.sim.state.afterHours!.missed, 0);
  assert.equal(early.evening.act({ type: 'cancel' }).ok, false);
  assert.equal(early.evening.act({ type: 'invite', npcId: 'maya' }).ok, false);
  const late = game();
  ready(late);
  const beforeLate = late.sim.state.officeLife!.colleagues.maya.trust;
  assert.equal(late.evening.act({ type: 'cancel' }).ok, true);
  const cancellation = beforeLate - late.sim.state.officeLife!.colleagues.maya.trust;
  assert.ok(cancellation > 0 && cancellation < 6);
  late.evening.closeEvening();
  assert.equal(late.sim.state.afterHours!.missed, 0);
  const absent = game();
  ready(absent);
  const beforeMiss = absent.sim.state.officeLife!.colleagues.maya.trust;
  absent.evening.closeEvening();
  assert.equal(beforeMiss - absent.sim.state.officeLife!.colleagues.maya.trust, 6);
  assert.equal(absent.sim.state.afterHours!.missed, 1);
  absent.evening.closeEvening();
  absent.evening.sync();
  absent.sim.save();
  assert.equal(absent.sim.state.afterHours!.missed, 1);
});

test('a missed appointment closes on the clock, ordinary sleep, and Friday ending without blocking the story', () => {
  const timed = game();
  ready(timed);
  timed.sim.advanceEvening(1320 - timed.sim.state.minute);
  assert.equal(timed.sim.state.afterHours!.missed, 1);
  assert.equal(timed.evening.getSnapshot().appointment, null);
  const slept = game();
  ready(slept);
  slept.sim.nextDay();
  assert.equal(slept.sim.state.afterHours!.missed, 1);
  assert.equal(slept.sim.state.afterHours!.chapters.maya, 0);
  assert.equal(slept.evening.act({ type: 'invite', npcId: 'maya' }).ok, true);
  const friday = game();
  friday.sim.state.day = 5;
  friday.evening.sync();
  ready(friday, 'theo');
  friday.sim.nextDay();
  assert.equal(friday.sim.state.phase, 'ending');
  assert.equal(friday.sim.state.afterHours!.missed, 1);
  friday.sim.continueEndless();
  assert.equal(friday.sim.state.day, 6);
  assert.equal(friday.sim.state.afterHours!.missed, 1);
});

test('legacy saves retain their economics and progress and never receive an accepted evening promise', () => {
  const old = new Simulation();
  old.state.money = 247;
  old.state.day = 8;
  old.state.xp = 655;
  old.state.relations.maya = 67;
  const save = JSON.parse(old.save());
  delete save.afterHours;
  const g = game(save);
  assert.equal(g.sim.state.money, 247);
  assert.equal(g.sim.state.day, 8);
  assert.equal(g.sim.state.xp, 655);
  assert.equal(g.sim.state.relations.maya, 67);
  assert.equal(g.sim.state.afterHours!.appointments.length, 0);
  assert.equal(g.sim.state.afterHours!.missed, 0);
});

test('damaged evening state is bounded, deduplicated and cannot reopen a completed chapter', () => {
  const s = sanitizeAfterHours(
    {
      version: 1,
      day: Infinity,
      phase: 'broken',
      area: 'moon',
      fulfillment: Infinity,
      reserve: -90,
      chapters: { maya: 999, theo: -1 },
      kept: NaN,
      practice: Infinity,
      appointments: [
        { id: 'x', day: 1, npcId: 'maya', chapterId: 'maya-0', venue: 'cafe', status: 'planned' },
        { id: 'x', day: 1, npcId: 'maya', chapterId: 'maya-0', venue: 'cafe', status: 'planned' },
        { id: 'y', day: 1, npcId: 'intruder', chapterId: 'intruder-0', status: 'planned' },
      ],
      claimed: ['craft-0', 'craft-0', 'unknown'],
      mementos: ['friend-maya', 'unknown'],
      followups: [
        { id: 'f', due: Infinity, body: '<script>bad</script>' },
        { id: 'f', due: 2 },
      ],
    },
    1,
    'home',
  );
  assert.equal(s.chapters.maya, 3);
  assert.equal(s.chapters.theo, 0);
  assert.equal(s.reserve, 0);
  assert.equal(s.area, 'home');
  assert.equal(s.fulfillment, 42);
  assert.equal(s.practice, 0);
  assert.equal(s.appointments.length, 1);
  assert.equal(s.appointments[0].status, 'cancelled');
  assert.deepEqual(s.claimed, ['craft-0']);
  assert.deepEqual(s.mementos, ['friend-maya']);
  assert.equal(s.followups.length, 1);
  assert.ok(!s.followups[0].body.includes('<'));
  const bad = game({ ...JSON.parse(new Simulation().save()), afterHours: s });
  assert.equal(
    bad.sim.state.afterHours!.appointments.filter((a) => a.status === 'planned').length,
    0,
  );
});

test('overtime consumes the actual evening and unaffordable or overlong choices do not mutate rewards', () => {
  const g = game();
  g.sim.state.money = 1000;
  g.evening.act({ type: 'invite', npcId: 'maya' });
  g.sim.state.officeLife!.eveningMinutes = 180;
  home(g);
  assert.equal(g.sim.state.minute, 1260);
  g.evening.act({ type: 'travel', area: 'neighborhood' });
  assert.equal(g.sim.state.minute, 1270);
  const a = g.evening.getSnapshot().appointment!,
    longest = a.chapter.choices.find((c) => c.minutes > 50)!;
  const snapshot = JSON.stringify(g.sim.state);
  assert.equal(g.evening.act({ type: 'choice', choiceId: longest.id, venue: a.venue }).ok, false);
  assert.equal(JSON.stringify(g.sim.state), snapshot);
  const short = a.chapter.choices.find((c) => c.minutes <= 50)!;
  assert.equal(g.evening.act({ type: 'choice', choiceId: short.id, venue: a.venue }).ok, true);
  const broke = game(),
    b = ready(broke);
  broke.sim.state.money = 0;
  const paid = b.chapter.choices.find((c) => c.cost > 0)!;
  const before = JSON.stringify(broke.sim.state);
  assert.equal(broke.evening.act({ type: 'choice', choiceId: paid.id, venue: b.venue }).ok, false);
  assert.equal(JSON.stringify(broke.sim.state), before);
});

test('savings transfers conserve money across reloads and cannot create withdrawable funds', () => {
  const g = game();
  g.sim.state.money = 100;
  const earned = g.sim.state.totalEarned;
  for (let i = 0; i < 3; i++) assert.equal(g.evening.act({ type: 'reserve', amount: 25 }).ok, true);
  assert.equal(g.sim.state.money + g.sim.state.afterHours!.reserve, 100);
  const re = game(JSON.parse(g.sim.save()));
  for (let i = 0; i < 3; i++)
    assert.equal(re.evening.act({ type: 'reserve', amount: -25 }).ok, true);
  assert.equal(re.evening.act({ type: 'reserve', amount: -25 }).ok, false);
  assert.equal(re.sim.state.money, 100);
  assert.equal(re.sim.state.totalEarned, earned);
  re.sim.state.money = 0;
  assert.equal(re.evening.act({ type: 'reserve', amount: 25 }).ok, false);
  re.sim.state.money = 100;
  re.sim.state.afterHours!.reserve = 100000;
  assert.equal(re.evening.act({ type: 'reserve', amount: 50 }).ok, false);
  const full = game(JSON.parse(re.sim.save()));
  assert.equal(full.sim.state.money + full.sim.state.afterHours!.reserve, 100100);
});

test('all three ambition tracks require earned progress and earlier steps, then pay exactly once after save', () => {
  const g = game(),
    d = g.sim.state.afterHours!;
  d.practice = 6;
  d.visits.bookshop = 1;
  d.kept = 6;
  d.chapters = { maya: 3, theo: 1, jules: 1, leon: 1 };
  d.reserve = 300;
  d.restfulEvenings = 2;
  const xp = g.sim.state.xp;
  for (const ambition of ['craft', 'connection', 'independence'] as const) {
    g.evening.act({ type: 'ambition', id: ambition });
    assert.equal(g.evening.act({ type: 'claim', id: `${ambition}-2` }).ok, false);
    for (let i = 0; i < 3; i++) {
      assert.equal(g.evening.act({ type: 'claim', id: `${ambition}-${i}` }).ok, true);
      assert.equal(g.evening.act({ type: 'claim', id: `${ambition}-${i}` }).ok, false);
    }
  }
  assert.equal(g.sim.state.xp, xp + 9 * 15);
  assert.equal(d.claimed.length, 9);
  assert.equal(d.mementos.length, 9);
  const resumed = game(JSON.parse(g.sim.save()));
  const after = resumed.sim.state.xp;
  for (const ambition of ['craft', 'connection', 'independence'] as const) {
    resumed.evening.act({ type: 'ambition', id: ambition });
    for (let i = 0; i < 3; i++)
      assert.equal(resumed.evening.act({ type: 'claim', id: `${ambition}-${i}` }).ok, false);
  }
  assert.equal(resumed.sim.state.xp, after);
  assert.equal(resumed.sim.state.afterHours!.mementos.length, 9);
});

test('hobbies are physical, have real cost and time, restore fatigue once, and reset on the next evening', () => {
  const g = game();
  g.sim.state.money = 1000;
  home(g);
  const beforeHome = g.sim.state.minute;
  assert.equal(g.evening.act({ type: 'activity', id: 'practice', venue: 'bookshop' }).ok, false);
  assert.equal(g.sim.state.minute, beforeHome);
  g.evening.act({ type: 'travel', area: 'neighborhood' });
  assert.equal(g.evening.act({ type: 'activity', id: 'practice', venue: 'park' }).ok, false);
  g.sim.state.pressure!.fatigue = 50;
  const money = g.sim.state.money,
    minute = g.sim.state.minute;
  assert.equal(g.evening.act({ type: 'activity', id: 'practice', venue: 'bookshop' }).ok, true);
  assert.equal(g.sim.state.money, money - 6);
  assert.equal(g.sim.state.minute, minute + 60);
  assert.equal(g.sim.state.pressure!.fatigue, 47);
  assert.equal(g.sim.state.afterHours!.practice, 1);
  assert.equal(g.evening.act({ type: 'activity', id: 'practice', venue: 'bookshop' }).ok, false);
  const resumed = game(JSON.parse(g.sim.save()));
  assert.equal(
    resumed.evening.act({ type: 'activity', id: 'practice', venue: 'bookshop' }).ok,
    false,
  );
  assert.equal(resumed.sim.state.afterHours!.practice, 1);
  next(resumed);
  home(resumed);
  resumed.evening.act({ type: 'travel', area: 'neighborhood' });
  assert.equal(
    resumed.evening.act({ type: 'activity', id: 'practice', venue: 'bookshop' }).ok,
    true,
  );
  assert.equal(resumed.sim.state.afterHours!.practice, 2);
});

test('restful evenings count once when two distinct home activities are completed', () => {
  const g = game();
  g.sim.state.money = 1000;
  home(g);
  assert.equal(g.sim.act('read').ok, true);
  g.evening.sync();
  assert.equal(g.sim.state.afterHours!.restfulEvenings, 0);
  assert.equal(g.sim.act('cook').ok, true);
  g.evening.sync();
  assert.equal(g.sim.state.afterHours!.restfulEvenings, 1);
  assert.equal(g.sim.act('exercise').ok, true);
  g.evening.sync();
  g.sim.save();
  assert.equal(g.sim.state.afterHours!.restfulEvenings, 1);
  const resumed = game(JSON.parse(g.sim.save()));
  resumed.evening.sync();
  assert.equal(resumed.sim.state.afterHours!.restfulEvenings, 1);
});

test('all 36 authored branches are reachable, priced correctly and advance their own chapter exactly once', () => {
  let reached = 0;
  for (const chapter of EVENING_CHAPTERS)
    for (const choice of chapter.choices) {
      const g = game();
      g.sim.state.afterHours!.chapters[chapter.npcId] = chapter.chapter;
      const appointment = ready(g, chapter.npcId);
      assert.equal(appointment.chapter.id, chapter.id);
      const before = g.sim.state.money,
        minute = g.sim.state.minute;
      const result = g.evening.act({ type: 'choice', choiceId: choice.id, venue: chapter.venue });
      assert.equal(result.ok, true, `${chapter.id}: ${choice.id}`);
      assert.equal(g.sim.state.money, before - choice.cost);
      assert.equal(g.sim.state.minute, minute + choice.minutes);
      assert.equal(g.sim.state.afterHours!.chapters[chapter.npcId], chapter.chapter + 1);
      assert.equal(
        g.evening.act({ type: 'choice', choiceId: choice.id, venue: chapter.venue }).ok,
        false,
      );
      if (chapter.chapter === 2)
        assert.ok(g.sim.state.afterHours!.mementos.includes(`friend-${chapter.npcId}`));
      reached++;
    }
  assert.equal(reached, 36);
});
