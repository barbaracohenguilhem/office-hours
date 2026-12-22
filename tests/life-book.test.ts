import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation } from '../src/simulation.ts';
import { PersonalLife } from '../src/personal-life.ts';
import { AfterHours } from '../src/after-hours.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { OfficePolitics } from '../src/office-politics.ts';
import { LifeBookAdapter } from '../src/life-book-adapter.ts';
import { validGame, parseGame } from '../src/save-vault.ts';

function buildSystems(raw?: unknown) {
  const sim = raw ? new Simulation(raw) : new Simulation();
  const life = new OfficeLife(sim);
  const personal = new PersonalLife(sim);
  const evenings = new AfterHours(sim);
  const pressure = new OfficePressure(sim);
  const politics = new OfficePolitics(sim);
  sim.setOfficeSync(() => {
    life.sync();
    politics.sync();
    pressure.sync();
    evenings.sync();
    personal.sync();
  });
  const adapter = new LifeBookAdapter({ sim, personal, evenings, life, pressure, politics });
  return { sim, life, personal, evenings, pressure, politics, adapter };
}

test('loads an existing version 1 save with personalLife and afterHours data without losing or duplicating records', () => {
  const base = buildSystems();
  base.sim.state.day = 3;
  base.sim.state.phase = 'home';
  base.sim.state.minute = 1110;
  base.sim.state.money = 240;

  // Populate personalLife fields
  const pd = base.personal.data;
  pd.day = 3;
  pd.phase = 'home';
  pd.home.pet = true;
  pd.home.petBond = 64;
  pd.projects.push({
    id: 'zine',
    stage: 2,
    sessions: 1,
    total: 5,
    direction: 'Stories about people',
    completed: 0,
    sharedWith: '',
  });
  pd.people.maya.chapter = 2;
  pd.people.maya.support = 3;
  pd.moments.shelf.maya = { day: 1, person: 'maya', beat: 0, answer: 'listen', used: 0 };
  pd.memories.push({
    id: 'mem-1',
    day: 2,
    title: 'A quiet walk',
    body: 'Watched the rain along the canal.',
    kind: 'moment',
  });

  // Populate afterHours fields
  const ah = base.sim.state.afterHours!;
  ah.day = 3;
  ah.phase = 'home';
  ah.reserve = 125;
  ah.chapters.maya = 1;
  ah.chapters.theo = 2;
  ah.mementos = ['craft-0', 'friend-theo'];
  ah.memories.push(
    { id: 'ev-1', day: 2, title: 'Café Afterglow', body: 'Talked with Maya about drawing.' },
    // Duplicate of personalLife memory by day/title/body to verify deduplication
    { id: 'ev-dup', day: 2, title: 'A quiet walk', body: 'Watched the rain along the canal.' },
  );

  const serialized = base.sim.serialize();
  assert.equal(validGame(JSON.parse(serialized), 'office'), true);

  const reloaded = buildSystems(parseGame(serialized, 'office'));
  const snap = reloaded.adapter.getSnapshot();

  // Project stage preserved
  const zine = snap.projects.personalProjects.find((p) => p.id === 'zine');
  assert.equal(zine?.state?.stage, 2);
  assert.equal(zine?.state?.sessions, 1);

  // Personal fund preserved
  assert.equal(snap.projects.reserve, 125);

  // Unified coworker cards preserve both chapters without duplicating 3-chapter trackers
  const maya = snap.people.cast.find((p) => p.id === 'maya')!;
  const theo = snap.people.cast.find((p) => p.id === 'theo')!;
  assert.equal(maya.personalChapter, 2);
  assert.equal(maya.eveningChapters, 1);
  assert.equal(maya.chapterProgress, 2);
  assert.equal(theo.eveningChapters, 2);
  assert.equal(theo.chapterProgress, 2);

  // Unified keepsakes include both windowsill and apartment wall mementos
  const keepsakes = reloaded.adapter.getKeepsakes();
  assert.equal(keepsakes.length, 3);
  assert.ok(keepsakes.some((k) => k.kind === 'windowsill' && k.person === 'maya'));
  assert.ok(keepsakes.some((k) => k.kind === 'memento' && k.id === 'memento-craft-0'));
  assert.ok(keepsakes.some((k) => k.kind === 'memento' && k.id === 'memento-friend-theo'));

  // World keepsake sync helper returns both collections from one source
  const syncData = reloaded.adapter.getWorldKeepsakeSync();
  assert.deepEqual(syncData.windowsill, ['maya']);
  assert.deepEqual(syncData.mementos, ['craft-0', 'friend-theo']);

  // Duplicate memory entry is deduplicated
  const walkEntries = reloaded.adapter.getJournal('all').filter((e) => e.title === 'A quiet walk');
  assert.equal(walkEntries.length, 1);
});

