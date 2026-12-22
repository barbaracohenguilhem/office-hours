import { writeDiary } from './evening-diary';
import { modeGuide, mountModeChooser } from './game-mode-ui';
import { nextGameSpeed, SHARED_UI } from './game-modes';
import { mountSaveUI } from './save-ui';
import { lastSaved, officeVault, parseGame } from './save-vault';
import { aggregateSchedule } from './schedule-aggregator';
import './mobile-day.css';
import { latestReaction, reactionWhy } from './world-reactions';
import './world-reactions.css';
import {
  DISCOVERY_STORIES,
  deferDiscovery,
  discoveryReady,
  type Feature,
  featureKnown,
  introduceFeature,
  nextDiscovery,
} from './discovery';
import { advanceFirstDay, FIRST_DAY_COPY, type FirstDayEvent, firstDayActive } from './first-day';
import { homeSceneFor } from './home-scenes';
import type { Person, PersonalAction } from './personal-life';
import { PersonalLife } from './personal-life';
import { type Answer, CAST, STORIES } from './shared-moments';
import './shared-moments.css';
import { mountPersonalLife } from './personal-life-ui';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/libre-caslon-display/400.css';
import './style.css';
import './first-day.css';
import './life-ui.css';
import { OfficeAudio } from './audio';
import { FloorEngine } from './floor-engine';
import { mountFloorWorkbench } from './floor-workbench';
import type { MinigameKind } from './minigames';
import { launchMinigame } from './minigames';
import { OfficeLife } from './office-life';
import { OfficePressure } from './office-pressure';
import type { ActionResult } from './simulation';
import { CAREERS, COWORKERS, Simulation, UPGRADES } from './simulation';
import type { Station } from './world';
import { OfficeWorld, STATIONS } from './world';
import './floor-ui.css';
import { renderProgressBar, syncToggleState, updateProgressBar } from './a11y-ui';
import { AfterHours, type EveningAction, VENUE_NAMES } from './after-hours';
import type { EveningVenue } from './after-hours-state';
import { mountAfterHours } from './after-hours-ui';
import { type ComputerApp, mountComputer } from './computer';
import { dispatchShortcut, isEditableTarget, renderKeyboardGuide } from './keyboard-shortcuts';
import { renderCoworkers, renderCustomization, renderDepartments } from './life-ui';
import { createModalFocusManager } from './modal-focus';
import type { Department, OfficeAction } from './office-contract';
import { OfficePolitics } from './office-politics';
import type { PoliticsEncounter } from './politics-contract';
import { mountPolitics, renderOverheard } from './politics-ui';
import type { PressureDifficulty, WorkApproach } from './pressure-contract';
import { mountWorkdayDesk, type WorkdayTab } from './workday-desk';

const $ = <T extends HTMLElement = HTMLElement>(q: string, root: ParentNode = document) =>
  root.querySelector<T>(q)!;
const escapeHtml = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const icons: Record<string, string> = {
  camera: '<path d="M3 7h4l2-3h6l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/>',
  bag: '<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V4h8v3M3 12h18M10 12v3h4v-3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  money:
    '<rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="3"/><path d="M5 9h1M18 16h1"/>',
  tasks:
    '<rect x="5" y="4" width="15" height="18" rx="2"/><path d="M9 2h7v4H9zM9 11l1.5 1.5L13 10M15 11h2M9 17h8"/>',
  people:
    '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0112 0v3M16 5a3 3 0 010 6M18 15a5 5 0 013 6"/>',
  shop: '<path d="M3 9l2-6h14l2 6M4 12v9h16v-9M9 21v-7h6v7"/><path d="M3 9a3 3 0 006 0 3 3 0 006 0 3 3 0 006 0"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M8 4l12 8-12 8z"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  coffee: '<path d="M3 8h14v9a4 4 0 01-4 4H7a4 4 0 01-4-4zM17 9h2a3 3 0 010 6h-2M6 2v3M11 2v3"/>',
  energy: '<path d="M13 2L4 14h7l-1 8 10-13h-7z"/>',
  food: '<path d="M4 2v7a3 3 0 006 0V2M7 2v20M20 22V2s-6 5-6 10h6"/>',
  heart:
    '<path d="M20.8 4.6a5.5 5.5 0 00-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 00-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 000-7.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 1v2M12 21v2M1 12h2M21 12h2M4 4l2 2M18 18l2 2M20 4l-2 2M6 18l-2 2"/>',
  sound: '<path d="M11 4L6 8H2v8h4l5 4zM16 8a6 6 0 010 8M19 4a11 11 0 010 16"/>',
  mute: '<path d="M11 4L6 8H2v8h4l5 4zM17 8l5 8M22 8l-5 8"/>',
  home: '<path d="M2 10L12 2l10 8M5 8v14h14V8M9 22v-8h6v8"/>',
  map: '<path d="M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 5l10 8L22 5"/>',
  report: '<path d="M5 2h10l4 4v16H5zM14 2v5h5M9 17v-3M13 17v-6M17 17v-4"/>',
  printer: '<path d="M6 8V2h12v6M6 18H2V8h20v10h-4M6 14h12v8H6zM17 11h2"/>',
  archive: '<path d="M2 5h8l2 3h10v13H2zM8 13h8"/>',
  water: '<path d="M12 2S4 11 4 16a8 8 0 0016 0c0-5-8-14-8-14z"/>',
  check: '<path d="M4 12l5 5L20 5"/>',
  star: '<path d="M12 2l3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1z"/>',
  zoom: '<circle cx="10" cy="10" r="6"/><path d="M15 15l7 7M7 10h6M10 7v6"/>',
  rotate: '<path d="M3 10a9 9 0 111 8M3 3v7h7"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v7M12 6v1"/>',
  moon: '<path d="M21 13A9 9 0 0111 3 9 9 0 1021 13z"/>',
  settings:
    '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="16" cy="17" r="3"/>',
  computer:
    '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 22h8M12 17v5M5 7h6M5 10h10"/>',
};
const icon = (name: string, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.bag}</svg>`;
const money = (n: number) =>
  `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const app = $('#app'),
  modalLayer = $('#modal-layer'),
  canvas = $<HTMLCanvasElement>('#world');
const audio = new OfficeAudio();
let world: OfficeWorld;
let saved = Simulation.load();
let sim = saved || new Simulation();
let life = new OfficeLife(sim);
let personal = new PersonalLife(sim);
let personalCleanup: (() => void) | null = null;
let walkingMoment: Person | null = null,
  inMoment = false;
let homeScene: {
  action: PersonalAction;
  scene: NonNullable<ReturnType<typeof homeSceneFor>>;
  destination: { x: number; z: number };
  elapsed: number | null;
} | null = null;
let politics = new OfficePolitics(sim);
let pressure = new OfficePressure(sim);
let evenings = new AfterHours(sim);
let floor = new FloorEngine(sim);
sim.setOfficeSync(() => {
  life.sync();
  politics.sync();
  pressure.sync();
  evenings.sync();
  floor.sync();
  personal.sync();
});
function resetOfficeSystems() {
  personal = new PersonalLife(sim);
  life = new OfficeLife(sim);
  politics = new OfficePolitics(sim);
  pressure = new OfficePressure(sim);
  evenings = new AfterHours(sim);
  floor = new FloorEngine(sim);
  seenFloorNotices = new Set(floor.getSnapshot().notices.map((n) => n.id));
  seenEveningMemories = new Set(evenings.getSnapshot().memories.map((m) => m.id));
  seenPressureJournal = new Set(pressure.getSnapshot().journal.map((j) => j.id));
  sim.setOfficeSync(() => {
    life.sync();
    politics.sync();
    pressure.sync();
    evenings.sync();
    floor.sync();
    personal.sync();
  });
}

let started = false,
  paused = false,
  modalOpen = false,
  modalCanClose = true,
  speed = 1,
  lastFrame = performance.now(),
  uiClock = 0,
  saveClock = 0,
  worldTime = 0;
let saveCleanup: (() => void) | null = null;
let minigameCleanup: (() => void) | null = null;
let computerCleanup: (() => void) | null = null;
let politicsCleanup: (() => void) | null = null;
let workdayCleanup: (() => void) | null = null;
let eveningCleanup: (() => void) | null = null;
let photoMode = false;
let floorWorkbenchCleanup: (() => void) | null = null;
let seenFloorNotices = new Set(floor.getSnapshot().notices.map((n) => n.id));
let floorSpeechUntil = 0;
let floorSpeechId = '';
let floorActionBusy = false;
let currentActivity: 'idle' | 'typing' | 'coffee' | 'carry' | 'rest' | 'repair' = 'idle';
let lifeClock = 0;
let seenJournal = new Set(life.getSnapshot().journal.map((j) => j.id));
const seenPersonal = new Set(personal.data.memories.map((m) => m.id));
let seenPressureJournal = new Set(pressure.getSnapshot().journal.map((j) => j.id));
let seenEveningMemories = new Set(evenings.getSnapshot().memories.map((m) => m.id));
const modalFocus = createModalFocusManager(modalLayer);
let pendingStation: Station | null = null,
  pendingAction: string | null = null;
let nearest: Station | null = null,
  lastPhase = sim.state.phase;
const keys = new Set<string>();
let joystick = { x: 0, y: 0 };
let prefs = { sound: true, shadows: true };
try {
  prefs = { ...prefs, ...JSON.parse(localStorage.getItem('office-hours-preferences') || '{}') };
} catch {}
audio.enabled = prefs.sound;

try {
  world = new OfficeWorld(canvas);
  world.setPlayerColor(sim.state.characterColor || '#dc785a');
  world.setDecor(sim.state.inventory);
} catch (error) {
  app.innerHTML = `<section class="fallback"><span class="eyebrow">OFFICE HOURS</span><h1>Your office needs a little more graphics power.</h1><p>3D graphics could not start in this browser. Open this game in an up-to-date Safari, Chrome, Firefox or Edge browser with hardware acceleration enabled.</p><button class="primary" onclick="location.reload()">Try again</button></section>`;
  throw error;
}

