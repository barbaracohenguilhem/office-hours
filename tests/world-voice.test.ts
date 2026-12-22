import test from 'node:test';
import assert from 'node:assert/strict';
import { Simulation, type GameState } from '../src/simulation.ts';
import { OfficeLife } from '../src/office-life.ts';
import { OfficePressure } from '../src/office-pressure.ts';
import { PersonalLife } from '../src/personal-life.ts';
import { FloorEngine } from '../src/floor-engine.ts';
import { StudioEngine } from '../src/studio-engine.ts';
import {
  officeColleagueGreeting,
  officeEmptyDeskStory,
  officeClientPromiseNote,
  officeTeamPulseStory,
  officeMoodBadge,
  contextualCoffeeInvitation,
} from '../src/office-world-voice.ts';
import {
  studioWorkerVoice,
  studioEmptyDeskStory,
  studioClientPromiseQuote,
  studioBondStory,
  studioWorkerStatusTag,
} from '../src/studio-world-voice.ts';

function makeOfficeSim() {
  const sim = new Simulation();
  new OfficeLife(sim);
  new OfficePressure(sim);
  new PersonalLife(sim);
  new FloorEngine(sim);
  return sim;
}

test('office colleague greetings explain trust drops, rivalry, morale, and keepsake warmth', () => {
  const sim = makeOfficeSim();
  const base = officeColleagueGreeting(sim.state, 'maya');
  assert.equal(base.tone, 'steady');
  assert.match(base.greeting, /Morning/);

  // Sharp trust drop + remembered conversation changes Maya's greeting and explains why
  sim.state.officeLife!.colleagues.maya.trust = 28;
  sim.state.officeLife!.colleagues.maya.memories.push({
    id: 'mem-1',
    day: 2,
    title: 'Missed handover',
    body: 'Maya was left carrying the blame when the deck slipped.',
  });
  const strained = officeColleagueGreeting(sim.state, 'maya');
  assert.equal(strained.tone, 'strained');
  assert.match(strained.greeting, /writing/i);
  assert.match(strained.reason, /Maya was left carrying the blame/i);

  // Rivalry changes Theo's greeting
  sim.state.officeLife!.colleagues.theo.rivalry = 52;
  const rival = officeColleagueGreeting(sim.state, 'theo');
  assert.equal(rival.tone, 'guarded');
  assert.match(rival.reason, /Rivalry/i);

  // Low morale explains floor/policy strain for Jules
  sim.state.officeLife!.morale = 38;
  sim.state.officeLife!.policy = 'growth';
  sim.state.floor!.misses = 2;
  const lowMorale = officeColleagueGreeting(sim.state, 'jules');
  assert.equal(lowMorale.tone, 'guarded');
  assert.match(lowMorale.reason, /growth|missed floor/i);

  // High trust + physical keepsake on the shelf lifts Jules's greeting with callback
  const warmSim = makeOfficeSim();
  warmSim.state.officeLife!.morale = 80;
  warmSim.state.officeLife!.colleagues.jules.trust = 78;
  warmSim.state.personalLife!.moments.shelf.jules = { day: 3, person: 'jules', beat: 0, answer: 'listen', used: 1 };
  const warm = officeColleagueGreeting(warmSim.state, 'jules');
  assert.equal(warm.tone, 'warm');
  assert.match(warm.greeting, /night station.*pocket radio/i);
  assert.ok(warm.keepsakeNote && /remembers your evening/i.test(warm.keepsakeNote));
});

test('office empty desks explain why a colleague stepped away', () => {
  const sim = makeOfficeSim();
  const atDesk = officeEmptyDeskStory(sim.state, 'maya', 'maya', 'Working');
  assert.equal(atDesk.isAway, false);

  // Low mood retreat to lounge
  sim.state.officeLife!.colleagues.maya.mood = 38;
  sim.state.officeLife!.morale = 44;
  const lounge = officeEmptyDeskStory(sim.state, 'maya', 'lounge', 'Taking a breather');
  assert.equal(lounge.isAway, true);
  assert.equal(lounge.deskCue, 'tense');
  assert.match(lounge.story, /lounge/i);

  // Maya-Theo strained bond at water cooler
  sim.state.officeLife!.bonds['maya-theo'] = 34;
  const cooler = officeEmptyDeskStory(sim.state, 'theo', 'water', 'At water cooler');
  assert.equal(cooler.isAway, true);
  assert.equal(cooler.deskCue, 'tense');
  assert.match(cooler.story, /Maya and Theo/i);

  // Helping on the floor
  const helping = officeEmptyDeskStory(sim.state, 'jules', 'printer', 'Helping on the floor');
  assert.equal(helping.isAway, true);
  assert.equal(helping.deskCue, 'warm');
  assert.match(helping.story, /floor/i);
});

