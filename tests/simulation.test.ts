import assert from 'node:assert/strict';
import { CAREERS, COWORKERS, Simulation, UPGRADES } from '../src/simulation.ts';

let tests = 0;
function test(name: string, run: () => void) {
  run();
  tests++;
  process.stdout.write(`PASS ${name}\n`);
}

test('a fresh game has one coherent assignment per office work station', () => {
  const sim = new Simulation();
  assert.equal(sim.state.phase, 'office');
  assert.equal(sim.state.minute, 540);
  assert.equal(sim.state.tasks.length, 5);
  assert.equal(new Set(sim.state.tasks.map((task) => task.id)).size, 5);
  for (const task of sim.state.tasks) assert.ok(sim.getActionCost(task.action) > 0);
});

test('an action completes exactly one assignment and cannot pay it twice', () => {
  const sim = new Simulation();
  const before = sim.state.money;
  const first = sim.act('inbox', 1);
  assert.equal(first.ok, true);
  assert.equal(sim.state.completed, 1);
  assert.equal(sim.state.tasks.filter((task) => task.done).length, 1);
  assert.equal(sim.state.money, before + first.money!);
  const snapshot = JSON.stringify(sim.state);
  assert.equal(sim.act('inbox', 1).ok, false);
  assert.equal(JSON.stringify(sim.state), snapshot);
});

test('two same-kind assignments on Tuesday are separate paid work', () => {
  const sim = new Simulation();
  sim.endDay();
  sim.goHome();
  sim.nextDay();
  assert.equal(sim.state.day, 2);
  assert.equal(sim.state.tasks.filter((task) => task.action === 'inbox').length, 2);
  assert.equal(sim.act('inbox', 1).ok, true);
  assert.equal(sim.state.tasks.filter((task) => task.action === 'inbox' && task.done).length, 1);
  assert.equal(sim.act('inbox', 1).ok, true);
  const before = sim.state.money;
  assert.equal(sim.act('inbox', 1).ok, false);
  assert.equal(sim.state.money, before);
});

test('minigame quality materially changes pay, experience and reputation', () => {
  const excellent = new Simulation();
  const poor = new Simulation();
  const high = excellent.act('report', 1);
  const low = poor.act('report', 0);
  assert.ok(high.money! > low.money! * 2);
  assert.ok(high.xp! > low.xp! * 2);
  assert.ok(excellent.state.reputation > poor.state.reputation);
  assert.equal(low.quality, 0);
});

test('needs affect effective work quality, with all values remaining bounded', () => {
  const sim = new Simulation();
  sim.state.energy = 5;
  sim.state.hunger = 5;
  sim.state.stress = 95;
  sim.state.social = 5;
  const result = sim.act('report', 1);
  assert.ok(result.quality! <= 0.65);
  assert.match(result.message, /reduced your effective quality/);
  for (const stat of ['energy', 'hunger', 'stress', 'social'] as const)
    assert.ok(sim.state[stat] >= 0 && sim.state[stat] <= 100);
});

test('all restorative office actions have daily repeat guards', () => {
  const sim = new Simulation();
  sim.state.money = 500;
  for (const [action, cap] of [
    ['coffee', 2],
    ['water', 3],
    ['lunch', 1],
    ['relax', 2],
  ] as const) {
    for (let i = 0; i < cap; i++) assert.equal(sim.act(action).ok, true, action);
    const before = JSON.stringify(sim.state);
    assert.equal(sim.act(action).ok, false, `${action} must stop at cap`);
    assert.equal(JSON.stringify(sim.state), before, `${action} guard must be mutation-free`);
  }
});

