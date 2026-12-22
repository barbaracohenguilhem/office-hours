import {
  type Answer,
  afterword,
  CAST,
  type Encounter,
  invitation,
  type MomentHistory,
  restoreMoments,
  STORIES,
} from './shared-moments.ts';
import type { ActionResult, Simulation } from './simulation.ts';

export const PEOPLE = ['maya', 'theo', 'jules', 'leon'] as const;
export type Person = (typeof PEOPLE)[number];
export type Value = 'curiosity' | 'connection' | 'freedom' | 'care';
export type Pursuit = 'zine' | 'garden' | 'music' | 'community';
export interface LifeMemory {
  id: string;
  day: number;
  title: string;
  body: string;
  kind: 'moment' | 'person' | 'reflection' | 'milestone';
}
export interface PersonalMessage {
  id: string;
  day: number;
  from: string;
  title: string;
  body: string;
  kind: 'family' | 'person' | 'invitation';
  person?: Person;
  answered: string;
  due: number;
  resolved: boolean;
}
export interface PersonalProject {
  id: Pursuit;
  stage: number;
  sessions: number;
  total: number;
  direction: string;
  completed: number;
  sharedWith: string;
}
export interface PersonalData {
  moments: MomentHistory;
  version: 1;
  day: number;
  lastMinute: number;
  phase: string;
  value: Value;
  needs: { novelty: number; belonging: number; purpose: number; comfort: number };
  home: { tidy: number; pantry: number; plant: number; pet: boolean; petBond: number };
  habits: Record<string, { total: number; streak: number; lastDay: number }>;
  projects: PersonalProject[];
  people: Record<
    Person,
    {
      chapter: number;
      progress: number;
      support: number;
      lastContact: number;
      lastObservedRelation: number;
    }
  >;
  messages: PersonalMessage[];
  memories: LifeMemory[];
  actions: string[];
  observed: string[];
  pending: { due: number; title: string; body: string; person?: Person; kept: boolean }[];
  sleep: { hours: number; quality: string; bedtime: number };
  weather: string;
  serial: number;
}
export const VALUES: Record<Value, { name: string; detail: string }> = {
  curiosity: { name: 'Curiosity', detail: 'New places, experiments and the pleasure of learning.' },
  connection: {
    name: 'Connection',
    detail: 'Make time for people, shared rituals and real conversations.',
  },
  freedom: { name: 'Freedom', detail: 'Have a project and a little space that belong to you.' },
  care: { name: 'Care', detail: 'Build a gentle rhythm for yourself and the people around you.' },
};
export const PROJECTS: Record<
  Pursuit,
  {
    name: string;
    description: string;
    stages: string[];
    directions: [string, string];
    outcomes: [string, string];
    person: Person;
  }
> = {
  zine: {
    name: 'A little city zine',
    description: 'Collect ordinary moments and turn them into a small publication.',
    stages: [
      'Gather small observations',
      'Find the thread',
      'Make the first edition',
      'Give it to someone',
    ],
    directions: ['Stories about people', 'Textures of the city'],
    outcomes: [
      'A collection of portraits, overheard sentences and places people call home.',
      'A foldout of shadows, windows and corners you used to walk straight past.',
    ],
    person: 'maya',
  },
  garden: {
    name: 'A window garden',
    description: 'A few herbs, patient experiments and something alive in your apartment.',
    stages: [
      'Choose the first seeds',
      'Learn what needs light',
      'Grow enough to share',
      'Make dinner with your harvest',
    ],
    directions: ['Herbs for cooking', 'Flowers for the window'],
    outcomes: [
      'Dinner now has something you grew. Jules asks for a cutting.',
      'The window changes colour. A cutting travels to Jules’s apartment.',
    ],
    person: 'jules',
  },
  music: {
    name: 'A song after five',
    description: 'Find a sound that belongs to your life, rather than your job.',
    stages: [
      'Collect a melody',
      'Give it a shape',
      'Record an imperfect take',
      'Let someone hear it',
    ],
    directions: ['Quiet and personal', 'A song to play together'],
    outcomes: [
      'An intimate recording, with the noise of your room left in.',
      'An open invitation: Leon brings a friend and another instrument.',
    ],
    person: 'leon',
  },
  community: {
    name: 'The neighbourhood table',
    description: 'Make a tiny gathering happen. No business plan, just people.',
    stages: [
      'Listen to what is missing',
      'Choose a reason to gather',
      'Prepare a small invitation',
      'Host the first gathering',
    ],
    directions: ['A skill exchange', 'A bring-your-own-dinner night'],
    outcomes: [
      'Theo teaches a neighbour something; someone teaches you something back.',
      'Dinner grows beyond the original guest list. People leave with new friends.',
    ],
    person: 'theo',
  },
};
export const NPC_LIVES: Record<
  Person,
  {
    name: string;
    chapters: {
      title: string;
      setup: string;
      advance: string;
      support: string;
      followup: string;
    }[];
  }
