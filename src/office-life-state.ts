import { CASE_DEFINITIONS } from './office-cases.ts';
import type {
  Department,
  DeskStyle,
  OfficePolicy,
  RoomLayout,
  RoomPalette,
} from './office-contract';

export interface LifeCase {
  id: string;
  day: number;
  definition: number;
  deadline: number;
  status: 'open' | 'resolved' | 'missed';
  choice: string;
  callbackDone: boolean;
  read: boolean;
}
export interface LifeMemory {
  id: string;
  day: number;
  title: string;
  body: string;
}
export interface LifeChat {
  id: string;
  day: number;
  minute: number;
  channel: string;
  speaker: string;
  body: string;
}
export interface LifeColleague {
  trust: number;
  rivalry: number;
  workload: number;
  mood: number;
  observedRelation: number;
  memories: LifeMemory[];
}
export interface LifeDelegation {
  taskId: string;
  day: number;
  title: string;
  npcId: string;
  due: number;
  status: 'working' | 'complete';
  quality: number;
}
export interface OfficeLifeData {
  version: 2;
  day: number;
  phase: string;
  department: Department;
  policy: OfficePolicy;
  morale: number;
  confidence: number;
  budget: number;
  room: { layout: RoomLayout; palette: RoomPalette; desk: DeskStyle };
  storyIncome: number;
  focusScheduled: boolean;
  focusRemaining: number;
  negotiated: boolean;
  eveningMinutes: number;
  carryingPacket: boolean;
  packetDelivered: boolean;
  chatsToday: string[];
  dialogueSeen: string[];
  routineEvents: string[];
  colleagues: Record<string, LifeColleague>;
  bonds: Record<string, number>;
  cases: LifeCase[];
  journal: LifeMemory[];
  chats: LifeChat[];
  delegated: LifeDelegation[];
  welcomeRead: boolean;
}
const IDS = ['maya', 'theo', 'jules', 'leon'];
const clamp = (v: number, min = 0, max = 100) => Math.max(min, Math.min(max, v));
const number = (v: unknown, f: number, min = 0, max = 100) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : f;
const rec = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const str = (v: unknown, f = '', max = 100) =>
  typeof v === 'string'
    ? Array.from(v, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
        .join('')
        .slice(0, max)
    : f;
const items = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(-max) : []);
const one = <T extends string>(v: unknown, allow: readonly T[], f: T): T =>
  allow.includes(v as T) ? (v as T) : f;
function memories(v: unknown): LifeMemory[] {
  return items(v, 40)
    .map(rec)
    .filter((x) => typeof x.id === 'string')
    .map((x) => ({
      id: str(x.id, '', 90),
      day: Math.floor(number(x.day, 1, 1, 10000)),
      title: str(x.title, 'Office note', 100),
      body: str(x.body, '', 700),
    }))
    .filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
}