test('dialogue changes relationships once, branches later, and rejects invalid choices', () => {
  const sim = new Simulation();
  const before = JSON.stringify(sim.state);
  assert.equal(sim.chooseDialogue('maya', 99).ok, false);
  assert.equal(JSON.stringify(sim.state), before);
  assert.equal(sim.chooseDialogue('maya', 0).ok, true);
  assert.ok(sim.state.relations.maya > 20);
  assert.ok(sim.state.storyFlags.includes('maya-helped'));
  const spent = JSON.stringify(sim.state);
  assert.equal(sim.chooseDialogue('maya', 0).ok, false);
  assert.equal(JSON.stringify(sim.state), spent);
  assert.equal(sim.getDialogue('maya').choices.length, 0);
  sim.endDay();
  sim.goHome();
  sim.nextDay();
  assert.match(sim.getDialogue('maya').text, /priorities question helped/);
  for (const npc of [...COWORKERS.map((npc) => npc.id), 'boss'])
    assert.equal(sim.getDialogue(npc).choices.length, 3);
});

test('simulation time is precise, expires at five, and pays salary only once', () => {
  const sim = new Simulation();
  sim.tick(90);
  assert.equal(sim.state.minute, 630);
  const result = sim.tick(1000);
  assert.equal(sim.state.minute, 1020);
  assert.equal(sim.state.phase, 'summary');
  assert.ok(result?.summary);
  assert.equal(result.summary.paidFraction, 1);
  const balance = sim.state.money;
  assert.equal(sim.endDay().ok, false);
  sim.tick(1000);
  assert.equal(sim.state.money, balance);
  assert.equal(sim.state.history.length, 1);
});

test('an immediate clock-out cannot farm salary; an early shift is prorated', () => {
  const instant = new Simulation();
  assert.equal(instant.endDay().summary!.salary, 0);
  assert.ok(instant.state.money < 60);
  const half = new Simulation();
  half.tick(180);
  const summary = half.endDay().summary!;
  assert.equal(summary.paidFraction, 0.5);
  assert.equal(summary.salary, Math.round(summary.baseSalary * 0.5));
});

test('insufficient-time actions do not consume tasks, resources or conversation branches', () => {
  const sim = new Simulation();
  sim.state.minute = 1010;
  const before = JSON.stringify(sim.state);
  assert.equal(sim.act('report', 1).ok, false);
  assert.equal(sim.chooseDialogue('maya', 0).ok, false);
  assert.equal(JSON.stringify(sim.state), before);
  assert.equal(sim.act('water').ok, true);
});

test('home activities and purchases have costs, persistent effects and repeat guards', () => {
  const sim = new Simulation();
  assert.equal(sim.buy('plant').ok, false);
  sim.state.money = 1000;
  sim.tick(480);
  sim.goHome();
  assert.equal(sim.state.phase, 'home');
  assert.equal(sim.act('cook').ok, true);
  assert.equal(sim.act('cook').ok, false);
  const beforeXP = sim.state.xp;
  assert.equal(sim.act('read').ok, true);
  assert.equal(sim.state.xp, beforeXP + 12);
  assert.equal(sim.act('read').ok, false);
  assert.equal(sim.buy('shortcuts').ok, true);
  assert.equal(sim.buy('shortcuts').ok, false);
  assert.equal(sim.buy('bed').ok, true);
  assert.ok(sim.getActionCost('report') < 45);
  const next = sim.nextDay();
  assert.equal(next.ok, true);
  assert.ok(sim.state.energy >= 80);
  assert.equal(sim.state.dailyStats.homeActivities.length, 0);
  assert.equal(sim.act('inbox', 0.9).ok, true);
});

