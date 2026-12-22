import { STORIES, CAST } from './shared-moments.ts';
import type { Person } from './personal-life.ts';
import type { StudioData, StudioBond } from './studio-contract.ts';

export const OFFICE_SAVE_KEY = 'office-hours-save-v1';
export const STUDIO_SAVE_KEY = 'office-hours-independent-v1';

export interface CarriedKeepsake {
  person: Person;
  name: string;
  day: number;
  item: string;
  stillLife: string;
  used: boolean;
  answer: 'listen' | 'share';
  beat: number;
  fromHome: string;
}

export interface CarriedMemory {
  id: string;
  day: number;
  title: string;
  body: string;
  source: 'office' | 'personal' | 'evening';
}

export interface OfficeCareerLegacy {
  version: 1;
  playerName: string;
  playerColor: string;
  day: number;
  roleTitle: string;
  money: number;
  morale: number;
  confidence: number;
  standing: number;
  valueLabel: string;
  deliveredCount: number;
  deliveredTitles: string[];
  keepsakes: CarriedKeepsake[];
  memories: CarriedMemory[];
  colleagues: Record<string, { trust: number; rivalry: number; mood: number }>;
  mayaTheoBond: number;
  pet: boolean;
  syncedAt: number;
}

export interface StudioCareerLegacy {
  version: 1;
  studioName: string;
  founderName: string;
  day: number;
  cash: number;
  delivered: number;
  revenue: number;
  reputation: number;
  phase: 'playing' | 'review' | 'won' | 'closed';
  teamSize: number;
  deliveredTitles: string[];
  activeTitles: string[];
  teamNames: string[];
  recentHeadline: string;
  recentDetail: string;
  cultureLabel: string;
}

export interface StudioNewsEcho {
  kicker: string;
  headline: string;
  body: string;
  tone: 'proud' | 'busy' | 'quiet';
}

const VALUE_LABELS: Record<string, string> = {
  craft: 'Craft',
  connection: 'Connection',
  independence: 'Independence',
  security: 'Security',
  growth: 'Growth',
};

const ROLE_TITLES = [
  'Studio Coordinator',
  'Junior Strategist',
  'Senior Associate',
  'Lead Specialist',
  'Department Director',
];

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const finite = (x: unknown, fallback: number, min = -1e7, max = 1e7) =>
  typeof x === 'number' && Number.isFinite(x) ? clamp(x, min, max) : fallback;
const integer = (x: unknown, fallback: number, min = 0, max = 1e6) =>
  Math.floor(finite(x, fallback, min, max));
const str = (x: unknown, fallback: string, max = 180) =>
  typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : fallback;
const obj = (x: unknown): Record<string, any> =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, any>) : {};

function isPerson(v: unknown): v is Person {
  return v === 'maya' || v === 'theo' || v === 'jules' || v === 'leon';
}

