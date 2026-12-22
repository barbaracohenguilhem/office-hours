import assert from 'node:assert/strict';
import test from 'node:test';
import { StudioEngine } from '../src/studio-engine.ts';

const bond = (e: StudioEngine, a = 'founder', b = 'maya') =>
  e.state.life.bonds.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a))!;
const starter = (e: StudioEngine) => e.state.projects.find((p) => p.id === 'starter-project')!;
const team = () => {
  const e = new StudioEngine();
  assert.equal(e.act({ type: 'hire', id: 'maya' }).ok, true);
  e.act({ type: 'assign', workerId: 'maya', projectId: 'starter-project' });
  return e;
};
const next = (e: StudioEngine) => {
  e.tick(480);
  assert.equal(e.act({ type: 'next-day' }).ok, true);
};

test('client relationships reflect paid promises, return invitations and frozen signed terms', () => {
  const e = new StudioEngine();
  assert.equal(e.state.life.clients.length, 9);
  e.tick(300);
  assert.equal(e.act({ type: 'deliver', projectId: 'starter-project' }).ok, true);
  const c = e.state.life.clients.find((c) => c.name === 'Common Ground Café')!;
  assert.equal(c.delivered, 1);
  assert.ok(c.trust >= 56 && c.trust <= 60);
  assert.equal(c.lastDeliveryDay, 1);
  next(e);
  assert.equal(e.state.briefs.filter((b) => !b.flagship).length, 3);
  const brief = e.state.briefs.find((b) => b.returning)!;
  assert.equal(brief.client, c.name);
  assert.equal(c.invitationDay, 2);
  const preview = e.previewBid(brief.id, 'full', 'balanced')!;
  assert.match(preview.reason, /preference matched \+2/);
  assert.equal(
    e.act({ type: 'bid', briefId: brief.id, scope: 'full', approach: 'balanced' }).ok,
    true,
  );
  const p = e.state.projects.find((p) => p.brief.id === brief.id)!;
  const terms = [p.fee, p.requiredQuality, p.deadline, p.workTotal, p.brief.rivalScore];
  c.trust = 100;
  next(e);
  assert.equal(
    e.state.briefs.some((b) => b.returning && b.client === c.name),
    false,
  );
  assert.deepEqual([p.fee, p.requiredQuality, p.deadline, p.workTotal, p.brief.rivalScore], terms);
});
test('misses and extensions damage client trust once; loyalty pitch bonuses stay bounded', () => {
  const e = new StudioEngine(),
    p = starter(e),
    c = e.state.life.clients[0];
  e.act({ type: 'negotiate', projectId: p.id });
  assert.equal(c.trust, 47);
  e.act({ type: 'negotiate', projectId: p.id });
  assert.equal(c.trust, 47);
  p.deadline = 10;
  e.tick(10);
  assert.equal(c.trust, 33);
  assert.equal(c.lost, 1);
  e.tick(10);
  assert.equal(c.lost, 1);
  const b = e.state.briefs[0],
    client = e.state.life.clients.find((c) => c.name === b.client)!;
  client.trust = 50;
  const score = e.previewBid(b.id, 'full', 'balanced')!.score;
  client.trust = 0;
  assert.equal(score - e.previewBid(b.id, 'full', 'balanced')!.score, 4);
  client.trust = 100;
  assert.equal(e.previewBid(b.id, 'full', 'balanced')!.score - score, 6);
});
test('rivals remember actual pitch results and evolve exactly once on opening each day', () => {
  const e = new StudioEngine(),
    b = e.state.briefs[0],
    r = e.state.life.rivals.find((r) => r.name === b.rival)!;
  assert.equal(e.act({ type: 'bid', briefId: b.id, scope: 'full', approach: 'balanced' }).ok, true);
  assert.equal(r.lost, 1);
  e.state.reputation = 0;
  e.state.workers[0].skills.analysis = 1;
  const lose = e.state.briefs.find((b) => b.skill === 'analysis')!;
  const rival = e.state.life.rivals.find((r) => r.name === lose.rival)!;
  e.act({ type: 'bid', briefId: lose.id, scope: 'premium', approach: 'quality' });
  assert.equal(rival.won, 1);
  next(e);
  const momentum = e.state.life.rivals.map((r) => r.momentum),
    offers = e.state.briefs.map((b) => b.rivalScore);
  e.tick(60);
  const load = new StudioEngine(e.save());
  assert.deepEqual(
    load.state.life.rivals.map((r) => r.momentum),
    momentum,
  );
  assert.deepEqual(
    load.state.briefs.map((b) => b.rivalScore),
    offers,
  );
  assert.equal(load.state.life.lastRivalDay, 2);
  assert.ok(
    load.state.life.rivals.every(
      (r) =>
        (r.momentum >= -4 && r.momentum <= 8 && r.lastMove.includes('day 2')) ||
        r.lastMove.includes('yesterday'),
    ),
  );
});
test('actual collaborators gain trust; crunch strains relationships and idle assignment does nothing', () => {
  const balanced = team(),
    crunch = team();
  crunch.act({ type: 'policy', policy: 'crunch' });
  balanced.tick(60);
  crunch.tick(60);
  assert.ok(bond(balanced).trust > 50);
  assert.ok(bond(crunch).trust < 50);
  assert.ok(Math.abs(bond(balanced).sharedMinutes - 60) < 1e-6);
  assert.ok((starter(balanced).contributions?.founder ?? 0) > 5);
  assert.ok((starter(balanced).contributions?.maya ?? 0) > 5);
  const paused = team();
  paused.act({ type: 'break', workerId: 'maya' });
  paused.tick(60);
  assert.equal(bond(paused).trust, 50);
  assert.equal(bond(paused).sharedMinutes, 0);
});
test('trust changes real pace and quality but a last-minute assignment cannot claim shared success', () => {
  const high = team(),
    low = team();
  bond(high).trust = 100;
  bond(low).trust = 0;
  high.tick(60);
  low.tick(60);
  assert.ok(starter(high).workDone > starter(low).workDone * 1.15);
  assert.ok(
    starter(high).qualitySum / starter(high).qualityWeight >
      starter(low).qualitySum / starter(low).qualityWeight,
  );
  const swapped = team();
  swapped.act({ type: 'assign', workerId: 'maya', projectId: null });
  swapped.tick(299);
  assert.equal(starter(swapped).status, 'review');
  swapped.state.workers.find((w) => w.id === 'maya')!.projectId = 'starter-project';
  const old = bond(swapped).trust,
    morale = swapped.state.workers.find((w) => w.id === 'maya')!.morale;
  swapped.act({ type: 'deliver', projectId: 'starter-project' });
  assert.equal(bond(swapped).trust, old);
  assert.equal(swapped.state.workers.find((w) => w.id === 'maya')!.morale, morale);
  const shared = team();
  shared.tick(150);
  const oldShared = bond(shared).trust;
  shared.act({ type: 'assign', workerId: 'founder', projectId: null });
  shared.act({ type: 'assign', workerId: 'maya', projectId: null });
  shared.act({ type: 'deliver', projectId: 'starter-project' });
  assert.equal(bond(shared).trust, oldShared + 4);
});
test('training pauses only its worker, resumes held work and survives a reload without duplicate rewards', () => {
  const e = team(),
    maya = e.state.workers.find((w) => w.id === 'maya')!;
  assert.equal(e.act({ type: 'train', workerId: 'maya', skill: 'analysis' }).ok, true);
  assert.equal(e.state.minute, 0);
  assert.equal(e.state.cash, 1150);
  e.tick(30);
  assert.equal(maya.skills.analysis, 4);
  assert.equal(starter(e).contributions?.maya, undefined);
  assert.ok(starter(e).workDone > 4);
  assert.equal(maya.projectId, 'starter-project');
  const loaded = new StudioEngine(e.save());
  loaded.tick(29);
  assert.equal(loaded.state.workers.find((w) => w.id === 'maya')!.skills.analysis, 4);
  loaded.tick(1);
  assert.equal(loaded.state.workers.find((w) => w.id === 'maya')!.skills.analysis, 4.5);
  assert.equal(loaded.state.life.sessions.length, 0);
  loaded.tick(10);
  assert.ok((starter(loaded).contributions?.maya ?? 0) > 0);
  assert.equal(loaded.act({ type: 'train', workerId: 'maya', skill: 'design' }).ok, false);
  const reloaded = new StudioEngine(loaded.save());
  assert.equal(reloaded.state.workers.find((w) => w.id === 'maya')!.skills.analysis, 4.5);
  reloaded.tick(60);
  assert.equal(reloaded.state.workers.find((w) => w.id === 'maya')!.skills.analysis, 4.5);
});
test('session completion and work are consistent across coarse and fine time steps', () => {
  const a = team();
  a.act({ type: 'train', workerId: 'maya', skill: 'design' });
  const b = new StudioEngine(a.save());
  a.tick(95);
  for (let i = 0; i < 95; i++) b.tick(1);
  assert.ok(Math.abs(starter(a).workDone - starter(b).workDone) < 1e-9);
  assert.ok(Math.abs(starter(a).qualitySum - starter(b).qualitySum) < 1e-9);
  assert.deepEqual(a.state.workers, b.state.workers);
  assert.deepEqual(a.state.life.sessions, b.state.life.sessions);
  assert.deepEqual(a.state.life.bonds, b.state.life.bonds);
});
test('busy, cost, daily use and closing gates are authoritative without charging rejected actions', () => {
  const e = team();
  assert.equal(e.act({ type: 'train', workerId: 'founder', skill: 'design' }).ok, true);
  const cash = e.state.cash;
  assert.equal(e.act({ type: 'manual', projectId: 'starter-project', quality: 1 }).ok, false);
  assert.equal(e.act({ type: 'train', workerId: 'founder', skill: 'people' }).ok, false);
  assert.equal(e.act({ type: 'assign', workerId: 'founder', projectId: null }).ok, false);
  assert.equal(e.act({ type: 'break', workerId: 'founder' }).ok, false);
  assert.equal(e.state.cash, cash);
  assert.equal(e.act({ type: 'train', workerId: 'maya', skill: 'design' }).ok, true);
  assert.equal(e.act({ type: 'dismiss', id: 'maya' }).ok, false);
  e.tick(60);
  e.state.minute = 450;
  const before = e.state.cash;
  assert.equal(e.act({ type: 'train', workerId: 'maya', skill: 'people' }).ok, false);
  assert.equal(e.state.cash, before);
  const poor = new StudioEngine();
  poor.state.cash = 89;
  assert.equal(poor.act({ type: 'train', workerId: 'founder', skill: 'analysis' }).ok, false);
  poor.state.cash = 90;
  poor.state.minute = 421;
  assert.equal(poor.act({ type: 'train', workerId: 'founder', skill: 'analysis' }).ok, false);
  assert.equal(poor.state.cash, 90);
});
test('a meeting takes real time, keeps breaks and assignments, and rewards the same pair once per day', () => {
  const e = team();
  assert.equal(e.act({ type: 'bond-session', workerA: 'founder', workerB: 'maya' }).ok, false);
  e.act({ type: 'place', kind: 'meeting', col: 3, row: 2, rotation: 0 });
  e.act({ type: 'break', workerId: 'maya' });
  const old = bond(e).trust,
    morale = e.state.workers[0].morale;
  assert.equal(e.act({ type: 'bond-session', workerA: 'maya', workerB: 'founder' }).ok, true);
  e.tick(44);
  assert.equal(bond(e).trust, old);
  assert.equal(starter(e).workDone, 0);
  const loaded = new StudioEngine(e.save());
  loaded.tick(1);
  assert.equal(bond(loaded).trust, old + 15);
  assert.equal(loaded.state.workers[0].morale, morale + 6);
  assert.equal(loaded.state.workers.find((w) => w.id === 'maya')!.onBreak, true);
  assert.equal(loaded.act({ type: 'bond-session', workerA: 'founder', workerB: 'maya' }).ok, false);
});
test('client-care needs a previous delivered client, takes founder time and has a three-day cooldown', () => {
  const e = new StudioEngine(),
    name = 'Common Ground Café';
  assert.equal(e.act({ type: 'client-care', client: name }).ok, false);
  e.tick(300);
  e.act({ type: 'deliver', projectId: 'starter-project' });
  const c = e.state.life.clients[0];
  const old = c.trust;
  assert.equal(e.act({ type: 'client-care', client: name }).ok, true);
  e.tick(29);
  assert.equal(c.trust, old);
  const loaded = new StudioEngine(e.save());
  loaded.tick(1);
  assert.equal(loaded.state.life.clients[0].trust, Math.min(70, old + 6));
  assert.equal(loaded.act({ type: 'client-care', client: name }).ok, false);
  next(loaded);
  assert.equal(loaded.act({ type: 'client-care', client: name }).ok, false);
});
test('trained skills, morale, fatigue and bonds survive dismissal and rehire', () => {
  const e = team();
  e.act({ type: 'train', workerId: 'maya', skill: 'engineering' });
  e.tick(60);
  const maya = e.state.workers.find((w) => w.id === 'maya')!;
  maya.morale = 31;
  maya.fatigue = 72;
  bond(e).trust = 22;
  assert.equal(e.act({ type: 'dismiss', id: 'maya' }).ok, true);
  const load = new StudioEngine(e.save());
  assert.equal(load.getSnapshot().candidates.find((w) => w.id === 'maya')!.skills.engineering, 2.5);
  assert.equal(load.act({ type: 'hire', id: 'maya' }).ok, true);
  const returning = load.state.workers.find((w) => w.id === 'maya')!;
  assert.equal(returning.skills.engineering, 2.5);
  assert.equal(returning.morale, 31);
  assert.equal(returning.fatigue, 72);
  assert.equal(bond(load).trust, 22);
  assert.equal(load.state.life.alumni.length, 0);
});
test('v7 saves gain remembered clients without rewards or invented collaboration, and malicious sessions are bounded', () => {
  const old = new StudioEngine();
  old.tick(300);
  old.act({ type: 'deliver', projectId: 'starter-project' });
  const raw = JSON.parse(old.save());
  delete raw.life;
  delete raw.projects[0].contributions;
  const e = new StudioEngine(raw);
  assert.equal(e.state.cash, old.state.cash);
  assert.equal(e.state.revenue, old.state.revenue);
  assert.equal(e.state.life.clients[0].delivered, 1);
  assert.equal(e.state.life.clients[0].trust, 56);
  assert.deepEqual(starter(e).contributions, {});
  assert.equal(e.state.life.bonds.find((b) => b.a === 'maya' && b.b === 'theo')!.trust, 38);
  next(e);
  assert.ok(e.state.briefs.some((b) => b.returning));
  const bad = JSON.parse(e.save());
  bad.life.sessions = [
    {
      id: 'broken',
      kind: 'training',
      workerIds: ['founder'],
      starts: 0,
      ends: 100000,
      skill: 'design',
    },
    { id: 'double', kind: 'mediation', workerIds: ['founder', 'founder'], starts: 480, ends: 525 },
  ];
  bad.life.clients[0].trust = 900;
  bad.life.rivals[0].momentum = 900;
  bad.life.bonds[0].trust = -900;
  const load = new StudioEngine(bad);
  assert.equal(load.state.life.sessions.length, 0);
  assert.equal(load.state.life.clients[0].trust, 100);
  assert.equal(load.state.life.rivals[0].momentum, 8);
  assert.equal(load.state.life.bonds[0].trust, 0);
});