test('the five-day campaign is finishable with every task, meals, friends and promotions', () => {
  const sim = new Simulation();
  let promotions = 0;
  for (let day = 1; day <= 5; day++) {
    assert.equal(sim.state.day, day);
    for (const npc of COWORKERS)
      assert.equal(sim.chooseDialogue(npc.id, 0).ok, true, `day ${day}, ${npc.name}`);
    assert.equal(sim.chooseDialogue('boss', 2).ok, true);
    for (const task of [...sim.state.tasks]) {
      if (sim.state.hunger < 55 && sim.state.dailyStats.lunch === 0)
        assert.equal(sim.act('lunch').ok, true);
      if (sim.state.energy < 50 && sim.state.dailyStats.coffee < 1)
        assert.equal(sim.act('coffee').ok, true);
      if (sim.state.energy < 40 && sim.state.dailyStats.relax < 2)
        assert.equal(sim.act('relax').ok, true);
      const result = sim.act(task.action, 1);
      assert.equal(result.ok, true, `day ${day}, ${task.title}: ${result.message}`);
      if (result.promotion) promotions++;
    }
    assert.equal(
      sim.state.tasks.every((task) => task.done),
      true,
    );
    if (sim.state.dailyStats.lunch === 0) assert.equal(sim.act('lunch').ok, true);
    if (sim.state.phase === 'office') sim.tick(Math.max(0, 900 - sim.state.minute));
    const result = sim.endDay();
    assert.equal(result.summary?.completed, result.summary?.total);
    assert.ok(result.summary!.salary > 0);
    sim.goHome();
    assert.equal(sim.act('cook').ok, true);
    assert.equal(sim.act('read').ok, true);
    assert.equal(sim.act('exercise').ok, true);
    for (const id of day === 1
      ? ['plant']
      : day === 2
        ? ['chair']
        : day === 3
          ? ['headphones', 'shortcuts']
          : []) {
      assert.equal(sim.buy(id).ok, true, id);
    }
    assert.equal(sim.nextDay().ok, true);
  }
  assert.equal(sim.state.phase, 'ending');
  assert.equal(sim.state.history.length, 5);
  assert.ok(sim.state.ending?.title);
  assert.ok(sim.state.ending!.friends >= 3);
  assert.ok(promotions >= 3);
  assert.ok(sim.state.xp >= CAREERS[3].xp);
  assert.ok(sim.state.achievements.includes('Friday, finally'));
  assert.ok(sim.state.achievements.includes('A life outside work'));
  process.stdout.write(
    `CAMPAIGN ${sim.state.ending!.title}; ${sim.getCareer().title}; ${sim.state.completed} tasks; $${sim.state.money}; ${sim.state.ending!.friends} friends\n`,
  );
  sim.continueEndless();
  assert.equal(sim.state.phase, 'office');
  assert.equal(sim.state.day, 6);
  assert.equal(sim.state.endless, true);
  assert.equal(
    sim.state.tasks.every((task) => !task.done),
    true,
  );
});

test('save sanitization bounds corrupt values and rejects paid-day duplication', () => {
  const sim = new Simulation();
  sim.act('inbox', 1);
  sim.tick(480);
  const source = JSON.parse(sim.save());
  source.phase = 'office';
  source.energy = -500;
  source.hunger = 999;
  source.stress = 'a lot';
  source.characterColor = 'url(evil)';
  source.name = '<img onerror=oops>Sam';
  source.inventory = ['chair', 'chair', '__proto__', 'infinite-money'];
  source.relations = { maya: 999, theo: 'friend', __proto__: { contaminated: true } };
  source.tasks[0].station = 'invalid';
  source.tasks.push(source.tasks[0]);
  const restored = new Simulation(source);
  assert.equal(restored.state.phase, 'summary');
  assert.equal(restored.state.energy, 0);
  assert.equal(restored.state.hunger, 100);
  assert.equal(restored.state.characterColor, '#ed6a3e');
  assert.equal(restored.state.name.includes('<'), false);
  assert.deepEqual(restored.state.inventory, ['chair']);
  assert.equal(restored.state.relations.maya, 100);
  assert.equal(restored.state.relations.theo, 20);
  assert.equal(restored.state.tasks.length, 5);
  assert.equal(restored.state.tasks[0].station, 'desk');
  const money = restored.state.money;
  restored.endDay();
  assert.equal(restored.state.money, money);
});