test('aggregates all six narrative logs and filters by All, Personal, People, and Work', () => {
  const { sim, personal, adapter } = buildSystems();
  sim.state.day = 4;

  // 1. Evening diary
  sim.state.diary = [
    {
      day: 3,
      accomplishment: 'Finished the client brief.',
      connection: 'Shared coffee with Maya.',
      tomorrow: 'Review the print proofs.',
    },
  ];
  // 2. Life journal (personal)
  personal.data.memories.push({
    id: 'life-1',
    day: 4,
    title: 'Window herbs sprouted',
    body: 'Basil seedlings caught the morning sun.',
    kind: 'milestone',
  });
  // 3. Evening memories (people)
  sim.state.afterHours!.memories.push({
    id: 'evening-4-jules-kept',
    day: 4,
    title: 'The broken radio',
    body: 'Jules tuned in their grandfather’s station.',
  });
  // 4. Meridian OS Journal (work)
  sim.state.officeLife!.journal.push({
    id: 'office-1',
    day: 3,
    title: 'Shared credit with Theo',
    body: 'Theo appreciated being named on the proposal.',
  });
  // 5. Projects record (work)
  sim.state.pressure!.history.push({
    id: 'proj-1',
    day: 2,
    title: 'Northstar Launch Deck',
    client: 'Northstar',
    status: 'delivered',
    quality: 0.91,
    reward: 180,
    outcome: 'Delivered ahead of the review.',
  });
  // 6. Director selection record (work)
  sim.state.politics!.history.push({
    id: 'verdict-1',
    day: 4,
    winner: 'player',
    winnerName: 'Alex',
    headline: 'Appointed Studio director',
    body: 'The panel backed a sustainable studio platform.',
    scores: [{ id: 'player', name: 'Alex', score: 88 }],
    endorsements: [],
  });

  const all = adapter.getJournal('all');
  const sources = new Set(all.map((e) => e.sourceLabel));
  assert.ok(sources.has('Evening diary'));
  assert.ok(sources.has('Life journal'));
  assert.ok(sources.has('Evening memories'));
  assert.ok(sources.has('Meridian OS'));
  assert.ok(sources.has('Projects'));
  assert.ok(sources.has('Director selection'));

  const personalOnly = adapter.getJournal('personal');
  assert.ok(personalOnly.every((e) => e.category === 'personal'));
  assert.ok(personalOnly.some((e) => e.sourceLabel === 'Evening diary'));
  assert.ok(personalOnly.some((e) => e.sourceLabel === 'Life journal'));

  const peopleOnly = adapter.getJournal('people');
  assert.ok(peopleOnly.every((e) => e.category === 'people'));
  assert.ok(peopleOnly.some((e) => e.title === 'The broken radio'));

  const workOnly = adapter.getJournal('work');
  assert.ok(workOnly.every((e) => e.category === 'work'));
  assert.ok(workOnly.some((e) => e.sourceLabel === 'Meridian OS'));
  assert.ok(workOnly.some((e) => e.sourceLabel === 'Projects'));
  assert.ok(workOnly.some((e) => e.sourceLabel === 'Director selection'));
});

test('write methods update version 1 GameState fields and remain SaveVault-compatible', () => {
  const { sim, adapter } = buildSystems();
  sim.state.day = 2;
  sim.state.phase = 'home';
  sim.state.minute = 1110;
  sim.state.money = 120;

  const r1 = adapter.performHomeRoutine('cook');
  assert.equal(r1.ok, true);
  assert.ok(sim.state.dailyStats.homeActivities.includes('cook'));

  const r2 = adapter.performPersonal({ type: 'start', id: 'garden' });
  assert.equal(r2.ok, true);
  assert.ok(sim.state.personalLife!.projects.some((p) => p.id === 'garden'));

  const r3 = adapter.performEvening({ type: 'reserve', amount: 25 });
  assert.equal(r3.ok, true);
  assert.equal(sim.state.afterHours!.reserve, 25);

  const serialized = sim.serialize();
  const parsed = parseGame(serialized, 'office');
  assert.equal(parsed.version, 1);
  assert.equal(validGame(parsed, 'office'), true);
});
