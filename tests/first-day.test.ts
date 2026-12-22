import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  advanceFirstDay,
  type FirstDay,
  firstDayActive,
  restoreFirstDay,
} from '../src/first-day.ts';
import { FloorEngine } from '../src/floor-engine.ts';
import { PersonalLife } from '../src/personal-life.ts';
import { Simulation } from '../src/simulation.ts';

test('opening follows movement, work, company, then a deliberate handoff', () => {
  const guide: FirstDay = { step: 'walk' };
  assert.equal(advanceFirstDay(guide, 'worked'), false);
  for (const [event, step] of [
    ['arrived', 'work'],
    ['worked', 'coffee'],
    ['shared', 'ready'],
    ['finish', 'complete'],
  ] as const) {
    assert.equal(advanceFirstDay(guide, event), true);
    assert.equal(guide.step, step);
    assert.equal(advanceFirstDay(guide, event), false);
  }
  assert.equal(firstDayActive(guide), false);
  assert.equal(advanceFirstDay(guide, 'skip'), false);
});

test('skip is available at every active step and is final', () => {
  for (const step of ['walk', 'work', 'coffee', 'ready'] as const) {
    const guide: FirstDay = { step };
    assert.equal(advanceFirstDay(guide, 'skip'), true);
    assert.equal(firstDayActive(guide), false);
    assert.equal(advanceFirstDay(guide, 'arrived'), false);
  }
});

test('legacy stories and malformed state never acquire an introduction', () => {
  for (const value of [undefined, null, {}, [], { step: 'unknown' }, { step: 1 }])
    assert.equal(restoreFirstDay(value), undefined);
  const old = new Simulation();
  old.act('inbox', 1);
  const restored = new Simulation(JSON.parse(old.save()));
  assert.equal(restored.state.firstDay, undefined);
  assert.equal(restored.state.completed, old.state.completed);
  assert.equal(restored.state.money, old.state.money);
  assert.equal(restored.state.tasks[0].done, true);
});

test('all checkpoints survive save/reload without restarting', () => {
  for (const step of ['walk', 'work', 'coffee', 'ready', 'complete', 'skipped'] as const) {
    const sim = new Simulation();
    sim.state.firstDay = { step };
    const restored = new Simulation(JSON.parse(sim.save()));
    assert.deepEqual(restored.state.firstDay, { step });
  }
  const later = new Simulation();
  later.state.day = 2;
  later.state.firstDay = { step: 'walk' };
  assert.equal(new Simulation(JSON.parse(later.save())).state.firstDay, undefined);
});

test('the opening earns a real task and Maya keepsake, and releases incidents afterward', () => {
  const sim = new Simulation();
  sim.state.firstDay = { step: 'walk' };
  const floor = new FloorEngine(sim),
    personal = new PersonalLife(sim);
  sim.setOfficeSync(() => {
    floor.sync();
    personal.sync();
  });
  assert.equal(advanceFirstDay(sim.state.firstDay, 'arrived'), true);
  const before = sim.state.money,
    work = sim.act('inbox', 0.8);
  assert.equal(work.ok, true);
  assert.equal(sim.state.completed, 1);
  assert.equal(sim.state.money, before + work.money!);
  assert.equal(advanceFirstDay(sim.state.firstDay, 'worked'), true);
  assert.equal(floor.data.active, null);
  assert.equal(personal.invitation?.person, 'maya');
  assert.equal(personal.shareMoment('maya', 'listen').ok, true);
  assert.equal(advanceFirstDay(sim.state.firstDay, 'shared'), true);
  assert.ok(personal.data.moments.shelf.maya);
  assert.equal(sim.act('inbox', 1).ok, false, 'the introduction cannot double-pay a task');
  assert.equal(personal.shareMoment('maya', 'listen').ok, false, 'the keepsake is awarded once');
  assert.equal(floor.data.spawned, 0);
  const restored = new Simulation(JSON.parse(sim.save()));
  assert.equal(restored.state.firstDay?.step, 'ready');
  assert.ok(restored.state.personalLife?.moments.shelf.maya);
  advanceFirstDay(sim.state.firstDay, 'finish');
  sim.tick(4);
  floor.sync();
  assert.ok(floor.data.active, 'normal timed incidents resume after the handoff');
});