function toast(title: string, message = '', tone = 'good') {
  const el = document.createElement('div');
  el.className = `toast game-feedback ${tone}`;
  el.innerHTML = `<span class="toast-icon">${icon(tone === 'bad' ? 'info' : 'check')}</span><div><small class="feedback-label">${tone === 'bad' ? 'NEEDS ATTENTION' : 'UPDATE'}</small><strong>${escapeHtml(title)}</strong>${message ? `<p>${escapeHtml(message)}</p>` : ''}</div>`;
  $('#toast-stack').append(el);
  setTimeout(() => {
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 300);
  }, 5300);
  while ($('#toast-stack').children.length > 3) $('#toast-stack').firstElementChild?.remove();
}
function persist(checkpoint = false) {
  if (!started) return;
  try {
    life.sync();
    politics.sync();
    pressure.sync();
    evenings.sync();
    floor.sync();
    personal.sync();
    sim.save(checkpoint);
  } catch {
    sim.state.storageAvailable = false;
  }
}
function syncLife(notify = false) {
  life.sync();
  politics.sync();
  pressure.sync();
  evenings.sync();
  floor.sync();
  personal.sync();
  const s = life.getSnapshot();
  const floorView = floor.getSnapshot();
  world.setCoworkerRoutines(
    s.coworkers.map((p) => ({ id: p.id, station: p.station, activity: p.activity, mood: p.mood })),
  );
  world.setFloorScene(floorView);
  if (notify && started && !openingActive())
    for (const n of floorView.notices)
      if (!seenFloorNotices.has(n.id)) {
        toast(n.title, n.body);
        seenFloorNotices.add(n.id);
      }
  if (floorView.active?.id !== floorSpeechId) {
    floorSpeechId = floorView.active?.id || '';
    floorSpeechUntil = worldTime + 14;
  }
  const encounter = politics.getEncounter();
  world.setOverheardScene(
    encounter
      ? {
          id: encounter.id,
          station: encounter.station,
          participants: encounter.npcIds.map((id) => (id === 'boss' ? 'morgan' : id)),
        }
      : null,
  );
  world.setRoomStyle(s.room);
  const evening = evenings.getSnapshot();
  if (sim.state.phase === 'home') world.setEveningArea(evening.area);
  world.setKeepsakes(CAST.filter((p) => !!personal.data.moments.shelf[p]));
  world.setGardenGrowth(personal.data.projects.find((p) => p.id === 'garden')?.stage ?? -1);
  world.setMementos(evening.mementos);
  world.setPersonalHome(
    personal.data.home.pet,
    personal.data.home.petBond,
    personal.data.projects.filter((p) => p.stage === 4).map((p) => p.id),
  );
  world.setEveningCast(
    evening.appointment?.ready ? evening.appointment.npcId : null,
    evening.appointment?.ready ? evening.appointment.venue : null,
  );
  if (notify && started && !openingActive())
    for (const m of evening.memories)
      if (!seenEveningMemories.has(m.id)) {
        toast(m.title, m.body);
        seenEveningMemories.add(m.id);
      }
  if (
    sim.state.phase === 'office' &&
    (sim.state.officeLife?.carryingPacket || floorView.active?.carrying) &&
    currentActivity !== 'typing' &&
    currentActivity !== 'repair'
  )
    currentActivity = 'carry';
  else if (currentActivity === 'carry') currentActivity = 'idle';
  world.setPlayerActivity(
    homeScene && homeScene.elapsed !== null ? homeScene.scene.pose : currentActivity,
  );
  if (pendingStation?.id.startsWith('npc:')) {
    const moving = world.getCoworkerPosition(pendingStation.id.slice(4));
    if (moving && Math.hypot(moving.x - pendingStation.x, moving.z - pendingStation.z) > 1.25) {
      pendingStation = { ...pendingStation, x: moving.x, z: moving.z };
      world.goTo(moving.x, moving.z);
    }
  }
  if (notify && started && !openingActive()) {
    for (const item of personal.data.memories) {
      if (!seenPersonal.has(item.id)) {
        if (item.kind === 'person' || item.kind === 'milestone') toast(item.title, item.body);
        seenPersonal.add(item.id);
      }
    }
  }
  if (notify && started && !openingActive()) {
    for (const item of s.journal) {
      if (!seenJournal.has(item.id)) {
        if (!sim.state.reactions?.entries.some((r) => r.id === item.id))
          toast(item.title, item.body);
        seenJournal.add(item.id);
      }
    }
  } else {
    for (const j of s.journal) seenJournal.add(j.id);
  }
  if (notify && started && !openingActive()) {
    for (const item of pressure.getSnapshot().journal) {
      if (!seenPressureJournal.has(item.id)) {
        toast(item.title, item.body);
        seenPressureJournal.add(item.id);
      }
    }
  }
  return s;
}
function actLife(action: OfficeAction) {
  const r = life.act(action);
  result(r);
  return r;
}
function result(r: ActionResult) {
  syncLife();
  if (r.ok) audio.success();
  else audio.warn();
  const rewards = [
    r.money && r.money > 0 ? `+${money(r.money)}` : '',
    r.xp ? `+${r.xp} XP` : '',
    r.quality !== undefined ? `${Math.round(r.quality * 100)}% quality` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  toast(r.title, rewards ? `${rewards}. ${r.message}` : r.message, r.ok ? 'good' : 'bad');
  if (r.achievement) setTimeout(() => toast('A little milestone', r.achievement, 'gold'), 700);
  world.setDecor(sim.state.inventory);
  persist();
  updateHUD();
  checkPhase();
}
function setHomeScene(home: boolean) {
  currentActivity = 'idle';
  world.setHome(home);
  world.setDecor(sim.state.inventory);
  world.setPlayerColor(sim.state.characterColor);
  syncLife();
  if (!home) world.setDepartment(life.getSnapshot().department);
  world.resetCamera();
}

function renderTitle() {
  photoMode = false;
  document.body.classList.remove('photo-mode');
  document.body.classList.remove('first-day');
  started = false;
  paused = false;
  app.className = 'title-state';
  document.body.dataset.screen = 'title';
  world.setHome(false);
  world.resetCamera();
  app.innerHTML = `<div class="title-top"><span class="wordmark">${icon('bag')} FIELDWORK <span>GAMES</span></span><button class="icon-btn sound-button" aria-label="Toggle sound" aria-pressed="${audio.enabled}">${icon(audio.enabled ? 'sound' : 'mute')}</button></div>
  <section class="title-card"><div class="edition"><span>THE EVERYDAY LIFE SERIES</span><span>NO. 01</span></div><h1>Office<br><em>Hours.</em></h1><p class="title-description">A small life in a big company.</p><p class="title-blurb">Someone sets a second cup on the counter.<br>What will you take home from today?</p>
  <button class="founder-entry mode-entry" id="title-modes"><span>OFFICE LIFE / INDEPENDENT</span><strong>Two ways to play ${icon('chevron')}</strong><small>A five-day personal story or a twenty-day studio challenge. Separate saves; one world.</small></button>
  ${saved ? `<button class="primary start-wide" id="continue-game">Continue your story ${icon('chevron')}</button><p class="save-caption">DAY ${saved.state.day} · ${escapeHtml(saved.state.name)} · ${escapeHtml(saved.getCareer().title)}</p><button class="text-btn" id="new-game">Start a new life</button>` : `<div class="identity-row"><label for="player-name">YOUR NAME</label><input id="player-name" maxlength="22" value="Alex" autocomplete="off" spellcheck="false"/><div class="swatches" role="group" aria-label="Choose an outfit">${['#d87555', '#416b84', '#65906a', '#a275a0'].map((c, i) => `<button class="swatch ${i === 0 ? 'selected' : ''}" style="--swatch:${c}" data-color="${c}" aria-label="${['Terracotta', 'Blue', 'Green', 'Plum'][i]} outfit" aria-pressed="${i === 0}"></button>`).join('')}</div></div><button class="primary start-wide" id="start-game">Your first Monday ${icon('chevron')}</button>`}
  <div class="title-links"><button class="text-btn" id="how-to-play">How to play</button><button class="text-btn" id="title-saves">Saves & recovery</button></div></section>
  <div class="scene-caption"><span class="scene-line"></span><span>MERIDIAN STUDIO<br><small>09:00 AM · MONDAY</small></span></div><p class="title-footer">A living 3D world <span>WORK · CONNECT · MAKE IT YOURS</span></p>`;
  $('.sound-button').onclick = toggleSound;
  $('#how-to-play').onclick = showHelp;
  $('#title-saves').onclick = showSaves;
  $('#title-modes').onclick = showModes;
  if (officeVault.hasPrimary() && !officeVault.read() && !saved) {
    const warning = document.createElement('p');
    warning.className = 'save-warning';
    warning.textContent =
      'Your local save could not be read. Open Saves & recovery before starting over.';
    $('.title-links').before(warning);
  }
  if (saved) {
    $('#continue-game').onclick = () => startGame(true);
    $('#new-game').onclick = confirmNewGame;
  } else {
    $('#start-game').onclick = () => startGame(false);
    $('#player-name').onkeydown = (e) => {
      if (e.key === 'Enter') startGame(false);
    };
    document.querySelectorAll<HTMLButtonElement>('.swatch').forEach((b) => {
      b.onclick = () => {
        document.querySelectorAll('.swatch').forEach((x) => {
          x.classList.remove('selected');
          x.setAttribute('aria-pressed', 'false');
        });
        b.classList.add('selected');
        b.setAttribute('aria-pressed', 'true');
        world.setPlayerColor(b.dataset.color!);
        audio.start();
        audio.click();
      };
    });
  }
}
function confirmNewGame() {
  const body = openModal('A fresh start', 'NEW STORY');
  body.innerHTML = `<p>Your current local story will be replaced when you begin a new one. Your next Monday starts from scratch.</p><div class="button-row"><button class="secondary" id="keep-story">Keep my story</button><button class="primary" id="fresh-story">Start fresh</button></div>`;
  $('#keep-story').onclick = closeModal;
  $('#fresh-story').onclick = () => {
    saved = null;
    sim = new Simulation();
    resetOfficeSystems();
    seenJournal = new Set();
    closeModal();
    renderTitle();
  };
}
function startGame(resume: boolean, confirmed = false) {
  if (!resume && !confirmed && officeVault.hasPrimary() && !saved) {
    const name = $<HTMLInputElement>('#player-name')?.value || 'Alex';
    const body = openModal('Replace the local story?', 'SAVE SAFETY');
    body.innerHTML =
      '<p>A local save already exists. You can check recovery copies first. Starting over replaces this mode’s active save.</p><button class="primary full" id="check-recovery">Check saves & recovery</button><button class="secondary full" id="replace-new">Start a new life anyway</button>';
    $('#check-recovery').onclick = showSaves;
    $('#replace-new').onclick = () => {
      closeModal();
      renderTitle();
      $<HTMLInputElement>('#player-name').value = name;
      startGame(false, true);
    };
    return;
  }
  if (resume) {
    const latest = Simulation.load();
    if (latest) {
      sim = latest;
      resetOfficeSystems();
      seenJournal = new Set();
    }
  }
  if (!resume) {
    const name = $<HTMLInputElement>('#player-name')?.value.trim() || 'Alex';
    const color = $<HTMLButtonElement>('.swatch.selected')?.dataset.color || '#d87555';
    const candidate = new Simulation();
    candidate.state.name = name;
    candidate.state.characterColor = color;
    candidate.state.firstDay = { step: 'walk' };
    candidate.state.discovery = { unlocked: [], deferred: {} };
    const previous = officeVault.read(),
      stored = officeVault.write(candidate.serialize(), { protect: true });
    if (previous && !stored.ok) {
      toast(
        'Could not protect your current story',
        stored.error || 'Export it before starting over.',
        'bad',
      );
      return;
    }
    candidate.state.storageAvailable = stored.ok;
    sim = candidate;
    resetOfficeSystems();
    seenJournal = new Set();
    world.setHome(true);
    world.setHome(false);
  }
  started = true;
  paused = false;
  audio.start();
  audio.setEnabled(prefs.sound);
  setHomeScene(sim.state.phase === 'home' || sim.state.phase === 'ending');
  lastPhase = sim.state.phase;
  app.className = 'play-state';
  document.body.dataset.screen = 'play';
  renderHUD();
  persist();
  if (sim.state.phase === 'summary') {
    persist(true);
    showSummary();
  } else if (sim.state.phase === 'ending') showEnding();
  else if (sim.state.phase === 'home') {
    if (sim.state.afterHours?.area === 'neighborhood') showEvening();
    else showHome();
  } else if (!resume) showWelcome();
  else toast(`Welcome back, ${sim.state.name}.`, 'Your story picks up right where you left it.');
}
function showModes() {
  paused = false;
  const body = openModal(SHARED_UI.modes, 'OFFICE HOURS', true, true);
  mountModeChooser(body, 'office', {
    beforeSwitch: () => {
      if (!started) return true;
      persist(true);
      return sim.state.storageAvailable;
    },
    onBack: closeModal,
    onSaves: () => {
      paused = false;
      showSaves();
    },
  });
}
function showSaves() {
  if (started) persist(true);
  const body = openModal('Keep your story safe.', 'SAVES & RECOVERY', true, true);
  saveCleanup = mountSaveUI(
    body,
    officeVault,
    () => (started ? sim.serialize() : saved ? saved.serialize() : null),
    (value) => new Simulation(value).serialize(),
    (raw) => {
      closeModal();
      sim = new Simulation(parseGame(raw, 'office'));
      saved = sim;
      resetOfficeSystems();
      seenJournal = new Set();
      pendingStation = null;
      pendingAction = null;
      keys.clear();
      joystick = { x: 0, y: 0 };
      world.stop();
      paused = false;
      startGame(true);
      toast('Story restored', 'The previous readable story is in Saves & recovery.');
    },
  );
}
function showMore() {
  const body = openModal('Your day, at your pace.', 'MORE');
  body.innerHTML = '<div class="action-list" id="more-actions"></div>';
  const actions: [string, () => void][] = [
    ['Tasks', showTasks],
    ['People', () => (sim.state.phase === 'home' ? showEvening() : showPeople())],
    ['Places', showPlaces],
    ['Shop', showShop],
    ['Career', showCareer],
    ['Your wellbeing', showNeeds],
    ['Computer', () => (sim.state.phase === 'home' ? showCustomize() : useComputer())],
    ['Camera tools', showCameraTools],
    [SHARED_UI.journal, () => showComputer('journal')],
    ['Evening diary', showDiary],
    ['Saves & recovery', showSaves],
    [SHARED_UI.modes, showModes],
    ['Pause & settings', showPause],
  ];
  if (featureKnown(sim.state, 'equipment')) actions.splice(3, 0, ['Office', showFloorBoard]);
  if (featureKnown(sim.state, 'contracts')) actions.splice(3, 0, ['Projects', showProjects]);
  if (featureKnown(sim.state, 'elections'))
    actions.splice(3, 0, ['Director selection', () => showPolitics()]);
  if (featureKnown(sim.state, 'ambitions'))
    actions.splice(3, 0, ['Your life', () => showPersonal()]);
  for (const [label, run] of actions) {
    const button = document.createElement('button');
    button.className = 'action-card';
    button.textContent = label;
    button.onclick = () => {
      closeModal();
      run();
    };
    $('#more-actions').append(button);
  }
}
function showCameraTools() {
  const body = openModal('A different angle.', 'CAMERA');
  for (const [label, run] of [
    ['Rotate left', () => world.rotate(Math.PI / 4)],
    ['Zoom in', () => world.zoom(0.15)],
    ['Zoom out', () => world.zoom(-0.15)],
    ['Reset view', () => world.resetCamera()],
    ['Switch camera', toggleCamera],
  ] as const) {
    const b = document.createElement('button');
    b.className = 'secondary full';
    b.textContent = label;
    b.onclick = run;
    body.append(b);
  }
}
function showDiary() {
  const pages = [...(sim.state.diary ?? [])].sort((a, b) => a.day - b.day);
  if (!pages.length) {
    const body = openModal('A page for tonight.', 'MY DIARY');
    body.innerHTML =
      '<p>The page will be here when you clock out. There is still a little of today to live.</p>';
    return;
  }
  const todayIdx = pages.findIndex((p) => p.day === sim.state.day);
  let index = todayIdx >= 0 ? todayIdx : pages.length - 1;
  const body = openModal('What I’m taking home.', `MY DIARY · DAY ${pages[index].day}`);
  const kicker = body.closest('.modal')?.querySelector<HTMLElement>('.modal-header .eyebrow');
  const draw = (focusStep?: number) => {
    const page = pages[index];
    if (kicker) kicker.textContent = `MY DIARY · DAY ${page.day}`;
    renderDiary(body, page, {
      index,
      total: pages.length,
      onStep: (delta) => {
        const next = Math.max(0, Math.min(pages.length - 1, index + delta));
        if (next === index) return;
        index = next;
        draw(delta);
      },
    });
    if (focusStep !== undefined) {
      const preferred = body.querySelector<HTMLButtonElement>(`[data-diary-step="${focusStep}"]`);
      const fallback = body.querySelector<HTMLButtonElement>(`[data-diary-step="${-focusStep}"]`);
      (preferred && !preferred.disabled ? preferred : fallback)?.focus({ preventScroll: true });
    }
  };
  draw();
}
function renderDiary(
  body: HTMLElement,
  page: ReturnType<typeof writeDiary>,
  nav?: { index: number; total: number; onStep: (delta: number) => void },
) {
  const controls = nav
    ? `<nav class="diary-nav" aria-label="Diary pages"><button type="button" class="secondary diary-nav-btn" data-diary-step="-1"${nav.index <= 0 ? ' disabled' : ''} aria-label="Previous diary day">← Previous</button><span class="diary-counter" aria-live="polite">Day ${page.day} · Page ${nav.index + 1} of ${nav.total}</span><button type="button" class="secondary diary-nav-btn" data-diary-step="1"${nav.index >= nav.total - 1 ? ' disabled' : ''} aria-label="Next diary day">Next →</button></nav>`
    : '';
  body.innerHTML = `${controls}<article class="evening-diary"><section><span>ONE THING I DID</span><p>${escapeHtml(page.accomplishment)}</p></section><section><span>WHO STAYED WITH ME</span><p>${escapeHtml(page.connection)}</p></section><section><span>A THREAD FOR TOMORROW</span><p>${escapeHtml(page.tomorrow)}</p></section></article>`;
  if (nav) {
    body.querySelectorAll<HTMLButtonElement>('[data-diary-step]').forEach((btn) => {
      btn.onclick = () => nav.onStep(Number(btn.dataset.diaryStep));
    });
  }
}
function mobileAction() {
  const discovery = nextDiscovery(sim.state),
    issue = floor.getSnapshot().active;
  const task = sim.state.tasks.find(
    (t) => !t.done && !life.getSnapshot().tasks.find((x) => x.id === t.id)?.delegated,
  );
  if (walkingMoment)
    return {
      label: 'Meet ' + STORIES[walkingMoment].name + ' now',
      run: () => {
        world.finishVisitWalk();
        if (world.visitReady()) showSharedMoment(walkingMoment!);
      },
    };
  if (discovery)
    return { label: DISCOVERY_STORIES[discovery].action, run: () => showDiscovery(discovery) };
  if (sim.state.phase === 'home')
    return {
      label: sim.state.dailyStats.homeActivities.includes('cook')
        ? 'Enjoy the rest of my evening'
        : 'Make time for dinner',
      run: showHome,
    };
  if (issue) return { label: issue.instruction, run: goFloorStep };
  if (sim.state.hunger < 25) return { label: 'Take a proper lunch', run: () => travelTo('coffee') };
  if (task) return { label: task.title, run: () => travelTo(task.station, task.action) };
  return { label: 'Clock out for the evening', run: confirmLeave };
}
function openingActive() {
  return firstDayActive(sim.state.firstDay);
}
function progressOpening(event: FirstDayEvent) {
  if (!advanceFirstDay(sim.state.firstDay, event)) return;
  if (event === 'skip' || event === 'finish') {
    leaveMoment();
    world.stop();
    pendingStation = null;
    pendingAction = null;
  }
  persist();
  updateHUD();
  if (!openingActive()) {
    toast(
      'Monday is yours now.',
      'Start with your daily work and the people around you. The rest will find you, one story at a time.',
    );
    $('#tasks-button').focus();
  }
}
function showDiscovery(id: Feature, after = () => {}): boolean {
  if (featureKnown(sim.state, id)) return false;
  const story = DISCOVERY_STORIES[id];
  if (!discoveryReady(sim.state, id)) {
    toast(story.speaker, story.wait);
    return true;
  }
  const body = openModal(story.title, story.speaker.toUpperCase());
  body.closest('.modal-backdrop')?.classList.add('moment-scene');
  body.innerHTML = `<p class="moment-line">${escapeHtml(story.scene)}</p><button class="primary full" id="discovery-accept">${escapeHtml(story.action)}</button><button class="text-btn" id="discovery-later">Another time · no deadline starts</button>`;
  $('#discovery-later').onclick = () => {
    deferDiscovery(sim.state, id);
    persist();
    closeModal();
    after();
  };
  $('#discovery-accept').onclick = () => {
    if (!introduceFeature(sim.state, id)) return;
    syncLife();
    persist();
    updateHUD();
    body.innerHTML = `<p class="moment-line">${escapeHtml(story.reply)}</p><div class="button-row"><button class="secondary" id="discovery-back">Back to my day</button><button class="primary" id="discovery-open">${id === 'equipment' ? 'See where to help' : id === 'ambitions' ? 'Open my life notebook' : id === 'contracts' ? 'See the agreement' : 'See the selection'}</button></div>`;
    $('#discovery-back').onclick = () => {
      closeModal();
      after();
    };
    $('#discovery-open').onclick = () => {
      closeModal();
      if (id === 'equipment') showFloorBoard();
      else if (id === 'ambitions') showPersonal('pursuits');
      else if (id === 'contracts') showProjects();
      else showPolitics();
    };
    $('#discovery-open').focus();
  };
  return true;
}
function openingAction() {
  const step = sim.state.firstDay?.step;
  if (step === 'walk') travelTo('desk');
  else if (step === 'work') travelTo('desk', 'inbox');
  else if (step === 'coffee') {
    if (walkingMoment) {
      world.finishVisitWalk();
      if (world.visitReady()) showSharedMoment(walkingMoment);
    } else meetForMoment();
  } else if (step === 'ready') progressOpening('finish');
}
function updateOpening() {
  const active = openingActive(),
    card = $('#first-day-card');
  document.body.classList.toggle('first-day', active);
  card.hidden = !active;
  if (!active) return;
  const step = sim.state.firstDay!.step as keyof typeof FIRST_DAY_COPY,
    copy = FIRST_DAY_COPY[step];
  if (card.dataset.step !== step) {
    card.dataset.step = step;
    $('#first-day-progress').textContent = `YOUR FIRST MONDAY · ${copy.number} / 3`;
    $('#first-day-title').textContent = copy.title;
    $('#first-day-detail').textContent = copy.detail;
  }
  $('#first-day-action').textContent = walkingMoment
    ? 'Meet Maya now · skip the walk'
    : copy.action;
  $('#first-day-clock').textContent = 'Take your time. Only finished activities spend shift time.';
}
function showWelcome() {
  const body = openModal('You don’t have to know everything yet.', 'MONDAY · 09:00');
  body.innerHTML = `<div class="welcome-note"><span class="letter-mark">M.</span><p>Welcome to Meridian, <strong>${escapeHtml(sim.state.name)}</strong>.</p><p>Your desk is by the window. Start with the inbox—just five messages. Then find Maya. She’s already put a second cup on the counter.</p><p>The rest can wait until you’ve found your feet.</p><span class="signature">Morgan<br><small>Your manager</small></span></div><button class="primary full" id="begin-day">Find my feet ${icon('chevron')}</button><button class="text-btn" id="skip-welcome">I know my way around · skip introduction</button>`;
  $('#begin-day').onclick = () => {
    closeModal();
    $('#first-day-action').focus();
  };
  $('#skip-welcome').onclick = () => {
    closeModal();
    progressOpening('skip');
  };
}
function renderHUD() {
  app.innerHTML = `<header class="hud-time"><div class="day-stamp"><span id="day-label"></span><span class="time-value" id="time-label"></span></div><div class="day-progress"><i id="day-progress-fill"></i></div><div class="time-sub"><span id="phase-label"></span><button id="speed-button" aria-label="1× · Change game speed">1×</button></div></header>
  <div class="hud-person"><button class="career-chip" id="career-button"><span class="profile-initial" id="profile-initial"></span><span><strong id="player-label"></strong><small id="career-label"></small></span></button><span class="money-chip">${icon('money')}<strong id="money-label"></strong></span><button class="icon-btn" id="pause-button" aria-label="Pause game">${icon('pause')}</button></div>
  <button class="objective" id="objective-button"><span class="objective-icon">${icon('tasks')}</span><span><small id="objective-meta">TODAY’S LITTLE AMBITIONS</small><strong id="objective-text"></strong></span>${icon('chevron')}</button>
  <div class="work-shortcuts"><button class="floor-shortcut" id="floor-button">${icon('settings')}<span>Office</span></button><button class="life-shortcut" id="life-button">${icon('moon')}<span>Your life</span></button><button class="projects-shortcut" id="projects-button">${icon('report')}<span>Projects</span><i id="project-alert" hidden></i></button><button class="promotion-shortcut" id="promotion-button">${icon('star')}<span>Director selection</span></button></div>
  <button id="floor-marker" class="floor-marker" hidden><span class="floor-marker-step"></span><strong></strong></button><div id="floor-speech" class="floor-speech" hidden></div>
  <div id="station-hover" class="station-hover" hidden></div>
  <div class="camera-tools"><button class="small-icon" id="photo-button" aria-label="Photo mode">${icon('camera')}</button><button class="small-icon" id="rotate-left" aria-label="Rotate camera left">${icon('rotate')}</button><button class="small-icon" id="zoom-in" aria-label="Zoom in">+</button><button class="small-icon" id="zoom-out" aria-label="Zoom out">−</button><button class="small-icon" id="camera-reset" aria-label="Reset camera">${icon('map')}</button><button class="small-icon camera-mode-button" id="camera-mode" aria-label="3D · Switch to follow camera">3D</button></div>
  <div class="needs-tray" role="region" aria-label="Your wellbeing"><button class="needs-heading" id="needs-help"><span>HOW YOU’RE DOING</span>${icon('info')}</button><div class="needs-grid">${[
    ['energy', 'energy', 'Energy'],
    ['hunger', 'food', 'Fullness'],
    ['stress', 'sun', 'Calm'],
    ['social', 'heart', 'Social'],
  ]
    .map(
      ([key, ico, label]) =>
        `<div class="need" id="need-${key}"><div>${icon(ico)}<span>${label}</span><strong id="value-${key}"></strong></div>${renderProgressBar({ label, value: 0, className: 'need-track', id: `track-${key}`, fillId: `bar-${key}` })}</div>`,
    )
    .join(
      '',
    )}</div><button type="button" class="fatigue-chip" id="fatigue-chip" hidden><span class="fatigue-chip-main"><strong>Fatigue</strong><b id="fatigue-value">0 / 100</b></span><small id="fatigue-penalty">No quality penalty</small></button></div>
  <nav class="game-dock" aria-label="Game menus"><button id="tasks-button">${icon('tasks')}<span>Tasks</span><i id="task-count"></i></button><button id="places-button">${icon('map')}<span>Places</span></button><button id="people-button">${icon('people')}<span>People</span></button><button id="shop-button">${icon('shop')}<span>Shop</span></button><button id="computer-button">${icon('computer')}<span>Computer</span><i id="mail-count"></i></button></nav>
  <div class="interaction-wrap"><button class="interact-prompt listen-prompt" id="listen-button" hidden><kbd>F</kbd><span>Listen nearby</span>${icon('people')}</button><button class="interact-prompt" id="interact-button" hidden><kbd>E</kbd><span></span>${icon('chevron')}</button><span class="movement-hint" id="movement-hint">Click to walk <b>·</b> WASD to move <b>·</b> E to interact</span></div>
  <div class="touch-joystick" id="joystick" role="application" aria-label="Drag to move"><div id="joystick-knob"></div></div>
  <span class="autosave-label" id="save-label">${icon('check')} Saved on this device</span>`;
  $('#tasks-button').onclick = showTasks;
  $('#places-button').onclick = showPlaces;
  $('#people-button').onclick = () => (sim.state.phase === 'home' ? showEvening() : showPeople());
  $('#shop-button').onclick = showShop;
  $('#computer-button').onclick = () =>
    sim.state.phase === 'home' ? showCustomize() : useComputer();
  $('#career-button').onclick = showCareer;
  $('#pause-button').onclick = showPause;
  $('#objective-button').onclick = () => {
    const discovery = nextDiscovery(sim.state);
    if (discovery && !openingActive()) {
      showDiscovery(discovery);
      return;
    }
    if (sim.state.phase === 'office' && floor.getSnapshot().active) {
      goFloorStep();
      return;
    }
    const a = evenings.getSnapshot().appointment;
    if (sim.state.phase === 'home' && a) visitVenue(a.venue);
    else if (sim.state.phase === 'home') showEvening();
    else showTasks();
  };
  $('#needs-help').onclick = showNeeds;
  $('#speed-button').onclick = () => {
    speed = nextGameSpeed(speed);
    updateHUD();
  };
  $('#rotate-left').onclick = () => world.rotate(Math.PI / 4);
  $('#zoom-in').onclick = () => world.zoom(0.15);
  $('#zoom-out').onclick = () => world.zoom(-0.15);
  $('#camera-reset').onclick = () => world.resetCamera();
  $('#camera-mode').onclick = toggleCamera;
  $('#listen-button').onclick = listenNearby;
  $('#promotion-button').onclick = () => showPolitics();
  $('#projects-button').onclick = () => showProjects();
  $('#fatigue-chip').onclick = () => showProjects();
  $('#interact-button').onclick = () => {
    if (nearFloorStep()) {
      performFloorStep();
      return;
    }
    if (nearest) interact(nearest);
    else if (sim.state.phase === 'home') {
      if (sim.state.afterHours?.area === 'neighborhood') showEvening();
      else showHome();
    }
  };
  const photo = document.createElement('div');
  photo.className = 'photo-controls';
  photo.innerHTML =
    '<span>OFFICE HOURS / A MOMENT OF YOUR OWN</span><button id="photo-save">Take photo</button><button id="photo-exit">Back to your life</button>';
  app.append(photo);
  $('#photo-save').onclick = savePhoto;
  $('#photo-exit').onclick = () => togglePhoto(false);
  $('#photo-button').onclick = () => togglePhoto(true);
  $('#life-button').onclick = () => showPersonal();
  $('#floor-button').onclick = showFloorBoard;
  $('#floor-marker').onclick = goFloorStep;
  const thought = document.createElement('button');
  thought.className = 'inner-thought';
  thought.id = 'inner-thought';
  thought.onclick = () => {
    if (walkingMoment) {
      world.finishVisitWalk();
      if (world.visitReady()) showSharedMoment(walkingMoment);
    } else if (availableMoment()) meetForMoment();
    else if (featureKnown(sim.state, 'ambitions')) showPersonal();
    else showPeople();
  };
  $('#needs-help').parentElement!.append(thought);
  const strip = document.createElement('aside');
  strip.id = 'home-scene-strip';
  strip.hidden = true;
  strip.innerHTML =
    '<span class="eyebrow">AT HOME</span><strong></strong><p role="status"></p><div><button class="small-button" data-home-finish>Finish now</button><button class="text-btn" data-home-stop>Stop</button></div>';
  app.append(strip);
  $('[data-home-stop]', strip).onclick = clearHomeScene;
  $('[data-home-finish]', strip).onclick = finishHomeScene;
  const opening = document.createElement('aside');
  opening.id = 'first-day-card';
  opening.hidden = true;
  opening.setAttribute('aria-labelledby', 'first-day-title');
  opening.innerHTML =
    '<span class="eyebrow" id="first-day-progress"></span><div role="status" aria-live="polite" aria-atomic="true"><h2 id="first-day-title"></h2><p id="first-day-detail"></p></div><button class="primary full" id="first-day-action"></button><small id="first-day-clock"></small><button class="text-btn" id="first-day-skip">Skip introduction · explore freely</button>';
  app.append(opening);
  $('#first-day-action').onclick = openingAction;
  $('#first-day-skip').onclick = () => progressOpening('skip');
  const mobile = document.createElement('nav');
  mobile.className = 'mobile-day-bar';
  mobile.setAttribute('aria-label', 'Your next step');
  mobile.innerHTML =
    '<button class="primary" id="mobile-next"></button><button class="secondary" id="mobile-more">More</button>';
  app.append(mobile);
  $('#mobile-more').onclick = showMore;
  $('#mobile-next').onclick = () => mobileAction().run();
  const reaction = document.createElement('button');
  reaction.id = 'world-reaction';
  reaction.hidden = true;
  app.append(reaction);
  const modeButton = document.createElement('button');
  modeButton.id = 'office-mode-button';
  modeButton.className = 'secondary';
  modeButton.textContent = 'Office life · Modes';
  modeButton.onclick = showModes;
  app.append(modeButton);
  installJoystick();
  updateHUD();
}
function updateHUD() {
  if (!started) return;
  const s = sim.state;
  updateOpening();
  const next = mobileAction();
  $('#mobile-next').textContent = next.label;
  personal.sync();
  const thought = document.querySelector('#inner-thought'),
    visit = availableMoment();
  if (thought) {
    thought.classList.toggle('has-invite', !!(visit || walkingMoment));
    thought.innerHTML = walkingMoment
      ? '<span>Walking with ' +
        escapeHtml(STORIES[walkingMoment].name) +
        ' · Meet now →</span><em>Skip the walk, or move to cancel.</em>'
      : visit
        ? '<span>' +
          escapeHtml(visit.story.name) +
          ' · Join for 8 min →</span><em>“' +
          escapeHtml(visit.story.invite) +
          '”</em>'
        : `<span>${escapeHtml(personal.mood.name)}</span><em>“${escapeHtml(personal.mood.thought)}”</em>`;
  }
  const evening = evenings.getSnapshot();
  $('#floor-button').hidden = s.phase !== 'office' || !featureKnown(s, 'equipment');
  $('#life-button').hidden = !featureKnown(s, 'ambitions');
  $('#projects-button').hidden = s.phase === 'home' || !featureKnown(s, 'contracts');
  $('#promotion-button').hidden = s.phase === 'home' || !featureKnown(s, 'elections');
  $('#life-button span').textContent = 'Your life';
  $('#tasks-button span').textContent = s.phase === 'home' ? 'Home' : 'Tasks';
  const workload = pressure.getSnapshot();
  $('#project-alert').hidden =
    !workload.active || (!workload.workload.overloaded && !workload.warnings.length);
  $('#projects-button').setAttribute(
    'aria-label',
    workload.active && workload.workload.overloaded ? 'Projects · overcommitted' : 'Projects',
  );
  const dayNames = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
  $('#day-label').textContent =
    `${dayNames[(s.day - 1) % 5]} / DAY ${String(s.day).padStart(2, '0')}`;
  const h = Math.floor(s.minute / 60),
    m = Math.floor(s.minute % 60);
  $('#time-label').innerHTML =
    `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')}<small>${h >= 12 ? 'PM' : 'AM'}</small>`;
  $('#day-progress-fill').style.width =
    `${Math.max(0, Math.min(100, ((s.minute - 540) / 480) * 100))}%`;
  $('#phase-label').textContent =
    modalOpen || paused
      ? 'TAKING A MOMENT'
      : s.phase === 'office'
        ? { studio: 'MERIDIAN STUDIO', operations: 'OPERATIONS', terrace: 'ROOF GARDEN' }[
            life.getSnapshot().department
          ]
        : evening.area === 'neighborhood'
          ? 'THE NEIGHBORHOOD'
          : 'HOME / OFF THE CLOCK';
  const speedButton = $('#speed-button');
  speedButton.textContent = `${speed}×`;
  speedButton.setAttribute('aria-label', `${speed}× · Change game speed`);
  $('#player-label').textContent = s.name;
  $('#profile-initial').textContent = s.name.slice(0, 1).toUpperCase();
  $('#profile-initial').style.background = s.characterColor;
  $('#career-label').textContent = sim.getCareer().title;
  $('#money-label').textContent = money(s.money);
  const delegated = new Set(
    life
      .getSnapshot()
      .tasks.filter((t) => t.delegated)
      .map((t) => t.id),
  );
  const nextTask = s.tasks.find((t) => !t.done && !delegated.has(t.id)),
    done = s.tasks.filter((t) => t.done).length;
  $('#objective-text').textContent =
    s.phase === 'home'
      ? evening.appointment
        ? `Meet ${evening.appointment.name} · ${VENUE_NAMES[evening.appointment.venue]}`
        : 'The neighborhood is waiting'
      : nextTask?.title ||
        (delegated.size
          ? 'Your team is working. Check your computer.'
          : 'Your list is clear. Enjoy the day.');
  $('#objective-meta').textContent =
    s.phase === 'home'
      ? evening.appointment
        ? 'TONIGHT · 18:30–22:00'
        : 'BEYOND THE DESK'
      : `${done} / ${s.tasks.length} DAILY TASKS COMPLETE`;
  const issue = floor.getSnapshot().active;
  $('#objective-button').classList.toggle('floor-objective', s.phase === 'office' && !!issue);
  if (s.phase === 'office' && issue) {
    $('#objective-text').textContent = issue.instruction;
    $('#objective-meta').textContent =
      `LIVE · ${Math.ceil(issue.remaining)} MIN LEFT · ${issue.step + 1}/3`;
    $('#objective-button').setAttribute(
      'aria-label',
      `${issue.title}. ${issue.instruction}. ${Math.ceil(issue.remaining)} minutes left`,
    );
  } else $('#objective-button').removeAttribute('aria-label');
  const discovery = nextDiscovery(s);
  if (discovery && !openingActive()) {
    $('#objective-meta').textContent =
      DISCOVERY_STORIES[discovery].speaker.toUpperCase() + ' · A MOMENT TOGETHER';
    $('#objective-text').textContent = DISCOVERY_STORIES[discovery].invitation;
    $('#objective-button').classList.remove('floor-objective');
    $('#objective-button').removeAttribute('aria-label');
  }
  $('#task-count').textContent = String(s.tasks.length - done);
  $('#task-count').hidden = s.phase !== 'office';
  const unread = life.getSnapshot().messages.filter((m) => !m.read).length;
  $('#mail-count').textContent = String(unread);
  $('#mail-count').hidden = s.phase !== 'office' || !unread;
  $('#computer-button span').textContent = s.phase === 'home' ? 'Style' : 'Computer';
  for (const key of ['energy', 'hunger', 'stress', 'social'] as const) {
    const val = Math.round(key === 'stress' ? 100 - s.stress : s[key]);
    $(`#value-${key}`).textContent = String(val);
    updateProgressBar($(`#track-${key}`), val, { fill: $(`#bar-${key}`), valueText: `${val}%` });
    $(`#need-${key}`).classList.toggle('low', val < 25);
  }
  const fatigueChip = document.querySelector<HTMLButtonElement>('#fatigue-chip');
  if (fatigueChip) {
    const showFatigue = workload.active;
    fatigueChip.hidden = !showFatigue;
    if (showFatigue) {
      const f = Math.round(workload.fatigue),
        pts = Math.round(workload.qualityPenalty * 100);
      fatigueChip.classList.toggle('is-warning', workload.qualityPenalty > 0);
      $('#fatigue-value').textContent = `${f} / 100`;
      $('#fatigue-penalty').textContent = pts > 0 ? `−${pts} pts quality` : 'No quality penalty';
      fatigueChip.setAttribute(
        'aria-label',
        pts > 0
          ? `Fatigue ${f} out of 100, minus ${pts} points quality penalty`
          : `Fatigue ${f} out of 100, no quality penalty`,
      );
    }
  }
  const pauseIcon = paused ? 'play' : 'pause',
    pauseButton = $('#pause-button');
  if (pauseButton.dataset.icon !== pauseIcon) {
    pauseButton.dataset.icon = pauseIcon;
    pauseButton.innerHTML = icon(pauseIcon);
  }
  pauseButton.setAttribute('aria-label', paused ? 'Resume game' : 'Pause game');
  $('#save-label').textContent = lastSaved({
    ...officeVault.info(),
    ok: sim.state.storageAvailable && officeVault.info().ok,
  });
}
function openModal(title: string, kicker = '', closable = true, wide = false) {
  if (saveCleanup) {
    saveCleanup();
    saveCleanup = null;
  }
  leaveMoment();
  clearHomeScene();
  if (personalCleanup) {
    personalCleanup();
    personalCleanup = null;
  }
  if (floorWorkbenchCleanup) {
    floorWorkbenchCleanup();
    floorWorkbenchCleanup = null;
  }
  document.body.classList.remove('working-floor');
  if (eveningCleanup) {
    eveningCleanup();
    eveningCleanup = null;
  }
  if (workdayCleanup) {
    workdayCleanup();
    workdayCleanup = null;
  }
  if (politicsCleanup) {
    politicsCleanup();
    politicsCleanup = null;
  }
  if (computerCleanup) {
    computerCleanup();
    computerCleanup = null;
  }
  if (minigameCleanup) {
    minigameCleanup();
    minigameCleanup = null;
  }
  modalFocus.onOpen();
  modalOpen = true;
  modalCanClose = closable;
  world.stop();
  pendingStation = null;
  pendingAction = null;
  keys.clear();
  joystick = { x: 0, y: 0 };
  app.setAttribute('inert', '');
  canvas.setAttribute('inert', '');
  if (started) {
    $('#station-hover').hidden = true;
    $('#interact-button').hidden = true;
    $('#listen-button').hidden = true;
  }
  modalLayer.innerHTML = `<div class="modal-backdrop"><section class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><header class="modal-header"><div>${kicker ? `<span class="eyebrow">${escapeHtml(kicker)}</span>` : ''}<h2 id="modal-title">${escapeHtml(title)}</h2></div>${closable ? `<button class="icon-btn modal-close" aria-label="${SHARED_UI.close}">${icon('close')}</button>` : ''}</header><div class="modal-body"></div><span class="modal-pause">${icon('pause')} ${SHARED_UI.clock}</span></section></div>`;
  if (closable) {
    $('.modal-close').onclick = closeModal;
    $('.modal-backdrop').onclick = (e) => {
      if (e.target === e.currentTarget) closeModal();
    };
  }
  updateHUD();
  return $('.modal-body');
}
function closeModal() {
  if (saveCleanup) {
    saveCleanup();
    saveCleanup = null;
  }
  leaveMoment();
  clearHomeScene();
  if (personalCleanup) {
    personalCleanup();
    personalCleanup = null;
  }
  if (floorWorkbenchCleanup) {
    floorWorkbenchCleanup();
    floorWorkbenchCleanup = null;
  }
  document.body.classList.remove('working-floor');
  if (currentActivity === 'repair') {
    currentActivity = 'idle';
    world.setPlayerActivity('idle');
  }
  if (eveningCleanup) {
    eveningCleanup();
    eveningCleanup = null;
  }
  if (workdayCleanup) {
    workdayCleanup();
    workdayCleanup = null;
  }
  if (politicsCleanup) {
    politicsCleanup();
    politicsCleanup = null;
  }
  if (computerCleanup) {
    computerCleanup();
    computerCleanup = null;
  }
  if (currentActivity === 'typing') {
    currentActivity = sim.state.officeLife?.carryingPacket ? 'carry' : 'idle';
    world.setPlayerActivity(currentActivity);
  }
  if (minigameCleanup) {
    minigameCleanup();
    minigameCleanup = null;
  }
  modalLayer.innerHTML = '';
  modalOpen = false;
  app.removeAttribute('inert');
  canvas.removeAttribute('inert');
  modalFocus.onClose();
  if (started) $('#movement-hint').textContent = 'Click to walk · WASD to move · E to interact';
  updateHUD();
}
function showTasks() {
  if (sim.state.phase === 'home') {
    showHome();
    return;
  }
  showWorkdayDesk('queue');
}
function showWorkdayDesk(initialTab: WorkdayTab = 'queue') {
  const body = openModal('Workday Desk', 'WORKDAY DESK', true, true);
  workdayCleanup = mountWorkdayDesk(
    body,
    {
      office: life,
      pressure,
      floor,
      getState: () => sim.state,
      getActionCost: (action) => sim.getActionCost(action),
    },
    {
      initialTab,
      onResult: result,
      onClose: closeModal,
      onWorkDaily: (station, action) => {
        closeModal();
        travelTo(station, action);
      },
      onWorkProject: beginProjectStage,
      onGoFloor: goFloorStep,
      onTravelDepartment: changeDepartment,
      onOpenChat: (npcId) => showComputer('chat', npcId),
    },
  );
}
function showPlaces() {
  if (sim.state.phase === 'home') {
    if (evenings.getSnapshot().area === 'home') showHomePlaces();
    else showEvening();
    return;
  }
  const body = openModal('A change of scene.', 'THE MERIDIAN BUILDING');
  renderDepartments(body, life, changeDepartment, showFloorStations);
}
function showFloorStations() {
  const body = openModal('Find your way.', 'EXPLORE THIS FLOOR');
  body.innerHTML = `<div class="places-grid">${world
    .getActiveStations()
    .map(
      (s) =>
        `<button class="place-card" data-station="${s.id}"><span class="place-icon" style="--place-color:${s.color}">${icon(stationIcon(s.id))}</span><span><strong>${escapeHtml(s.name)}</strong><small>${escapeHtml(s.hint)}</small></span>${icon('chevron')}</button>`,
    )
    .join('')}</div>`;
  body.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((b) => {
    b.onclick = () => {
      closeModal();
      travelTo(b.dataset.station!);
    };
  });
}
function changeDepartment(department: Department) {
  if (department === life.getSnapshot().department) {
    closeModal();
    return;
  }
  const r = life.act({ type: 'department', department });
  closeModal();
  result(r);
  if (r.ok && sim.state.phase === 'office') {
    world.setDepartment(department);
    pendingStation = null;
    pendingAction = null;
    world.setPlayerActivity(currentActivity);
    updateHUD();
  }
}
function toggleCamera() {
  const mode = world.getCameraMode() === 'overhead' ? 'follow' : 'overhead';
  world.setCameraMode(mode);
  const b = $('#camera-mode');
  if (b) {
    b.textContent = mode === 'follow' ? 'TOP' : '3D';
    b.setAttribute(
      'aria-label',
      mode === 'follow' ? 'TOP · Switch to overhead camera' : '3D · Switch to follow camera',
    );
  }
  if (started)
    toast(
      mode === 'follow' ? 'A closer look.' : 'The bigger picture.',
      mode === 'follow'
        ? 'The camera follows you. Q / R or right-drag to turn.'
        : 'Click the floor or a station to find your way.',
    );
}
function useComputer(initialApp: ComputerApp = 'mail') {
  if (sim.state.phase !== 'office') {
    showCustomize();
    return;
  }
  if (life.getSnapshot().department !== 'studio') {
    const r = life.act({ type: 'department', department: 'studio' });
    result(r);
    if (!r.ok || sim.state.phase !== 'office') return;
    world.setDepartment('studio');
  }
  const desk = STATIONS.find((s) => s.id === 'desk')!,
    p = world.getPlayerPosition();
  if (Math.hypot(desk.x - p.x, desk.z - p.z) < 2.1) showComputer(initialApp);
  else {
    closeModal();
    travelTo('desk', `computer:${initialApp}`);
  }
}
function showComputer(initialApp: ComputerApp = 'mail', initialChannel?: string) {
  const body = openModal(
    'Meridian OS',
    sim.state.phase === 'home' ? 'YOUR NOTEBOOK · OFF THE CLOCK' : 'YOUR DESKTOP · YOUR WORKDAY',
    true,
    true,
  );
  body.closest('.modal')?.classList.add('computer-modal');
  currentActivity = 'typing';
  world.setPlayerActivity('typing');
  const getSchedule = () => {
    const gates = {
      contracts: featureKnown(sim.state, 'contracts'),
      elections: featureKnown(sim.state, 'elections'),
      equipment: featureKnown(sim.state, 'equipment'),
      ambitions: featureKnown(sim.state, 'ambitions'),
    };
    return aggregateSchedule({
      office: life.getSnapshot(),
      pressure: gates.contracts ? pressure.getSnapshot() : null,
      politics: gates.elections ? politics.getSnapshot() : null,
      floor: gates.equipment ? floor.getSnapshot() : null,
      evening: gates.ambitions ? evenings.getSnapshot() : null,
      gates,
    });
  };
  computerCleanup = mountComputer(body, life, {
    initialApp,
    initialChannel,
    getSchedule,
    onWorkdayDesk: (tab) => showWorkdayDesk(tab || 'queue'),
    onProjects: featureKnown(sim.state, 'contracts') ? () => showProjects() : undefined,
    onPolitics: featureKnown(sim.state, 'elections') ? () => showPolitics() : undefined,
    onFloor: featureKnown(sim.state, 'equipment') ? () => showFloorBoard() : undefined,
    onEvening: featureKnown(sim.state, 'ambitions') ? () => showEvening() : undefined,
    onResult: result,
    onClose: closeModal,
  });
}
function showFloorBoard() {
  if (showDiscovery('equipment')) return;
  if (sim.state.phase !== 'office') {
    toast('Back tomorrow', 'The office floor is quiet after your shift.');
    return;
  }
  showWorkdayDesk('queue');
}
function nearFloorStep() {
  if (sim.state.phase !== 'office' || world.getDepartment() !== 'studio') return false;
  const issue = floor.getSnapshot().active,
    p = world.getPlayerPosition(),
    station = STATIONS.find((s) => s.id === issue?.station);
  return !!station && Math.hypot(p.x - station.x, p.z - station.z) <= 1.9;
}
function goFloorStep() {
  const issue = floor.getSnapshot().active;
  if (!issue) return;
  closeModal();
  travelTo(issue.station, `floor:${issue.id}`);
}
function performFloorStep(expectedId?: string) {
  if (floorActionBusy || modalOpen || paused || photoMode) return;
  const issue = floor.getSnapshot().active;
  if (!issue || (expectedId && issue.id !== expectedId)) {
    toast('The floor has moved on', 'Check the live objective for what needs you now.');
    return;
  }
  if (!nearFloorStep()) {
    goFloorStep();
    return;
  }
  if (issue.step < 2) {
    floorActionBusy = true;
    const r = floor.act({
      type: 'step',
      eventId: issue.id,
      position: world.getPlayerPosition(),
      department: world.getDepartment(),
    });
    floorActionBusy = false;
    result(r);
    return;
  }
  if (sim.state.minute + 7 >= issue.deadline) {
    toast(
      'The window is closing',
      'This repair needs seven minutes before the deadline. You can still continue with your other work.',
      'bad',
    );
    return;
  }
  const body = openModal(issue.title, 'HANDS ON · THE CLOCK WAITS', true, true);
  document.body.classList.add('working-floor');
  currentActivity = 'repair';
  world.setPlayerActivity('repair');
  let submitted = false;
  floorWorkbenchCleanup = mountFloorWorkbench(body, {
    kind: issue.puzzle.kind,
    seed: issue.puzzle.seed,
    difficulty: issue.puzzle.difficulty,
    title: issue.title,
    onCancel: closeModal,
    onComplete: (quality) => {
      if (submitted) return;
      submitted = true;
      closeModal();
      const r = floor.act({
        type: 'repair',
        eventId: issue.id,
        quality,
        position: world.getPlayerPosition(),
        department: world.getDepartment(),
      });
      result(r);
    },
  });
}
function updateFloorWorldUI() {
  const marker = $('#floor-marker'),
    speech = $('#floor-speech');
  if (!marker || !speech) return;
  if (openingActive()) {
    marker.hidden = true;
    speech.hidden = true;
    return;
  }
  const issue = floor.getSnapshot().active,
    visible =
      started &&
      !modalOpen &&
      !paused &&
      !photoMode &&
      sim.state.phase === 'office' &&
      world.getDepartment() === 'studio';
  marker.hidden = true;
  speech.hidden = true;
  if (!visible || !issue) return;
  const station = STATIONS.find((s) => s.id === issue.station);
  if (!station) return;
  const point = world.project(station.x, 1.6, station.z);
  if (point.x > 32 && point.x < innerWidth - 32 && point.y > 155 && point.y < innerHeight - 140) {
    marker.hidden = false;
    marker.style.left = `${point.x}px`;
    marker.style.top = `${point.y}px`;
    $('.floor-marker-step', marker).textContent = `${issue.step + 1}/3`;
    $('strong', marker).textContent =
      issue.step === 0 ? 'Collect' : issue.step === 1 ? 'Deliver' : 'Get hands on';
    marker.classList.toggle('urgent', issue.remaining < 30);
  }
  const person = world.getCoworkerPosition(issue.npcId);
  if (person && worldTime < floorSpeechUntil && innerWidth > 650) {
    const pos = world.project(person.x, 2.5, person.z);
    if (pos.x > 145 && pos.x < innerWidth - 145 && pos.y > 180 && pos.y < innerHeight - 190) {
      speech.hidden = false;
      speech.style.left = `${pos.x}px`;
      speech.style.top = `${pos.y}px`;
      speech.innerHTML = `<strong>${escapeHtml(issue.speaker)}</strong><span>${escapeHtml(issue.body.length > 135 ? issue.body.slice(0, 132) + '…' : issue.body)}</span>`;
    }
  }
}

function showPersonal(initial: 'today' | 'pursuits' | 'people' | 'memories' = 'today') {
  if (showDiscovery('ambitions')) return;
  const body = openModal('A whole life.', 'OFFICE HOURS · BEYOND YOUR JOB TITLE', true, true);
  personalCleanup = mountPersonalLife(
    body,
    personal,
    result,
    () => showEvening(),
    initial,
    stageHomeAction,
  );
}
function availableMoment() {
  const visit = personal.invitation;
  if (!visit || sim.state.officeLife?.department !== 'studio') return null;
  if (
    sim.state.floor?.active?.assistant?.npcId === visit.person ||
    politics.getEncounter()?.npcIds.includes(visit.person)
  )
    return null;
  return visit;
}
function leaveMoment() {
  if (!walkingMoment && !inMoment) return;
  world.stop();
  world.finishVisit();
  walkingMoment = null;
  inMoment = false;
  if (started && $('#movement-hint'))
    $('#movement-hint').textContent = 'Click to walk · WASD to move · E to interact';
}
function clearHomeScene() {
  if (!homeScene) return;
  homeScene = null;
  world.stop();
  world.setPlayerActivity('idle');
  currentActivity = 'idle';
  world.finishVisit();
  const strip = document.getElementById('home-scene-strip');
  if (strip) strip.hidden = true;
}
function stageHomeAction(action: PersonalAction): boolean {
  const scene = homeSceneFor(action);
  if (!scene || sim.state.phase !== 'home' || evenings.getSnapshot().area !== 'home') return false;
  const target = world.getHomeStations().find((s) => s.id === scene.station);
  if (!target) return false;
  if (action.type === 'ritual' && personal.data.actions.includes(action.id)) {
    result(personal.act(action));
    return true;
  }
  closeModal();
  releaseSeatedPose();
  world.stop();
  keys.clear();
  pendingStation = null;
  pendingAction = null;
  if (!world.goTo(target.x, target.z)) {
    toast('Give yourself a little room', 'Try again from the middle of the room.');
    return true;
  }
  homeScene = { action, scene, destination: world.getWalkDestination() ?? target, elapsed: null };
  const strip = $('#home-scene-strip');
  strip.hidden = false;
  $('strong', strip).textContent = scene.title;
  $('p', strip).textContent = 'Walking to ' + target.name.toLowerCase() + '…';
  $<HTMLButtonElement>('[data-home-finish]', strip).disabled = true;
  return true;
}
function finishHomeScene() {
  const stage = homeScene;
  if (!stage || stage.elapsed === null) return;
  clearHomeScene();
  result(personal.act(stage.action));
}
function updateHomeScene(dt: number) {
  const h = homeScene;
  if (!h) return;
  if (h.elapsed === null) {
    const p = world.getPlayerPosition();
    if (Math.hypot(p.x - h.destination.x, p.z - h.destination.z) > 0.2) return;
    world.stop();
    world.setPlayerActivity(h.scene.pose);
    world.focusMoment();
    h.elapsed = 0;
    const strip = $('#home-scene-strip');
    $('p', strip).textContent = h.scene.detail;
    $<HTMLButtonElement>('[data-home-finish]', strip).disabled = false;
  } else {
    h.elapsed += dt;
    if (h.elapsed >= 4.5) finishHomeScene();
  }
}
function meetForMoment() {
  const v = availableMoment();
  if (!v || walkingMoment) return;
  closeModal();
  world.stop();
  releaseSeatedPose();
  keys.clear();
  joystick = { x: 0, y: 0 };
  pendingStation = null;
  pendingAction = null;
  if (!world.startVisit(v.person, v.story.station)) {
    toast('A crowded aisle', 'The invitation is still open. Try from the main aisle.');
    return;
  }
  walkingMoment = v.person;
  $('#movement-hint').textContent =
    'Meeting ' + v.story.name + ' at ' + v.story.place.toLowerCase() + '…';
  updateHUD();
}
function showSharedMoment(person: Person) {
  const v = personal.invitation;
  if (!v || v.person !== person) {
    leaveMoment();
    return;
  }
  walkingMoment = null;
  world.focusMoment();
  const body = openModal(
    v.script.title,
    'WITH ' + v.story.name.toUpperCase() + ' · ' + v.story.place.toUpperCase(),
  );
  inMoment = true;
  body.closest('.modal-backdrop')?.classList.add('moment-scene');
  body.innerHTML =
    '<p class="moment-line">' +
    escapeHtml(v.opening) +
    '</p><div class="moment-replies"></div><button class="text-btn" id="moment-pass">Another time</button>';
  for (const answer of ['listen', 'share'] as const) {
    const b = document.createElement('button');
    b.className = 'moment-answer';
    b.textContent = v.script[answer].label;
    b.onclick = () => finishSharedMoment(person, answer, body);
    body.querySelector('.moment-replies')!.append(b);
  }
  $('#moment-pass').onclick = () => {
    if (!openingActive()) personal.passInvitation(person);
    closeModal();
    persist();
  };
}
function finishSharedMoment(person: Person, answer: Answer, body: HTMLElement) {
  const hadGift = !!personal.data.moments.shelf[person],
    r = personal.shareMoment(person, answer);
  if (!r.ok) {
    closeModal();
    return;
  }
  seenPersonal.add('shared-' + person + '-' + sim.state.day);
  if (person === 'maya') progressOpening('shared');
  const story = STORIES[person];
  persist();
  updateHUD();
  body.innerHTML =
    '<p class="moment-line">' +
    escapeHtml(r.message) +
    '</p>' +
    (!hadGift
      ? '<p class="moment-object-note">' +
        icon('home') +
        '<span>On your windowsill tonight: <strong>' +
        escapeHtml(story.item) +
        '</strong>.</span></p>'
      : '') +
    '<button class="primary" id="end-shared-moment">Back to the day</button>';
  $('#end-shared-moment').textContent =
    sim.state.firstDay?.step === 'ready' ? 'Make this place my own' : 'Back to the day';
  $('#end-shared-moment').onclick = () => {
    closeModal();
    if (sim.state.firstDay?.step === 'ready') progressOpening('finish');
  };
  $('#end-shared-moment').focus();
}
function showKeepsake(person: Person) {
  const k = personal.data.moments.shelf[person];
  if (!k) return;
  const story = STORIES[person],
    beat = story.beats[Math.min(2, k.beat)],
    response = beat[k.answer];
  const body = openModal(story.item, 'YOUR WINDOWSILL · FROM DAY ' + k.day);
  body.closest('.modal-backdrop')?.classList.add('moment-scene');
  world.focusMoment();
  inMoment = true;
  body.innerHTML =
    '<p class="moment-line">' +
    escapeHtml(story.stillLife) +
    '</p><p class="moment-origin"><strong>' +
    escapeHtml(beat.title) +
    '</strong><br>' +
    escapeHtml(response.reply) +
    '</p>';
  if (k.used)
    body.insertAdjacentHTML(
      'beforeend',
      '<p class="moment-object-note">' + escapeHtml(story.evening) + '</p>',
    );
  else {
    const b = document.createElement('button');
    b.className = 'primary';
    b.textContent = story.use + ' · 10 min';
    b.disabled = !!personal.reason(10);
    b.onclick = () => {
      const r = personal.useKeepsake(person);
      if (!r.ok) {
        toast(r.title, r.message);
        return;
      }
      persist();
      updateHUD();
      b.remove();
      const note = document.createElement('p');
      note.className = 'moment-line';
      note.textContent = r.message;
      body.prepend(note);
      body.querySelector<HTMLButtonElement>('.text-btn')?.focus();
    };
    body.append(b);
    if (b.disabled) {
      const n = document.createElement('small');
      n.textContent = personal.reason(10);
      body.append(n);
    }
  }
  const close = document.createElement('button');
  close.className = 'text-btn';
  close.textContent = 'Back to my evening';
  close.onclick = closeModal;
  body.append(close);
}
function addInvitation(host: HTMLElement) {
  const v = availableMoment();
  if (!v) return;
  const card = document.createElement('aside');
  card.className = 'moment-letter';
  card.innerHTML =
    '<span class="eyebrow">A WORD FROM ' +
    escapeHtml(v.story.name.toUpperCase()) +
    '</span><p>“' +
    escapeHtml(v.story.invite) +
    '”</p><div><button class="primary">Join ' +
    escapeHtml(v.story.name) +
    ' · 8 min</button><button class="text-btn">Not today</button></div>';
  host.prepend(card);
  card.querySelector<HTMLButtonElement>('.primary')!.onclick = meetForMoment;
  card.querySelector<HTMLButtonElement>('.text-btn')!.onclick = () => {
    personal.passInvitation(v.person);
    card.remove();
    persist();
    updateHUD();
  };
}
function showEvening(
  initialTab: 'tonight' | 'ambitions' | 'memories' = 'tonight',
  venue?: EveningVenue,
) {
  if (showDiscovery('ambitions')) return;
  const body = openModal(
    venue ? VENUE_NAMES[venue] : 'A life beyond the desk.',
    venue ? 'THE NEIGHBORHOOD · YOUR EVENING' : 'PLANS · PEOPLE · THE THINGS THAT MATTER',
    true,
    true,
  );
  eveningCleanup = mountAfterHours(body, evenings, {
    initialTab,
    venue,
    onResult: result,
    onVisit: visitVenue,
    onTravel: (area) => changeEveningArea(area, area === 'home'),
    onChoice: (choiceId, place) =>
      submitEveningAction({ type: 'choice', choiceId, venue: place }, place),
    onActivity: (id, place) => submitEveningAction({ type: 'activity', id, venue: place }, place),
    onClose: closeModal,
  });
}
function changeEveningArea(area: 'home' | 'neighborhood', openHome = false) {
  pendingStation = null;
  pendingAction = null;
  world.stop();
  closeModal();
  const r = evenings.act({ type: 'travel', area });
  result(r);
  if (r.ok) {
    currentActivity = 'idle';
    world.setEveningArea(area);
    if (openHome) showHome();
  }
  return r.ok;
}
function visitVenue(venue: EveningVenue) {
  if (sim.state.phase !== 'home') {
    toast('After your shift', 'Clock out and head home before exploring the neighborhood.');
    return;
  }
  if (evenings.getSnapshot().area !== 'neighborhood' && !changeEveningArea('neighborhood')) return;
  closeModal();
  travelTo(`city-${venue}`);
}
function submitEveningAction(action: EveningAction, venue: EveningVenue) {
  const station = world.getActiveStations().find((s) => s.id === `city-${venue}`),
    p = world.getPlayerPosition();
  if (!station || Math.hypot(p.x - station.x, p.z - station.z) > 2) {
    toast('Be there for it', `Walk to ${VENUE_NAMES[venue]} first.`, 'bad');
    return;
  }
  const r = evenings.act(action);
  result(r);
  if (sim.state.phase === 'home') showEvening('tonight', venue);
}
function togglePhoto(value: boolean) {
  if (!started || modalOpen) return;
  leaveMoment();
  clearHomeScene();
  photoMode = value;
  keys.clear();
  pendingStation = null;
  pendingAction = null;
  world.stop();
  document.body.classList.toggle('photo-mode', value);
}
let capturedPhotoUrl: string | null = null;
async function savePhoto() {
  const button = $<HTMLButtonElement>('#photo-save');
  button.disabled = true;
  button.textContent = 'Preparing photo…';
  try {
    const blob = await world.capturePhoto();
    if (capturedPhotoUrl) URL.revokeObjectURL(capturedPhotoUrl);
    capturedPhotoUrl = URL.createObjectURL(blob);
    let link = document.querySelector<HTMLAnchorElement>('#photo-download');
    if (!link) {
      link = document.createElement('a');
      link.id = 'photo-download';
      link.className = 'photo-download';
      button.after(link);
    }
    link.download = `office-hours-day-${sim.state.day}.png`;
    link.href = capturedPhotoUrl;
    link.textContent = 'Download PNG';
    button.textContent = 'Retake photo';
  } catch {
    button.textContent = 'Could not save · try again';
  } finally {
    button.disabled = false;
  }
}
function currentWorkDifficulty(): PressureDifficulty {
  return pressure.getSnapshot().active ? pressure.getSnapshot().difficulty : 'standard';
}
function showProjects() {
  showWorkdayDesk('queue');
}
function beginProjectStage(projectId: string, stageId: string, approach: WorkApproach) {
  const p = pressure.getSnapshot().projects.find((p) => p.id === projectId),
    stage = p?.stages.find((s) => s.id === stageId);
  const choice = stage?.approaches.find((a) => a.id === approach);
  if (!stage || !choice || choice.disabled) {
    toast(
      'Check the plan first',
      choice?.reason || 'This project stage is no longer available.',
      'bad',
    );
    return;
  }
  closeModal();
  travelTo(stage.station, `project:${projectId}:${stageId}:${approach}`);
}
function playProjectStage(projectId: string, stageId: string, approach: WorkApproach) {
  const p = pressure.getSnapshot().projects.find((p) => p.id === projectId),
    stage = p?.stages.find((s) => s.id === stageId);
  const choice = stage?.approaches.find((a) => a.id === approach);
  if (!p || !stage || !choice || choice.disabled) {
    toast('The project needs a new plan', choice?.reason || 'The stage is unavailable.', 'bad');
    showProjects();
    return;
  }
  const body = openModal(
    stage.title,
    `${p.client} · ${choice.label.toUpperCase()} · ${choice.minutes} MIN`,
    true,
    true,
  );
  currentActivity = stage.station === 'desk' ? 'typing' : 'idle';
  world.setPlayerActivity(currentActivity);
  let finished = false;
  const seed = Array.from(`${projectId}/${stageId}/${stage.attempts}`).reduce(
    (v, c) => (Math.imul(v, 31) + c.charCodeAt(0)) >>> 0,
    sim.state.seed,
  );
  minigameCleanup = launchMinigame(
    stage.action,
    body,
    (quality) => {
      if (finished) return;
      finished = true;
      closeModal();
      const r = pressure.act({ type: 'work', projectId, stageId, approach, quality });
      result(r);
      if (sim.state.phase === 'office') showProjects();
    },
    seed,
    { difficulty: currentWorkDifficulty() },
  );
}
function showPolitics(initialTab: 'promotion' | 'notes' | 'results' = 'promotion') {
  if (showDiscovery('elections')) return;
  politics.sync();
  const body = openModal('One chair. Three candidates.', 'THE DIRECTOR SELECTION', true, true);
  body.closest('.modal')?.classList.add('politics-modal');
  politicsCleanup = mountPolitics(body, politics, {
    initialTab,
    onResult: result,
    onFindEncounter: findEncounter,
  });
}
function findEncounter(encounter: PoliticsEncounter) {
  closeModal();
  if (politics.getEncounter()?.id !== encounter.id) {
    toast('The conversation has moved on.', 'Look for another gathering around the studio.');
    return;
  }
  travelTo(encounter.station, `overhear:${encounter.id}`);
}
function nearbyConversation() {
  const encounter = politics.getEncounter();
  if (
    !encounter ||
    !encounter.npcIds.every((id) => {
      const p = world.getCoworkerPosition(id);
      return p && Math.hypot(p.x - encounter.x, p.z - encounter.z) < 1.25;
    })
  )
    return null;
  return politics.nearby(world.getPlayerPosition());
}
function listenNearby() {
  if (modalOpen || paused || sim.state.phase !== 'office') return;
  const nearby = nearbyConversation();
  if (!nearby) return;
  const r = politics.act({
    type: 'listen',
    encounterId: nearby.encounterId,
    position: world.getPlayerPosition(),
  });
  result(r);
  if (!r.ok || sim.state.phase !== 'office') return;
  const body = openModal('A word in the hallway.', 'OVERHEARD AT MERIDIAN', true, true);
  body.closest('.modal')?.classList.add('politics-modal');
  politicsCleanup = renderOverheard(body, politics, nearby.encounterId, {
    onResult: result,
    onNotebook: () => showPolitics('notes'),
    onClose: closeModal,
  });
}
function showCustomize() {
  const body = openModal('Make it yours.', 'YOUR HOME & DESK');
  renderCustomization(body, life, result, () => {
    closeModal();
    syncLife();
  });
}
function showHomePlaces() {
  const body = openModal('A little room to live.', 'YOUR APARTMENT');
  body.innerHTML = `<div class="places-grid">${world
    .getHomeStations()
    .map(
      (s) =>
        `<button class="place-card" data-home-station="${s.id}"><span class="place-icon">${icon(s.id === 'home-bed' ? 'moon' : s.id === 'home-kitchen' ? 'food' : s.id === 'home-seat' ? 'sun' : 'home')}</span><span><strong>${escapeHtml(s.name)}</strong><small>${escapeHtml(s.hint)}</small></span>${icon('chevron')}</button>`,
    )
    .join(
      '',
    )}</div><button class="secondary full" id="home-style">Rearrange & decorate</button><button class="text-btn" id="places-neighborhood">Out in the neighborhood</button>`;
  $('#places-neighborhood').onclick = () => showEvening();
  body.querySelectorAll<HTMLButtonElement>('[data-home-station]').forEach((b) => {
    b.onclick = () => {
      closeModal();
      travelTo(b.dataset.homeStation!);
    };
  });
  $('#home-style').onclick = showCustomize;
}
function physicalMoment(activity: 'coffee' | 'carry' | 'rest') {
  closeModal();
  const r = life.act({ type: 'physical', activity });
  result(r);
  if (r.ok && sim.state.phase === 'office') {
    currentActivity =
      activity === 'carry' ? (sim.state.officeLife?.carryingPacket ? 'carry' : 'idle') : activity;
    world.setPlayerActivity(currentActivity);
  }
}
function releaseSeatedPose() {
  if (currentActivity === 'rest' || currentActivity === 'typing') {
    currentActivity =
      sim.state.phase === 'office' && sim.state.officeLife?.carryingPacket ? 'carry' : 'idle';
    world.setPlayerActivity(currentActivity);
  }
}
function interactDepartment(id: string) {
  if (id === 'department-exit') {
    showPlaces();
    return;
  }
  if (id === 'ops-review') {
    showWorkdayDesk('queue');
    return;
  }
  const isCoffee = id.includes('coffee'),
    isPacket = id === 'ops-dispatch';
  const body = openModal(
    isCoffee ? 'A fresh cup.' : isPacket ? 'Where work becomes real.' : 'A little breathing room.',
    life.getSnapshot().department === 'terrace' ? 'THE ROOF GARDEN' : 'OPERATIONS',
  );
  body.innerHTML = `<p class="modal-intro">${isCoffee ? 'Take your coffee with you and enjoy a change of scene.' : isPacket ? (sim.state.officeLife?.carryingPacket ? 'You brought the studio packet. Hand it over here to make the evidence available for today’s delivery case.' : sim.state.officeLife?.packetDelivered ? 'The packet has been delivered. You can still review today’s situation.' : 'The studio archive has a paper packet for this desk. Collect it upstairs, then bring it here for handover.') : 'Sit down for a moment. The city has plenty going on without you having to solve all of it.'}</p><div class="action-list"><button class="action-card" id="physical-moment"><span><strong>${isCoffee ? 'Pour a coffee' : isPacket ? (sim.state.officeLife?.carryingPacket ? 'Deliver the packet' : 'Collect it from the studio') : 'Sit and unwind'}</strong><small>${isCoffee ? 'A small lift for your energy.' : isPacket ? (sim.state.officeLife?.carryingPacket ? 'Hand over the physical evidence and earn the team’s trust.' : 'Go to the studio archive to collect today’s packet.') : 'Take a proper break and restore some calm.'}</small></span>${icon(isCoffee ? 'coffee' : isPacket ? 'archive' : 'sun')}</button><button class="action-card" id="ops-casebook"><span><strong>Review today’s situation</strong><small>Open your work notebook here. Investigate, choose a response and see the consequences.</small></span>${icon('computer')}</button><button class="action-card" id="take-elevator"><span><strong>Take the elevator</strong><small>Studio, operations or the roof garden.</small></span>${icon('map')}</button></div>`;
  $('#physical-moment').onclick = () => {
    if (isPacket && !sim.state.officeLife?.carryingPacket) {
      closeModal();
      travelTo('archive');
      return;
    }
    physicalMoment(isCoffee ? 'coffee' : isPacket ? 'carry' : 'rest');
  };
  if (isPacket && sim.state.officeLife?.packetDelivered) {
    const b = $<HTMLButtonElement>('#physical-moment');
    b.disabled = true;
    $('strong', b).textContent = 'Delivered for today';
  }
  $('#ops-casebook').onclick = () => showWorkdayDesk('queue');
  $('#take-elevator').onclick = showPlaces;
}
function sleepAndContinue() {
  evenings.closeEvening();
  closeModal();
  const r = sim.nextDay();
  result(r);
  if (sim.state.phase === 'office') {
    setHomeScene(false);
    lastPhase = sim.state.phase;
    updateHUD();
    showMorning();
  }
}
function interactHome(id: string) {
  if (id.startsWith('home-keepsake:')) {
    const who = CAST.find((p) => id === 'home-keepsake:' + p);
    if (who) showKeepsake(who);
    return;
  }
  if (id === 'home-cat') {
    stageHomeAction({ type: 'ritual', id: 'pet' });
    return;
  }
  if (id === 'home-projects' || id === 'home-window') {
    showPersonal('pursuits');
    return;
  }
  if (id === 'home-door') {
    showEvening();
    return;
  }
  const body = openModal(
    id === 'home-bed'
      ? 'Tomorrow can wait.'
      : id === 'home-kitchen'
        ? 'Something warm.'
        : 'Your favorite corner.',
    'HOME · OFF THE CLOCK',
  );
  const action = id === 'home-bed' ? 'sleep' : id === 'home-kitchen' ? 'cook' : 'read';
  body.innerHTML = `<p class="modal-intro">${action === 'sleep' ? 'Turn the lights down and give tomorrow a rested version of you.' : action === 'cook' ? 'A little chopping, a little stirring. Dinner is one thing you can make just for yourself.' : 'Put the day down for a moment. There is more to you than what got done at work.'}</p><div class="action-list"><button class="action-card" id="home-object-use"><span><strong>${action === 'sleep' ? 'Get some sleep' : action === 'cook' ? 'Cook something good' : 'Sit and read'}</strong><small>${action === 'sleep' ? escapeHtml(personal.sleepPreview) : action === 'cook' ? `45 minutes · ${money(sim.state.inventory.includes('kitchen') ? 5 : 12)}` : '60 minutes · +12 XP and a calmer evening.'}</small></span>${icon(action === 'sleep' ? 'moon' : action === 'cook' ? 'food' : 'report')}</button><button class="action-card" id="home-object-style"><span><strong>Change this space</strong><small>Rearrange the furniture and choose a palette.</small></span>${icon('home')}</button></div>`;
  $('#home-object-use').onclick = () => {
    if (action === 'sleep') {
      sleepAndContinue();
      return;
    }
    closeModal();
    const r = sim.act(action);
    result(r);
    if (r.ok && action === 'read') {
      currentActivity = 'rest';
      world.setPlayerActivity('rest');
    }
  };
  if (action !== 'sleep' && sim.state.dailyStats.homeActivities.includes(action)) {
    const b = $<HTMLButtonElement>('#home-object-use');
    b.disabled = true;
    $('small', b).textContent = 'Enjoyed this evening.';
  }
  $('#home-object-style').onclick = showCustomize;
}
function stationIcon(id: string) {
  return (
    (
      {
        desk: 'mail',
        coffee: 'coffee',
        water: 'water',
        printer: 'printer',
        meeting: 'people',
        lounge: 'sun',
        archive: 'archive',
        boss: 'bag',
        exit: 'home',
      } as Record<string, string>
    )[id] || 'bag'
  );
}
function travelTo(id: string, action?: string) {
  leaveMoment();
  clearHomeScene();
  if (id.startsWith('npc:')) {
    meetCoworker(id.slice(4));
    return;
  }
  let station = world.getActiveStations().find((s) => s.id === id);
  if (!station && sim.state.phase === 'office' && STATIONS.some((s) => s.id === id)) {
    const r = life.act({ type: 'department', department: 'studio' });
    result(r);
    if (!r.ok || sim.state.phase !== 'office') return;
    world.setDepartment('studio');
    station = STATIONS.find((s) => s.id === id);
  }
  if (!station) return;
  releaseSeatedPose();
  pendingStation = station;
  pendingAction = action || null;
  if (!world.goTo(station.x, station.z)) {
    pendingStation = null;
    pendingAction = null;
    toast('Find a clear path', 'Try moving into the main aisle first.', 'bad');
    return;
  }
  if (id.startsWith('home-')) {
    const dest = world.getWalkDestination();
    if (dest) pendingStation = { ...station, ...dest };
  }
  $('#movement-hint').textContent = `Walking to ${station.name.toLowerCase()}…`;
}
function interact(station: Station) {
  if (openingActive()) {
    const step = sim.state.firstDay?.step;
    if (step === 'walk' && station.id === 'desk') {
      pendingStation = null;
      pendingAction = null;
      world.stop();
      progressOpening('arrived');
      return;
    }
    if (step === 'work' && station.id === 'desk') {
      pendingStation = null;
      pendingAction = null;
      playActivity('inbox');
      return;
    }
    pendingStation = null;
    pendingAction = null;
    openingAction();
    return;
  }
  pendingStation = null;
  const requested = pendingAction;
  pendingAction = null;
  if (requested?.startsWith('floor:')) {
    performFloorStep(requested.slice(6));
    return;
  }
  if (station.id.startsWith('city-')) {
    if (station.id === 'city-home') changeEveningArea('home', true);
    else showEvening('tonight', station.id.slice(5) as EveningVenue);
    return;
  }
  if (station.id.startsWith('npc:')) {
    showDialogue(station.id.slice(4));
    return;
  }
  if (requested?.startsWith('project:')) {
    const [, projectId, stageId, approach] = requested.split(':');
    playProjectStage(projectId, stageId, approach as WorkApproach);
    return;
  }
  if (requested?.startsWith('computer:')) {
    showComputer(requested.slice(9) as ComputerApp);
    return;
  }
  if (station.id.startsWith('home-')) {
    interactHome(station.id);
    return;
  }
  if (!STATIONS.some((s) => s.id === station.id)) {
    interactDepartment(station.id);
    return;
  }
  if (requested && ['inbox', 'report', 'printer', 'meeting', 'archive'].includes(requested)) {
    playActivity(requested as MinigameKind);
    return;
  }
  const actions: Record<
    string,
    Array<{ id: string; title: string; detail: string; icon: string }>
  > = {
    desk: [
      {
        id: 'computer',
        title: 'Sit down at your computer',
        detail: 'Mail, team chat, calendar, spreadsheets and decisions that shape the week.',
        icon: 'computer',
      },
      {
        id: 'inbox',
        title: 'Clear the inbox',
        detail: 'Route five messages. Good judgement beats a fast reply.',
        icon: 'mail',
      },
      {
        id: 'report',
        title: 'Prepare a report',
        detail: 'Check the numbers. Find what the data is actually saying.',
        icon: 'report',
      },
    ],
    coffee: [
      {
        id: 'coffee',
        title: 'Pour a coffee',
        detail: 'An energy lift. Too much coffee can make you tense.',
        icon: 'coffee',
      },
      {
        id: 'lunch',
        title: 'Take a proper lunch',
        detail: 'Spend a little, eat well, get some energy back.',
        icon: 'food',
      },
    ],
    water: [
      {
        id: 'water',
        title: 'Fill your water bottle',
        detail: 'A free, small reset. Your future self approves.',
        icon: 'water',
      },
    ],
    printer: [
      {
        id: 'printer',
        title: 'Calibrate the printer',
        detail: 'Time three adjustments to rescue the print queue.',
        icon: 'printer',
      },
    ],
    meeting: [
      {
        id: 'meeting',
        title: 'Take the meeting',
        detail: 'Listen, read the room, choose a useful response.',
        icon: 'people',
      },
    ],
    lounge: [
      {
        id: 'relax',
        title: 'Take a breather',
        detail: 'Let the noise settle. Get some calm back.',
        icon: 'sun',
      },
      {
        id: 'people',
        title: 'Catch up with someone',
        detail: 'The best part of this job might be the people.',
        icon: 'people',
      },
    ],
    archive: [
      {
        id: 'archive',
        title: 'Put things in order',
        detail: 'Match documents to the right folders.',
        icon: 'archive',
      },
      {
        id: 'packet',
        title: 'Collect the delivery packet',
        detail: 'Carry today’s paper packet to the Operations dispatch desk.',
        icon: 'bag',
      },
    ],
    boss: [
      {
        id: 'team',
        title: 'Lead your team',
        detail: 'Delegation, deadlines and the culture you are building.',
        icon: 'people',
      },
      {
        id: 'boss',
        title: 'Talk with Morgan',
        detail: 'Your manager has a perspective. You have a choice.',
        icon: 'bag',
      },
    ],
    exit: [
      {
        id: 'leave',
        title: 'Clock out',
        detail: 'Collect today’s pay and head home for the evening.',
        icon: 'home',
      },
    ],
  };
  const body = openModal(station.name, 'MAKE A LITTLE MOMENT OF IT');
  body.innerHTML = `<div class="action-list">${(actions[station.id] || []).map((a) => `<button class="action-card" data-action="${a.id}"><span class="action-icon">${icon(a.icon)}</span><span><strong>${a.title}</strong><small>${a.detail}</small>${sim.getActionCost(a.id) ? `<small class="action-cost">${sim.getActionCost(a.id)} min${a.id === 'coffee' ? ' · $3' : a.id === 'lunch' ? ` · ${money(sim.state.relations.jules >= 50 ? 9 : 12)}` : a.id === 'water' ? ' · Free' : ''}</small>` : ''}</span>${icon('chevron')}</button>`).join('')}</div>`;
  const liveHere = floor.getSnapshot().active;
  if (liveHere && liveHere.station === station.id) {
    const action = document.createElement('button');
    action.className = 'action-card live-station-action';
    action.innerHTML = `<span class="action-icon">${icon('settings')}</span><span><strong>${escapeHtml(liveHere.instruction)}</strong><small>LIVE · ${escapeHtml(liveHere.title)} · ${liveHere.remaining} min left</small></span>${icon('chevron')}`;
    action.onclick = () => {
      closeModal();
      performFloorStep(liveHere.id);
    };
    body.prepend(action);
  }
  body.querySelectorAll<HTMLButtonElement>('[data-action]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.action!;
      audio.click();
      if (['inbox', 'report', 'printer', 'meeting', 'archive'].includes(id)) {
        playActivity(id as MinigameKind);
        return;
      }
      if (id === 'computer') {
        showComputer();
        return;
      }
      if (id === 'team') {
        showWorkdayDesk('team');
        return;
      }
      if (id === 'packet') {
        physicalMoment('carry');
        return;
      }
      if (id === 'people') {
        showPeople();
        return;
      }
      if (id === 'boss') {
        showDialogue('boss');
        return;
      }
      if (id === 'leave') {
        confirmLeave();
        return;
      }
      closeModal();
      const r = sim.act(id);
      result(r);
      if (r.ok && sim.state.phase === 'office' && ['coffee', 'relax'].includes(id)) {
        currentActivity = id === 'coffee' ? 'coffee' : 'rest';
        world.setPlayerActivity(currentActivity);
      }
    };
  });
}
function playActivity(kind: MinigameKind) {
  if (
    !sim.state.tasks.some(
      (t) =>
        t.action === kind &&
        !t.done &&
        !life.getSnapshot().tasks.find((x) => x.id === t.id)?.delegated,
    )
  ) {
    toast('All done here', 'There are no unfinished assignments for this activity today.', 'bad');
    return;
  }
  if (sim.state.minute + sim.getActionCost(kind) > 1020) {
    toast(
      'Save it for tomorrow',
      'There is not enough time left today for this assignment.',
      'bad',
    );
    return;
  }
  const names = {
    inbox: 'The inbox',
    report: 'The report',
    printer: 'The printer',
    meeting: 'The meeting',
    archive: 'The archive',
  };
  const body = openModal(
    names[kind],
    `${sim.getActionCost(kind)} MINUTES · WORK ASSIGNMENT`,
    true,
    true,
  );
  const session = { finished: false };
  minigameCleanup = launchMinigame(
    kind,
    body,
    (quality) => {
      if (session.finished) return;
      session.finished = true;
      closeModal();
      const r = sim.act(kind, quality);
      if (r.ok && kind === 'inbox') progressOpening('worked');
      result(r);
    },
    sim.state.day * 163 + sim.state.completed * 31 + Math.floor(sim.state.minute),
    { difficulty: openingActive() && kind === 'inbox' ? 'relaxed' : currentWorkDifficulty() },
  );
}
function showPeople() {
  const body = openModal('People, not just coworkers.', 'THE LIVES AROUND YOU');
  renderCoworkers(body, life, meetCoworker);
  addInvitation(body);
}
function meetCoworker(id: string, topic?: string) {
  if (id === 'morgan') {
    closeModal();
    travelTo('boss');
    return;
  }
  if (sim.state.phase !== 'office') {
    toast('An evening of your own.', 'Catch up with your coworkers tomorrow.', 'bad');
    return;
  }
  if (life.getSnapshot().department !== 'studio') {
    const r = life.act({ type: 'department', department: 'studio' });
    result(r);
    if (!r.ok || sim.state.phase !== 'office') return;
    world.setDepartment('studio');
  }
  const npc = world.getCoworkerPosition(id),
    person = life.getSnapshot().coworkers.find((p) => p.id === id);
  if (!npc || !person) return;
  const player = world.getPlayerPosition();
  if (Math.hypot(player.x - npc.x, player.z - npc.z) < 2.5) {
    if (topic) {
      closeModal();
      actLife({
        type: 'chat',
        npcId: id,
        topic: topic as 'help' | 'credit' | 'coffee' | 'boundary',
      });
    } else showDialogue(id);
    return;
  }
  closeModal();
  releaseSeatedPose();
  const target = {
    id: `npc:${id}`,
    name: person.name,
    x: npc.x,
    z: npc.z,
    color: person.color,
    hint: person.activity,
  };
  pendingStation = target;
  pendingAction = topic ? `social:${id}:${topic}` : `talk:${id}`;
  if (!world.goTo(target.x, target.z)) {
    pendingStation = null;
    pendingAction = null;
    toast('A moment to move.', 'Try again when your colleague is in a clear aisle.', 'bad');
  } else $('#movement-hint').textContent = `Walking over to ${person.name}…`;
}
function showDialogue(id: string) {
  if (id === 'morgan') id = 'boss';
  const d = sim.getDialogue(id),
    p = COWORKERS.find((p) => p.id === id);
  const greeting = latestReaction(sim.state, id);
  const body = openModal(d.speaker, d.role);
  body.innerHTML = `<div class="dialogue-quote"><span class="person-avatar large" style="background:${p?.color || '#365a47'}">${escapeHtml(d.speaker.slice(0, 1))}</span><blockquote>${escapeHtml(d.text)}</blockquote></div><div class="dialogue-options">${d.choices.map((c, i) => `<button class="dialogue-choice" data-choice="${i}"><span class="choice-index">${i + 1}</span><span>${escapeHtml(c.label || c.text)}${c.description ? `<small>${escapeHtml(c.description)}</small>` : ''}</span>${icon('chevron')}</button>`).join('')}</div>`;
  body.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((b) => {
    b.onclick = () => {
      closeModal();
      result(sim.chooseDialogue(id, Number(b.dataset.choice)));
    };
  });
  if (greeting) {
    const note = document.createElement('aside');
    note.className = 'remembered-greeting';
    note.innerHTML = `<p>${escapeHtml(greeting.line)}</p><small>About: ${escapeHtml(greeting.cause)} · Day ${greeting.day}</small><details><summary>Why the greeting changed</summary><p>${escapeHtml(reactionWhy(greeting))}</p></details>`;
    body.prepend(note);
  }
  if (availableMoment()?.person === id) addInvitation(body);
}
function showShop() {
  const body = openModal('Little upgrades. Better days.', 'THE AFTER-HOURS CATALOGUE');
  body.innerHTML = `<p class="shop-balance">Your spending money <strong>${money(sim.state.money)}</strong></p><div class="shop-tabs" role="tablist" aria-label="Upgrade categories"><button role="tab" class="active" aria-selected="true" data-category="all">Everything</button><button role="tab" aria-selected="false" data-category="desk">Your desk</button><button role="tab" aria-selected="false" data-category="home">Your home</button><button role="tab" aria-selected="false" data-category="skill">Your skills</button></div><div class="shop-grid"></div>`;
  if (sim.state.phase !== 'home')
    $('.shop-balance', body).insertAdjacentHTML(
      'afterend',
      '<p class="small-note">Browse now. Purchases are available at home after work.</p>',
    );
  const draw = (category: string) => {
    $('.shop-grid', body).innerHTML = UPGRADES.filter(
      (u) => category === 'all' || u.category === category,
    )
      .map((u) => {
        const owned = sim.state.inventory.includes(u.id);
        return `<article class="shop-item"><span class="shop-item-icon">${icon(u.category === 'home' ? 'home' : u.category === 'skill' ? 'star' : 'bag')}</span><small>${u.category.toUpperCase()}</small><h3>${escapeHtml(u.name)}</h3><p>${escapeHtml(u.description)}</p><button class="${owned ? 'owned' : 'secondary'} buy-button" data-buy="${u.id}" ${owned || u.price > sim.state.money || sim.state.phase !== 'home' ? 'disabled' : ''}>${owned ? `${icon('check')} Yours` : money(u.price)}</button></article>`;
      })
      .join('');
    body.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => {
      b.onclick = () => {
        const r = sim.buy(b.dataset.buy!);
        result(r);
        if (r.ok) showShop();
      };
    });
  };
  draw('all');
  body.querySelectorAll<HTMLButtonElement>('[data-category]').forEach((b) => {
    b.onclick = () => {
      body.querySelectorAll('[data-category]').forEach((el) => {
        el.classList.remove('active');
        el.setAttribute('aria-selected', 'false');
      });
      b.classList.add('active');
      b.setAttribute('aria-selected', 'true');
      draw(b.dataset.category!);
    };
  });
}
function showCareer() {
  const career = sim.getCareer(),
    s = sim.state,
    body = openModal('Make a life. Build a career.', 'YOUR STORY SO FAR');
  body.innerHTML = `<div class="career-overview"><span class="person-avatar large" style="background:${s.characterColor}">${escapeHtml(s.name.charAt(0))}</span><div><h3>${escapeHtml(s.name)}</h3><p>${escapeHtml(career.title)} at Meridian Studio</p></div></div><div class="stat-row"><div><strong>${Math.round(s.xp)}</strong><span>EXPERIENCE</span></div><div><strong>${Math.round(s.reputation)}</strong><span>REPUTATION</span></div><div><strong>${s.completed}</strong><span>TASKS DONE</span></div></div><div class="career-ladder">${CAREERS.map((c) => `<div class="career-step ${s.xp >= c.xp ? 'reached' : ''}"><span>${icon(s.xp >= c.xp ? 'check' : 'bag')}</span><div><strong>${escapeHtml(c.title)}</strong><small>${c.xp} XP · ${money(c.salary)} daily salary</small></div>${career.title === c.title ? '<b>YOU ARE HERE</b>' : ''}</div>`).join('')}</div><button class="primary full" id="career-selection">The director selection ${icon('star')}</button><p class="small-note">${escapeHtml(politics.getSnapshot().currentBoss.detail)}</p><button class="secondary full" id="career-management">Open your team workspace ${icon('people')}</button>${
    s.history.length
      ? `<h3 class="section-title">The days that got you here</h3><div class="history-list">${s.history
          .slice(-5)
          .reverse()
          .map(
            (h) =>
              `<div><span>Day ${h.day}</span><strong>${escapeHtml(h.headline)}</strong><b>${escapeHtml(h.grade)}</b></div>`,
          )
          .join('')}</div>`
      : ''
  }<p class="small-note">Good work earns experience. Choices, relationships and balance shape the story you take home.</p>`;
  $('#career-selection').hidden = !featureKnown(sim.state, 'elections');
  $('#career-selection').onclick = () => showPolitics();
  $('#career-management').onclick = () => showWorkdayDesk('team');
}
function confirmLeave() {
  const remaining = sim.state.tasks.filter((t) => !t.done).length;
  const body = openModal('Call it a day?', 'THE EVENING IS YOURS');
  body.innerHTML = `<p>${remaining ? `You still have ${remaining} unfinished task${remaining > 1 ? 's' : ''}. It’s your call: stay a little longer, or let today be enough.` : 'Your task list is done. You can stay to connect with people, or head home and enjoy your evening.'}</p><p class="small-note">Clocking out ends today’s tasks and collects your salary. Leaving very early reduces the day’s base pay.</p><div class="button-row"><button class="secondary" id="stay-at-work">A little longer</button><button class="primary" id="leave-work">Clock out ${icon('home')}</button></div>`;
  const live = floor.getSnapshot().active;
  if (live) {
    const note = document.createElement('p');
    note.className = 'small-note';
    note.textContent = `${live.title} is still open. Clocking out closes this incident as missed and reduces office reliability.`;
    body.prepend(note);
  }
  const due = pressure
    .getSnapshot()
    .projects.filter((p) => p.status === 'active' && p.deadlineDay <= sim.state.day);
  if (due.length) {
    const warning = document.createElement('div');
    warning.className = 'pressure-intro';
    warning.innerHTML = `<strong>Check today’s promises</strong><p>${due.map((p) => `${escapeHtml(p.title)} · ${escapeHtml(p.deadline)}`).join('<br>')}</p><button class="small-button" id="leave-projects">Review commitments</button>`;
    body.prepend(warning);
    $('#leave-projects').onclick = () => showProjects();
  }
  $('#stay-at-work').onclick = closeModal;
  $('#leave-work').onclick = () => {
    closeModal();
    result(sim.endDay());
  };
}
function showSummary() {
  const h = sim.state.history.at(-1);
  if (!h) return;
  const body = openModal('What I’m taking home.', 'MY DIARY · DAY ' + h.day, false);
  const page = sim.state.diary?.find((p) => p.day === h.day) ?? writeDiary(sim.state);
  renderDiary(body, page);
  body.insertAdjacentHTML(
    'beforeend',
    `<details class="day-ledger"><summary>The practical things · pay & work</summary><p>${h.completed} of ${h.total} tasks completed. Salary ${money(h.salary)}; task bonuses ${money(h.bonus)}; bills ${money(h.expenses)}. Your wallet is already updated.</p></details><button class="primary full" id="go-home">Leave work at work ${icon('home')}</button>`,
  );
  $('#go-home').onclick = () => {
    sim.goHome();
    closeModal();
    setHomeScene(true);
    lastPhase = sim.state.phase;
    persist();
    updateHUD();
    showHome();
  };
}
function showHome() {
  if (
    !featureKnown(sim.state, 'ambitions') &&
    sim.state.discovery?.deferred.ambitions !== sim.state.day &&
    showDiscovery('ambitions', showHome)
  )
    return;
  if (evenings.getSnapshot().area === 'neighborhood') {
    changeEveningArea('home', true);
    return;
  }
  const body = openModal('The rest of your life.', 'HOME · EVENING');
  const eveningNote = life
    .getSnapshot()
    .journal.find((j) => j.id === `d${sim.state.day}-evening-work`);
  body.innerHTML = `<p class="modal-intro">Cook, unwind, move your furniture around and make this little apartment your own.</p>${eveningNote ? `<p class="carrying-note">${escapeHtml(eveningNote.body)}</p>` : ''}<button class="text-btn" id="home-journal">Read your journal and messages</button><div class="home-actions"><button class="action-card" id="home-decorate"><span class="action-icon">${icon('home')}</span><span><strong>Rearrange & decorate</strong><small>Three layouts, three palettes and your own desk style. Free.</small></span>${icon('chevron')}</button><button class="action-card" data-home="cook"><span class="action-icon">${icon('food')}</span><span><strong>Cook something good</strong><small>A warm meal restores fullness. 45 min · ${money(sim.state.inventory.includes('kitchen') ? 5 : 12)}</small></span>${icon('chevron')}</button><button class="action-card" data-home="exercise"><span class="action-icon">${icon('heart')}</span><span><strong>Move your body</strong><small>Trade some energy for a clearer head. ${sim.getActionCost('exercise')} min</small></span>${icon('chevron')}</button><button class="action-card" data-home="read"><span class="action-icon">${icon('report')}</span><span><strong>Read a few pages</strong><small>A quiet way to grow your skills. 60 min · +12 XP</small></span>${icon('chevron')}</button><button class="action-card" id="home-shop"><span class="action-icon">${icon('shop')}</span><span><strong>Make yourself at home</strong><small>Spend your earnings on lasting upgrades.</small></span>${icon('chevron')}</button></div><div class="button-row"><button class="secondary" id="enjoy-home">Enjoy my space</button><button class="primary" id="sleep-next-day">${sim.state.day === 5 ? 'Finish the week' : 'Get some sleep'} ${icon('moon')}</button></div>`;
  body.querySelectorAll<HTMLButtonElement>('[data-home]').forEach((b) => {
    b.onclick = () => {
      const r = sim.act(b.dataset.home!);
      result(r);
      if (sim.state.phase === 'home') showHome();
    };
  });
  body.querySelectorAll<HTMLButtonElement>('[data-home]').forEach((b) => {
    if (sim.state.dailyStats.homeActivities.includes(b.dataset.home!)) {
      b.disabled = true;
      const detail = b.querySelector('small');
      if (detail) detail.textContent = 'Enjoyed this evening.';
    }
  });
  const recovery = pressure.getSnapshot();
  if (recovery.active) {
    const note = document.createElement('div');
    note.className = 'pressure-intro';
    note.innerHTML = `<strong>Accumulated fatigue · ${Math.round(recovery.fatigue)} / 100</strong><p>${escapeHtml(recovery.recovery)}</p>`;
    body.prepend(note);
  }
  const city = document.createElement('div');
  city.className = 'evening-home-invite';
  city.hidden = !featureKnown(sim.state, 'ambitions');
  const appointment = evenings.getSnapshot().appointment;
  city.innerHTML = `<span>BEYOND THE DESK</span><strong>${appointment ? `${escapeHtml(appointment.name)} is waiting for tonight.` : 'There is a whole evening outside.'}</strong><p>${appointment ? `${escapeHtml(VENUE_NAMES[appointment.venue])} · 18:30–22:00. Leave time for your plan. Sleeping now counts as a missed meeting.` : 'A café, a bookshop, a pocket park. Explore the neighborhood and make time for your own life.'}</p><button class="primary" id="home-evening">${appointment ? 'See tonight’s plan' : 'Explore your evening'}</button>`;
  body.prepend(city);
  $('#home-evening').onclick = () => showEvening();
  const notebook = document.createElement('button');
  notebook.className = 'action-card';
  notebook.hidden = !featureKnown(sim.state, 'ambitions');
  notebook.innerHTML = `<span class="action-icon">${icon('heart')}</span><span><strong>My life, at home</strong><small>${escapeHtml(personal.mood.name)} · Personal projects, home rituals, your phone and Miso.</small></span>${icon('chevron')}`;
  notebook.onclick = () => showPersonal();
  body.querySelector('.home-actions')?.prepend(notebook);
  const shelf = CAST.filter((p) => personal.data.moments.shelf[p]);
  if (shelf.length) {
    const objects = document.createElement('aside');
    objects.className = 'moment-letter';
    objects.innerHTML =
      '<span class="eyebrow">YOUR WINDOWSILL</span><p>' +
      escapeHtml(
        shelf.length === 1 ? 'You brought something home.' : 'A few stories live here now.',
      ) +
      '</p>';
    for (const who of shelf) {
      const b = document.createElement('button');
      b.className = 'moment-answer';
      b.textContent = STORIES[who].item;
      b.onclick = () => {
        closeModal();
        travelTo('home-keepsake:' + who);
      };
      objects.append(b);
    }
    body.prepend(objects);
  }
  $('#home-journal').onclick = () => showComputer('journal');
  $('#home-decorate').onclick = showCustomize;
  $('#home-shop').onclick = showShop;
  $('#enjoy-home').onclick = closeModal;
  $('#sleep-next-day').onclick = sleepAndContinue;
}
function showMorning() {
  const body = openModal(`Morning, ${sim.state.name}.`, `DAY ${sim.state.day} · A FRESH START`);
  body.innerHTML = `<p>Yesterday’s choices are still part of today. Your inbox has the latest from the team.</p><button class="secondary full" id="morning-inbox">See what happened overnight ${icon('mail')}</button><div class="morning-task-list">${sim.state.tasks.map((t) => `<span>${icon('tasks')} ${escapeHtml(t.title)}</span>`).join('')}</div><button class="primary full" id="start-morning">Make something of today ${icon('chevron')}</button>`;
  $('#start-morning').onclick = closeModal;
  $('#morning-inbox').onclick = () => useComputer();
  const roomReaction = latestReaction(sim.state, 'team');
  if (roomReaction) {
    const note = document.createElement('aside');
    note.className = 'remembered-greeting';
    note.innerHTML = `<p>${escapeHtml(roomReaction.line)}</p><small>After: ${escapeHtml(roomReaction.cause)} · Day ${roomReaction.day}</small><details><summary>Why the room feels different</summary><p>${escapeHtml(reactionWhy(roomReaction))}</p></details>`;
    body.prepend(note);
  }
  const notes = personal.data.memories.filter(
    (m) => m.day === sim.state.day && m.id.startsWith('morning-'),
  );
  if (notes.length) {
    const letter = document.createElement('aside');
    letter.className = 'moment-letter';
    letter.innerHTML = notes
      .map(
        (m) =>
          '<span class="eyebrow">' +
          escapeHtml(m.title) +
          '</span><p>“' +
          escapeHtml(m.body) +
          '”</p>',
      )
      .join('');
    body.prepend(letter);
  }
  const commitments = pressure.getSnapshot(),
    project = commitments.projects.find((p) => p.status === 'active');
  if (project) {
    const note = document.createElement('div');
    note.className = 'pressure-intro';
    note.innerHTML = `<strong>${escapeHtml(project.title)} · ${escapeHtml(project.deadline)}</strong><p>${escapeHtml(project.capacityLabel)} ${escapeHtml(commitments.warnings[0] || 'Your client is counting on the scope you agreed.')}</p><button class="small-button" id="morning-projects">Plan today’s commitments</button>`;
    body.prepend(note);
    $('#morning-projects').onclick = () => showProjects();
  }
}
function showEnding() {
  const s = sim.state;
  const friends = Object.values(s.relations).filter((v) => v >= 60).length;
  const title =
    s.ending?.title ||
    (friends >= 2
      ? 'The people made the place.'
      : s.xp >= 600
        ? 'You found your stride.'
        : s.stress <= 35
          ? 'A life with room to breathe.'
          : 'A beginning worth keeping.');
  const body = openModal('Your first week.', 'FRIDAY · THIS IS ONLY THE BEGINNING', false);
  body.innerHTML = `<div class="ending-mark">${icon('sun')}</div><h3 class="ending-title">${title}</h3><p class="ending-copy">${escapeHtml(s.ending?.description || 'Five mornings. A desk that started to feel like yours. Your job title is only one part of the story.')}</p><div class="stat-row"><div><strong>${s.completed}</strong><span>TASKS FINISHED</span></div><div><strong>${friends}</strong><span>CLOSE FRIENDS</span></div><div><strong>${money(s.totalEarned)}</strong><span>TOTAL EARNINGS</span></div></div><p class="small-note">The campaign is complete. Stay at Meridian for new workdays, more friendships and the next step in your career.</p><button class="primary full" id="keep-living">Keep living ${icon('chevron')}</button><button class="text-btn full" id="ending-title-screen">Back to the title screen</button>`;
  $('#keep-living').onclick = () => {
    sim.continueEndless();
    closeModal();
    setHomeScene(false);
    lastPhase = sim.state.phase;
    persist();
    updateHUD();
    showMorning();
  };
  $('#ending-title-screen').onclick = () => {
    closeModal();
    saved = sim;
    renderTitle();
  };
}
function showNeeds() {
  const body = openModal('You’re a person, too.', 'YOUR WELLBEING');
  body.innerHTML = `<div class="guide-list"><p>${icon('energy')} <span><strong>Energy</strong>Work uses it. Coffee, meals and sleep bring it back. Exhaustion makes work harder.</span></p><p>${icon('food')} <span><strong>Fullness</strong>Lunch at the coffee bar and a home-cooked meal help you stay focused.</span></p><p>${icon('sun')} <span><strong>Calm</strong>Your cushion against stress. Breaks, exercise and kind conversations help restore it.</span></p><p>${icon('heart')} <span><strong>Social</strong>A good conversation goes a long way. Get to know someone in the lounge.</span></p></div><p class="small-note">Work quality depends partly on how you’re doing. Taking care of yourself is part of doing good work.</p>`;
}
function showHelp() {
  const body = openModal(SHARED_UI.help, 'OFFICE HOURS / OFFICE LIFE');
  body.innerHTML = `<div class="guide-list"><p>${icon('map')}<span><strong>Move around</strong>Click or tap the floor to walk. Click an office station to walk over and use it. You can also use WASD, arrow keys or the touch joystick.</span></p><p>${icon('tasks')}<span><strong>Make progress</strong>Open Tasks to see today’s goals. “Go” takes you to the right place. Play each work challenge, then submit your result to earn cash and experience.</span></p><p>${icon('people')}<span><strong>Your office remembers</strong>Use your computer for real situations, emails, team chat, planning and your decision journal. Find coworkers around the studio; trust and rivalry affect how they work with you.</span></p><p>${icon('home')}<span><strong>Make the world yours</strong>Visit Operations or the roof garden through Places. Switch camera views with C or the 3D button. At home, use the furniture, rearrange your apartment and choose your colors through Style.</span></p><p>${icon('report')}<span><strong>Keep your promises</strong>Projects span several days. Work carefully, delegate within real capacity, watch client approvals and renegotiate before deadlines. Rushed work can require repairs. Fatigue carries into tomorrow; your evening helps recovery. Adjust difficulty in Projects for the next shift.</span></p><p>${icon('star')}<span><strong>Lead as you grow</strong>Promotions unlock the Team app: delegate work, negotiate delivery plans and shape office culture. Compete with Maya and Theo for Studio director: build a case, earn endorsements and use clues you overhear. The panel decides on the fifth day at 15:00. Finish the campaign, then keep living with new situations.</span></p></div>${renderKeyboardGuide('office')}<p class="small-note">Open Your life for your inner world, personal projects, your phone and a life journal. Choose Plans & places for evening meetings. People pursue their own lives over time; you can make space for their turning points. Personal projects have no deadline. Home rituals, sleep and caring for Miso give the day a different rhythm. At home, visit the neighborhood through Places or your apartment door. Evening time advances only through chosen activities. Progress saves automatically on this browser and device. Game money is fictional. Menus and challenges pause the world clock.</p>`;
  body.insertAdjacentHTML('afterbegin', modeGuide('office'));
}
function toggleSound() {
  prefs.sound = !prefs.sound;
  audio.setEnabled(prefs.sound);
  try {
    localStorage.setItem('office-hours-preferences', JSON.stringify(prefs));
  } catch {}
  document.querySelectorAll('.sound-button').forEach((b) => {
    b.innerHTML = icon(prefs.sound ? 'sound' : 'mute');
    syncToggleState(b, prefs.sound);
  });
}
function showPause() {
  paused = true;
  const body = openModal(SHARED_UI.pauseTitle, SHARED_UI.pauseLabel);
  body.innerHTML = `<button class="primary full" id="resume-game">Back to your day ${icon('play')}</button><div class="settings-list"><button id="toggle-sound" aria-pressed="${prefs.sound}"><span>${icon('sound')} Sound</span><b>${prefs.sound ? 'ON' : 'OFF'}</b></button><button id="toggle-shadows" aria-pressed="${prefs.shadows}"><span>${icon('sun')} Soft shadows</span><b>${prefs.shadows ? 'ON' : 'OFF'}</b></button><button id="pause-difficulty"><span>${icon('settings')} Difficulty & capacity</span>${icon('chevron')}</button><button id="save-game"><span>${icon('check')} Save progress</span><b>SAVE</b></button><button id="pause-modes"><span>Two ways to play</span></button><button id="pause-saves"><span>Saves & recovery</span></button><button id="pause-help"><span>${icon('info')} How to play</span>${icon('chevron')}</button><button id="return-title"><span>${icon('home')} Return to title</span>${icon('chevron')}</button></div><p class="small-note">Progress saves on this device. Your story will be here when you come back.</p>`;
  $('#resume-game').onclick = () => {
    paused = false;
    closeModal();
  };
  $('#toggle-sound').onclick = () => {
    toggleSound();
    $('#toggle-sound b').textContent = prefs.sound ? 'ON' : 'OFF';
    syncToggleState($('#toggle-sound'), prefs.sound);
  };
  $('#toggle-shadows').onclick = () => {
    prefs.shadows = !prefs.shadows;
    if (world.renderer) {
      world.renderer.shadowMap.enabled = prefs.shadows;
      world.renderer.shadowMap.needsUpdate = true;
    }
    $('#toggle-shadows b').textContent = prefs.shadows ? 'ON' : 'OFF';
    syncToggleState($('#toggle-shadows'), prefs.shadows);
    try {
      localStorage.setItem('office-hours-preferences', JSON.stringify(prefs));
    } catch {}
  };
  $('#pause-difficulty').onclick = () => {
    paused = false;
    showWorkdayDesk('capacity');
  };
  $('#save-game').onclick = () => {
    persist(true);
    toast(
      sim.state.storageAvailable ? 'Story saved' : 'Could not save',
      lastSaved(officeVault.info()),
      sim.state.storageAvailable ? 'good' : 'bad',
    );
  };
  $('#pause-modes').onclick = () => {
    paused = false;
    showModes();
  };
  $('#pause-saves').onclick = () => {
    paused = false;
    showSaves();
  };
  $('#pause-help').onclick = () => {
    paused = false;
    showHelp();
  };
  $('#return-title').onclick = () => {
    persist();
    saved = sim;
    paused = false;
    closeModal();
    renderTitle();
  };
  $('.modal-close').onclick = () => {
    paused = false;
    closeModal();
  };
  $('.modal-backdrop').onclick = (e) => {
    if (e.target === e.currentTarget) {
      paused = false;
      closeModal();
    }
  };
}
function checkPhase() {
  if (lastPhase === sim.state.phase) return;
  lastPhase = sim.state.phase;
  pendingStation = null;
  pendingAction = null;
  world.stop();
  if (sim.state.phase === 'summary') {
    persist(true);
    showSummary();
  } else if (sim.state.phase === 'ending') {
    setHomeScene(true);
    showEnding();
  } else if (sim.state.phase === 'home') {
    setHomeScene(true);
    showHome();
  }
}
function installJoystick() {
  const area = $('#joystick'),
    knob = $('#joystick-knob');
  let active = false;
  const move = (e: PointerEvent) => {
    if (!active) return;
    const r = area.getBoundingClientRect();
    let x = e.clientX - (r.left + r.width / 2),
      y = e.clientY - (r.top + r.height / 2);
    const len = Math.hypot(x, y);
    if (len > 32) {
      x = (x / len) * 32;
      y = (y / len) * 32;
    }
    joystick = { x: x / 32, y: y / 32 };
    knob.style.transform = `translate(${x}px,${y}px)`;
    pendingStation = null;
  };
  area.onpointerdown = (e) => {
    active = true;
    area.setPointerCapture(e.pointerId);
    move(e);
  };
  area.onpointermove = move;
  const stop = () => {
    active = false;
    joystick = { x: 0, y: 0 };
    knob.style.transform = '';
  };
  area.onpointerup = stop;
  area.onpointercancel = stop;
}