> = {
  maya: {
    name: 'Maya',
    chapters: [
      {
        title: 'The work with her own name on it',
        setup:
          'Maya draws on the train. She wants to enter a small illustration show, but keeps calling the sketches “nothing”.',
        advance:
          'She sends the first sketches to the curator. The decision was hers, even without an audience.',
        support:
          'You look through the sketches and ask which one feels most like her. She chooses the train window.',
        followup: 'Maya shows you the entry confirmation. “I kept that question in mind.”',
      },
      {
        title: 'An opening, not a performance review',
        setup:
          'The show accepts two drawings. Maya is excited, and afraid of everyone asking what she does for work.',
        advance: 'Maya goes to the opening with an old friend. She meets another illustrator.',
        support: 'You help her write a small artist note. No job title, just what she notices.',
        followup:
          'A photo arrives: Maya beside her drawing, smiling without trying to look professional.',
      },
      {
        title: 'Making room for the next thing',
        setup:
          'Someone asks to buy a drawing. Maya wants to keep creating without turning every sketch into a product.',
        advance: 'She sets aside a weekly drawing night and turns down a rushed commission.',
        support:
          'You help her choose a boundary: one evening stays hers, whether anything sells or not.',
        followup:
          'Maya keeps the drawing night. The next morning, she brings you a tiny sketch of your desk.',
      },
    ],
  },
  theo: {
    name: 'Theo',
    chapters: [
      {
        title: 'The person he keeps meaning to call',
        setup:
          'Theo’s younger sister has moved nearby. They keep replacing dinner with “next week”.',
        advance: 'His sister calls first. They finally choose a night for dinner.',
        support:
          'You listen while he works out what he wants to say. He sends a proper invitation.',
        followup: 'Theo’s sister sends a ridiculous childhood photo. He shows it to you, laughing.',
      },
      {
        title: 'A hobby without a spreadsheet',
        setup:
          'Theo joins a beginner pottery class. He is very bad at it, and surprised that this might be fine.',
        advance: 'His first uneven bowl survives the kiln. He signs up for another class.',
        support:
          'You remind him that a bowl can be crooked and still hold soup. He stops ranking the class.',
        followup: 'Theo brings in a photo of the bowl. It is still crooked. He is proud of it.',
      },
      {
        title: 'Success has more than one address',
        setup:
          'Theo considers a role with a longer commute. It pays more, but takes away dinner and pottery.',
        advance:
          'He asks for a hybrid arrangement before deciding. The company agrees to discuss it.',
        support: 'You help him put his non-work priorities on the page before comparing offers.',
        followup:
          'Theo negotiates for two evenings he can protect. He says that changed how he read the offer.',
      },
    ],
  },
  jules: {
    name: 'Jules',
    chapters: [
      {
        title: 'The broken radio',
        setup:
          'Jules found their grandfather’s old radio. Fixing it is an excuse to remember him slowly.',
        advance: 'A repair-shop owner lends them a missing part. The radio crackles back to life.',
        support:
          'You keep them company while they sort the pieces. Jules tells you about Sunday mornings.',
        followup:
          'A short recording arrives. The radio is playing the station Jules’s grandfather loved.',
      },
      {
        title: 'Someone else gets the spare key',
        setup:
          'Jules is thinking about sharing an apartment with a friend. They like solitude, and also like that friend.',
        advance: 'They agree to try one month and talk through the awkward practical things.',
        support:
          'You help them name a boundary without turning it into a rejection: one quiet evening each week.',
        followup:
          'Jules has a housemate now. They send a photo of two mugs beside the repaired radio.',
      },
      {
        title: 'A repair café on the corner',
        setup:
          'Jules wants to bring their repair tools to the neighbourhood for a free Saturday session.',
        advance:
          'The bookshop lends a table. Three neighbours bring lamps and one very stubborn toaster.',
        support: 'You help make a small invitation. “Bring the thing. We’ll see what we can do.”',
        followup:
          'The toaster lives. Jules’s new housemate makes tea for everyone at the repair table.',
      },
    ],
  },
  leon: {
    name: 'Leon',
    chapters: [
      {
        title: 'A song he has not played',
        setup:
          'Leon used to play guitar with friends. He has started writing again, but hasn’t told anyone.',
        advance: 'An old bandmate texts. Leon sends a voice note of the unfinished song.',
        support:
          'You listen to the voice note without asking when it will be finished. He records another verse.',
        followup:
          'Leon’s old bandmate sends a harmony. He plays the two recordings together for you.',
      },
      {
        title: 'The open mic',
        setup:
          'Leon finds a small open mic at the café. He wants to go as himself, not the funny person at work.',
        advance: 'He plays one song. He misses a chord. Nobody seems to mind.',
        support:
          'You help him choose the song he actually wants to sing, rather than the one that will impress.',
        followup: 'A café photo arrives. Leon is looking at his guitar, completely absorbed.',
      },
      {
        title: 'A quieter kind of company',
        setup:
          'Leon is learning that being liked by everyone is different from letting someone know him.',
        advance:
          'He meets a friend for a quiet walk and tells them something he normally makes into a joke.',
        support:
          'You have a conversation with no performance to maintain. Silence doesn’t need filling.',
        followup: 'Leon asks if you want coffee sometime, “without having to be interesting”.',
      },
    ],
  },
};
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const rec = (v: unknown): Record<string, any> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {};
const number = (v: unknown, f: number, max = 100) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, 0, max) : f;
const text = (v: unknown, f = '', max = 700) => (typeof v === 'string' ? v.slice(0, max) : f);
const arr = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(-max) : []);
const choose = <T extends string>(v: unknown, allow: T[], f: T): T =>
  allow.includes(v as T) ? (v as T) : f;
