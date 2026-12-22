import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restoreDiary, writeDiary } from '../src/evening-diary.ts';
import { OfficeLife } from '../src/office-life.ts';
import { PersonalLife } from '../src/personal-life.ts';
import { Simulation } from '../src/simulation.ts';

test('a first-day page recalls actual work, Maya and a gentle tomorrow', () => {
  const sim = new Simulation(),
    personal = new PersonalLife(sim);
  sim.act('inbox', 1);
  personal.shareMoment('maya', 'listen');
  const page = writeDiary(sim.state);
  assert.match(page.accomplishment, /Welcome to the inbox/);
  assert.match(page.connection, /Maya/);
  assert.match(page.connection, /drawing/);
  assert.match(page.tomorrow, /Maya/);
  const before = JSON.stringify(sim.state);
  writeDiary(sim.state);
  assert.equal(JSON.stringify(sim.state), before);
});
test('quiet days do not invent a finished task or friendship', () => {
  const sim = new Simulation(),
    page = writeDiary(sim.state);
  assert.match(page.accomplishment, /unfinished/);
  assert.match(page.connection, /kept to myself/);
});
test('closed days freeze one saved diary page without duplicate payroll or rewritten history', () => {
  const sim = new Simulation(),
    life = new OfficeLife(sim);
  sim.act('inbox', 1);
  life.act({ type: 'chat', npcId: 'maya', topic: 'credit' });
  sim.endDay();
  const page = sim.state.diary![0],
    money = sim.state.money;
  assert.match(page.connection, /Shared credit/);
  sim.endDay();
  assert.equal(sim.state.money, money);
  assert.equal(sim.state.diary!.length, 1);
  sim.goHome();
  sim.nextDay();
  const restored = new Simulation(JSON.parse(sim.serialize()));
  assert.deepEqual(restored.state.diary![0], page);
});
test('diary migration is bounded and legacy saves do not invent past pages', () => {
  assert.deepEqual(restoreDiary(undefined, 1), []);
  assert.deepEqual(new Simulation(JSON.parse(new Simulation().serialize())).state.diary, []);
  const p = { day: 1, accomplishment: '<b>Work</b>', connection: 'A friend', tomorrow: 'A page' };
  assert.equal(restoreDiary([p, p, { ...p, day: 5 }], 1).length, 1);
  assert.equal(restoreDiary([p], 1)[0].accomplishment, 'bWork/b');
});
