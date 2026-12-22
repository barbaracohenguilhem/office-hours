import assert from 'node:assert/strict';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { pressureWorkPenalty, sanitizePressure } from '../src/pressure-state.ts';
import { Simulation } from '../src/simulation.ts';

let count = 0;
function test(name: string, run: () => void) {
  run();
  count++;
  process.stdout.write(`PASS ${name}\n`);
}
function game(saved?: unknown) {
  const sim = new Simulation(saved),
    life = new OfficeLife(sim),
    politics = new OfficePolitics(sim),
    pressure = new OfficePressure(sim);
  sim.setOfficeSync(() => {
    life.sync();
    politics.sync();
    pressure.sync();
  });
  return { sim, life, politics, pressure };
}
function next(sim: Simulation) {
  if (sim.state.phase === 'office') sim.endDay();
  sim.goHome();
  sim.nextDay();
  if (sim.state.phase === 'ending') sim.continueEndless();
}
function core(g: ReturnType<typeof game>) {
  return g.pressure.getSnapshot().projects.find((p) => !p.stretch && p.status === 'active')!;
}
function work(
  g: ReturnType<typeof game>,
  projectId: string,
  stageId: string,
  approach: 'rush' | 'focused' | 'careful' = 'focused',
  quality = 1,
) {
  return g.pressure.act({ type: 'work', projectId, stageId, approach, quality });
}

test('a complete client project respects dependencies and pays once', () => {
  const g = game(),
    p = core(g);
  assert.equal(p.deadlineDay, 3);
  assert.equal(p.deadlineMinute, 900);
  assert.equal(work(g, p.id, 'stage-2').ok, false);
  assert.equal(work(g, p.id, 'stage-1').ok, true);
  assert.equal(core(g).setback.status, 'active');
  assert.equal(g.pressure.act({ type: 'resolve', projectId: p.id, choice: 'verify' }).ok, true);
  assert.equal(
    work(g, p.id, 'stage-2').ok,
    false,
    'The client has not supplied the second-day input.',
  );
  next(g.sim);
  g.sim.tick(90);
  assert.equal(work(g, p.id, 'stage-2').ok, true);
  assert.equal(work(g, p.id, 'stage-3').ok, true);
  assert.equal(core(g).deliverable, true);
  const before = g.sim.state.money,
    result = g.pressure.act({ type: 'deliver', projectId: p.id });
  assert.equal(result.ok, true);
  assert.equal(g.sim.state.money - before, 120);
  assert.equal(g.pressure.getSnapshot().history.length, 1);
  const after = g.sim.state.money;
  assert.equal(g.pressure.act({ type: 'deliver', projectId: p.id }).ok, false);
  g.pressure.sync();
  assert.equal(g.sim.state.money, after);
  const resumed = game(JSON.parse(g.sim.save()));
  assert.equal(resumed.pressure.getSnapshot().history.length, 1);
  assert.equal(resumed.pressure.act({ type: 'deliver', projectId: p.id }).ok, false);
  assert.equal(resumed.sim.state.money, after);
});

test('rushed work needs an actual revision and process review', () => {
  const g = game(),
    id = core(g).id;
  assert.equal(work(g, id, 'stage-1', 'rush', 0.9).ok, true);
  const stage = core(g).stages[0];
  assert.equal(stage.status, 'rework');
  assert.equal(stage.quality, 0.72);
  assert.equal(core(g).debt, 3);
  assert.equal(g.pressure.act({ type: 'review', projectId: id }).ok, true);
  assert.equal(core(g).debt, 0);
  assert.equal(core(g).stages[0].status, 'rework');
  assert.equal(work(g, id, 'stage-1', 'careful', 0.85).ok, true);
  assert.equal(core(g).stages[0].status, 'complete');
  assert.ok(core(g).stages[0].quality > 0.72);
  assert.equal(work(g, id, 'stage-1', 'rush', 0.1).ok, false, 'Completed stages cannot farm XP.');
});