test('care never erases earned trust and an active meeting retains its last table', () => {
  const e = new StudioEngine();
  e.tick(300);
  e.act({ type: 'deliver', projectId: 'starter-project' });
  e.act({ type: 'client-care', client: 'Common Ground Café' });
  e.state.life.clients[0].trust = 83;
  e.tick(30);
  assert.equal(e.state.life.clients[0].trust, 83);
  const t = team();
  t.act({ type: 'place', kind: 'meeting', col: 3, row: 2, rotation: 0 });
  const table = t.state.furniture.find((f) => f.kind === 'meeting')!;
  t.act({ type: 'bond-session', workerA: 'maya', workerB: 'founder' });
  assert.equal(t.act({ type: 'sell', id: table.id }).ok, false);
  t.tick(45);
  assert.equal(t.act({ type: 'sell', id: table.id }).ok, true);
});

test('a paid session survives a saved mid-day victory and resumes in endless mode', () => {
  const e = new StudioEngine();
  e.tick(300);
  assert.equal(e.act({ type: 'train', workerId: 'founder', skill: 'design' }).ok, true);
  e.state.delivered = 7;
  e.state.revenue = 7600;
  e.state.reputation = 65;
  assert.equal(e.act({ type: 'deliver', projectId: 'starter-project' }).ok, true);
  assert.equal(e.state.phase, 'won');
  const load = new StudioEngine(e.save());
  assert.equal(load.state.phase, 'won');
  assert.equal(load.state.life.sessions.length, 1);
  load.tick(60);
  assert.equal(load.state.workers[0].skills.design, 6);
  assert.equal(load.act({ type: 'continue' }).ok, true);
  load.tick(60);
  assert.equal(load.state.workers[0].skills.design, 6.5);
  assert.equal(load.state.life.sessions.length, 0);
});