export function buildOfficeLegacy(rawOffice: unknown): OfficeCareerLegacy | null {
  let parsed = rawOffice;
  if (typeof rawOffice === 'string') {
    try {
      parsed = JSON.parse(rawOffice);
    } catch {
      return null;
    }
  }
  const raw = obj(parsed);
  if (!Object.keys(raw).length || (typeof raw.day !== 'number' && !raw.name)) return null;

  const day = integer(raw.day, 1, 1, 10000);
  const playerName = str(raw.name, 'Alex', 28);
  const playerColor =
    typeof raw.characterColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.characterColor)
      ? raw.characterColor
      : '#e1ab62';
  const careerIdx = integer(raw.careerIndex, 0, 0, ROLE_TITLES.length - 1);
  const roleTitle = ROLE_TITLES[careerIdx] ?? 'Studio Coordinator';
  const officeLife = obj(raw.officeLife);
  const pressure = obj(raw.pressure);
  const personalLife = obj(raw.personalLife);
  const afterHours = obj(raw.afterHours);

  const deliveredHistory = Array.isArray(pressure.history)
    ? pressure.history.filter((h: any) => h && h.status === 'delivered')
    : [];
  const deliveredProjects = Array.isArray(pressure.projects)
    ? pressure.projects.filter((p: any) => p && p.status === 'delivered')
    : [];
  const titleSet = new Set<string>();
  for (const item of [...deliveredProjects, ...deliveredHistory]) {
    if (item && typeof item.title === 'string' && item.title.trim()) {
      titleSet.add(item.title.trim().slice(0, 80));
    }
  }
  const deliveredTitles = [...titleSet].slice(-6);
  const deliveredCount = Math.max(deliveredHistory.length, deliveredProjects.length, deliveredTitles.length);

  const shelf = obj(obj(personalLife.moments).shelf);
  const keepsakes: CarriedKeepsake[] = [];
  for (const person of CAST) {
    const entry = obj(shelf[person]);
    if (!Object.keys(entry).length) continue;
    const story = STORIES[person];
    keepsakes.push({
      person,
      name: story.name,
      day: integer(entry.day, 1, 1, day),
      item: story.item,
      stillLife: story.stillLife,
      used: finite(entry.used, 0, 0, 100) > 0,
      answer: entry.answer === 'share' ? 'share' : 'listen',
      beat: integer(entry.beat, 0, 0, 2),
      fromHome: story.fromHome,
    });
  }

  const memories: CarriedMemory[] = [];
  const seenIds = new Set<string>();
  const pushMem = (m: any, source: CarriedMemory['source'], prefix: string, i: number) => {
    if (!m || typeof m !== 'object') return;
    const title = str(m.title, '', 90);
    const body = str(m.body || m.text, '', 260);
    if (!title && !body) return;
    const id = str(m.id, `${prefix}-${i}`, 80);
    if (seenIds.has(id)) return;
    seenIds.add(id);
    memories.push({
      id,
      day: integer(m.day, day, 1, day),
      title: title || 'A remembered moment',
      body,
      source,
    });
  };

  if (Array.isArray(personalLife.memories)) {
    personalLife.memories.slice(-6).forEach((m: any, i: number) => pushMem(m, 'personal', 'pm', i));
  }
  if (Array.isArray(officeLife.journal)) {
    officeLife.journal.slice(-6).forEach((m: any, i: number) => pushMem(m, 'office', 'oj', i));
  }
  if (Array.isArray(afterHours.memories)) {
    afterHours.memories.slice(-4).forEach((m: any, i: number) => pushMem(m, 'evening', 'em', i));
  }
  memories.sort((a, b) => b.day - a.day);

  const rawCols = obj(officeLife.colleagues);
  const colleagues: OfficeCareerLegacy['colleagues'] = {};
  for (const id of ['maya', 'theo', 'jules', 'leon', 'morgan']) {
    const c = obj(rawCols[id]);
    if (Object.keys(c).length) {
      colleagues[id] = {
        trust: finite(c.trust, 50, 0, 100),
        rivalry: finite(c.rivalry, 15, 0, 100),
        mood: finite(c.mood, 65, 0, 100),
      };
    }
  }

  const bonds = obj(officeLife.bonds);
  const mayaTheoBond = finite(bonds['maya-theo'], 50, 0, 100);
  const valueKey = typeof personalLife.value === 'string' ? personalLife.value : '';

  return {
    version: 1,
    playerName,
    playerColor,
    day,
    roleTitle,
    money: Math.round(finite(raw.money, 0, -1e6, 1e8)),
    morale: Math.round(finite(officeLife.morale, 66, 0, 100)),
    confidence: Math.round(finite(officeLife.confidence, 62, 0, 100)),
    standing: Math.round(finite(pressure.standing, 62, 0, 100)),
    valueLabel: VALUE_LABELS[valueKey] ?? '',
    deliveredCount,
    deliveredTitles,
    keepsakes,
    memories: memories.slice(0, 6),
    colleagues,
    mayaTheoBond: Math.round(mayaTheoBond),
    pet: obj(personalLife.home).pet === true,
    syncedAt: day,
  };
}