test('office clients quote earlier promises (recovery, extension, lean scope, deliveries) and team pulse explains morale', () => {
  const sim = makeOfficeSim();
  sim.state.pressure!.projects.push({
    id: 'p-1',
    template: 0,
    title: 'Civic Wayfinding',
    client: 'Northlight Transit',
    brief: 'Signage system',
    stretch: false,
    recovery: false,
    scope: 'full',
    difficulty: 'standard',
    acceptedDay: 1,
    deadlineDay: 3,
    deadlineMinute: 900,
    dependencyDay: 2,
    dependencyMinute: 630,
    status: 'active',
    stages: [],
    debt: 0,
    setback: 'forecast',
    setbackChoice: '',
    extended: false,
    escalated: false,
    reward: 200,
    outcome: '',
  });
  const p = sim.state.pressure!.projects[0];

  // Extension remembered
  p.extended = true;
  const ext = officeClientPromiseNote(sim.state, p.id);
  assert.equal(ext.tone, 'guarded');
  assert.match(ext.quote, /moved the calendar/i);

  // Narrowed scope remembered
  p.extended = false;
  p.scope = 'lean';
  const scope = officeClientPromiseNote(sim.state, p.id);
  assert.equal(scope.tone, 'guarded');
  assert.match(scope.quote, /trimmed/i);

  // Recovery / low standing remembers missed deadline
  p.recovery = true;
  sim.state.pressure!.standing = 34;
  const rec = officeClientPromiseNote(sim.state, p.id);
  assert.equal(rec.tone, 'strained');
  assert.match(rec.reason, /recovery commission/i);

  // Delivered history creates warm repeat note
  const warmSim = makeOfficeSim();
  warmSim.state.pressure!.history.push({
    id: 'h-1',
    day: 2,
    title: 'Harbor Signage',
    outcome: 'Delivered cleanly',
    quality: 0.9,
    reward: 220,
    status: 'delivered',
  });
  const deliv = officeClientPromiseNote(warmSim.state);
  assert.equal(deliv.tone, 'warm');
  assert.match(deliv.quote, /kept your word on Harbor Signage/i);

  // Team pulse explains high vs low morale
  warmSim.state.officeLife!.morale = 80;
  warmSim.state.officeLife!.colleagues.maya.trust = 72;
  warmSim.state.officeLife!.colleagues.theo.trust = 70;
  const warmPulse = officeTeamPulseStory(warmSim.state);
  assert.match(warmPulse.moraleNote, /Lifted by/i);

  sim.state.officeLife!.morale = 40;
  sim.state.officeLife!.policy = 'growth';
  const lowPulse = officeTeamPulseStory(sim.state);
  assert.match(lowPulse.moraleNote, /growth push/i);
});

test('independent studio worker greetings explain resignation danger, crunch, uncredited work, career promises, and craft lift', () => {
  const engine = new StudioEngine();
  assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
  const maya = engine.state.workers.find(w => w.id === 'maya')!;

  // Resignation warning
  maya.morale = 24;
  maya.warningDays = 2;
  engine.state.policy = 'crunch';
  const danger = studioWorkerVoice(engine.state, 'maya');
  assert.equal(danger.tone, 'strained');
  assert.match(danger.greeting, /clearing my desk/i);
  assert.match(danger.moraleReason, /crunch hours/i);
  assert.match(danger.moraleReason, /2\/3/);
  assert.doesNotMatch(danger.whisper, /^[“"]|[”"]$/);

  // Broken career promise
  maya.warningDays = 0;
  maya.morale = 48;
  maya.fatigue = 15;
  engine.state.policy = 'balanced';
  const mayaCareer = engine.state.careers.find(c => c.workerId === 'maya')!;
  mayaCareer.request = {
    id: 'staff-maya-2',
    kind: 'training',
    title: 'Room to refine the craft',
    body: 'Maya wants a design workshop.',
    openedDay: 2,
    dueDay: 4,
    status: 'broken',
    baseline: 0,
    target: 1,
    skill: 'design',
  };
  const broken = studioWorkerVoice(engine.state, 'maya');
  assert.equal(broken.tone, 'guarded');
  assert.match(broken.moraleReason, /career promise/i);

  // Active promised request
  mayaCareer.request.status = 'promised';
  maya.morale = 72;
  const promised = studioWorkerVoice(engine.state, 'maya');
  assert.equal(promised.tone, 'warm');
  assert.match(promised.greeting, /room to refine the craft/i);

  // High morale with Craft policy & kept promise
  mayaCareer.request.status = 'kept';
  maya.morale = 84;
  engine.state.policy = 'craft';
  const craftLift = studioWorkerVoice(engine.state, 'maya');
  assert.equal(craftLift.tone, 'warm');
  assert.match(craftLift.moraleReason, /kept career promise|Craft-first pace/i);
});