test('deadline misses settle on clock and early departure exactly once', () => {
  const g = game(),
    id = core(g).id;
  next(g.sim);
  next(g.sim);
  const standing = g.pressure.getSnapshot().standing;
  g.sim.tick(360);
  assert.equal(g.pressure.getSnapshot().projects.find((p) => p.id === id)!.status, 'missed');
  assert.equal(g.pressure.getSnapshot().standing, standing - 18);
  const stable = g.pressure.getSnapshot().standing;
  g.pressure.sync();
  g.sim.save();
  g.pressure.sync();
  assert.equal(g.pressure.getSnapshot().standing, stable);
  assert.equal(g.pressure.getSnapshot().history.length, 1);
  const early = game();
  next(early.sim);
  next(early.sim);
  early.sim.endDay();
  assert.equal(early.pressure.getSnapshot().history[0].status, 'missed');
});

test('probation provides an affordable recovery route', () => {
  const g = game();
  g.sim.state.pressure!.standing = 30;
  next(g.sim);
  next(g.sim);
  g.sim.endDay();
  next(g.sim);
  const p = core(g);
  assert.match(p.title, /rebuild trust/);
  assert.equal(p.stages.filter((s) => s.status !== 'waived').length, 2);
  assert.equal(p.setback.status, 'resolved');
  const standing = g.pressure.getSnapshot().standing;
  assert.equal(g.pressure.getSnapshot().stretchOffer.available, false);
  assert.equal(work(g, p.id, 'stage-1', 'careful').ok, true);
  assert.equal(work(g, p.id, 'stage-3', 'careful').ok, true);
  assert.equal(g.pressure.act({ type: 'deliver', projectId: p.id }).ok, true);
  assert.equal(g.pressure.getSnapshot().standing, standing + 20);
});

test('new difficulty is queued without rewriting accepted promises', () => {
  const g = game(),
    p = core(g);
  assert.equal(g.pressure.act({ type: 'difficulty', difficulty: 'relaxed' }).ok, true);
  assert.equal(g.pressure.getSnapshot().difficulty, 'demanding');
  assert.equal(g.pressure.getSnapshot().pendingDifficulty, 'relaxed');
  next(g.sim);
  assert.equal(g.pressure.getSnapshot().difficulty, 'relaxed');
  assert.equal(g.pressure.getSnapshot().pendingDifficulty, null);
  assert.equal(core(g).qualityTarget, p.qualityTarget);
  assert.equal(core(g).deadline, p.deadline);
});

test('fatigue affects real daily work and evening recovery persists once', () => {
  const rested = game(),
    tired = game();
  tired.sim.state.pressure!.fatigue = 80;
  const a = rested.sim.act('inbox', 1),
    b = tired.sim.act('inbox', 1);
  assert.ok(a.quality! > b.quality!);
  assert.equal(pressureWorkPenalty(tired.sim.state.pressure), 0.12);
  tired.sim.endDay();
  tired.sim.goHome();
  const before = tired.sim.state.pressure!.fatigue;
  assert.equal(tired.sim.act('read').ok, true);
  tired.pressure.sync();
  assert.equal(tired.sim.state.pressure!.fatigue, before - 6);
  const once = tired.sim.state.pressure!.fatigue;
  tired.pressure.sync();
  assert.equal(tired.sim.state.pressure!.fatigue, once);
  const resumed = game(JSON.parse(tired.sim.save()));
  assert.equal(resumed.sim.state.pressure!.fatigue, once);
  resumed.sim.nextDay();
  const morning = resumed.sim.state.pressure!.fatigue;
  assert.ok(morning < once);
  resumed.pressure.sync();
  assert.equal(resumed.sim.state.pressure!.fatigue, morning);
});