export function sanitizeOfficeLegacy(rawValue: unknown): OfficeCareerLegacy | undefined {
  const raw = obj(rawValue);
  if (raw.version !== 1 || typeof raw.playerName !== 'string') return undefined;
  const day = integer(raw.day, 1, 1, 10000);
  const keepsakes: CarriedKeepsake[] = [];
  const seenK = new Set<Person>();
  if (Array.isArray(raw.keepsakes)) {
    for (const item of raw.keepsakes.slice(0, 4)) {
      const k = obj(item);
      if (!isPerson(k.person) || seenK.has(k.person)) continue;
      seenK.add(k.person);
      const story = STORIES[k.person];
      keepsakes.push({
        person: k.person,
        name: story.name,
        day: integer(k.day, 1, 1, day),
        item: story.item,
        stillLife: story.stillLife,
        used: k.used === true,
        answer: k.answer === 'share' ? 'share' : 'listen',
        beat: integer(k.beat, 0, 0, 2),
        fromHome: story.fromHome,
      });
    }
  }
  const memories: CarriedMemory[] = [];
  const seenM = new Set<string>();
  if (Array.isArray(raw.memories)) {
    for (const item of raw.memories.slice(0, 6)) {
      const m = obj(item);
      const id = str(m.id, '', 80);
      const title = str(m.title, '', 90);
      if (!id || !title || seenM.has(id)) continue;
      seenM.add(id);
      memories.push({
        id,
        day: integer(m.day, 1, 1, day),
        title,
        body: str(m.body, '', 260),
        source: m.source === 'personal' || m.source === 'evening' ? m.source : 'office',
      });
    }
  }
  const colleagues: OfficeCareerLegacy['colleagues'] = {};
  for (const id of ['maya', 'theo', 'jules', 'leon', 'morgan']) {
    const c = obj(obj(raw.colleagues)[id]);
    if (Object.keys(c).length) {
      colleagues[id] = {
        trust: finite(c.trust, 50, 0, 100),
        rivalry: finite(c.rivalry, 15, 0, 100),
        mood: finite(c.mood, 65, 0, 100),
      };
    }
  }
  return {
    version: 1,
    playerName: str(raw.playerName, 'Alex', 28),
    playerColor:
      typeof raw.playerColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.playerColor)
        ? raw.playerColor
        : '#e1ab62',
    day,
    roleTitle: str(raw.roleTitle, 'Studio Coordinator', 48),
    money: Math.round(finite(raw.money, 0, -1e6, 1e8)),
    morale: Math.round(finite(raw.morale, 66, 0, 100)),
    confidence: Math.round(finite(raw.confidence, 62, 0, 100)),
    standing: Math.round(finite(raw.standing, 62, 0, 100)),
    valueLabel: str(raw.valueLabel, '', 32),
    deliveredCount: integer(raw.deliveredCount, 0, 0, 10000),
    deliveredTitles: (Array.isArray(raw.deliveredTitles) ? raw.deliveredTitles : [])
      .filter((t): t is string => typeof t === 'string')
      .map(t => t.slice(0, 80))
      .slice(0, 6),
    keepsakes,
    memories,
    colleagues,
    mayaTheoBond: Math.round(finite(raw.mayaTheoBond, 50, 0, 100)),
    pet: raw.pet === true,
    syncedAt: integer(raw.syncedAt, day, 1, 10000),
  };
}