test('independent studio empty desks distinguish resigned, rival departure, dismissed, occupied, and spare desks', () => {
  const engine = new StudioEngine();
  const spare = studioEmptyDeskStory(engine.state, 'desk-spare');
  assert.equal(spare.visualKind, 'spare');

  // Hire Maya onto desk-spare
  assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
  const occupied = studioEmptyDeskStory(engine.state, 'desk-spare');
  assert.equal(occupied.visualKind, 'occupied');
  assert.equal(occupied.occupiedBy, 'maya');

  // Dismiss Maya -> desk becomes dismissed story
  assert.equal(engine.act({ type: 'dismiss', id: 'maya' }).ok, true);
  const dismissed = studioEmptyDeskStory(engine.state, 'desk-spare');
  assert.equal(dismissed.visualKind, 'dismissed');
  assert.match(dismissed.title, /Maya/);
  assert.match(dismissed.story, /packed up/i);

  // Resigned teammate story
  const e2 = new StudioEngine();
  assert.equal(e2.act({ type: 'hire', id: 'maya' }).ok, true);
  const m2 = e2.state.workers.find(w => w.id === 'maya')!;
  e2.state.life.alumni.push(m2);
  e2.state.workers = e2.state.workers.filter(w => w.id !== 'maya');
  e2.state.logs.unshift({
    id: 'resign-1',
    day: 4,
    title: 'Maya resigned',
    text: 'Three evenings below 26 morale broke their trust.',
    kind: 'bad',
  });
  const resigned = studioEmptyDeskStory(e2.state, 'desk-spare');
  assert.equal(resigned.visualKind, 'resigned');
  assert.match(resigned.story, /handover note from Day 4/i);

  // Rival engagement departure story with remaining days
  const e3 = new StudioEngine();
  assert.equal(e3.act({ type: 'hire', id: 'maya' }).ok, true);
  const m3 = e3.state.workers.find(w => w.id === 'maya')!;
  e3.state.day = 5;
  e3.state.minute = 0;
  e3.state.life.alumni.push(m3);
  e3.state.workers = e3.state.workers.filter(w => w.id !== 'maya');
  e3.state.stories!.arcs.push({
    id: 'offer-1',
    kind: 'offer',
    step: 2,
    status: 'waiting',
    workerId: 'maya',
    partnerId: 'founder',
    projectId: null,
    client: null,
    rival: 'Form Bureau',
    startedDay: 4,
    nextAt: (5 - 1) * 480 + 3 * 480,
    dueAt: 0,
    path: ['leave', 'departed'],
    memories: [{ day: 5, title: 'Left for a rival engagement', text: 'Maya joined Form Bureau for four days.', tone: 'info' }],
    baseline: 0,
    skill: 'design',
  });
  const rival = studioEmptyDeskStory(e3.state, 'desk-spare');
  assert.equal(rival.visualKind, 'rival');
  assert.match(rival.story, /Form Bureau/);
  assert.match(rival.detail, /3 days/);
});

