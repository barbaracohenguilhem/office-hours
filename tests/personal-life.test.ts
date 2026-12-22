import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AfterHours } from '../src/after-hours.ts';
import { OfficeLife } from '../src/office-life.ts';
import { PersonalLife, sanitizePersonalLife } from '../src/personal-life.ts';
import { Simulation } from '../src/simulation.ts';

function game(saved?: unknown) {
  const sim = new Simulation(saved),
    office = new OfficeLife(sim),
    evening = new AfterHours(sim),
    life = new PersonalLife(sim);
  sim.setOfficeSync(() => {
    office.sync();
    evening.sync();
    life.sync();
  });
  return { sim, life };
}
function home(g: ReturnType<typeof game>) {
  if (g.sim.state.phase === 'office') g.sim.endDay();
  if (g.sim.state.phase === 'summary') g.sim.goHome();
  g.life.sync();
}
function next(g: ReturnType<typeof game>) {
  g.sim.state.endless = true;
  g.sim.nextDay();
  g.life.sync();
}
test('legacy games acquire a personal life without deleting work, relations or finances', () => {
  const sim = new Simulation();
  sim.state.money = 437;
  sim.state.xp = 78;
  sim.state.relations.maya = 42;
  const before = JSON.parse(sim.save());
  const g = game(before);
  assert.equal(g.sim.state.money, 437);
  assert.equal(g.sim.state.xp, 78);
  assert.equal(g.sim.state.relations.maya, 42);
  assert.equal(g.sim.state.tasks.length, before.tasks.length);
  assert.equal(g.life.data.messages.length, 1);
});
test('an evening action consumes the shared clock and cannot reward twice after reload', () => {
  let g = game();
  home(g);
  const minute = g.sim.state.minute;
  assert.equal(g.life.act({ type: 'ritual', id: 'care' }).ok, true);
  assert.equal(g.sim.state.minute, minute + 25);
  const comfort = g.life.data.needs.comfort;
  g = game(JSON.parse(g.sim.save()));
  assert.equal(g.life.act({ type: 'ritual', id: 'care' }).ok, false);
  assert.equal(g.life.data.needs.comfort, comfort);
  assert.equal(g.life.data.habits.care.total, 1);
});
test('late and unaffordable activities leave wallet, memories and needs intact', () => {
  const g = game();
  home(g);
  g.sim.state.money = 0;
  const before = JSON.stringify(g.life.data);
  assert.equal(g.life.act({ type: 'adopt' }).ok, false);
  assert.equal(g.sim.state.money, 0);
  assert.equal(JSON.stringify(g.life.data), before);
  g.sim.state.minute = 1435;
  g.life.sync();
  const n = JSON.stringify(g.life.data.needs),
    m = g.life.data.memories.length;
  assert.equal(g.life.act({ type: 'ritual', id: 'explore' }).ok, false);
  assert.equal(JSON.stringify(g.life.data.needs), n);
  assert.equal(g.life.data.memories.length, m);
});
test('a project survives eight evenings and reloads, then shares once and follows up tomorrow', () => {
  let g = game();
  g.life.act({ type: 'start', id: 'zine' });
  g.life.act({ type: 'direction', id: 'zine', choice: 'Stories about people' });
  for (let i = 0; i < 8; i++) {
    home(g);
    assert.equal(g.life.act({ type: 'practice', id: 'zine' }).ok, true);
    assert.equal(g.life.act({ type: 'practice', id: 'zine' }).ok, false);
    if (i < 7) {
      next(g);
      g = game(JSON.parse(g.sim.save()));
    }
  }
  const p = g.life.data.projects[0];
  assert.equal(p.stage, 4);
  assert.equal(p.total, 8);
  assert(g.sim.state.afterHours?.mementos.includes('personal-zine'));
  const relation = g.sim.state.relations.maya;
  assert.equal(g.life.act({ type: 'share', id: 'zine', person: 'maya' }).ok, true);
  assert.equal(g.sim.state.relations.maya, relation + 8);
  assert.equal(g.life.act({ type: 'share', id: 'zine', person: 'maya' }).ok, false);
  next(g);
  assert(g.life.data.memories.some((m) => m.title === 'The next morning'));
  const r = g.sim.state.relations.maya;
  g = game(JSON.parse(g.sim.save()));
  assert.equal(g.sim.state.relations.maya, r);
});
test('coworkers reach their own turning points without intervention, and support speeds one up', () => {
  const g = game();
  home(g);
  assert.equal(g.life.act({ type: 'support', person: 'jules' }).ok, true);
  next(g);
  assert.equal(g.life.data.people.jules.chapter, 1);
  assert.equal(g.life.data.people.maya.chapter, 0);
  home(g);
  next(g);
  home(g);
  next(g);
  assert.equal(g.life.data.people.maya.chapter, 1);
  assert(g.life.data.memories.some((m) => m.body.includes('curator')));
});
test('a cat costs only once and remains part of the same saved apartment', () => {
  let g = game();
  home(g);
  g.sim.state.money = 200;
  assert.equal(g.life.act({ type: 'adopt' }).ok, true);
  assert.equal(g.sim.state.money, 180);
  assert.equal(g.life.act({ type: 'adopt' }).ok, false);
  g = game(JSON.parse(g.sim.save()));
  assert.equal(g.life.data.home.pet, true);
  assert.equal(g.life.act({ type: 'ritual', id: 'pet' }).ok, true);
  assert.equal(g.sim.state.money, 180);
  assert.equal(g.life.data.home.petBond, 32);
});
test('the fifth-day ending does not strand personal progress or duplicate tomorrow replies', () => {
  const g = game();
  g.sim.state.day = 5;
  g.life.sync();
  home(g);
  g.life.act({ type: 'message', id: g.life.data.messages.at(-1)!.id, choice: 'tomorrow' });
  g.sim.nextDay();
  assert.equal(g.sim.state.phase, 'ending');
  assert.equal(g.life.data.pending.length, 1);
  g.sim.continueEndless();
  assert.equal(g.sim.state.day, 6);
  assert.equal(g.life.data.pending.length, 0);
  const count = g.life.data.memories.length;
  g.life.sync();
  assert.equal(g.life.data.memories.length, count);
});
test('broken personal data cannot inject unrecognized projects, unbounded stats or duplicate projects', () => {
  const d = sanitizePersonalLife(
    {
      version: 1,
      needs: { comfort: Infinity, purpose: -4 },
      projects: [{ id: 'missing' }, { id: 'music', stage: 99 }, { id: 'music' }],
      home: { pet: true, petBond: 999 },
    },
    4,
    600,
    'office',
  );
  assert.equal(d.needs.comfort, 70);
  assert.equal(d.needs.purpose, 0);
  assert.equal(d.projects.length, 1);
  assert.equal(d.projects[0].stage, 4);
  assert.equal(d.home.petBond, 100);
});