/** Save only bounded, plain and recognized extension data; old saves get a fresh office. */
export function sanitizeOfficeLife(
  value: unknown,
  day: number,
  relations: Record<string, number>,
  phase = 'office',
): OfficeLifeData {
  const raw = rec(value),
    valid = raw.version === 2;
  const d = valid ? raw : {};
  const cols = rec(d.colleagues),
    room = rec(d.room);
  const data: OfficeLifeData = {
    version: 2,
    day: Math.floor(number(d.day, day, 1, day)),
    phase: one(d.phase, ['office', 'home', 'summary', 'ending'], phase as 'office'),
    department: one(d.department, ['studio', 'operations', 'terrace'], 'studio'),
    policy: one(d.policy, ['balanced', 'craft', 'growth'], 'balanced'),
    morale: number(d.morale, 65),
    confidence: number(d.confidence, 60),
    budget: Math.floor(number(d.budget, 120, 0, 2000)),
    room: {
      layout: one(room.layout, ['classic', 'window', 'social'], 'classic'),
      palette: one(room.palette, ['sage', 'clay', 'ink'], 'sage'),
      desk: one(room.desk, ['minimal', 'creative', 'focused'], 'minimal'),
    },
    storyIncome: Math.floor(number(d.storyIncome, 0, 0, 500)),
    focusScheduled: d.focusScheduled === true,
    focusRemaining: Math.floor(number(d.focusRemaining, 0, 0, 2)),
    negotiated: d.negotiated === true,
    eveningMinutes: Math.floor(number(d.eveningMinutes, 0, 0, 180)),
    carryingPacket: d.carryingPacket === true,
    packetDelivered: d.packetDelivered === true,
    chatsToday: items(d.chatsToday, 4).filter((x): x is string => IDS.includes(String(x))),
    dialogueSeen: items(d.dialogueSeen, 5).filter((x): x is string =>
      [...IDS, 'boss'].includes(String(x)),
    ),
    routineEvents: items(d.routineEvents, 8).filter((x): x is string =>
      ['planning', 'lunch', 'review', 'handover'].includes(String(x)),
    ),
    colleagues: {},
    bonds: {},
    cases: [],
    journal: memories(d.journal),
    chats: [],
    delegated: [],
    welcomeRead: d.welcomeRead === true,
  };
  const bonds = rec(d.bonds);
  for (const pair of [
    'maya-theo',
    'maya-jules',
    'maya-leon',
    'theo-jules',
    'theo-leon',
    'jules-leon',
  ])
    data.bonds[pair] = number(bonds[pair], pair === 'maya-theo' ? 42 : 55);
  for (const id of IDS) {
    const c = rec(cols[id]),
      relation = relations[id] ?? 20;
    data.colleagues[id] = {
      trust: number(c.trust, clamp(10 + relation * 0.5)),
      rivalry: number(c.rivalry, id === 'leon' ? 18 : 8),
      workload: number(c.workload, id === 'maya' ? 55 : 35),
      mood: number(c.mood, 65),
      observedRelation: number(c.observedRelation, relation),
      memories: memories(c.memories).slice(-8),
    };
  }
  data.cases = items(d.cases, 30)
    .map(rec)
    .filter(
      (c) =>
        typeof c.id === 'string' &&
        /^d\d+-[a-z-]+$/.test(c.id) &&
        typeof c.day === 'number' &&
        c.day <= day &&
        c.day >= 1 &&
        Number.isInteger(c.definition) &&
        Number(c.definition) >= 0 &&
        Number(c.definition) < CASE_DEFINITIONS.length,
    )
    .map((c) => ({
      id: str(c.id),
      day: Math.floor(number(c.day, day, 1, day)),
      definition: Number(c.definition),
      deadline: number(c.deadline, 840, 540, 1015),
      status: one(c.status, ['open', 'resolved', 'missed'], 'open'),
      choice: str(c.choice, '', 45),
      callbackDone: c.callbackDone === true,
      read: c.read === true,
    }))
    .filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i);
  data.chats = items(d.chats, 90)
    .map(rec)
    .filter((c) => typeof c.id === 'string')
    .map((c) => ({
      id: str(c.id, '', 100),
      day: Math.floor(number(c.day, day, 1, day)),
      minute: number(c.minute, 540, 540, 1440),
      channel: one(c.channel, ['#studio', '#operations', '#team', '#decisions', ...IDS], '#team'),
      speaker: str(c.speaker, 'Office', 40),
      body: str(c.body, '', 800),
    }))
    .filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i);
  data.delegated = items(d.delegated, 12)
    .map(rec)
    .filter((c) => typeof c.taskId === 'string' && IDS.includes(String(c.npcId)) && c.day === day)
    .map((c) => ({
      taskId: str(c.taskId, '', 70),
      day,
      title: str(c.title, 'Delegated assignment', 100),
      npcId: String(c.npcId),
      due: number(c.due, 1020, 540, 1020),
      status: one(c.status, ['working', 'complete'], 'working'),
      quality: number(c.quality, 0.65, 0, 1),
    }))
    .filter((c, i, a) => a.findIndex((x) => x.taskId === c.taskId) === i);
  return data;
}