test('independent studio clients quote earlier promises and bond stories explain trust shifts', () => {
  const engine = new StudioEngine();
  const starter = engine.state.projects[0];
  const clientName = starter.brief.client;

  // Negotiated extension remembered
  assert.equal(engine.act({ type: 'negotiate', projectId: starter.id }).ok, true);
  const ext = studioClientPromiseQuote(engine.state, clientName);
  assert.equal(ext.tone, 'guarded');
  assert.match(ext.quote, /extra time/i);

  // Delivered high quality remembered
  const e2 = new StudioEngine();
  const p2 = e2.state.projects[0];
  p2.status = 'delivered';
  p2.qualitySum = 880;
  p2.qualityWeight = 10;
  p2.requiredQuality = 70;
  const c2 = e2.state.life.clients.find(c => c.name === p2.brief.client)!;
  c2.delivered = 1;
  c2.trust = 74;
  const delivered = studioClientPromiseQuote(e2.state, p2.brief.client);
  assert.equal(delivered.tone, 'warm');
  assert.match(delivered.quote, /88 quality/);

  // Missed deadline remembered
  c2.lost = 1;
  c2.trust = 30;
  p2.status = 'lost';
  const lost = studioClientPromiseQuote(e2.state, p2.brief.client);
  assert.equal(lost.tone, 'strained');
  assert.match(lost.quote, /slipping past its deadline/i);

  // Scope change absorbed remembered
  const e3 = new StudioEngine();
  const p3 = e3.state.projects[0];
  p3.production = {
    version: 1,
    paid: 0,
    stages: [{ id: 'discovery', title: 'Discovery', description: '', skill: 'analysis', workTotal: 20, workDone: 20, qualitySum: 1600, qualityWeight: 20, requiredQuality: 70, status: 'signed', revisions: 0, conceded: false }],
    change: { title: 'Extra layout', body: '', work: 15, fee: 180, status: 'absorb' },
  };
  const absorbed = studioClientPromiseQuote(e3.state, p3.brief.client);
  assert.equal(absorbed.tone, 'warm');
  assert.match(absorbed.quote, /absorbed our late change/i);

  // Pair bond story under Crunch (update existing founder-maya bond)
  assert.equal(e3.act({ type: 'hire', id: 'maya' }).ok, true);
  e3.state.policy = 'crunch';
  const existingBond = e3.state.life.bonds.find(b => (b.a === 'founder' && b.b === 'maya') || (b.a === 'maya' && b.b === 'founder'));
  if (existingBond) {
    existingBond.trust = 32;
    existingBond.sharedMinutes = 90;
  } else {
    e3.state.life.bonds.push({ a: 'founder', b: 'maya', trust: 32, sharedMinutes: 90, lastSocialDay: 1 });
  }
  const bondMsg = studioBondStory(e3.state, 'founder', 'maya');
  assert.match(bondMsg, /32\/100/);
  assert.match(bondMsg, /Crunch/i);
});

test('world voice helpers degrade safely on minimal or legacy state shapes', () => {
  const minimalOffice = {
    officeLife: { colleagues: {}, cases: [], bonds: {} },
    relations: {},
    floor: {},
    pressure: { projects: [], history: [] },
    personalLife: { moments: { shelf: {} } },
  } as unknown as GameState;
  assert.ok(officeColleagueGreeting(minimalOffice, 'maya').greeting.length > 0);
  assert.ok(officeEmptyDeskStory(minimalOffice, 'maya').story.length > 0);
  assert.ok(officeClientPromiseNote(minimalOffice).quote.length > 0);
  assert.ok(officeTeamPulseStory(minimalOffice).moraleNote.length > 0);
});

test('office mood badges eliminate contradictions with voice tone across coworkers', () => {
  const sim = makeOfficeSim();
  // Maya strained despite raw mood 'Steady'
  sim.state.officeLife!.colleagues.maya.trust = 12;
  const mayaVoice = officeColleagueGreeting(sim.state, 'maya');
  assert.deepEqual(officeMoodBadge(mayaVoice, 'Steady'), { label: 'Strained', tone: 'strained' });
  assert.deepEqual(officeMoodBadge(mayaVoice, 'Frustrated'), { label: 'Frustrated', tone: 'strained' });

  // Theo guarded despite raw mood 'Steady'
  sim.state.officeLife!.colleagues.theo.rivalry = 52;
  const theoVoice = officeColleagueGreeting(sim.state, 'theo');
  assert.deepEqual(officeMoodBadge(theoVoice, 'Steady'), { label: 'Guarded', tone: 'guarded' });
  assert.deepEqual(officeMoodBadge(theoVoice, 'Competitive'), { label: 'Competitive', tone: 'guarded' });

  // Jules warm despite raw mood 'Preoccupied'
  sim.state.officeLife!.morale = 80;
  sim.state.officeLife!.colleagues.jules.trust = 78;
  const julesVoice = officeColleagueGreeting(sim.state, 'jules');
  assert.deepEqual(officeMoodBadge(julesVoice, 'Preoccupied'), { label: 'Warm', tone: 'warm' });
  assert.deepEqual(officeMoodBadge(julesVoice, 'Encouraged'), { label: 'Encouraged', tone: 'warm' });

  // Steady tone cleans up 'Preoccupied'
  const steadySim = makeOfficeSim();
  const steadyVoice = officeColleagueGreeting(steadySim.state, 'maya');
  assert.equal(steadyVoice.tone, 'steady');
  assert.deepEqual(officeMoodBadge(steadyVoice, 'Preoccupied'), { label: 'Steady', tone: 'steady' });
});