document.addEventListener('keydown', (e) => {
  if (modalFocus.handleKeydown(e)) return;
  if (e.key === 'Escape') {
    if (homeScene) {
      clearHomeScene();
      return;
    }
    if (walkingMoment) {
      leaveMoment();
      updateHUD();
      return;
    }
    if (photoMode) {
      togglePhoto(false);
      return;
    }
    if (modalOpen && modalCanClose) {
      paused = false;
      closeModal();
    } else if (started && !modalOpen) showPause();
    return;
  }
  if (modalOpen || !started) return;
  if (e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e.target)) return;
  const key = e.key.toLowerCase();
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
    e.preventDefault();
    keys.add(key);
    return;
  }
  if (openingActive()) {
    dispatchShortcut('office', e, {
      interact: () => openingAction(),
      camera: () => toggleCamera(),
      'rotate-left': () => world.rotate(-Math.PI / 4),
      'rotate-right': () => world.rotate(Math.PI / 4),
      pause: () => showPause(),
    });
    return;
  }
  if (photoMode) {
    dispatchShortcut('office', e, {
      'photo-mode': () => togglePhoto(false),
      'rotate-left': () => world.rotate(-Math.PI / 4),
      'rotate-right': () => world.rotate(Math.PI / 4),
    });
    return;
  }
  dispatchShortcut('office', e, {
    'photo-mode': () => togglePhoto(true),
    'floor-board': () => showFloorBoard(),
    'personal-life': () => showPersonal(),
    projects: () => showProjects(),
    journal: () => showComputer('journal'),
    listen: () => listenNearby(),
    'director-selection': () => showPolitics(),
    interact: () => {
      if (nearFloorStep()) {
        performFloorStep();
        return;
      }
      if (nearest) interact(nearest);
      else if (sim.state.phase === 'home') {
        if (sim.state.afterHours?.area === 'neighborhood') showEvening();
        else showHome();
      }
    },
    camera: () => toggleCamera(),
    computer: () => useComputer(),
    tasks: () => showTasks(),
    places: () => showPlaces(),
    'rotate-left': () => world.rotate(-Math.PI / 4),
    'rotate-right': () => world.rotate(Math.PI / 4),
    pause: () => showPause(),
  });
});
document.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => {
  keys.clear();
  joystick = { x: 0, y: 0 };
  persist();
});
document.addEventListener('visibilitychange', () => {
  lastFrame = performance.now();
  keys.clear();
  if (document.hidden) persist();
});
window.addEventListener('beforeunload', () => persist());
let pointerStart = { x: 0, y: 0 },
  drag = false,
  lastX = 0;
