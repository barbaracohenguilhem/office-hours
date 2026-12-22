export type EveningVenue = 'cafe' | 'park' | 'bookshop';
export type AmbitionId = 'craft' | 'connection' | 'independence';
export type EveningPerson = 'maya' | 'theo' | 'jules' | 'leon';
export interface EveningAppointment {
  id: string;
  day: number;
  npcId: EveningPerson;
  chapterId: string;
  venue: EveningVenue;
  status: 'planned' | 'kept' | 'missed' | 'cancelled';
  choice: string;
}
export interface EveningMemory {
  id: string;
  day: number;
  title: string;
  body: string;
}
export interface AfterHoursData {
  version: 1;
  day: number;
  phase: string;
  area: 'home' | 'neighborhood';
  ambition: AmbitionId;
  fulfillment: number;
  reserve: number;
  chapters: Record<EveningPerson, number>;
  lastMet: Record<EveningPerson, number>;
  appointments: EveningAppointment[];
  memories: EveningMemory[];
  mementos: string[];
  claimed: string[];
  practice: number;
  visits: Record<EveningVenue, number>;
  kept: number;
  missed: number;
  activitiesToday: string[];
  homeSeen: string[];
  restfulEvenings: number;
  followups: { id: string; due: number; title: string; body: string }[];
}
export const EVENING_PEOPLE: EveningPerson[] = ['maya', 'theo', 'jules', 'leon'];
export const EVENING_VENUES: EveningVenue[] = ['cafe', 'park', 'bookshop'];
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown, f = 0, max = 100000) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.floor(Math.max(0, Math.min(max, v))) : f;
const str = (v: unknown, f = '', max = 600) =>
  typeof v === 'string'
    ? Array.from(v, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
        .join('')
        .slice(0, max)
    : f;
const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(-max) : []);
const one = <T extends string>(v: unknown, values: readonly T[], f: T): T =>
  values.includes(v as T) ? (v as T) : f;
export function sanitizeAfterHours(value: unknown, day: number, phase: string): AfterHoursData {
  const raw = obj(value),
    v = raw.version === 1 ? raw : {},
    chapters = obj(v.chapters),
    last = obj(v.lastMet),
    visits = obj(v.visits);
  const data: AfterHoursData = {
    version: 1,
    day: num(v.day, day, 10000) || day,
    phase: one(v.phase, ['office', 'home', 'summary', 'ending'], phase),
    area: phase === 'home' ? one(v.area, ['home', 'neighborhood'], 'home') : 'home',
    ambition: one(v.ambition, ['craft', 'connection', 'independence'], 'craft'),
    fulfillment: num(v.fulfillment, 42, 100),
    reserve: num(v.reserve, 0, 100000),
    chapters: { maya: 0, theo: 0, jules: 0, leon: 0 },
    lastMet: { maya: 0, theo: 0, jules: 0, leon: 0 },
    appointments: [],
    memories: [],
    mementos: [],
    claimed: [],
    practice: num(v.practice),
    visits: { cafe: num(visits.cafe), park: num(visits.park), bookshop: num(visits.bookshop) },
    kept: num(v.kept),
    missed: num(v.missed),
    activitiesToday: [...new Set(list(v.activitiesToday, 6).map((x) => str(x, '', 40)))],
    homeSeen: [
      ...new Set(
        list(v.homeSeen, 3)
          .filter((x) => ['cook', 'exercise', 'read'].includes(String(x)))
          .map(String),
      ),
    ],
    restfulEvenings: num(v.restfulEvenings),
    followups: [],
  };
  for (const id of EVENING_PEOPLE) {
    data.chapters[id] = num(chapters[id], 0, 3);
    data.lastMet[id] = num(last[id], 0, day);
  }
  data.appointments = list(v.appointments, 30)
    .map(obj)
    .filter(
      (a) =>
        EVENING_PEOPLE.includes(a.npcId as EveningPerson) &&
        typeof a.chapterId === 'string' &&
        new RegExp(`^${a.npcId}-[0-2]$`).test(a.chapterId),
    )
    .map((a) => ({
      id: str(a.id, '', 70),
      day: num(a.day, day, 10000) || day,
      npcId: a.npcId as EveningPerson,
      chapterId: str(a.chapterId, '', 30),
      venue: one(a.venue, EVENING_VENUES, 'cafe'),
      status: one(a.status, ['planned', 'kept', 'missed', 'cancelled'], 'cancelled'),
      choice: str(a.choice, '', 50),
    }))
    .filter((a, i, all) => a.id && all.findIndex((x) => x.id === a.id) === i);
  data.memories = list(v.memories, 40)
    .map(obj)
    .map((m) => ({
      id: str(m.id, '', 80),
      day: num(m.day, day, 10000),
      title: str(m.title, 'A small moment', 100),
      body: str(m.body),
    }))
    .filter((m, i, a) => m.id && a.findIndex((x) => x.id === m.id) === i);
  const allowed = [
    ...['craft', 'connection', 'independence'].flatMap((a) => [0, 1, 2].map((n) => `${a}-${n}`)),
    ...EVENING_PEOPLE.map((n) => `friend-${n}`),
  ];
  data.mementos = [
    ...new Set(
      list(v.mementos, 13)
        .filter((x) => allowed.includes(String(x)))
        .map(String),
    ),
  ];
  data.claimed = [
    ...new Set(
      list(v.claimed, 9)
        .filter((x) => allowed.includes(String(x)) && !String(x).startsWith('friend-'))
        .map(String),
    ),
  ];
  data.followups = list(v.followups, 12)
    .map(obj)
    .map((f) => ({
      id: str(f.id, '', 80),
      due: num(f.due, day + 1, 10000),
      title: str(f.title, 'The next morning', 100),
      body: str(f.body),
    }))
    .filter((f, i, a) => f.id && a.findIndex((x) => x.id === f.id) === i);
  // A completed chapter cannot be replayed through an incomplete saved appointment.
  for (const a of data.appointments) {
    const chapter = Number(a.chapterId.split('-').at(-1));
    if (a.status === 'kept') data.chapters[a.npcId] = Math.max(data.chapters[a.npcId], chapter + 1);
    else if (a.status === 'planned' && data.chapters[a.npcId] > chapter) a.status = 'cancelled';
  }
  const planned = data.appointments.filter((a) => a.status === 'planned');
  for (const a of planned.slice(0, -1)) a.status = 'cancelled';
  return data;
}