test('project delegation shares coworker capacity and completes in game time', () => {
  const g = game(),
    id = core(g).id;
  g.sim.state.xp = 610;
  g.sim.state.officeLife!.colleagues.theo.trust = 90;
  const budget = g.sim.state.officeLife!.budget;
  assert.equal(
    g.pressure.act({ type: 'delegate', projectId: id, stageId: 'stage-1', npcId: 'theo' }).ok,
    true,
  );
  assert.equal(g.sim.state.officeLife!.budget, budget - 18);
  assert.equal(core(g).stages[0].status, 'delegated');
  const task = g.sim.state.tasks.find((t) => t.action === 'report')!;
  assert.equal(g.life.act({ type: 'delegate', taskId: task.id, npcId: 'theo' }).ok, false);
  assert.equal(g.life.getSnapshot().coworkers.find((n) => n.id === 'theo')!.available, false);
  const job = g.sim.state.pressure!.jobs[0];
  g.sim.tick(job.dueMinute - g.sim.state.minute - 0.1);
  assert.equal(job.status, 'working');
  g.sim.tick(0.1);
  assert.equal(job.status, 'complete');
  assert.equal(core(g).stages[0].status, 'complete');
  const quality = core(g).stages[0].quality;
  g.pressure.sync();
  assert.equal(core(g).stages[0].attempts, 1);
  assert.equal(core(g).stages[0].quality, quality);
});

test('daily delegation blocks project delegation and early clockout interrupts jobs', () => {
  const g = game(),
    id = core(g).id;
  g.sim.state.xp = 610;
  const task = g.sim.state.tasks.find((t) => t.action === 'archive')!;
  assert.equal(g.life.act({ type: 'delegate', taskId: task.id, npcId: 'theo' }).ok, true);
  assert.equal(
    g.pressure.act({ type: 'delegate', projectId: id, stageId: 'stage-1', npcId: 'theo' }).ok,
    false,
  );
  assert.equal(
    g.pressure.act({ type: 'delegate', projectId: id, stageId: 'stage-1', npcId: 'jules' }).ok,
    true,
  );
  const job = g.sim.state.pressure!.jobs[0];
  g.sim.endDay();
  assert.equal(job.status, 'interrupted');
  assert.equal(core(g).stages[0].attempts, 0);
  next(g.sim);
  assert.equal(g.sim.state.pressure!.jobs[0].status, 'interrupted');
});

test('scope cuts preserve work, reduce reward and cannot be re-expanded after starting', () => {
  const g = game(),
    id = core(g).id;
  assert.equal(g.pressure.act({ type: 'scope', projectId: id, scope: 'bold' }).ok, true);
  assert.equal(core(g).stages[3].status, 'locked');
  assert.equal(work(g, id, 'stage-1', 'focused', 0.8).ok, true);
  assert.equal(core(g).stages[0].status, 'rework');
  assert.equal(g.pressure.act({ type: 'scope', projectId: id, scope: 'lean' }).ok, true);
  assert.equal(core(g).stages[0].status, 'complete');
  assert.equal(core(g).stages[3].status, 'waived');
  assert.equal(core(g).stages[1].status, 'waived');
  assert.equal(core(g).setback.status, 'active');
  assert.equal(g.pressure.act({ type: 'resolve', projectId: id, choice: 'verify' }).ok, true);
  assert.equal(core(g).reward, 78);
  assert.equal(g.pressure.act({ type: 'scope', projectId: id, scope: 'bold' }).ok, false);
});

test('specialist review and extension impose exact nonrepeatable costs', () => {
  const g = game(),
    id = core(g).id;
  work(g, id, 'stage-1');
  const budget = g.sim.state.officeLife!.budget;
  assert.equal(g.pressure.act({ type: 'resolve', projectId: id, choice: 'specialist' }).ok, true);
  assert.equal(g.sim.state.officeLife!.budget, budget - 25);
  assert.equal(core(g).debt, 2);
  assert.equal(g.pressure.act({ type: 'resolve', projectId: id, choice: 'specialist' }).ok, false);
  const standing = g.pressure.getSnapshot().standing;
  assert.equal(g.pressure.act({ type: 'extend', projectId: id }).ok, true);
  assert.equal(core(g).deadlineDay, 4);
  assert.equal(core(g).reward, 102);
  assert.equal(g.pressure.getSnapshot().standing, standing - 5);
  assert.equal(g.pressure.act({ type: 'extend', projectId: id }).ok, false);
});