export function sanitizePersonalLife(
  value: unknown,
  day: number,
  minute: number,
  phase: string,
): PersonalData {
  const r = rec(value),
    v = r.version === 1 ? r : {},
    n = rec(v.needs),
    h = rec(v.home),
    sl = rec(v.sleep);
  const data: PersonalData = {
    moments: restoreMoments(v.moments, day),
    version: 1,
    day: Math.floor(number(v.day, day, day)) || day,
    lastMinute: number(v.lastMinute, minute, 1440),
    phase: text(v.phase, phase, 20),
    value: choose(v.value, Object.keys(VALUES) as Value[], 'curiosity'),
    needs: {
      novelty: number(n.novelty, 64),
      belonging: number(n.belonging, 60),
      purpose: number(n.purpose, 58),
      comfort: number(n.comfort, 70),
    },
    home: {
      tidy: number(h.tidy, 75),
      pantry: Math.floor(number(h.pantry, 2, 8)),
      plant: number(h.plant, 68),
      pet: h.pet === true,
      petBond: number(h.petBond, 20),
    },
    habits: {},
    projects: [],
    people: {} as PersonalData['people'],
    messages: [],
    memories: [],
    actions: arr(v.actions, 30).filter((x) => typeof x === 'string'),
    observed: arr(v.observed, 100).filter((x) => typeof x === 'string'),
    pending: [],
    sleep: {
      hours: number(sl.hours, 8, 12),
      quality: text(sl.quality, 'A fresh start', 60),
      bedtime: number(sl.bedtime, 1320, 1440),
    },
    weather: text(v.weather, 'Soft sunshine', 40),
    serial: Math.floor(number(v.serial, 1, 1e7)),
  };
  for (const id of [
    'care',
    'reflect',
    'explore',
    'family',
    'pet',
    'project',
    'support',
    'cook',
    'read',
    'exercise',
  ]) {
    const h = rec(rec(v.habits)[id]);
    data.habits[id] = {
      total: Math.floor(number(h.total, 0, 1e6)),
      streak: Math.floor(number(h.streak, 0, 10000)),
      lastDay: Math.floor(number(h.lastDay, 0, day)),
    };
  }
  for (const id of PEOPLE) {
    const p = rec(rec(v.people)[id]);
    data.people[id] = {
      chapter: Math.floor(number(p.chapter, 0, 3)),
      progress: number(p.progress, 0, 4),
      support: Math.floor(number(p.support, 0, 10000)),
      lastContact: Math.floor(number(p.lastContact, 0, day)),
      lastObservedRelation: number(p.lastObservedRelation, 20),
    };
  }
  data.projects = arr(v.projects, 4)
    .map(rec)
    .filter((p) => Object.hasOwn(PROJECTS, p.id))
    .map((p) => ({
      id: p.id,
      stage: Math.floor(number(p.stage, 0, 4)),
      sessions: Math.floor(number(p.sessions, 0, 2)),
      total: Math.floor(number(p.total, 0, 1e6)),
      direction: choose(p.direction, PROJECTS[p.id as Pursuit].directions as string[], ''),
      completed: Math.floor(number(p.completed, 0, 10000)),
      sharedWith: choose(p.sharedWith, [...PEOPLE, 'neighbours'], ''),
    }))
    .filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i);
  data.memories = arr(v.memories, 100)
    .map(rec)
    .filter((m) => typeof m.id === 'string')
    .map((m) => ({
      id: text(m.id, '', 100),
      day: Math.floor(number(m.day, day, day)),
      title: text(m.title, 'A moment', 100),
      body: text(m.body),
      kind: choose(m.kind, ['moment', 'person', 'reflection', 'milestone'], 'moment'),
    }));
  data.messages = arr(v.messages, 32)
    .map(rec)
    .filter((m) => typeof m.id === 'string')
    .map((m) => ({
      id: text(m.id, '', 100),
      day: Math.floor(number(m.day, day, day)),
      from: text(m.from, 'A friend', 50),
      title: text(m.title, 'A message', 100),
      body: text(m.body),
      kind: choose(m.kind, ['family', 'person', 'invitation'], 'family'),
      ...(PEOPLE.includes(m.person) ? { person: m.person } : {}),
      answered: text(m.answered, '', 60),
      due: Math.floor(number(m.due, day + 2, 10000)),
      resolved: m.resolved === true,
    }));
  data.pending = arr(v.pending, 12)
    .map(rec)
    .map((p) => ({
      due: Math.floor(number(p.due, day + 1, 10000)),
      title: text(p.title, 'A small promise', 100),
      body: text(p.body),
      ...(PEOPLE.includes(p.person) ? { person: p.person } : {}),
      kept: p.kept === true,
    }));
  return data;
}
export const LIFE_ACTIONS = {
  care: {
    title: 'Make home feel good',
    detail: 'Tidy, water the plants and prepare a breakfast. A small domestic ritual.',
    minutes: 25,
    cost: 0,
  },
  reflect: {
    title: 'Write a page for yourself',
    detail: 'Leave the workday on paper. Notice what mattered.',
    minutes: 20,
    cost: 0,
  },
  explore: {
    title: 'Take a walk with no destination',
    detail: 'Collect a small observation. The city changes with the weather.',
    minutes: 35,
    cost: 0,
  },
  family: {
    title: 'Call someone from home',
    detail: 'A conversation that does not start with “how is work?”.',
    minutes: 25,
    cost: 0,
  },
  pet: {
    title: 'Spend time with your cat',
    detail: 'Play, feed and sit together. Your cat does not care about your title.',
    minutes: 20,
    cost: 0,
  },
} as const;
export type PersonalAction =
  | { type: 'value'; id: Value }
  | { type: 'ritual'; id: keyof typeof LIFE_ACTIONS }
  | { type: 'start'; id: Pursuit }
  | { type: 'direction'; id: Pursuit; choice: string }
  | { type: 'practice'; id: Pursuit }
  | { type: 'share'; id: Pursuit; person: Person | 'neighbours' }
  | { type: 'support'; person: Person }
  | { type: 'message'; id: string; choice: 'now' | 'tomorrow' | 'boundary' }
  | { type: 'adopt' };