canvas.addEventListener('pointerdown', (e) => {
  pointerStart = { x: e.clientX, y: e.clientY };
  lastX = e.clientX;
  drag = e.button === 2;
});
canvas.addEventListener('pointermove', (e) => {
  if (!started || modalOpen) return;
  if (openingActive()) {
    canvas.style.cursor = 'default';
    return;
  }
  if (drag) {
    world.rotate((e.clientX - lastX) * 0.006);
    lastX = e.clientX;
    return;
  }
  const target = world.pick(e.clientX, e.clientY),
    el = $('#station-hover');
  if (target?.station) {
    el.hidden = false;
    el.innerHTML = `${icon(stationIcon(target.station.id))}<span>${escapeHtml(target.station.name)}</span>`;
    el.style.left = `${Math.min(innerWidth - 190, e.clientX + 16)}px`;
    el.style.top = `${Math.min(innerHeight - 100, e.clientY - 42)}px`;
    canvas.style.cursor = 'pointer';
  } else {
    el.hidden = true;
    canvas.style.cursor = 'default';
  }
});
canvas.addEventListener('pointerleave', () => {
  if (started) $('#station-hover').hidden = true;
  drag = false;
});
canvas.addEventListener('pointerup', (e) => {
  const wasDrag = drag;
  drag = false;
  if (
    !started ||
    modalOpen ||
    paused ||
    photoMode ||
    wasDrag ||
    Math.hypot(e.clientX - pointerStart.x, e.clientY - pointerStart.y) > 12
  )
    return;
  const p = world.pick(e.clientX, e.clientY);
  if (!p) return;
  leaveMoment();
  clearHomeScene();
  if (p.station) {
    if (openingActive()) {
      openingAction();
    } else travelTo(p.station.id);
  } else {
    pendingStation = null;
    pendingAction = null;
    releaseSeatedPose();
    world.goTo(p.x, p.z);
    $('#movement-hint').textContent = 'Click a station to see what you can do.';
  }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener(
  'wheel',
  (e) => {
    if (modalOpen) return;
    e.preventDefault();
    world.zoom(-Math.sign(e.deltaY) * 0.09);
  },
  { passive: false },
);
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  paused = true;
  toast(
    'The 3D view paused',
    'Your progress is saved. The graphics will recover when available.',
    'bad',
  );
  persist();
});
canvas.addEventListener('webglcontextrestored', () => {
  paused = false;
  toast('Back in the office.', 'The 3D view has recovered.');
});
window.addEventListener('resize', () => world.resize());

