import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { Simulation } from '../src/simulation.ts';
import {
  latestReaction,
  reactionWhy,
  rememberReaction,
  restoreReactions,
} from '../src/world-reactions.ts';

function game(saved?: unknown) {
  const sim = new Simulation(saved),
    life = new OfficeLife(sim),
    pressure = new OfficePressure(sim);
  sim.setOfficeSync(() => {
    life.sync();
    pressure.sync();
  });
  return { sim, life, pressure };
}
function next(sim: Simulation) {
  sim.endDay();
  sim.goHome();
  sim.nextDay();
}

test('practical help gives a causal greeting with actual trust and morale changes', () => {
  const { sim, life } = game(),
    trust = sim.state.officeLife!.colleagues.maya.trust,
    morale = sim.state.officeLife!.morale;
  assert.equal(life.act({ type: 'chat', npcId: 'maya', topic: 'help' }).ok, true);
  const greeting = life.getSnapshot().coworkers.find((c) => c.id === 'maya')!.reaction!;
  assert.match(greeting.cause, /Practical help/);
  assert.equal(greeting.delta, sim.state.officeLife!.colleagues.maya.trust - trust);
  assert.equal(greeting.delta, 8);
  assert.equal(latestReaction(sim.state, 'team')!.delta, sim.state.officeLife!.morale - morale);
  assert.match(reactionWhy(greeting), /Trust \+8/);
  const before = JSON.stringify(sim.state);
  life.getSnapshot();
  life.getSnapshot();
  assert.equal(
    JSON.stringify(sim.state),
    before,
    'reading greetings must not change trust or award rewards',
  );
  assert.equal(life.act({ type: 'chat', npcId: 'maya', topic: 'help' }).ok, false);
  assert.equal(latestReaction(sim.state, 'maya')!.id, greeting.id);
});

test('a choice that loses trust changes the greeting and records its actual cause', () => {
  const { sim, life } = game(),
    c = life.getSnapshot().cases[0],
    before = sim.state.officeLife!.colleagues.maya.trust;
  assert.equal(life.act({ type: 'case', id: c.id, choice: 'blame-maya' }).ok, true);
  const greeting = latestReaction(sim.state, 'maya')!;
  assert.match(greeting.cause, /Tell Morgan that Maya lost the file/);
  assert.equal(greeting.delta, sim.state.officeLife!.colleagues.maya.trust - before);
  assert.equal(greeting.delta, -12);
  assert.match(greeting.line, /keeping a little more/);
  const restored = game(JSON.parse(sim.save()));
  assert.equal(
    restored.life.getSnapshot().coworkers.find((c) => c.id === 'maya')!.reaction!.id,
    greeting.id,
  );
});

test('capped stats report applied changes, not the advertised amount', () => {
  const { sim, life } = game();
  sim.state.officeLife!.colleagues.maya.trust = 99;
  sim.state.officeLife!.morale = 100;
  life.act({ type: 'chat', npcId: 'maya', topic: 'help' });
  assert.equal(latestReaction(sim.state, 'maya')!.delta, 1);
  assert.equal(latestReaction(sim.state, 'team'), undefined);
});

test('client extension is a readable follow-up and cannot be replayed', () => {
  const { sim, life, pressure } = game(),
    p = pressure.getSnapshot().projects[0],
    before = pressure.getSnapshot().standing;
  assert.equal(pressure.act({ type: 'extend', projectId: p.id }).ok, true);
  const receipt = latestReaction(sim.state, `client:${p.client}`)!;
  assert.equal(receipt.delta, pressure.getSnapshot().standing - before);
  assert.equal(receipt.delta, -5);
  assert.match(receipt.line, new RegExp(p.title));
  const mail = life.getSnapshot().messages.find((m) => m.id === receipt.id)!;
  assert.ok(mail);
  assert.equal(mail.read, false);
  assert.equal(life.act({ type: 'read', id: receipt.id }).ok, true);
  assert.equal(life.getSnapshot().messages.find((m) => m.id === receipt.id)!.read, true);
  const count = sim.state.reactions!.entries.length;
  assert.equal(pressure.act({ type: 'extend', projectId: p.id }).ok, false);
  pressure.sync();
  life.getSnapshot();
  assert.equal(sim.state.reactions!.entries.length, count);
  const restored = game(JSON.parse(sim.save()));
  assert.equal(restored.life.getSnapshot().messages.find((m) => m.id === receipt.id)!.read, true);
});