test('late actions and invalid results cannot bypass deadline or mutate work', () => {
  const g = game(),
    id = core(g).id;
  const before = JSON.stringify(g.sim.state.pressure);
  assert.equal(work(g, id, 'stage-1', 'focused', NaN).ok, false);
  assert.equal(JSON.stringify(g.sim.state.pressure), before);
  assert.equal(work(g, id, 'stage-1', 'focused', 2).ok, false);
  assert.equal(work(g, id, 'stage-1', 'focused', -0.1).ok, false);
  next(g.sim);
  next(g.sim);
  g.sim.tick(355);
  assert.equal(g.pressure.act({ type: 'deliver', projectId: id }).ok, false);
  const r = work(g, id, 'stage-1', 'focused', 1);
  assert.equal(r.ok, true);
  assert.match(r.title, /deadline passed/);
  assert.equal(g.pressure.getSnapshot().history[0].status, 'missed');
  assert.equal(g.pressure.act({ type: 'extend', projectId: id }).ok, false);
});

test('legacy saves start next shift and malformed pressure remains bounded', () => {
  const old = new Simulation();
  old.state.minute = 900;
  const saved = JSON.parse(old.save());
  delete saved.pressure;
  const g = game(saved);
  assert.equal(g.pressure.getSnapshot().active, false);
  assert.equal(g.pressure.getSnapshot().startsDay, 2);
  assert.equal(g.pressure.getSnapshot().projects.length, 0);
  next(g.sim);
  assert.equal(g.pressure.getSnapshot().projects.length, 1);
  const clean = sanitizePressure(
    {
      version: 4,
      fatigue: Infinity,
      standing: -100,
      projects: [{ id: 'bad', stages: [] }],
      jobs: [{ id: 'ghost', projectId: 'absent' }],
      journal: Array.from({ length: 70 }, (_, i) => ({ id: `n${i}`, body: 'x'.repeat(2000) })),
    },
    2,
    'office',
    540,
  );
  assert.equal(clean.fatigue, 0);
  assert.equal(clean.standing, 0);
  assert.equal(clean.projects.length, 0);
  assert.equal(clean.jobs.length, 0);
  assert.equal(clean.journal.length, 40);
  assert.ok(clean.journal.every((n) => n.body.length <= 600));
});

test('perfect rushing remains viable but creates review debt and fatigue', () => {
  const g = game(),
    id = core(g).id;
  assert.equal(work(g, id, 'stage-1', 'rush', 1).ok, true);
  assert.equal(core(g).stages[0].status, 'complete');
  assert.equal(core(g).stages[0].quality, 0.82);
  assert.equal(core(g).debt, 2);
  assert.equal(g.pressure.getSnapshot().fatigue, 10);
  g.sim.state.pressure!.projects[0].debt = 9;
  assert.equal(
    core(g).estimatedMinutes,
    205,
    'Two stages, a40min problem, three25minreviews and10minhandover.',
  );
});

test('an actual after-hours promise adds fatigue only once', () => {
  const g = game();
  next(g.sim);
  const evening = g.life.getSnapshot().cases.find((c) => c.id.includes('dinner-or-deadline'))!;
  assert.ok(evening);
  assert.equal(g.life.act({ type: 'case', id: evening.id, choice: 'stay-late' }).ok, true);
  g.sim.endDay();
  const before = g.sim.state.pressure!.fatigue;
  g.sim.goHome();
  assert.equal(g.sim.state.minute, 1170);
  assert.equal(g.sim.state.pressure!.fatigue, before + 6);
  g.pressure.sync();
  assert.equal(g.sim.state.pressure!.fatigue, before + 6);
  const resumed = game(JSON.parse(g.sim.save()));
  assert.equal(resumed.sim.state.pressure!.fatigue, before + 6);
});
process.stdout.write(`\n${count} pressure checks passed.\n`);