function updateWorldReaction() {
  const button = $<HTMLButtonElement>('#world-reaction');
  if (!button) return;
  button.hidden = true;
  if (
    !started ||
    modalOpen ||
    paused ||
    photoMode ||
    openingActive() ||
    walkingMoment ||
    sim.state.phase !== 'office' ||
    world.getDepartment() !== 'studio'
  )
    return;
  const pos = world.getPlayerPosition();
  const candidates = COWORKERS.map((person) => ({
    person,
    position: world.getCoworkerPosition(person.id),
    reaction: latestReaction(sim.state, person.id),
  }))
    .filter(
      (c) =>
        c.position &&
        c.reaction &&
        sim.state.day - c.reaction.day <= 2 &&
        Math.hypot(pos.x - c.position.x, pos.z - c.position.z) < 3.5,
    )
    .sort(
      (a, b) =>
        Math.hypot(pos.x - a.position!.x, pos.z - a.position!.z) -
        Math.hypot(pos.x - b.position!.x, pos.z - b.position!.z),
    );
  const nearby = candidates[0];
  if (!nearby) {
    const away = life
      .getSnapshot()
      .coworkers.map((person) => ({
        person,
        desk: world.getCoworkerDeskPosition(person.id),
        position: world.getCoworkerPosition(person.id),
      }))
      .find(
        (c) =>
          c.desk &&
          c.position &&
          Math.hypot(pos.x - c.desk.x, pos.z - c.desk.z) < 3.5 &&
          Math.hypot(c.position.x - c.desk.x, c.position.z - c.desk.z) > 2.5,
      );
    if (away) {
      const point = world.project(away.desk!.x, 1.8, away.desk!.z);
      if (point.y < 135 || point.y > innerHeight - 170) return;
      button.hidden = false;
      button.style.left = `${Math.max(145, Math.min(innerWidth - 145, point.x))}px`;
      button.style.top = `${point.y}px`;
      const content = `<strong>${escapeHtml(away.person.name)}’s desk</strong><span>Away from the desk: ${escapeHtml(away.person.activity)}.</span><small>Their live routine · Find them →</small>`;
      if (button.innerHTML !== content) button.innerHTML = content;
      button.dataset.reaction = '';
      button.onclick = () => meetCoworker(away.person.id);
      return;
    }
  }
  const reaction = nearby?.reaction ?? latestReaction(sim.state, 'team');
  if (!reaction || sim.state.day - reaction.day > 2) return;
  const station = STATIONS.find((s) => s.id === 'meeting')!;
  if (!nearby && Math.hypot(pos.x - station.x, pos.z - station.z) > 3.5) return;
  const anchor = nearby?.position ?? station,
    point = world.project(anchor.x, 2.5, anchor.z);
  if (point.x < 20 || point.x > innerWidth - 20 || point.y < 135 || point.y > innerHeight - 170)
    return;
  button.hidden = false;
  button.style.left = `${Math.max(145, Math.min(innerWidth - 145, point.x))}px`;
  button.style.top = `${point.y}px`;
  const key = reaction.id;
  if (button.dataset.reaction !== key) {
    button.dataset.reaction = key;
    button.innerHTML = `<strong>${escapeHtml(reaction.speaker)}</strong><span>${escapeHtml(reaction.line)}</span><small>Day ${reaction.day} · ${escapeHtml(reaction.cause)} · Why →</small>`;
  }
  button.onclick = () => {
    const body = openModal(reaction.speaker, 'WHAT STAYED WITH THEM');
    body.innerHTML = `<p class="moment-line">${escapeHtml(reaction.line)}</p><p class="modal-intro">${escapeHtml(reactionWhy(reaction))}</p>`;
  };
}

