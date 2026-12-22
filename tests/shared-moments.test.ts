import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AfterHours } from '../src/after-hours.ts';
import { homeSceneFor } from '../src/home-scenes.ts';
import { OfficeLife } from '../src/office-life.ts';
import { PersonalLife } from '../src/personal-life.ts';
import { afterword, CAST, restoreMoments, STORIES } from '../src/shared-moments.ts';
import { Simulation } from '../src/simulation.ts';

function game(save?: unknown) {
  const sim = new Simulation(save),
    office = new OfficeLife(sim),
    evening = new AfterHours(sim),
    life = new PersonalLife(sim);
  sim.setOfficeSync(() => {
    office.sync();
    evening.sync();
    life.sync();
  });
  return { sim, life, evening };
}
type Game = ReturnType<typeof game>;
function goHome(g: Game) {
  g.sim.endDay();
  g.sim.goHome();
  g.life.sync();
}
function next(g: Game) {
  g.sim.state.endless = true;
  g.sim.nextDay();
  g.life.sync();
}
function reload(g: Game) {
  return game(JSON.parse(g.sim.save()));
}

test('a v11 save acquires invitations without resetting the player, finances or completed work', () => {
  const original = game();
  original.sim.state.money = 397;
  original.sim.state.name = 'Nico';
  original.sim.state.tasks[0].done = true;
  const saved = JSON.parse(original.sim.save());
  delete saved.personalLife.moments;
  const g = game(saved);
  assert.equal(g.sim.state.name, 'Nico');
  assert.equal(g.sim.state.money, 397);
  assert(g.sim.state.tasks[0].done);
  assert.equal(g.life.invitation?.person, 'maya');
  assert.deepEqual(g.life.data.moments.shelf, {});
});
test('letting an invitation go is free and does not hold up the next person', () => {
  let g = game();
  const minute = g.sim.state.minute,
    relation = { ...g.sim.state.relations },
    money = g.sim.state.money;
  assert(g.life.passInvitation('maya'));
  assert.equal(g.life.invitation, null);
  assert.deepEqual(g.sim.state.relations, relation);
  assert.equal(g.sim.state.minute, minute);
  assert.equal(g.sim.state.money, money);
  g = reload(g);
  assert.equal(g.life.invitation, null);
  goHome(g);
  next(g);
  assert.equal(g.life.invitation?.person, 'theo');
  assert.deepEqual(g.life.data.moments.shelf, {});
  assert(!g.life.data.memories.some((m) => m.id.startsWith('morning-visit')));
});
test('each response has its own memory and next-day text; the conversation consumes eight minutes exactly once', () => {
  const words = new Set<string>();
  for (const answer of ['listen', 'share'] as const) {
    let g = game();
    const start = g.sim.state.minute;
    assert(g.life.shareMoment('maya', answer).ok);
    assert.equal(g.sim.state.minute, start + 8);
    const chosen = g.life.data.moments.latest.maya!;
    assert.equal(chosen.answer, answer);
    assert.equal(g.life.data.moments.shelf.maya?.day, 1);
    g = reload(g);
    assert(!g.life.shareMoment('maya', 'share').ok);
    assert.equal(g.sim.state.minute, start + 8);
    assert.equal(g.life.data.memories.filter((m) => m.id === 'shared-maya-1').length, 1);
    goHome(g);
    next(g);
    const m = g.life.data.memories.find((m) => m.id === 'morning-visit-maya-2');
    assert.equal(m?.body, afterword(chosen));
    words.add(m!.body);
    g = reload(g);
    g.life.sync();
    assert.equal(g.life.data.memories.filter((m) => m.id === 'morning-visit-maya-2').length, 1);
  }
  assert.equal(words.size, 2);
});
test('the object bridges work, home and the next morning and remembers its first owner and day', () => {
  let g = game();
  g.life.shareMoment('maya', 'listen');
  assert(!g.life.useKeepsake('maya').ok);
  goHome(g);
  const minute = g.sim.state.minute;
  assert(g.life.useKeepsake('maya').ok);
  assert.equal(g.sim.state.minute, minute + 10);
  g = reload(g);
  assert(!g.life.useKeepsake('maya').ok);
  assert.equal(g.sim.state.minute, minute + 10);
  next(g);
  assert.equal(
    g.life.data.memories.find((m) => m.id === 'morning-object-maya-2')?.body,
    STORIES.maya.fromHome,
  );
  for (let i = 2; i < 5; i++) {
    goHome(g);
    next(g);
  }
  assert.match(g.life.invitation!.opening, /margins/);
  assert.equal(g.life.invitation!.beat, 1);
  assert(g.life.shareMoment('maya', 'share').ok);
  assert.deepEqual(g.life.data.moments.shelf.maya, {
    day: 1,
    person: 'maya',
    beat: 0,
    answer: 'listen',
    used: 1,
  });
  assert.equal(g.life.data.moments.latest.maya?.day, 5);
});
test('late evenings and the neighborhood do not spend the keepsake or charge time', () => {
  const g = game();
  g.life.shareMoment('maya', 'share');
  goHome(g);
  g.evening.act({ type: 'travel', area: 'neighborhood' });
  const t = g.sim.state.minute;
  assert(!g.life.useKeepsake('maya').ok);
  assert.equal(g.sim.state.minute, t);
  g.evening.act({ type: 'travel', area: 'home' });
  g.sim.state.minute = 1435;
  assert(!g.life.useKeepsake('maya').ok);
  assert.equal(g.life.data.moments.shelf.maya?.used, 0);
  assert.equal(g.sim.state.minute, 1435);
});
test('long games give four distinct objects, advance every personal story and keep the original memories', () => {
  let g = game();
  for (let day = 1; day <= 16; day++) {
    const who = CAST[(day - 1) % 4],
      v = g.life.invitation!;
    assert.equal(v.person, who);
    assert.equal(v.beat, Math.floor((day - 1) / 4));
    assert(g.life.shareMoment(who, 'listen').ok);
    goHome(g);
    next(g);
    if (day % 4 === 0) g = reload(g);
  }
  assert.equal(Object.keys(g.life.data.moments.shelf).length, 4);
  for (const [i, p] of CAST.entries()) {
    assert.equal(g.life.data.moments.visits[p], 4);
    assert.equal(g.life.data.moments.shelf[p]?.day, i + 1);
  }
  assert.equal(g.life.invitation?.script.title, 'The usual spot');
});
test('broken or unrelated history cannot invent a person, a dialogue choice or an unbounded chapter', () => {
  const d = restoreMoments(
    {
      latest: {
        maya: { person: 'maya', day: 100, beat: 99, answer: 'erase' },
        theo: { person: 'theo', day: 2, beat: 100, answer: 'listen' },
      },
      shelf: { maya: { person: 'leon', answer: 'listen', day: 1, used: 50 } },
      visits: { jules: Infinity, leon: -1 },
    },
    3,
  );
  assert.equal(d.latest.maya, undefined);
  assert.equal(d.shelf.maya, undefined);
  assert.equal(d.visits.leon, 0);
  assert.equal(d.visits.jules, 0);
  assert.equal(d.latest.theo?.beat, 3);
});
test('home rituals are staged only for actions that belong in the apartment; charging belongs to personal life', () => {
  const g = game();
  g.life.act({ type: 'start', id: 'garden' });
  g.life.act({ type: 'direction', id: 'garden', choice: 'Herbs for cooking' });
  goHome(g);
  const before = g.sim.state.minute;
  assert.equal(homeSceneFor({ type: 'practice', id: 'garden' })?.station, 'home-window');
  assert.equal(homeSceneFor({ type: 'ritual', id: 'explore' }), null);
  assert.equal(g.sim.state.minute, before);
  assert.equal(g.life.data.projects[0].total, 0);
  assert(g.life.act({ type: 'practice', id: 'garden' }).ok);
  assert.equal(g.sim.state.minute, before + 40);
  assert.equal(g.life.data.projects[0].total, 1);
});