export function buildStudioLegacy(rawStudio: unknown): StudioCareerLegacy | null {
  let parsed = rawStudio;
  if (typeof rawStudio === 'string') {
    try {
      parsed = JSON.parse(rawStudio);
    } catch {
      return null;
    }
  }
  const raw = obj(parsed);
  if (!Object.keys(raw).length || typeof raw.name !== 'string') return null;
  const workers = Array.isArray(raw.workers) ? raw.workers : [];
  const founder = workers.find((w: any) => w && w.founder) ?? workers[0];
  const teamNames = workers
    .filter((w: any) => w && !w.founder && typeof w.name === 'string' && w.name.trim())
    .map((w: any) => w.name.trim().slice(0, 28))
    .slice(0, 4);
  const projects = Array.isArray(raw.projects) ? raw.projects : [];
  const deliveredTitles: string[] = [];
  const activeTitles: string[] = [];
  const seenDel = new Set<string>();
  const seenAct = new Set<string>();
  for (const p of projects) {
    if (!p || typeof p !== 'object') continue;
    const brief = obj(p.brief);
    const title = str(brief.title, '', 64);
    const client = str(brief.client, '', 42);
    const label = title && client ? `${title} (${client})` : title || client;
    if (!label) continue;
    if (p.status === 'delivered' && !seenDel.has(label)) {
      seenDel.add(label);
      deliveredTitles.push(label);
    } else if ((p.status === 'active' || p.status === 'review') && !seenAct.has(label)) {
      seenAct.add(label);
      activeTitles.push(label);
    }
  }
  const logs = Array.isArray(raw.logs) ? raw.logs : [];
  const noteworthy = logs.find(
    (l: any) =>
      l &&
      typeof l.title === 'string' &&
      l.title.trim() &&
      l.id !== 'welcome' &&
      l.id !== 'meridian-legacy-fresh' &&
      (l.kind === 'good' || l.kind === 'info'),
  );
  const recentHeadline = noteworthy ? str(noteworthy.title, '', 80) : '';
  const recentDetail = noteworthy ? str(noteworthy.text, '', 160) : '';
  const culture = obj(obj(raw.stories).culture);
  const culturePairs: [string, number][] = [
    ['Care', finite(culture.care, 0, 0, 1000)],
    ['Craft', finite(culture.craft, 0, 0, 1000)],
    ['Voice', finite(culture.voice, 0, 0, 1000)],
  ];
  culturePairs.sort((a, b) => b[1] - a[1]);
  const cultureLabel = culturePairs[0][1] > 0 ? culturePairs[0][0] : '';
  const phase =
    raw.phase === 'review' || raw.phase === 'won' || raw.phase === 'closed' ? raw.phase : 'playing';
  return {
    version: 1,
    studioName: str(raw.name, 'Second Floor Studio', 48),
    founderName: str(obj(founder).name, 'Alex', 28),
    day: integer(raw.day, 1, 1, 10000),
    cash: Math.round(finite(raw.cash, 0, -1e6, 1e8)),
    delivered: integer(raw.delivered, 0, 0, 10000),
    revenue: Math.round(finite(raw.revenue, 0, 0, 1e9)),
    reputation: Math.round(finite(raw.reputation, 38, 0, 100)),
    phase,
    teamSize: Math.max(1, workers.length || 1),
    deliveredTitles: deliveredTitles.slice(-6),
    activeTitles: activeTitles.slice(0, 3),
    teamNames,
    recentHeadline,
    recentDetail,
    cultureLabel,
  };
}

