export type FloorPhase = 'office' | 'home' | 'summary' | 'ending';
export type FloorPerson = 'maya' | 'theo' | 'jules' | 'leon';
export type FloorScenario =
  'projector' | 'printer' | 'client-pack' | 'archive' | 'water' | 'coffee';
export type FloorUpgrade = 'print-care' | 'safe-backup' | 'utility-kit';
export type FloorStation = 'desk' | 'printer' | 'archive' | 'meeting' | 'water' | 'coffee';
export type FloorPuzzle = 'circuit' | 'sequence' | 'signal';
export interface FloorAssistant {
  npcId: FloorPerson;
  mode: 'carry' | 'extend';
  due: number;
  step: number;
  station: FloorStation;
  payment: 'budget' | 'favor' | 'initiative';
}
export interface FloorEvent {
  id: string;
  day: number;
  scenario: FloorScenario;
  started: number;
  deadline: number;
  step: 0 | 1 | 2;
  attempts: number;
  helpUsed: boolean;
  assistant: FloorAssistant | null;
  seed: number;
}
export interface FloorNotice {
  id: string;
  day: number;
  minute: number;
  title: string;
  body: string;
}
export interface FloorHistory {
  id: string;
  day: number;
  scenario: FloorScenario;
  outcome: 'resolved' | 'missed';
  attempts: number;
  quality: number;
}
export interface FloorData {
  version: 1;
  day: number;
  phase: FloorPhase;
  lastMinute: number;
  nextSpawn: number;
  spawned: number;
  serial: number;
  active: FloorEvent | null;
  seenToday: FloorScenario[];
  successes: number;
  misses: number;
  serviceHealth: number;
  servicePoints: number;
  upgrades: FloorUpgrade[];
  notices: FloorNotice[];
  history: FloorHistory[];
}
export const FLOOR_SCENARIOS: FloorScenario[] = [
  'projector',
  'printer',
  'client-pack',
  'archive',
  'water',
  'coffee',
];
export const FLOOR_UPGRADE_IDS: FloorUpgrade[] = ['print-care', 'safe-backup', 'utility-kit'];
const PEOPLE: FloorPerson[] = ['maya', 'theo', 'jules', 'leon'];
const STATIONS: FloorStation[] = ['desk', 'printer', 'archive', 'meeting', 'water', 'coffee'];
const clamp = (v: number, min = 0, max = 100) => Math.max(min, Math.min(max, v));
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const n = (v: unknown, f: number, min = 0, max = 100) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : f;
const i = (v: unknown, f: number, min = 0, max = 10000) => Math.floor(n(v, f, min, max));
const text = (v: unknown, max = 160) =>
  typeof v === 'string'
    ? Array.from(v, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
        .join('')
        .slice(0, max)
    : '';
const one = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(-max) : []);
const unique = <T extends { id: string }>(xs: T[]) =>
  xs.filter((x, index) => x.id && xs.findIndex((y) => y.id === x.id) === index);
/** A worn office makes concentration harder, but never disables core work. */
export function floorWorkPenalty(floor?: FloorData): number {
  if (!floor || floor.phase !== 'office') return 0;
  return (
    Math.round(
      clamp(
        (75 - floor.serviceHealth) * 0.0008 +
          (floor.active?.step === 2
            ? 0.025
            : floor.active?.step === 1
              ? 0.018
              : floor.active?.step === 0
                ? 0.012
                : 0),
        0,
        0.06,
      ) * 1000,
    ) / 1000
  );
}
export function floorReservedNpc(floor: FloorData | undefined, npcId: string): boolean {
  return floor?.phase === 'office' && floor.active?.assistant?.npcId === npcId;
}
/** Migration starts in the present; an old save never owes historical incident penalties. */
export function sanitizeFloor(
  value: unknown,
  day: number,
  phase: FloorPhase,
  minute: number,
): FloorData {
  const raw = rec(value),
    v = raw.version === 1 ? raw : {};
  const d: FloorData = {
    version: 1,
    day: i(v.day, day, 1, day),
    phase: one(v.phase, ['office', 'home', 'summary', 'ending'], phase),
    lastMinute: n(v.lastMinute, minute, 540, 1440),
    nextSpawn: n(v.nextSpawn, minute <= 880 ? minute + 3 : 1021, 540, 1440),
    spawned: i(v.spawned, 0, 0, 3),
    serial: i(v.serial, 0, 0, 1000000),
    active: null,
    seenToday: [
      ...new Set(list(v.seenToday, 6).filter((x) => FLOOR_SCENARIOS.includes(x as FloorScenario))),
    ] as FloorScenario[],
    successes: i(v.successes, 0, 0, 100000),
    misses: i(v.misses, 0, 0, 100000),
    serviceHealth: n(v.serviceHealth, 92, 25, 100),
    servicePoints: i(v.servicePoints, 0, 0, 100000),
    upgrades: [
      ...new Set(list(v.upgrades, 3).filter((x) => FLOOR_UPGRADE_IDS.includes(x as FloorUpgrade))),
    ] as FloorUpgrade[],
    notices: [],
    history: [],
  };
  d.history = unique(
    list(v.history, 40)
      .map(rec)
      .filter((h) => FLOOR_SCENARIOS.includes(h.scenario as FloorScenario))
      .map((h) => ({
        id: text(h.id, 90),
        day: i(h.day, day, 1, day),
        scenario: h.scenario as FloorScenario,
        outcome: one(h.outcome, ['resolved', 'missed'], 'missed'),
        attempts: i(h.attempts, 0, 0, 99),
        quality: n(h.quality, 0, 0, 1),
      })),
  );
  d.notices = unique(
    list(v.notices, 36)
      .map(rec)
      .map((h) => ({
        id: text(h.id, 100),
        day: i(h.day, day, 1, day),
        minute: n(h.minute, 540, 540, 1440),
        title: text(h.title, 100),
        body: text(h.body, 600),
      })),
  );
  const a = rec(v.active);
  if (
    text(a.id) &&
    FLOOR_SCENARIOS.includes(a.scenario as FloorScenario) &&
    !d.history.some((h) => h.id === a.id)
  ) {
    const start = n(a.started, minute, 540, 1015),
      deadline = n(a.deadline, Math.min(1015, start + 120), start, 1015);
    d.active = {
      id: text(a.id, 90),
      day: i(a.day, d.day, 1, day),
      scenario: a.scenario as FloorScenario,
      started: start,
      deadline,
      step: i(a.step, 0, 0, 2) as 0 | 1 | 2,
      attempts: i(a.attempts, 0, 0, 99),
      helpUsed: a.helpUsed === true,
      assistant: null,
      seed: i(a.seed, 1, 0, 2147483647),
    };
    const helper = rec(a.assistant);
    if (
      PEOPLE.includes(helper.npcId as FloorPerson) &&
      ['carry', 'extend'].includes(String(helper.mode))
    ) {
      d.active.helpUsed = true;
      d.active.assistant = {
        npcId: helper.npcId as FloorPerson,
        mode: helper.mode as 'carry' | 'extend',
        due: n(helper.due, deadline, 540, 1015),
        step: i(helper.step, d.active.step, 0, 2),
        station: one(helper.station, STATIONS, 'archive'),
        payment: one(helper.payment, ['budget', 'favor', 'initiative'], 'budget'),
      };
    }
    if (!d.seenToday.includes(d.active.scenario)) d.seenToday.push(d.active.scenario);
    d.spawned = Math.max(d.spawned, 1);
  }
  return d;
}
