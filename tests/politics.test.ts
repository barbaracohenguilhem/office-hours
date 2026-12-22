import assert from 'node:assert/strict';
import test from 'node:test';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { sanitizePolitics } from '../src/politics-state.ts';
import { Simulation } from '../src/simulation.ts';

function office(saved?: unknown) {
  const sim = new Simulation(saved),
    life = new OfficeLife(sim),
    politics = new OfficePolitics(sim);
  sim.setOfficeSync(() => {
    life.sync();
    politics.sync();
  });
  return { sim, life, politics };
}
function tomorrow(sim: Simulation) {
  if (sim.state.phase === 'office') sim.endDay();
  sim.goHome();
  sim.nextDay();
  if (sim.state.phase === 'ending') sim.continueEndless();
}
function hear(o: ReturnType<typeof office>, minute = 600) {
  o.sim.state.minute = minute;
  const encounter = o.politics.getEncounter()!;
  assert.ok(encounter);
  assert.equal(
    o.politics.act({ type: 'listen', encounterId: encounter.id, position: encounter }).ok,
    true,
  );
  return encounter.id;
}

test('old saves retain earned career and get a full five-day opportunity', () => {
  const old = new Simulation();
  old.state.day = 23;
  old.state.minute = 960;
  old.state.xp = 1200;
  const o = office(JSON.parse(old.save()));
  assert.equal(o.politics.getSnapshot().startDay, 24);
  assert.equal(o.politics.getSnapshot().endDay, 28);
  assert.equal(o.politics.getSnapshot().status, 'upcoming');
  assert.equal(o.sim.getCareer().title, 'Department head');
  assert.equal(o.politics.act({ type: 'apply' }).ok, false);
});
test('an untouched snapshot is stable and contains no unheard conversation text', () => {
  const o = office();
  o.sim.state.minute = 600;
  o.politics.sync();
  const before = JSON.stringify(o.sim.state),
    view = o.politics.getSnapshot();
  o.politics.getSnapshot();
  assert.equal(JSON.stringify(o.sim.state), before);
  assert.deepEqual(view.clues, []);
  assert.ok(view.activeEncounter);
  assert.ok(!JSON.stringify(view).includes('presentation is done'));
  assert.ok(!JSON.stringify(view).includes('The work nobody counts'));
});
test('a transcript requires actual proximity, studio department and active time', () => {
  const o = office();
  o.sim.state.minute = 600;
  const encounter = o.politics.getEncounter()!;
  for (const position of [
    { x: 0, z: 0 },
    { x: NaN, z: 0 },
    { x: Infinity, z: Infinity },
  ])
    assert.equal(o.politics.act({ type: 'listen', encounterId: encounter.id, position }).ok, false);
  assert.equal(
    o.politics.act({ type: 'listen', encounterId: 'forged', position: encounter }).ok,
    false,
  );
  o.sim.state.officeLife!.department = 'operations';
  assert.equal(
    o.politics.act({ type: 'listen', encounterId: encounter.id, position: encounter }).ok,
    false,
  );
  o.sim.state.officeLife!.department = 'studio';
  o.sim.state.minute = 715;
  assert.equal(
    o.politics.act({ type: 'listen', encounterId: encounter.id, position: encounter }).ok,
    false,
  );
  o.sim.state.minute = 600;
  assert.equal(
    o.politics.act({ type: 'listen', encounterId: encounter.id, position: encounter }).ok,
    true,
  );
  assert.match(o.politics.getSnapshot().clues[0].body, /handover/);
});
test('unheard clues and re-listening cannot produce evidence', () => {
  const o = office();
  o.politics.act({ type: 'apply' });
  assert.equal(
    o.politics.act({ type: 'clue', id: 'contest-1-d1-0', choice: 'cover-handover' }).ok,
    false,
  );
  const id = hear(o);
  assert.equal(
    o.politics.act({ type: 'listen', encounterId: id, position: { x: -8.25, z: 5.55 } }).ok,
    false,
  );
  assert.equal(o.politics.getSnapshot().clues.length, 1);
  assert.equal(o.politics.getSnapshot().evidence, 0);
});
test('eight authored conversations are reachable with at most two listens per shift', () => {
  const o = office();
  for (let day = 1; day <= 4; day++) {
    hear(o, 600);
    hear(o, 790);
    assert.equal(o.politics.getSnapshot().overheardToday, 2);
    assert.equal(o.politics.getEncounter(), null);
    if (day < 4) tomorrow(o.sim);
  }
  const clues = o.politics.getSnapshot().clues;
  assert.equal(new Set(clues.map((c) => c.title)).size, 8);
  assert.equal(new Set(clues.map((c) => c.id)).size, 8);
  assert.ok(clues.every((c) => c.choices.length === 3));
});
test('pitch sessions consume time and energy, require different days and persist', () => {
  const o = office();
  assert.equal(o.politics.act({ type: 'prepare' }).ok, false);
  assert.equal(o.politics.act({ type: 'apply' }).ok, true);
  const energy = o.sim.state.energy,
    minute = o.sim.state.minute;
  assert.equal(o.politics.act({ type: 'prepare' }).ok, true);
  assert.equal(o.sim.state.minute, minute + 25);
  assert.ok(o.sim.state.energy < energy - 6);
  assert.equal(o.politics.act({ type: 'prepare' }).ok, false);
  const restored = office(JSON.parse(o.sim.save()));
  assert.equal(restored.politics.getSnapshot().preparation, 1);
  assert.equal(restored.politics.act({ type: 'prepare' }).ok, false);
  tomorrow(restored.sim);
  assert.equal(restored.politics.act({ type: 'prepare' }).ok, true);
  tomorrow(restored.sim);
  assert.equal(restored.politics.act({ type: 'prepare' }).ok, true);
  tomorrow(restored.sim);
  assert.equal(restored.politics.act({ type: 'prepare' }).ok, false);
  assert.equal(restored.politics.getSnapshot().preparation, 3);
});
test('help costs real time, reduces workload, earns trust and resolves only once', () => {
  const o = office();
  o.politics.act({ type: 'apply' });
  const id = hear(o),
    trust = o.sim.state.officeLife!.colleagues.maya.trust,
    work = o.sim.state.officeLife!.colleagues.maya.workload,
    minute = o.sim.state.minute;
  assert.equal(o.politics.act({ type: 'clue', id, choice: 'cover-handover' }).ok, true);
  assert.equal(o.sim.state.minute, minute + 25);
  assert.ok(o.sim.state.officeLife!.colleagues.maya.trust > trust);
  assert.ok(o.sim.state.officeLife!.colleagues.maya.workload < work);
  assert.equal(o.politics.getSnapshot().evidence, 3);
  const before = JSON.stringify(o.sim.state);
  assert.equal(o.politics.act({ type: 'clue', id, choice: 'campaign-on-overtime' }).ok, false);
  assert.equal(JSON.stringify(o.sim.state), before);
});
test('a team-funded clue checks and deducts actual budget once', () => {
  const o = office();
  o.politics.act({ type: 'apply' });
  tomorrow(o.sim);
  const id = hear(o);
  o.sim.state.officeLife!.budget = 20;
  assert.equal(o.politics.act({ type: 'clue', id, choice: 'fund-rota' }).ok, false);
  assert.equal(o.politics.getSnapshot().clues[0].resolved, false);
  o.sim.state.officeLife!.budget = 50;
  assert.equal(o.politics.act({ type: 'clue', id, choice: 'fund-rota' }).ok, true);
  assert.equal(o.sim.state.officeLife!.budget, 25);
  assert.equal(o.politics.act({ type: 'clue', id, choice: 'fund-rota' }).ok, false);
  assert.equal(o.sim.state.officeLife!.budget, 25);
});
test('opportunistic evidence can weaken a rival and cost a pledged endorsement', () => {
  const o = office();
  o.politics.act({ type: 'apply' });
  o.sim.state.officeLife!.colleagues.jules.trust = 47;
  assert.equal(o.politics.act({ type: 'endorsement', npcId: 'jules' }).ok, true);
  assert.equal(o.politics.getSnapshot().endorsements[0].candidate, 'player');
  const id = hear(o),
    before = o.politics
      .getSnapshot()
      .candidates.find((c) => c.id === 'maya')!
      .breakdown.find((p) => p.label === 'Events you influenced')!.points;
  o.politics.act({ type: 'clue', id, choice: 'campaign-on-overtime' });
  assert.equal(o.politics.getSnapshot().endorsements[0].candidate, 'maya');
  assert.equal(
    o.politics
      .getSnapshot()
      .candidates.find((c) => c.id === 'maya')!
      .breakdown.find((p) => p.label === 'Events you influenced')!.points,
    before - 3,
  );
  o.sim.state.day = 5;
  o.sim.state.minute = 900;
  o.politics.sync();
  assert.ok(o.politics.getSnapshot().result!.endorsements.find((e) => e.name === 'Jules')!.changed);
});
test('Maya’s private nomination reflects actual help and current trust', () => {
  const low = office();
  low.politics.act({ type: 'apply' });
  const clue = hear(low);
  low.politics.act({ type: 'clue', id: clue, choice: 'cover-handover' });
  low.sim.state.day = 4;
  low.sim.state.officeLife!.colleagues.maya.trust = 30;
  const id = hear(low, 790);
  assert.match(
    low.politics.getSnapshot().clues.find((c) => c.id === id)!.body,
    /helped me, and I am grateful/,
  );
  assert.match(low.politics.getSnapshot().clues.find((c) => c.id === id)!.body, /wrote Theo/);
  const high = office();
  high.sim.state.day = 4;
  high.sim.state.officeLife!.colleagues.maya.trust = 75;
  const goodId = hear(high, 790);
  assert.match(
    high.politics.getSnapshot().clues.find((c) => c.id === goodId)!.body,
    /earned my trust/,
  );
  assert.match(high.politics.getSnapshot().clues.find((c) => c.id === goodId)!.body, /wrote Alex/);
});
test('the 15:00 vote closes before any late application or evidence can be counted', () => {
  const o = office();
  o.sim.state.day = 5;
  o.sim.state.minute = 900;
  assert.equal(o.politics.act({ type: 'apply' }).ok, false);
  assert.equal(o.politics.getSnapshot().status, 'resolved');
  assert.notEqual(o.politics.getSnapshot().result!.winner, 'player');
  const result = JSON.stringify(o.politics.getSnapshot().result);
  o.sim.state.reputation = 100;
  o.sim.state.completed += 40;
  o.politics.sync();
  assert.equal(JSON.stringify(o.politics.getSnapshot().result), result);
});
test('early final-day departure seals one decision before prorated payroll', () => {
  const o = office();
  o.sim.state.day = 5;
  o.sim.state.minute = 540;
  o.sim.state.xp = 980;
  const money = o.sim.state.money;
  const summary = o.sim.endDay().summary!;
  assert.equal(o.politics.getSnapshot().status, 'resolved');
  assert.equal(o.politics.getSnapshot().history.length, 1);
  assert.equal(summary.salary, 0);
  assert.ok(o.sim.state.money <= money);
  o.sim.goHome();
  o.politics.sync();
  assert.equal(o.politics.getSnapshot().history.length, 1);
  const restored = office(JSON.parse(o.sim.save()));
  assert.equal(restored.politics.getSnapshot().history.length, 1);
  assert.equal(restored.sim.state.politics!.director, o.sim.state.politics!.director);
});
test('a coworker winner becomes the boss and sets policy without stripping an earned rank', () => {
  const o = office();
  o.sim.state.xp = 1200;
  o.sim.state.day = 5;
  o.sim.state.minute = 900;
  o.politics.sync();
  const boss = o.politics.getSnapshot().currentBoss;
  assert.ok(['maya', 'theo'].includes(boss.id));
  assert.equal(o.sim.getCareer().title, 'Department head');
  assert.equal(o.sim.getCareer().salary, 275);
  assert.equal(o.sim.state.officeLife!.policy, boss.policy);
  assert.match(o.politics.getSnapshot().result!.body, /now your studio director/);
});
function playedCampaign() {
  const o = office();
  o.politics.act({ type: 'apply' });
  for (let day = 1; day <= 5; day++) {
    if (day <= 3) o.politics.act({ type: 'prepare' });
    if (day <= 4) {
      if (o.sim.state.minute < 600) o.sim.tick(600 - o.sim.state.minute);
      const e = o.politics.getEncounter();
      if (e) {
        const id = hear(o, o.sim.state.minute);
        const options = o.politics.getSnapshot().clues.find((c) => c.id === id)!.choices;
        assert.equal(o.politics.act({ type: 'clue', id, choice: options[0].id }).ok, true);
      }
    }
    for (const task of [...o.sim.state.tasks]) {
      if (
        o.sim.state.phase === 'office' &&
        !task.done &&
        o.sim.state.minute + o.sim.getActionCost(task.action) < 1020
      )
        o.sim.act(task.action, 1);
    }
    if (day < 5) tomorrow(o.sim);
  }
  if (o.sim.state.phase === 'office') o.sim.tick(Math.max(1, 900 - o.sim.state.minute));
  const result = o.politics.getSnapshot().result!;
  assert.ok(result);
  assert.equal(result.winner, 'player');
  assert.equal(o.sim.getCareer().title, 'Studio director');
  assert.equal(o.sim.getCareer().salary, 325);
  assert.equal(o.life.getSnapshot().management.unlocked, true);
  return o;
}
test('a prepared player can win through real tasks and repeated workday decisions', () => {
  playedCampaign();
});
test('won director authority persists and adds five assignments and $40 to next-day budget', () => {
  const won = playedCampaign(),
    saved = JSON.parse(won.sim.save()),
    director = office(saved),
    baselineSaved = structuredClone(saved);
  delete baselineSaved.politics;
  const baseline = office(baselineSaved);
  assert.equal(director.sim.getCareer().title, 'Studio director');
  tomorrow(director.sim);
  tomorrow(baseline.sim);
  assert.equal(director.sim.state.officeLife!.budget - baseline.sim.state.officeLife!.budget, 40);
  tomorrow(director.sim); // Day 7 has six assignments, so the five-slot boundary is observable.
  for (const c of Object.values(director.sim.state.officeLife!.colleagues)) {
    c.trust = 80;
    c.workload = 20;
  }
  const tasks = [...director.sim.state.tasks],
    ids = ['maya', 'theo', 'jules', 'leon', 'maya'];
  for (let i = 0; i < 5; i++) {
    if (i === 4) {
      const due = director.sim.state.officeLife!.delegated.find((d) => d.npcId === 'maya')!.due;
      director.sim.tick(Math.max(1, due - director.sim.state.minute));
    }
    assert.equal(
      director.life.act({ type: 'delegate', taskId: tasks[i].id, npcId: ids[i] }).ok,
      true,
    );
  }
  assert.equal(
    director.life.act({ type: 'delegate', taskId: tasks[5].id, npcId: 'theo' }).ok,
    false,
  );
  assert.equal(director.life.getSnapshot().management.delegated.length, 5);
});
test('closed-day quality is counted once when a delayed result is restored', () => {
  const o = office();
  o.politics.act({ type: 'apply' });
  const a = o.sim.endDay().summary!;
  o.sim.state.history = [
    { ...a, day: 1, quality: 1, completed: 10 },
    { ...a, day: 5, quality: 0, completed: 10 },
  ];
  o.sim.state.day = 5;
  o.sim.state.phase = 'summary';
  o.sim.state.dailyStats.qualityCount = 10;
  o.sim.state.dailyStats.qualityTotal = 0;
  o.politics.sync();
  const quality = o.politics
    .getSnapshot()
    .result!.scores.find((c) => c.id === 'player')!
    .breakdown!.find((p) => p.label === 'Quality of delivered work')!.points;
  assert.equal(quality, 5);
});
test('final endorsements remain historical after relationships change', () => {
  const o = office();
  o.politics.act({ type: 'apply' });
  o.sim.state.officeLife!.colleagues.jules.trust = 80;
  o.politics.act({ type: 'endorsement', npcId: 'jules' });
  o.sim.state.day = 5;
  o.sim.state.minute = 900;
  o.politics.sync();
  const view = o.politics.getSnapshot();
  assert.equal(view.endorsements[0].candidate, 'player');
  o.sim.state.officeLife!.colleagues.jules.trust = 0;
  assert.equal(o.politics.getSnapshot().endorsements[0].candidate, 'player');
});
test('completed results retain scores after save and the next contest is a fresh opportunity', () => {
  const o = office();
  o.sim.state.day = 5;
  o.sim.state.minute = 900;
  o.politics.sync();
  const verdict = JSON.stringify(o.politics.getSnapshot().result),
    saved = JSON.parse(o.sim.save());
  const restored = office(saved);
  assert.equal(JSON.stringify(restored.politics.getSnapshot().result), verdict);
  tomorrow(restored.sim);
  assert.equal(restored.politics.getSnapshot().cycle, 2);
  assert.equal(restored.politics.getSnapshot().startDay, 6);
  assert.equal(restored.politics.getSnapshot().endDay, 10);
  assert.equal(restored.politics.getSnapshot().applied, false);
  assert.equal(restored.politics.getSnapshot().preparation, 0);
  assert.equal(restored.politics.getSnapshot().history.length, 1);
});
test('old heard conversations remain readable at home but their choices cannot be replayed', () => {
  const o = office();
  o.politics.act({ type: 'apply' });
  const id = hear(o);
  o.sim.endDay();
  o.sim.goHome();
  assert.ok(o.politics.getSnapshot().clues.find((c) => c.id === id));
  assert.equal(o.politics.getEncounter(), null);
  assert.equal(o.politics.act({ type: 'clue', id, choice: 'cover-handover' }).ok, false);
});
test('save sanitation bounds untrusted nested data and cannot invent a director', () => {
  const data = sanitizePolitics(
    {
      version: 3,
      director: 'player',
      cycle: {
        id: 2,
        startDay: 1,
        status: 'resolved',
        preparation: 999,
        preparationDays: [1, 1, 1],
        evidence: Infinity,
        influence: { maya: -999, theo: 999 },
        baselineCompleted: -4,
      },
      clues: Array.from({ length: 100 }, (_, i) => ({
        id: `contest-2-d1-${i % 2}`,
        day: 1,
        cycle: 2,
        definition: 0,
        body: '<secret>',
        choice: 'x',
      })),
      history: [],
    },
    4,
    'office',
    600,
    20,
  );
  assert.equal(data.director, null);
  assert.equal(data.cycle.status, 'open');
  assert.equal(data.cycle.preparation, 1);
  assert.equal(data.cycle.evidence, 0);
  assert.equal(data.clues.length, 2);
  assert.equal(data.clues[0].body, 'secret');
  assert.equal(data.cycle.influence.maya, -20);
  assert.equal(data.cycle.influence.theo, 20);
});