export function studioNewsEcho(
  legacy: StudioCareerLegacy | null | undefined,
  coworkerName?: string,
): StudioNewsEcho | null {
  if (!legacy) return null;
  const delivered = Math.max(0, legacy.delivered);
  const latestDone = legacy.deliveredTitles[legacy.deliveredTitles.length - 1];
  const activeNow = legacy.activeTitles[0];
  const cultureNote = legacy.cultureLabel ? ` Known for ${legacy.cultureLabel.toLowerCase()}.` : '';
  if (coworkerName) {
    if (latestDone) {
      return {
        kicker: `Word from ${legacy.studioName}`,
        headline: `${coworkerName} heard about your delivery.`,
        body: `“Saw ${latestDone} came out of ${legacy.studioName}. People here noticed.”${cultureNote}`,
        tone: 'proud',
      };
    }
    if (activeNow) {
      return {
        kicker: `Word from ${legacy.studioName}`,
        headline: `${coworkerName} asked about your side studio.`,
        body: `“How’s ${activeNow} going over at ${legacy.studioName}? Sounds like your hands are full.”`,
        tone: 'busy',
      };
    }
  }
  if (latestDone) {
    return {
      kicker: `From your studio · ${legacy.studioName}`,
      headline: delivered === 1 ? 'Your first commission is out in the world.' : `${delivered} commissions delivered from your own floor.`,
      body: `Latest shipped: ${latestDone}. Day ${legacy.day} · $${legacy.cash.toLocaleString('en-US')} cash · ${legacy.teamSize} ${legacy.teamSize === 1 ? 'person' : 'people'}.${cultureNote}`,
      tone: 'proud',
    };
  }
  if (activeNow) {
    const teamText = legacy.teamNames.length ? ` with ${legacy.teamNames.join(', ')}` : '';
    return {
      kicker: `From your studio · ${legacy.studioName}`,
      headline: `Work is moving on your own floor.`,
      body: `On the table: ${activeNow}${teamText}. Day ${legacy.day} · Reputation ${legacy.reputation}.${cultureNote}`,
      tone: 'busy',
    };
  }
  if (legacy.recentHeadline) {
    return {
      kicker: `From your studio · ${legacy.studioName}`,
      headline: legacy.recentHeadline,
      body: legacy.recentDetail || `Day ${legacy.day} · ${legacy.teamSize} ${legacy.teamSize === 1 ? 'person' : 'people'} · $${legacy.cash.toLocaleString('en-US')} cash.`,
      tone: 'quiet',
    };
  }
  return {
    kicker: `Your other desk · ${legacy.studioName}`,
    headline: 'The keys are waiting whenever you want to build.',
    body: `Day ${legacy.day} · ${legacy.teamSize} ${legacy.teamSize === 1 ? 'person' : 'people'} · $${legacy.cash.toLocaleString('en-US')} cash · Reputation ${legacy.reputation}.`,
    tone: 'quiet',
  };
}

export function legacyBonus(legacy: OfficeCareerLegacy): {
  cash: number;
  reputation: number;
  reason: string;
} {
  const deliveryCash = Math.min(200, legacy.deliveredCount * 75);
  const seniorityCash = legacy.day >= 5 ? 100 : legacy.day >= 3 ? 50 : 0;
  const cash = Math.min(300, deliveryCash + seniorityCash);
  const reputation = Math.min(
    8,
    legacy.deliveredCount * 2 + (legacy.standing >= 70 ? 2 : 0) + (legacy.keepsakes.length >= 2 ? 2 : 0),
  );
  const parts: string[] = [];
  if (cash > 0) parts.push(`+$${cash} starting cushion`);
  if (reputation > 0) parts.push(`+${reputation} starting reputation`);
  return {
    cash,
    reputation,
    reason: parts.length
      ? `${parts.join(' and ')} carried from your Meridian chapter.`
      : 'Your name, friendships, and keepsakes come with you into the studio.',
  };
}

function findBond(bonds: StudioBond[], a: string, b: string): StudioBond | undefined {
  return bonds.find(x => (x.a === a && x.b === b) || (x.a === b && x.b === a));
}