export class PersonalLife {
  private syncing = false;
  private sim: Simulation;
  constructor(sim: Simulation) {
    this.sim = sim;
    sim.state.personalLife = sanitizePersonalLife(
      sim.state.personalLife,
      sim.state.day,
      sim.state.minute,
      sim.state.phase,
    );
    this.sync();
  }
  get data() {
    return this.sim.state.personalLife!;
  }
  private get s() {
    return this.sim.state;
  }
  private note(
    title: string,
    body: string,
    kind: LifeMemory['kind'] = 'moment',
    id?: string,
    day = this.s.day,
  ) {
    const d = this.data,
      key = id || `personal-${d.serial++}`;
    if (d.memories.some((m) => m.id === key)) return;
    d.memories.push({ id: key, day, title, body, kind });
    d.memories = d.memories.slice(-100);
  }
  private habit(id: string) {
    const h = this.data.habits[id];
    if (!h || h.lastDay === this.s.day) return;
    h.total++;
    h.streak = h.lastDay === this.s.day - 1 ? h.streak + 1 : 1;
    h.lastDay = this.s.day;
    if (h.streak === 3 || h.streak === 7)
      this.note(
        'A rhythm of your own',
        `${h.streak} days making time for ${id}. Familiarity now gives a little extra comfort.`,
        'milestone',
      );
  }
  private need(key: keyof PersonalData['needs'], amount: number) {
    this.data.needs[key] = clamp(this.data.needs[key] + amount);
  }
  private relation(id: Person, amount: number) {
    this.s.relations[id] = clamp(this.s.relations[id] + amount);
    const c = this.s.officeLife?.colleagues[id];
    if (c) {
      c.trust = clamp(c.trust + amount);
      c.observedRelation = this.s.relations[id];
    }
    this.data.people[id].lastObservedRelation = this.s.relations[id];
  }
  sync() {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const s = this.s,
        d = this.data;
      if (d.day < s.day) {
        const old = d.day;
        for (const person of CAST) {
          const encounter = d.moments.latest[person],
            item = d.moments.shelf[person],
            sender = STORIES[person].name;
          if (encounter?.day === s.day - 1)
            this.note(
              'A note from ' + sender,
              afterword(encounter),
              'person',
              'morning-visit-' + person + '-' + s.day,
            );
          if (item?.used === s.day - 1)
            this.note(
              sender + ' wrote back',
              STORIES[person].fromHome,
              'person',
              'morning-object-' + person + '-' + s.day,
            );
        }
        for (const id of PEOPLE) {
          const p = d.people[id];
          p.progress++;
          if (p.progress >= 3 && p.chapter < 3) {
            const chapter = NPC_LIVES[id].chapters[p.chapter];
            this.note(
              `${NPC_LIVES[id].name} · ${chapter.title}`,
              chapter.advance,
              'person',
              `life-${id}-${p.chapter}`,
            );
            p.chapter++;
            p.progress = 0;
            this.need('novelty', 2);
          }
        }
        const bedtime = d.phase === 'home' ? d.lastMinute : d.sleep.bedtime;
        const hours = clamp((1920 - bedtime) / 60, 6, 10);
        d.sleep = {
          hours,
          quality: hours >= 8 ? 'Room to recover' : 'A shorter night, a gentler morning',
          bedtime,
        };
        const bonus = hours >= 8 ? 5 : 0;
        s.energy = clamp(s.energy + bonus);
        this.need('comfort', bonus);
        d.home.tidy = clamp(d.home.tidy - 3);
        d.home.plant = clamp(d.home.plant - 2);
        this.need('novelty', -3);
        this.need('purpose', -2);
        this.need('belonging', -2);
        for (const p of d.pending.filter((p) => p.due <= s.day)) {
          this.note(
            p.title,
            p.kept
              ? p.body
              : 'You left space instead of forcing a promise. There is still time to reconnect.',
            'person',
          );
          if (p.person && p.kept) {
            this.relation(p.person, 3);
            this.need('belonging', 5);
          }
        }
        d.pending = d.pending.filter((p) => p.due > s.day);
        const best = Object.entries(d.needs).sort((a, b) => b[1] - a[1])[0][0],
          activities = d.actions.length
            ? `${d.actions.length} moments chosen for yourself.`
            : 'An ordinary day still counts.';
        this.note(
          `Day ${old} · what stayed`,
          `${activities} ${best === 'belonging' ? 'Connection was the strongest thread.' : best === 'purpose' ? 'Something of your own is taking shape.' : best === 'comfort' ? 'There was room to feel at home.' : 'You left the day with something new to notice.'} ${d.home.pet ? 'Your cat waited at the window.' : ''}`,
          'reflection',
          `reflection-${old}`,
          old,
        );
        if (s.day % 2 === 0) {
          const pair = (
            [
              ['maya', 'theo'],
              ['jules', 'leon'],
              ['maya', 'jules'],
              ['theo', 'leon'],
            ] as const
          )[Math.floor(s.day / 2 - 1) % 4];
          const [a, b] = pair;
          const activities = [
            'look through the little exhibition together',
            'bring the repaired radio to a music evening',
            'exchange a sketch for a cutting from the window garden',
            'share a pottery-class story over dinner',
          ];
          this.note(
            'Two lives cross',
            `${NPC_LIVES[a].name} and ${NPC_LIVES[b].name} ${activities[Math.floor(s.day / 2 - 1) % 4]}. Their friendship has a life outside your conversations.`,
            'person',
            `network-${s.day}`,
          );
          const bonds = s.officeLife?.bonds,
            key = `${a}-${b}`;
          if (bonds && typeof bonds[key] === 'number') bonds[key] = clamp(bonds[key] + 2);
        }
        d.day = s.day;
        d.actions = [];
        d.observed = [];
        d.weather = [
          'Soft sunshine',
          'Rain against the windows',
          'A bright, windy day',
          'Clouds and quiet light',
        ][(s.day + Math.floor(s.seed / 11)) % 4];
        this.sendDailyMessage();
      }
      if (!d.messages.length) this.sendDailyMessage();
      const dt = d.phase === s.phase ? Math.max(0, s.minute - d.lastMinute) : 0;
      if (s.phase === 'office' && dt > 0) {
        this.need('novelty', -dt / 180);
        this.need('comfort', -dt / 220);
      }
      for (const id of PEOPLE) {
        const p = d.people[id],
          relation = s.relations[id] || 20,
          delta = relation - p.lastObservedRelation;
        if (delta > 0) {
          this.need('belonging', Math.min(5, delta * 0.3));
          p.lastContact = s.day;
        }
        p.lastObservedRelation = relation;
      }
      for (const activity of s.dailyStats.homeActivities) {
        const key = `home-${activity}`;
        if (!d.observed.includes(key)) {
          d.observed.push(key);
          this.habit(activity);
          this.need(
            activity === 'cook' ? 'comfort' : activity === 'read' ? 'purpose' : 'novelty',
            7,
          );
          if (activity === 'cook') d.home.pantry = Math.max(0, d.home.pantry - 1);
        }
      }
      for (const visit of s.afterHours?.activitiesToday || []) {
        const key = `visit-${visit}`;
        if (!d.observed.includes(key)) {
          d.observed.push(key);
          this.need('novelty', 5);
          this.need('purpose', 3);
        }
      }
      for (const a of s.afterHours?.appointments || []) {
        const key = `appointment-${a.id}`;
        if (a.day === s.day && a.status === 'kept' && !d.observed.includes(key)) {
          d.observed.push(key);
          this.need('belonging', 12);
          this.note(
            'A plan became a memory',
            `You showed up for ${NPC_LIVES[a.npcId].name}. The evening becomes part of the life you share.`,
            'person',
          );
        }
      }
      if (d.phase === 'home' && s.phase === 'ending') {
        const bedtime = d.lastMinute;
        d.sleep = {
          hours: clamp((1920 - bedtime) / 60, 6, 10),
          quality: 'Your last evening of the first week',
          bedtime,
        };
      }
      d.lastMinute = s.minute;
      d.phase = s.phase;
    } finally {
      this.syncing = false;
    }
  }
  get invitation() {
    return invitation(this.data.moments, this.s.day, this.s.minute, this.s.phase);
  }
  passInvitation(person: Person) {
    if (this.invitation?.person !== person) return false;
    this.data.moments.offeredDay = this.s.day;
    return true;
  }
  shareMoment(person: Person, answer: Answer): ActionResult {
    const visit = this.invitation;
    if (!visit || visit.person !== person || !['listen', 'share'].includes(answer))
      return { ok: false, title: 'Another time', message: 'This moment is no longer waiting.' };
    const s = this.s,
      d = this.data,
      m = d.moments,
      entry: Encounter = { person, answer, beat: visit.beat, day: s.day },
      response = visit.script[answer];
    m.offeredDay = s.day;
    m.latest[person] = entry;
    m.visits[person] = Math.min(10000, m.visits[person] + 1);
    if (!m.shelf[person]) m.shelf[person] = { ...entry, used: 0 };
    this.relation(person, 3);
    this.need('belonging', 5);
    d.people[person].lastContact = s.day;
    this.note(
      visit.story.name + ' · ' + visit.script.title,
      response.label + ' ' + response.reply,
      'person',
      'shared-' + person + '-' + s.day,
    );
    this.sim.tick(8);
    return { ok: true, title: visit.script.title, message: response.reply };
  }
  useKeepsake(person: Person): ActionResult {
    const item = this.data.moments.shelf[person],
      story = STORIES[person];
    if (
      !item ||
      !story ||
      this.s.phase !== 'home' ||
      this.s.afterHours?.area === 'neighborhood' ||
      item.used
    )
      return {
        ok: false,
        title: 'An object with a story',
        message: 'You can always come back and remember.',
      };
    const reason = this.spend(10);
    if (reason) return { ok: false, title: 'Tomorrow is fine', message: reason };
    item.used = this.s.day;
    this.need('comfort', 5);
    this.note(story.item, story.evening, 'moment', 'home-keepsake-' + person);
    return { ok: true, title: story.item, message: story.evening };
  }
  private sendDailyMessage() {
    const s = this.s,
      d = this.data;
    if (d.messages.some((m) => m.day === s.day)) return;
    const index = (s.day - 1) % 6;
    if (index === 0 || index === 4) {
      const from = index === 0 ? 'Someone from home' : 'An old friend';
      d.messages.push({
        id: `personal-msg-${s.day}`,
        day: s.day,
        from,
        title: index === 0 ? 'How are you, really?' : 'Remember this?',
        body:
          index === 0
            ? '“I know you have a lot going on. No impressive news required. Tell me one small thing from your day.”'
            : '“Found a photo of us from years ago. Want to catch up? I miss hearing what you are thinking about.”',
        kind: 'family',
        answered: '',
        due: s.day + 2,
        resolved: false,
      });
    } else {
      const id = PEOPLE[(s.day - 1) % 4],
        p = d.people[id],
        chapter = NPC_LIVES[id].chapters[Math.min(p.chapter, 2)];
      d.messages.push({
        id: `personal-msg-${s.day}`,
        day: s.day,
        from: NPC_LIVES[id].name,
        title: p.chapter === 3 ? 'A life still unfolding' : chapter.title,
        body:
          p.chapter === 3
            ? `“The week has been full. I’m still making time for ${id === 'maya' ? 'drawing' : id === 'theo' ? 'pottery' : id === 'jules' ? 'the repair table' : 'music'}. Want to hear about it?”`
            : chapter.setup,
        kind: 'person',
        person: id,
        answered: '',
        due: s.day + 2,
        resolved: false,
      });
    }
    d.messages = d.messages.slice(-32);
  }
  get mood() {
    const s = this.s,
      d = this.data;
    if (s.energy < 30)
      return {
        name: 'A little tired',
        thought: 'I could let one thing wait and find somewhere quiet.',
      };
    if (s.stress > 70)
      return {
        name: 'Carrying the day',
        thought: 'There is more to my life than what is unfinished.',
      };
    const low = Object.entries(d.needs).sort((a, b) => a[1] - b[1])[0];
    if (low[1] < 45)
      return {
        name: {
          novelty: 'Restless',
          belonging: 'Missing company',
          purpose: 'Looking for a thread',
          comfort: 'Wanting a soft landing',
        }[low[0]]!,
        thought: {
          novelty: 'I want to see something I have not seen before.',
          belonging: 'I wonder who I could talk to without having a reason.',
          purpose: 'That small project is still mine, even if I only give it half an hour.',
          comfort: 'Maybe home can feel like a place to arrive, instead of collapse.',
        }[low[0]]!,
      };
    return {
      name:
        d.needs[
          (
            {
              curiosity: 'novelty',
              connection: 'belonging',
              freedom: 'purpose',
              care: 'comfort',
            } as const
          )[d.value]
        ] > 75
          ? 'In my element'
          : 'Finding a rhythm',
      thought:
        s.phase === 'home'
          ? d.home.pet
            ? 'The cat has claimed the good part of the sofa. Fair enough.'
            : 'The rest of this evening belongs to me.'
          : d.projects.some((p) => p.stage < 4)
            ? 'I have something of my own to return to tonight.'
            : 'I want today to contain something I will remember.',
    };
  }
  get sleepPreview() {
    const hours = clamp((1920 - this.s.minute) / 60, 6, 10);
    return `${hours.toFixed(1)} hours before 08:00 · ${hours >= 8 ? 'a full night gives +5 morning energy' : 'a shorter night; no extra penalty'}`;
  }
  reason(minutes: number, cost = 0) {
    return this.s.phase !== 'home'
      ? 'Available after your shift.'
      : this.s.minute + minutes > 1440
        ? 'Leave this for tomorrow; the evening is almost over.'
        : this.s.money < cost
          ? `Needs $${cost}.`
          : '';
  }
  private spend(minutes: number, cost = 0) {
    const reason = this.reason(minutes, cost);
    if (reason) return reason;
    this.s.money -= cost;
    this.s.dailyStats.homeSpent += cost;
    this.sim.advanceEvening(minutes);
    return '';
  }
  act(action: PersonalAction): ActionResult {
    this.sync();
    const d = this.data,
      s = this.s;
    const fail = (message: string): ActionResult => ({
      ok: false,
      title: 'A little room first',
      message,
    });
    const done = (title: string, message: string): ActionResult => {
      this.sync();
      return { ok: true, title, message };
    };
    if (!['office', 'home'].includes(s.phase))
      return fail('Resume your day before making a choice.');
    if (action.type === 'value') {
      if (!Object.hasOwn(VALUES, action.id)) return fail('Choose a personal direction.');
      d.value = action.id;
      return done('A direction, not a score', VALUES[action.id].detail);
    }
    if (action.type === 'start') {
      if (!Object.hasOwn(PROJECTS, action.id) || d.projects.some((p) => p.id === action.id))
        return fail('This project is already part of your life.');
      d.projects.push({
        id: action.id,
        stage: 0,
        sessions: 0,
        total: 0,
        direction: '',
        completed: 0,
        sharedWith: '',
      });
      this.note(
        'A beginning of your own',
        `You started ${PROJECTS[action.id].name.toLowerCase()}. It has no deadline.`,
      );
      this.need('purpose', 5);
      return done(
        'A small beginning',
        'You can return to this project on any evening. Progress stays when you try something else.',
      );
    }
    if (action.type === 'direction') {
      const p = d.projects.find((p) => p.id === action.id);
      if (!p || !PROJECTS[action.id].directions.includes(action.choice) || p.stage === 4)
        return fail('Choose a direction for an unfinished project.');
      p.direction = action.choice;
      return done('Your own version', `The project now follows “${action.choice}”.`);
    }
    if (action.type === 'practice') {
      const p = d.projects.find((p) => p.id === action.id);
      if (!p || p.stage >= 4) return fail('Start an unfinished project first.');
      if (!p.direction) return fail('Choose what this project means to you first.');
      if (d.actions.includes(`project-${p.id}`))
        return fail(
          'You already gave this project time tonight. Its progress will be here tomorrow.',
        );
      const reason = this.spend(40);
      if (reason) return fail(reason);
      const stage = PROJECTS[p.id].stages[p.stage];
      p.sessions++;
      p.total++;
      d.actions.push(`project-${p.id}`);
      this.habit('project');
      this.need('purpose', d.value === 'freedom' ? 16 : 12);
      this.need('novelty', d.value === 'curiosity' ? 12 : 8);
      s.stress = clamp(s.stress - 7);
      const progressed = p.sessions >= 2;
      if (progressed) {
        p.stage++;
        p.sessions = 0;
        if (p.stage === 4) {
          p.completed = s.day;
          this.note(
            `${PROJECTS[p.id].name} · made by you`,
            PROJECTS[p.id].outcomes[p.direction === PROJECTS[p.id].directions[1] ? 1 : 0],
            'milestone',
          );
          if (s.afterHours && !s.afterHours.mementos.includes(`personal-${p.id}`))
            s.afterHours.mementos.push(`personal-${p.id}`);
          if (p.id === 'garden') d.home.plant = 100;
        } else
          this.note(
            'A project takes shape',
            `${stage} is complete. Next: ${PROJECTS[p.id].stages[p.stage].toLowerCase()}.`,
          );
      }
      return done(
        progressed ? 'Something moved forward' : 'Forty minutes of your own',
        `${stage}. ${progressed ? (p.stage === 4 ? 'Your finished project is ready to share.' : 'You have reached the next chapter.') : 'One more session completes this chapter.'} Purpose +${d.value === 'freedom' ? 16 : 12}; calm +7.`,
      );
    }
    if (action.type === 'share') {
      const p = d.projects.find((p) => p.id === action.id);
      if (!p || p.stage !== 4 || p.sharedWith || ![...PEOPLE, 'neighbours'].includes(action.person))
        return fail('Finish a project before sharing it once.');
      const reason = this.spend(30);
      if (reason) return fail(reason);
      p.sharedWith = action.person;
      this.need('belonging', 16);
      if (action.person !== 'neighbours') this.relation(action.person, 8);
      const name =
        action.person === 'neighbours' ? 'your neighbours' : NPC_LIVES[action.person].name;
      this.note(
        'Something of yours, in someone else’s life',
        `You shared ${PROJECTS[p.id].name.toLowerCase()} with ${name}. ${PROJECTS[p.id].outcomes[p.direction === PROJECTS[p.id].directions[1] ? 1 : 0]}`,
        'milestone',
      );
      d.pending.push({
        due: s.day + 1,
        title: 'The next morning',
        body: `${name} sends a note about your ${PROJECTS[p.id].name.toLowerCase()}. They noticed the part you thought nobody would.`,
        kept: true,
        ...(action.person !== 'neighbours' ? { person: action.person } : {}),
      });
      return done(
        'It reached someone',
        `Belonging +16${action.person !== 'neighbours' ? '; closeness +8' : ''}. A response arrives tomorrow.`,
      );
    }
    if (action.type === 'adopt') {
      if (d.home.pet) return fail('Your cat already lives here.');
      const reason = this.spend(30, 20);
      if (reason) return fail(reason);
      d.home.pet = true;
      this.need('belonging', 12);
      this.note(
        'A new roommate',
        'Miso, a rescue cat, comes home. The shelter covered the supplies. Care is a chance to connect, not another bill.',
        'milestone',
      );
      return done(
        'Miso is home',
        'Your cat appears in the apartment. No daily bill or punishment for missing a care session.',
      );
    }
    if (action.type === 'support') {
      if (!PEOPLE.includes(action.person)) return fail('Choose someone you know.');
      const p = d.people[action.person];
      if (p.chapter >= 3)
        return fail('You have shared their three turning points. You can keep meeting after work.');
      if (d.actions.includes(`support-${action.person}`))
        return fail('You already made space for this conversation tonight.');
      const reason = this.spend(30);
      if (reason) return fail(reason);
      const chapter = NPC_LIVES[action.person].chapters[p.chapter];
      p.support++;
      p.progress = 2;
      p.lastContact = s.day;
      this.relation(action.person, 5);
      this.need('belonging', 10);
      d.actions.push(`support-${action.person}`);
      this.habit('support');
      this.note(`${NPC_LIVES[action.person].name} · you were there`, chapter.support, 'person');
      d.pending.push({
        due: s.day + 1,
        title: `${NPC_LIVES[action.person].name}, tomorrow`,
        body: chapter.followup,
        person: action.person,
        kept: true,
      });
      return done(
        'A life beside yours',
        `${chapter.support} Closeness +5; a follow-up arrives tomorrow.`,
      );
    }
    if (action.type === 'message') {
      const m = d.messages.find((m) => m.id === action.id);
      if (!m || m.answered || !['now', 'tomorrow', 'boundary'].includes(action.choice))
        return fail('This message is already answered.');
      if (action.choice === 'now') {
        const reason = this.spend(20);
        if (reason) return fail(reason);
        this.need('belonging', 10);
        if (m.person) this.relation(m.person, 3);
        this.habit('family');
      }
      m.answered = action.choice;
      m.resolved = true;
      if (action.choice === 'tomorrow')
        d.pending.push({
          due: s.day + 1,
          title: `A reply from ${m.from}`,
          body: m.person
            ? NPC_LIVES[m.person].chapters[Math.min(d.people[m.person].chapter, 2)].followup
            : '“Thanks for making a little room. Here is what happened on my side of the day…”',
          ...(m.person ? { person: m.person } : {}),
          kept: true,
        });
      this.note(
        `A message to ${m.from}`,
        action.choice === 'now'
          ? 'You put the phone on speaker and talked about one small thing.'
          : action.choice === 'tomorrow'
            ? 'You sent a voice note. The conversation will continue tomorrow.'
            : 'You replied honestly: tonight needs to stay quiet. They understand.',
        'person',
      );
      return done(
        'The conversation has room',
        action.choice === 'boundary'
          ? 'A kind boundary costs no trust.'
          : action.choice === 'tomorrow'
            ? 'Your voice note is sent. A response arrives next morning.'
            : 'Twenty minutes, belonging +10.',
      );
    }
    if (action.type === 'ritual') {
      const a = LIFE_ACTIONS[action.id];
      if (!a) return fail('Choose a small ritual.');
      if (d.actions.includes(action.id)) return fail('You already enjoyed this tonight.');
      if (action.id === 'pet' && !d.home.pet)
        return fail('Meet Miso through the home notebook first.');
      const reason = this.spend(a.minutes, a.cost);
      if (reason) return fail(reason);
      d.actions.push(action.id);
      this.habit(action.id);
      let body = '';
      if (action.id === 'care') {
        d.home.tidy = 100;
        d.home.plant = 100;
        d.home.pantry = Math.min(8, d.home.pantry + 1);
        this.need('comfort', 14);
        s.stress = clamp(s.stress - 8);
        body =
          'The sink is clear, the plants are watered and breakfast is ready. Comfort +14; calm +8.';
      }
      if (action.id === 'reflect') {
        this.need('purpose', 10);
        this.need('comfort', 5);
        s.stress = clamp(s.stress - 10);
        body = `You write: “${this.mood.thought}” Purpose +10; calm +10.`;
      }
      if (action.id === 'explore') {
        this.need('novelty', 16);
        s.stress = clamp(s.stress - 8);
        body = d.weather.includes('Rain')
          ? 'You find a dry doorway and watch reflections in the pavement. The café owner waves.'
          : 'You take a street you normally skip. Someone is playing music through an open window.';
        body += ' Novelty +16; calm +8.';
      }
      if (action.id === 'family') {
        this.need('belonging', 15);
        s.social = clamp(s.social + 8);
        body =
          'Someone tells you a small story. You tell one back. You do not have to be impressive to be missed. Belonging +15; social +8.';
      }
      if (action.id === 'pet') {
        d.home.petBond = clamp(d.home.petBond + 12);
        this.need('comfort', 10);
        this.need('belonging', 8);
        s.stress = clamp(s.stress - 8);
        body =
          d.home.petBond >= 60
            ? 'Miso falls asleep beside you. The apartment sounds a little less empty.'
            : 'Miso chases the string, then pretends the string was never interesting.';
        body += ' Comfort +10; belonging +8.';
      }
      if (d.habits[action.id].streak >= 3) this.need('comfort', 3);
      if (d.value === 'care' && ['care', 'pet', 'reflect'].includes(action.id))
        this.need('purpose', 4);
      if (d.value === 'connection' && action.id === 'family') this.need('purpose', 4);
      if (d.value === 'curiosity' && action.id === 'explore') this.need('purpose', 4);
      this.note(a.title, body, action.id === 'reflect' ? 'reflection' : 'moment');
      return done(a.title, body);
    }
    return fail('Choose an activity.');
  }
}