test('office coworkers react to keepsakes across all tones and quote past promises', () => {
  // Strained Maya with shelf keepsake
  const strainedSim = makeOfficeSim();
  strainedSim.state.officeLife!.colleagues.maya.trust = 10;
  strainedSim.state.personalLife!.moments.shelf.maya = { day: 2, person: 'maya', beat: 0, answer: 'listen', used: 0 };
  const strained = officeColleagueGreeting(strainedSim.state, 'maya');
  assert.equal(strained.tone, 'strained');
  assert.match(strained.greeting, /two mugs/i);
  assert.match(strained.keepsakeNote ?? '', /distance sting/i);

  // Guarded Theo with shelf keepsake
  const guardedSim = makeOfficeSim();
  guardedSim.state.officeLife!.morale = 36;
  guardedSim.state.personalLife!.moments.shelf.theo = { day: 2, person: 'theo', beat: 0, answer: 'listen', used: 0 };
  const guarded = officeColleagueGreeting(guardedSim.state, 'theo');
  assert.equal(guarded.tone, 'guarded');
  assert.match(guarded.greeting, /crooked bowl/i);
  assert.match(guarded.keepsakeNote ?? '', /isn’t gone/i);

  // Steady Leon with shelf keepsake
  const steadySim = makeOfficeSim();
  steadySim.state.personalLife!.moments.shelf.leon = { day: 2, person: 'leon', beat: 0, answer: 'listen', used: 0 };
  const steady = officeColleagueGreeting(steadySim.state, 'leon');
  assert.equal(steady.tone, 'steady');
  assert.match(steady.greeting, /kitchen take/i);
  assert.match(steady.keepsakeNote ?? '', /windowsill/i);

  // Warm Maya with used keepsake (home callback)
  const warmSim = makeOfficeSim();
  warmSim.state.officeLife!.colleagues.maya.trust = 75;
  warmSim.state.personalLife!.moments.shelf.maya = { day: 2, person: 'maya', beat: 0, answer: 'listen', used: 1 };
  const warm = officeColleagueGreeting(warmSim.state, 'maya');
  assert.equal(warm.tone, 'warm');
  assert.match(warm.greeting, /spoon drawing/i);
  assert.match(warm.keepsakeNote ?? '', /remembers your evening/i);

  // Promise note references resolved case or active extended project
  const promiseSim = makeOfficeSim();
  promiseSim.state.pressure!.projects.push({
    id: 'ext-1',
    template: 0,
    title: 'Harbor Wayfinding',
    client: 'Port Authority',
    brief: 'Signage',
    stretch: false,
    recovery: false,
    scope: 'full',
    difficulty: 'standard',
    acceptedDay: 1,
    deadlineDay: 4,
    deadlineMinute: 900,
    dependencyDay: 2,
    dependencyMinute: 630,
    status: 'active',
    stages: [],
    debt: 0,
    setback: 'forecast',
    setbackChoice: '',
    extended: true,
    escalated: false,
    reward: 200,
    outcome: '',
  });
  const extVoice = officeColleagueGreeting(promiseSim.state, 'maya');
  assert.match(extVoice.promiseNote ?? '', /extension on “Harbor Wayfinding”/i);

  // Delivered history fallback promise note
  const delivSim = makeOfficeSim();
  delivSim.state.pressure!.history.push({
    id: 'h-deliv',
    day: 3,
    title: 'Civic Index',
    outcome: 'Delivered cleanly',
    quality: 0.9,
    reward: 200,
    status: 'delivered',
  });
  const delivVoice = officeColleagueGreeting(delivSim.state, 'theo');
  assert.match(delivVoice.promiseNote ?? '', /keeping your word on “Civic Index”/i);
});