test('save/load survives blocked storage and safely rejects malformed JSON', () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
  const sim = new Simulation();
  sim.state.name = 'Baba';
  sim.state.characterColor = '#6f93c6';
  sim.act('inbox', 0.8);
  sim.save();
  const loaded = Simulation.load();
  assert.equal(loaded?.state.name, 'Baba');
  assert.equal(loaded?.state.characterColor, '#6f93c6');
  assert.equal(loaded?.state.tasks[0].done, true);
  store.set('office-hours-save-v1', '{bad json');
  assert.equal(Simulation.load(), null);
  store.set(
    'office-hours-save-v1',
    JSON.stringify({ version: 900, phase: 'office', day: 1, tasks: [], money: 60 }),
  );
  assert.equal(Simulation.load(), null);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get: () => {
      throw new Error('Blocked');
    },
  });
  assert.doesNotThrow(() => sim.save());
  assert.equal(sim.state.storageAvailable, false);
  assert.equal(Simulation.load(), null);
  Reflect.deleteProperty(globalThis, 'localStorage');
});

test('a damaged summary save remains playable and cannot pay the missing summary again', () => {
  const source = JSON.parse(new Simulation().save());
  source.phase = 'summary';
  source.history = [];
  source.money = 170;
  source.dailyStats.qualityCount = 99;
  source.dailyStats.qualityTotal = 99;
  const sim = new Simulation(source);
  assert.equal(sim.state.phase, 'home');
  assert.equal(sim.state.minute, 1080);
  assert.equal(sim.state.money, 170);
  assert.equal(sim.state.dailyStats.qualityCount, 0);
  assert.equal(sim.endDay().ok, false);
  assert.equal(sim.state.money, 170);
  assert.equal(sim.nextDay().ok, true);
  assert.equal(sim.state.phase, 'office');
  assert.equal(sim.state.day, 2);
});

test('reputation affects actual salary and corrupt historical counts are bounded', () => {
  const trusted = new Simulation();
  trusted.state.reputation = 90;
  trusted.tick(360);
  const shaky = new Simulation();
  shaky.state.reputation = 15;
  shaky.tick(360);
  const high = trusted.endDay().summary!;
  const low = shaky.endDay().summary!;
  assert.ok(high.salary > low.salary);
  assert.ok(high.reputationPay > 0);
  assert.ok(low.reputationPay < 0);
  const saved = JSON.parse(trusted.save());
  saved.history[0].total = 3;
  saved.history[0].completed = 999;
  saved.history[0].earned = 9999999;
  saved.history[0].net = -999999;
  const restored = new Simulation(saved);
  assert.equal(restored.state.history[0].completed, 3);
  assert.equal(restored.state.history[0].earned, high.salary + high.bonus);
  assert.equal(restored.state.history[0].net, high.salary + high.bonus - high.expenses);
});

test('all upgrade effects are supported and malformed operations are mutation-free', () => {
  const sim = new Simulation();
  const before = JSON.stringify(sim.state);
  for (const action of ['__proto__', 'constructor', 'wire_money'])
    assert.equal(sim.act(action).ok, false);
  assert.equal(sim.chooseDialogue('__proto__', 0).ok, false);
  assert.equal(sim.chooseDialogue('maya', Number.NaN).ok, false);
  assert.equal(JSON.stringify(sim.state), before);
  sim.tick(480);
  sim.goHome();
  sim.state.money = 10000;
  for (const upgrade of UPGRADES) assert.equal(sim.buy(upgrade.id).ok, true);
  assert.equal(sim.state.inventory.length, UPGRADES.length);
  assert.equal(sim.nextDay().ok, true);
  assert.equal(sim.act('report', Number.NaN).quality, 0);
  assert.ok(Number.isFinite(sim.state.money));
});

process.stdout.write(`\n${tests} simulation checks passed.\n`);