export function applyOfficeLegacyToStudio(
  state: StudioData,
  legacy: OfficeCareerLegacy,
  options: { fresh?: boolean } = {},
): { keepsakesAdded: number; memoriesAdded: number; bondsUpdated: number } {
  const previous = state.legacy;
  const prevKeepsakes = new Set((previous?.keepsakes ?? []).map(k => k.person));
  const prevMemories = new Set((previous?.memories ?? []).map(m => m.id));
  const keepsakesAdded = legacy.keepsakes.filter(k => !prevKeepsakes.has(k.person)).length;
  const memoriesAdded = legacy.memories.filter(m => !prevMemories.has(m.id)).length;
  let bondsUpdated = 0;

  state.legacy = JSON.parse(JSON.stringify(legacy));

  const founder = state.workers.find(w => w.founder);
  if (founder && (options.fresh || founder.name === 'Alex')) {
    founder.name = legacy.playerName;
    founder.color = legacy.playerColor;
  }

  if (options.fresh) {
    const bonus = legacyBonus(legacy);
    state.cash += bonus.cash;
    state.reputation = clamp(state.reputation + bonus.reputation, 0, 100);

    for (const id of ['maya', 'theo', 'jules', 'leon'] as const) {
      const col = legacy.colleagues[id];
      if (!col) continue;
      const b = findBond(state.life.bonds, 'founder', id);
      if (b) {
        const next = Math.round(clamp(50 + (col.trust - 40) * 0.45, 28, 82));
        if (next !== b.trust) {
          b.trust = next;
          bondsUpdated++;
        }
      }
    }
    const mt = findBond(state.life.bonds, 'maya', 'theo');
    if (mt) {
      const next = Math.round(clamp(legacy.mayaTheoBond, 25, 80));
      if (next !== mt.trust) {
        mt.trust = next;
        bondsUpdated++;
      }
    }

    const items = legacy.keepsakes.length
      ? ` ${legacy.keepsakes.length} keepsake${legacy.keepsakes.length === 1 ? '' : 's'} sit on the back shelf.`
      : '';
    const logId = `meridian-legacy-fresh`;
    if (!state.logs.some(l => l.id === logId)) {
      state.logs.unshift({
        id: logId,
        day: state.day,
        title: `Carried over from Meridian`,
        text: `${legacy.playerName} opened the studio after ${legacy.day} ${legacy.day === 1 ? 'day' : 'days'} at Meridian (${legacy.roleTitle}). ${bonus.reason}${items}`,
        kind: 'good',
      });
    }
  } else {
    // Gentle sync for an active Studio run: update founder relationships only if still higher/freshly synced
    for (const id of ['maya', 'theo', 'jules', 'leon'] as const) {
      const col = legacy.colleagues[id];
      if (!col) continue;
      const b = findBond(state.life.bonds, 'founder', id);
      if (b) {
        const target = Math.round(clamp(50 + (col.trust - 40) * 0.45, 28, 82));
        if (Math.abs(target - b.trust) >= 2 && b.sharedMinutes === 0) {
          b.trust = target;
          bondsUpdated++;
        }
      }
    }
    if (keepsakesAdded > 0 || memoriesAdded > 0) {
      const id = `meridian-sync-${legacy.day}-${legacy.keepsakes.length}-${legacy.memories.length}`;
      if (!state.logs.some(l => l.id === id)) {
        state.logs.unshift({
          id,
          day: state.day,
          title: 'Shelf updated from Meridian',
          text: `Synced ${legacy.keepsakes.length} keepsake${legacy.keepsakes.length === 1 ? '' : 's'} and ${legacy.memories.length} remembered moment${legacy.memories.length === 1 ? '' : 's'} from your Meridian save.`,
          kind: 'info',
        });
      }
    }
  }

  return { keepsakesAdded, memoriesAdded, bondsUpdated };
}

export function readOfficeLegacyFromStorage(): OfficeCareerLegacy | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(OFFICE_SAVE_KEY);
    return raw ? buildOfficeLegacy(raw) : null;
  } catch {
    return null;
  }
}

export function readStudioLegacyFromStorage(): StudioCareerLegacy | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(STUDIO_SAVE_KEY);
    return raw ? buildStudioLegacy(raw) : null;
  } catch {
    return null;
  }
}