test('fractional game-clock shifts close exactly once and settle a session at closing', () => {
  const e = new StudioEngine();
  e.tick(43.371998123);
  e.tick(480 - e.state.minute);
  assert.equal(e.state.minute, 480);
  assert.equal(e.state.phase, 'review');
  assert.equal(e.state.reviews.length, 1);
  const cash = e.state.cash;
  e.tick(480 - e.state.minute);
  e.tick(0.01);
  assert.equal(e.state.cash, cash);
  assert.equal(e.state.reviews.length, 1);
  const session = new StudioEngine();
  session.state.minute = 419.999999999995;
  assert.equal(session.act({ type: 'train', workerId: 'founder', skill: 'design' }).ok, true);
  starter(session).deadline = 480;
  session.tick(480 - session.state.minute);
  assert.equal(session.state.minute, 480);
  assert.equal(session.state.phase, 'review');
  assert.equal(session.state.life.sessions.length, 0);
  assert.equal(session.state.workers[0].skills.design, 6.5);
  assert.equal(starter(session).status, 'lost');
  assert.equal(session.state.reviews.length, 1);
  const epsilon = new StudioEngine();
  epsilon.state.minute = 480 - 5e-9;
  epsilon.tick(480 - epsilon.state.minute);
  assert.equal(epsilon.state.minute, 480);
  assert.equal(epsilon.state.phase, 'review');
  assert.equal(epsilon.state.reviews.length, 1);
  assert.equal(epsilon.act({ type: 'next-day' }).ok, true);
  assert.equal(epsilon.state.day, 2);
});
