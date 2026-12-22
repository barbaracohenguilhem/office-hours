import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOfficeLegacy,
  buildStudioLegacy,
  sanitizeOfficeLegacy,
  legacyBonus,
  applyOfficeLegacyToStudio,
  studioNewsEcho,
} from '../src/career-bridge.ts';
import { StudioEngine } from '../src/studio-engine.ts';

function sampleOfficeSave() {
  return {
    name: 'Sam',
    characterColor: '#416b84',
    day: 6,
    careerIndex: 2,
    money: 2450,
    officeLife: {
      morale: 74,
      confidence: 68,
      bonds: { 'maya-theo': 64 },
      colleagues: {
        maya: { trust: 62, rivalry: 12, mood: 78 },
        theo: { trust: 26, rivalry: 28, mood: 48 },
        jules: { trust: 58, rivalry: 10, mood: 72 },
        leon: { trust: 54, rivalry: 15, mood: 66 },
      },
      journal: [{ id: 'j1', day: 5, title: 'Shared credit', body: 'You put Maya’s name on the deck.' }],
    },
    pressure: {
      standing: 74,
      projects: [{ id: 'p1', title: 'Harbor Launch', status: 'delivered' }],
      history: [{ id: 'p1', title: 'Harbor Launch', status: 'delivered' }],
    },
    personalLife: {
      value: 'craft',
      home: { pet: true },
      memories: [{ id: 'm1', day: 3, title: 'Two mugs', body: 'Shared coffee before stand-up.' }],
      moments: {
        shelf: {
          maya: { day: 2, beat: 0, answer: 'listen', used: 1 },
          theo: { day: 4, beat: 1, answer: 'share', used: 0 },
        },
      },
    },
    afterHours: {
      memories: [{ id: 'e1', day: 5, title: 'Rainy walk home', body: 'Picked up soup for the week.' }],
    },
  };
}

test('buildOfficeLegacy extracts player identity, keepsakes, memories, and delivered work safely', () => {
  const legacy = buildOfficeLegacy(sampleOfficeSave());
  assert.ok(legacy);
  assert.equal(legacy.playerName, 'Sam');
  assert.equal(legacy.playerColor, '#416b84');
  assert.equal(legacy.day, 6);
  assert.equal(legacy.roleTitle, 'Senior Associate');
  assert.equal(legacy.valueLabel, 'Craft');
  assert.equal(legacy.deliveredCount, 1);
  assert.deepEqual(legacy.deliveredTitles, ['Harbor Launch']);
  assert.equal(legacy.keepsakes.length, 2);
  assert.equal(legacy.keepsakes[0].person, 'maya');
  assert.equal(legacy.keepsakes[0].used, true);
  assert.equal(legacy.keepsakes[1].person, 'theo');
  assert.equal(legacy.keepsakes[1].used, false);
  assert.equal(legacy.memories.length, 3);
  assert.equal(legacy.mayaTheoBond, 64);
  assert.equal(legacy.pet, true);
});

test('buildOfficeLegacy and buildStudioLegacy degrade cleanly on missing or corrupt inputs', () => {
  assert.equal(buildOfficeLegacy(null), null);
  assert.equal(buildOfficeLegacy('{bad json'), null);
  assert.equal(buildOfficeLegacy({}), null);
  assert.equal(buildStudioLegacy(undefined), null);
  assert.equal(buildStudioLegacy('not-json'), null);
  assert.equal(sanitizeOfficeLegacy({ version: 2 }), undefined);
});