test('studio worker status tags and echo lines align tone with promises and scope favors', () => {
  const engine = new StudioEngine();
  assert.equal(engine.act({ type: 'hire', id: 'maya' }).ok, true);
  const maya = engine.state.workers.find(w => w.id === 'maya')!;

  // At-risk worker gets danger tag matching strained voice
  maya.morale = 22;
  maya.warningDays = 2;
  const career = engine.state.careers.find(c => c.workerId === 'maya')!;
  career.request = {
    id: 'req-1',
    kind: 'training',
    title: 'Room to refine the craft',
    body: 'Maya wants a design workshop.',
    openedDay: 2,
    dueDay: 4,
    status: 'broken',
    baseline: 0,
    target: 1,
    skill: 'design',
  };
  const strainedVoice = studioWorkerVoice(engine.state, 'maya');
  assert.equal(strainedVoice.tone, 'strained');
  assert.match(strainedVoice.echo ?? '', /Room to refine the craft/);
  assert.deepEqual(studioWorkerStatusTag(maya, 'Available', strainedVoice, false), {
    label: 'At risk · Available',
    toneClass: 'is-danger',
  });

  // Guarded low-morale worker gets Strained · Assigned tag
  maya.warningDays = 0;
  maya.morale = 48;
  const guardedVoice = studioWorkerVoice(engine.state, 'maya');
  assert.equal(guardedVoice.tone, 'guarded');
  assert.deepEqual(studioWorkerStatusTag(maya, 'Assigned', guardedVoice, false), {
    label: 'Strained · Assigned',
    toneClass: 'is-guarded',
  });

  // Warm thriving worker gets is-good tag + absorbed scope echo
  career.request = null;
  maya.morale = 84;
  engine.state.projects[0].production = {
    version: 1,
    paid: 0,
    stages: [{ id: 'discovery', title: 'Discovery', description: '', skill: 'analysis', workTotal: 20, workDone: 20, qualitySum: 1600, qualityWeight: 20, requiredQuality: 70, status: 'signed', revisions: 0, conceded: false }],
    change: { title: 'Extra spread', body: '', work: 15, fee: 180, status: 'absorb' },
  };
  const warmVoice = studioWorkerVoice(engine.state, 'maya');
  assert.equal(warmVoice.tone, 'warm');
  assert.match(warmVoice.echo ?? '', /absorbing extra scope/i);
  assert.deepEqual(studioWorkerStatusTag(maya, 'Available', warmVoice, false), {
    label: 'Available',
    toneClass: 'is-good',
  });
});

test('contextualCoffeeInvitation matches coworker trust, mood, and used keepsake history', () => {
  const sim = new Simulation();
  new OfficeLife(sim).sync();
  new PersonalLife(sim).sync();
  const baseInvite = 'I poured two by accident. Coffee?';

  // Steady baseline keeps cheerful original invite
  sim.state.officeLife!.colleagues.maya.trust = 36;
  sim.state.officeLife!.colleagues.maya.mood = 65;
  sim.state.officeLife!.morale = 66;
  const steady = contextualCoffeeInvitation(sim.state, 'maya', baseInvite);
  assert.equal(steady.tone, 'steady');
  assert.equal(steady.quote, baseInvite);

  // Strained trust replaces cheerful invite with honest check-in
  sim.state.officeLife!.colleagues.maya.trust = 10;
  const strained = contextualCoffeeInvitation(sim.state, 'maya', baseInvite);
  assert.equal(strained.tone, 'strained');
  assert.match(strained.eyebrow, /QUIET CHECK-IN/i);
  assert.doesNotMatch(strained.quote, /by accident/i);
  assert.ok(strained.reason);

  // Guarded mood tones down the invite
  sim.state.officeLife!.colleagues.maya.trust = 40;
  sim.state.officeLife!.morale = 38;
  const guarded = contextualCoffeeInvitation(sim.state, 'maya', baseInvite);
  assert.equal(guarded.tone, 'guarded');
  assert.match(guarded.eyebrow, /MINUTE WITH MAYA/i);
  assert.doesNotMatch(guarded.quote, /by accident/i);

  // Warm bond with used keepsake adds personal callback
  sim.state.officeLife!.colleagues.maya.trust = 68;
  sim.state.officeLife!.morale = 80;
  sim.state.personalLife!.moments.shelf.maya = { day: 1, beat: 0, answer: 'listen', used: 1 };
  const warmUsed = contextualCoffeeInvitation(sim.state, 'maya', baseInvite);
  assert.equal(warmUsed.tone, 'warm');
  assert.match(warmUsed.quote, /spoon drawing/i);
});