function frame(now: number) {
  requestAnimationFrame(frame);
  const elapsed = Math.min(0.25, (now - lastFrame) / 1000),
    dt = Math.min(0.1, elapsed);
  lastFrame = now;
  if (document.hidden) return;
  worldTime += dt;
  const active =
    started &&
    !modalOpen &&
    !paused &&
    !photoMode &&
    (sim.state.phase === 'office' || sim.state.phase === 'home');
  if (active) {
    const dx =
      (keys.has('d') || keys.has('arrowright') ? 1 : 0) -
      (keys.has('a') || keys.has('arrowleft') ? 1 : 0) +
      joystick.x;
    const dz =
      (keys.has('s') || keys.has('arrowdown') ? 1 : 0) -
      (keys.has('w') || keys.has('arrowup') ? 1 : 0) +
      joystick.y;
    if (dx || dz) {
      leaveMoment();
      clearHomeScene();
      pendingStation = null;
      pendingAction = null;
      releaseSeatedPose();
      const dir = world.screenMovement(dx, dz);
      world.manualMove(dir.x, dir.z, dt);
    }
    if (sim.state.phase === 'office' && !walkingMoment && !openingActive()) {
      const r = sim.tick(elapsed * speed);
      if (r) result(r);
    }
    lifeClock += elapsed;
    if (lifeClock > 0.6) {
      syncLife(true);
      lifeClock = 0;
    }
    saveClock += dt;
    if (saveClock > 12) {
      persist();
      saveClock = 0;
    }
  }
  world.update(dt, worldTime, active);
  world.setTime(started ? sim.state.minute : 570);
  if (active && walkingMoment && world.visitReady()) showSharedMoment(walkingMoment);
  if (active && homeScene) updateHomeScene(dt);
  if (active && sim.state.firstDay?.step === 'walk') {
    const desk = STATIONS.find((s) => s.id === 'desk')!,
      pos = world.getPlayerPosition();
    if (Math.hypot(pos.x - desk.x, pos.z - desk.z) < 0.8) {
      pendingStation = null;
      pendingAction = null;
      world.stop();
      progressOpening('arrived');
    }
  }
  if (started) {
    uiClock += dt;
    if (uiClock > 0.2) {
      updateHUD();
      updateWorldReaction();
      uiClock = 0;
    }
    nearest = world.nearestStation();
    const nearby =
      active && !modalOpen && !walkingMoment && !openingActive() ? nearbyConversation() : null;
    const listen = $<HTMLButtonElement>('#listen-button');
    listen.hidden = !nearby;
    if (nearby) $('span', listen).textContent = nearby.prompt;
    updateFloorWorldUI();
    const btn = $<HTMLButtonElement>('#interact-button');
    if (
      active &&
      !modalOpen &&
      !walkingMoment &&
      !openingActive() &&
      (nearFloorStep() || nearest || sim.state.phase === 'home')
    ) {
      btn.hidden = false;
      $('span', btn).textContent = nearFloorStep()
        ? floor.getSnapshot().active!.instruction
        : nearest?.name || 'Your evening';
    } else btn.hidden = true;
    if (active && pendingStation) {
      const pos = world.getPlayerPosition();
      if (
        Math.hypot(pos.x - pendingStation.x, pos.z - pendingStation.z) <
        (pendingStation.id.startsWith('npc:') ? 2.5 : 0.65)
      ) {
        const target = pendingStation,
          action = pendingAction;
        pendingStation = null;
        if (action?.startsWith('overhear:')) {
          world.stop();
          if (politics.getEncounter()?.id !== action.slice(9)) {
            pendingAction = null;
            toast(
              'The conversation has moved on.',
              'Your notebook shows when to look for another.',
            );
          } else if (nearbyConversation()) {
            pendingAction = null;
            listenNearby();
          } else {
            pendingStation = target;
            pendingAction = action;
            $('#movement-hint').textContent = 'Waiting for your colleagues to arrive…';
            return;
          }
        } else if (action?.startsWith('talk:')) {
          pendingAction = null;
          showDialogue(action.slice(5));
        } else if (action?.startsWith('social:')) {
          pendingAction = null;
          const [, npcId, topic] = action.split(':');
          world.stop();
          actLife({
            type: 'chat',
            npcId,
            topic: topic as 'help' | 'credit' | 'coffee' | 'boundary',
          });
        } else interact(target);
        $('#movement-hint').textContent = 'Click to walk · WASD to move · E to interact';
      }
    }
  }
}
if (world.renderer) {
  world.renderer.shadowMap.enabled = prefs.shadows;
}
renderTitle();
requestAnimationFrame(frame);