test('StudioEngine applies fresh Office legacy, persists it across save/restore, and caps bonuses', () => {
  const legacy = buildOfficeLegacy(sampleOfficeSave())!;
  const bonus = legacyBonus(legacy);
  assert.ok(bonus.cash > 0 && bonus.cash <= 300);
  assert.ok(bonus.reputation > 0 && bonus.reputation <= 8);

  const engine = new StudioEngine(undefined, 'Canal Street Studio', legacy);
  const founder = engine.state.workers.find(w => w.founder)!;
  assert.equal(founder.name, 'Sam');
  assert.equal(founder.color, '#416b84');
  assert.equal(engine.state.cash, 1400 + bonus.cash);
  assert.equal(engine.state.reputation, 38 + bonus.reputation);
  assert.equal(engine.state.legacy?.keepsakes.length, 2);
  const mayaBond = engine.state.life.bonds.find(b => b.a === 'founder' && b.b === 'maya')!;
  const theoBond = engine.state.life.bonds.find(b => b.a === 'founder' && b.b === 'theo')!;
  assert.ok(mayaBond.trust > 55, 'warm Office trust with Maya carries upward');
  assert.ok(theoBond.trust < 50, 'lower Office trust with Theo carries downward');

  const raw = engine.save();
  const reloaded = new StudioEngine(raw);
  assert.equal(reloaded.state.name, 'Canal Street Studio');
  assert.equal(reloaded.state.workers.find(w => w.founder)?.name, 'Sam');
  assert.equal(reloaded.state.legacy?.keepsakes.length, 2);
  assert.equal(reloaded.state.legacy?.memories.length, 3);
});

test('sync-legacy action updates an active Studio run without resetting cash or duplicating logs', () => {
  const engine = new StudioEngine(undefined, 'Independent Loft');
  const startCash = engine.state.cash;
  const startRep = engine.state.reputation;
  const legacy = buildOfficeLegacy(sampleOfficeSave())!;

  const r1 = engine.act({ type: 'sync-legacy', legacy });
  assert.equal(r1.ok, true);
  assert.equal(engine.state.cash, startCash);
  assert.equal(engine.state.reputation, startRep);
  assert.equal(engine.state.legacy?.keepsakes.length, 2);
  const countAfterFirst = engine.state.logs.length;

  const r2 = engine.act({ type: 'sync-legacy', legacy });
  assert.equal(r2.ok, true);
  assert.match(r2.message, /Already up to date/);
  assert.equal(engine.state.logs.length, countAfterFirst);
});

test('buildStudioLegacy summarizes an active Studio run for Office Life title screen', () => {
  const engine = new StudioEngine(undefined, 'Riverbank Design');
  const summary = buildStudioLegacy(engine.save());
  assert.ok(summary);
  assert.equal(summary.studioName, 'Riverbank Design');
  assert.equal(summary.day, 1);
  assert.equal(summary.teamSize, 1);
  assert.equal(summary.cash, 1400);
});

test('buildStudioLegacy and studioNewsEcho surface delivered work, team, and culture back to Office Life', () => {
  assert.equal(studioNewsEcho(null), null);
  const rich = buildStudioLegacy({
    name: 'Canal Street Studio',
    day: 4,
    cash: 2150,
    delivered: 2,
    revenue: 3200,
    reputation: 54,
    phase: 'playing',
    workers: [
      { id: 'founder', name: 'Sam', founder: true },
      { id: 'maya', name: 'Maya', founder: false },
      { id: 'theo', name: 'Theo', founder: false },
    ],
    projects: [
      {
        status: 'delivered',
        brief: { client: 'Common Ground Café', title: 'Neighborhood identity' },
      },
      {
        status: 'active',
        brief: { client: 'Saffron Market', title: 'Launch campaign' },
      },
    ],
    logs: [{ id: 'log-9', title: 'Delivered Common Ground Café', text: 'The client loved the print kit.', kind: 'good' }],
    stories: { culture: { care: 1, craft: 4, voice: 2 } },
  })!;
  assert.equal(rich.cultureLabel, 'Craft');
  assert.deepEqual(rich.teamNames, ['Maya', 'Theo']);
  assert.deepEqual(rich.deliveredTitles, ['Neighborhood identity (Common Ground Café)']);
  assert.deepEqual(rich.activeTitles, ['Launch campaign (Saffron Market)']);

  const officeEcho = studioNewsEcho(rich)!;
  assert.equal(officeEcho.tone, 'proud');
  assert.match(officeEcho.headline, /2 commissions delivered/);
  assert.match(officeEcho.body, /Neighborhood identity \(Common Ground Café\)/);
  assert.match(officeEcho.body, /craft/i);

  const coworkerEcho = studioNewsEcho(rich, 'Maya')!;
  assert.match(coworkerEcho.headline, /Maya heard about your delivery/);
  assert.match(coworkerEcho.body, /Canal Street Studio/);
});