test('missed delivery names the promise, and reload does not manufacture another complaint', () => {
  const { sim, pressure } = game(),
    p = pressure.getSnapshot().projects[0];
  next(sim);
  next(sim);
  sim.tick(360);
  const receipt = latestReaction(sim.state, `client:${p.client}`)!;
  assert.match(receipt.line, /handover wasn’t ready/);
  assert.equal(receipt.delta, -18);
  const restored = game(JSON.parse(sim.save()));
  restored.pressure.sync();
  assert.equal(restored.sim.state.reactions!.entries.filter((e) => e.id === receipt.id).length, 1);
});

test('kept client promises produce a positive reply without another payout on read', () => {
  const { sim, life, pressure } = game(),
    p = pressure.getSnapshot().projects[0];
  assert.equal(
    pressure.act({
      type: 'work',
      projectId: p.id,
      stageId: 'stage-1',
      approach: 'focused',
      quality: 1,
    }).ok,
    true,
  );
  pressure.act({ type: 'resolve', projectId: p.id, choice: 'verify' });
  next(sim);
  sim.tick(90);
  pressure.act({
    type: 'work',
    projectId: p.id,
    stageId: 'stage-2',
    approach: 'focused',
    quality: 1,
  });
  pressure.act({
    type: 'work',
    projectId: p.id,
    stageId: 'stage-3',
    approach: 'focused',
    quality: 1,
  });
  assert.equal(pressure.act({ type: 'deliver', projectId: p.id }).ok, true);
  const receipt = latestReaction(sim.state, `client:${p.client}`)!;
  assert.equal(receipt.delta, 11);
  assert.match(receipt.line, /work you promised/);
  const money = sim.state.money;
  life.act({ type: 'read', id: receipt.id });
  life.getSnapshot();
  assert.equal(sim.state.money, money);
});

test('old saves do not invent memories; reactions are bounded and sanitized', () => {
  assert.equal(game().sim.state.reactions, undefined);
  assert.equal(restoreReactions(null, 1), undefined);
  const { sim } = game();
  for (let i = 0; i < 30; i++)
    rememberReaction(sim.state, {
      target: 'maya',
      speaker: 'Maya',
      cause: `choice ${i}`,
      detail: 'Actual cause',
      line: 'A greeting',
      metric: 'trust',
      delta: 1,
    });
  assert.equal(sim.state.reactions!.entries.length, 24);
  const restored = game(JSON.parse(sim.save()));
  assert.equal(restored.sim.state.reactions!.entries.length, 24);
  assert.equal(latestReaction(restored.sim.state, 'maya')!.cause, 'choice 29');
  const malformed = restoreReactions(
    {
      entries: [
        { ...sim.state.reactions!.entries[0], line: '<script>test</script>', delta: Infinity },
      ],
    },
    1,
  )!;
  assert.equal(malformed.entries.length, 0);
});

test('morning policy does not take credit for a missed case during rollover', () => {
  const { sim, life } = game();
  sim.state.day = 2;
  sim.state.minute = 540;
  life.sync();
  const policy = sim.state.reactions!.entries.find(
    (e) => e.cause === 'balanced policy · morning workload',
  )!;
  assert.ok(policy);
  assert.equal(policy.target, 'team');
  assert.equal(policy.delta, 3);
  assert.equal(
    sim.state.reactions!.entries.filter((e) => e.cause === 'balanced policy · morning workload')
      .length,
    1,
  );
  life.sync();
  assert.equal(sim.state.reactions!.entries.filter((e) => e.id === policy.id).length, 1);
});
