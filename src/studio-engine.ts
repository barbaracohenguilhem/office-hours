import {
  actStaffRequest,
  openCareerRequests,
  recordCareerRest,
  recordCareerTraining,
  recordCareerWork,
  restoreCareers,
  settleCareerRequests,
  syncCareers,
} from './studio-careers.ts';
import type {
  StudioAction,
  StudioBidPreview,
  StudioBond,
  StudioBrief,
  StudioCareer,
  StudioCatalogItem,
  StudioClient,
  StudioData,
  StudioEngineAPI,
  StudioFurniture,
  StudioFurnitureKind,
  StudioIncident,
  StudioLife,
  StudioPhase,
  StudioPolicy,
  StudioProduction,
  StudioProject,
  StudioResult,
  StudioSession,
  StudioSkill,
  StudioSnapshot,
  StudioStage,
  StudioWorker,
} from './studio-contract.ts';
import {
  actStudioStory,
  recordStudioStoryDelivery,
  restoreStudioStories,
  studioStoryActivity,
  studioStoryBusy,
  studioStoryCandidateReason,
  studioStoryDecisionToday,
  tickStudioStories,
} from './studio-stories.ts';

const DAY = 480;
const CLIENT_NAMES = [
  'Common Ground Café',
  'Clover Books',
  'Juniper Health',
  'Northline Bikes',
  'Saffron Market',
  'Civic Lab',
  'Moss & Co.',
  'Lumen Studio',
  'Good Hours',
];
const WORKER_IDS = ['founder', 'maya', 'theo', 'jules', 'leon', 'imani', 'noah', 'sora', 'eli'];
function newLife(): StudioLife {
  return {
    version: 1,
    clients: CLIENT_NAMES.map((name, i) => ({
      name,
      trust: 50,
      delivered: 0,
      lost: 0,
      lastDeliveryDay: 0,
      lastContactDay: 0,
      invitationDay: 0,
      preference: (
        [
          'partnership',
          'quality',
          'partnership',
          'value',
          'value',
          'partnership',
          'quality',
          'quality',
          'value',
        ] as const
      )[i],
    })),
    rivals: [
      {
        id: 'form',
        name: 'Form Bureau',
        specialty: 'design',
        momentum: 0,
        won: 0,
        lost: 0,
        lastMove: 'Building a reputation for careful design.',
      },
      {
        id: 'signal',
        name: 'Signal House',
        specialty: 'analysis',
        momentum: 0,
        won: 0,
        lost: 0,
        lastMove: 'Looking for a research-led commission.',
      },
      {
        id: 'assembly',
        name: 'Assembly Co.',
        specialty: 'engineering',
        momentum: 0,
        won: 0,
        lost: 0,
        lastMove: 'Investing in its engineering practice.',
      },
    ],
    bonds: WORKER_IDS.flatMap((a, i) =>
      WORKER_IDS.slice(i + 1).map((b) => ({
        a,
        b,
        trust: a === 'maya' && b === 'theo' ? 38 : 50,
        sharedMinutes: 0,
        lastSocialDay: 0,
      })),
    ),
    sessions: [],
    trainingDays: {},
    lastRivalDay: 1,
    alumni: [],
  };
}
const SKILLS: StudioSkill[] = ['design', 'analysis', 'engineering', 'people'];
const GOAL = { revenue: 8000, reputation: 65, delivered: 8 };
const GRID = [
  [6, 5],
  [8, 6],
  [10, 8],
] as const;
export const STUDIO_CATALOG: StudioCatalogItem[] = [
  {
    kind: 'desk',
    name: 'Workstation',
    price: 240,
    width: 2,
    height: 1,
    description: 'A seat for one person. Every hire needs a workstation.',
  },
  {
    kind: 'meeting',
    name: 'Meeting table',
    price: 390,
    width: 2,
    height: 2,
    description: '+5 quality on analysis and people projects. Opens workshop contracts.',
  },
  {
    kind: 'server',
    name: 'Build server',
    price: 460,
    width: 1,
    height: 1,
    description:
      '+6 quality and 15% speed on engineering work. Opens software contracts; costs $8/day.',
  },
  {
    kind: 'lounge',
    name: 'Recovery sofa',
    price: 290,
    width: 2,
    height: 1,
    description: 'Breaks recover 40% faster; everyone recovers 8 extra fatigue overnight.',
  },
  {
    kind: 'coffee',
    name: 'Coffee station',
    price: 130,
    width: 1,
    height: 1,
    description:
      'A shared ritual: reduces fatigue gained at work by 15% and adds 2 morale each night.',
  },
  {
    kind: 'plant',
    name: 'Living plant',
    price: 65,
    width: 1,
    height: 1,
    description: 'Each plant adds 1 quality and 1 overnight morale, up to three plants.',
  },
];
const CATALOG = Object.fromEntries(STUDIO_CATALOG.map((x) => [x.kind, x])) as Record<
  StudioFurnitureKind,
  StudioCatalogItem
>;
const CANDIDATES: StudioWorker[] = [
  worker(
    'maya',
    'Maya',
    'Brand designer',
    '#d98d79',
    'Perfectionist',
    { design: 9, analysis: 4, engineering: 2, people: 5 },
    105,
    160,
  ),
  worker(
    'theo',
    'Theo',
    'Data strategist',
    '#7797c2',
    'Ambitious',
    { design: 3, analysis: 9, engineering: 5, people: 4 },
    110,
    180,
  ),
  worker(
    'jules',
    'Jules',
    'Systems builder',
    '#84a892',
    'Resilient',
    { design: 3, analysis: 5, engineering: 9, people: 3 },
    115,
    190,
  ),
  worker(
    'leon',
    'Leon',
    'Client partner',
    '#c3a56c',
    'Connector',
    { design: 4, analysis: 5, engineering: 2, people: 9 },
    100,
    145,
  ),
  worker(
    'imani',
    'Imani',
    'Creative generalist',
    '#b294c4',
    'Adaptable',
    { design: 7, analysis: 6, engineering: 4, people: 6 },
    90,
    120,
  ),
  worker(
    'noah',
    'Noah',
    'Junior maker',
    '#799f9e',
    'Quick learner',
    { design: 5, analysis: 4, engineering: 7, people: 4 },
    75,
    100,
  ),
  worker(
    'sora',
    'Sora',
    'Research lead',
    '#b99480',
    'Steady',
    { design: 5, analysis: 8, engineering: 4, people: 7 },
    120,
    180,
  ),
  worker(
    'eli',
    'Eli',
    'Producer',
    '#8290bc',
    'Encouraging',
    { design: 6, analysis: 5, engineering: 3, people: 7 },
    85,
    125,
  ),
];
function worker(
  id: string,
  name: string,
  role: string,
  color: string,
  trait: string,
  skills: Record<StudioSkill, number>,
  salary: number,
  hireFee: number,
): StudioWorker {
  return {
    id,
    name,
    role,
    color,
    trait,
    skills,
    salary,
    hireFee,
    morale: 78,
    fatigue: 8,
    projectId: null,
    deskId: null,
    onBreak: false,
    founder: false,
    warningDays: 0,
  };
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const finite = (x: unknown, d: number, min = -1e7, max = 1e7): number =>
  typeof x === 'number' && Number.isFinite(x) ? clamp(x, min, max) : d;
const integer = (x: unknown, d: number, min = 0, max = 1e6) => Math.floor(finite(x, d, min, max));
const str = (x: unknown, d: string, max = 160): string =>
  typeof x === 'string' ? x.slice(0, max) : d;
const oneOf = <T extends string>(v: unknown, choices: readonly T[], fallback: T): T =>
  choices.includes(v as T) ? (v as T) : fallback;
const obj = (x: unknown): Record<string, any> =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, any>) : {};
const now = (s: StudioData) => (s.day - 1) * DAY + s.minute;
const live = (p: StudioProject) => p.status === 'active' || p.status === 'review';
function random(seed: number, index: number) {
  let a = (seed + Math.imul(index + 1, 0x9e3779b9)) | 0;
  a = Math.imul(a ^ (a >>> 16), 0x21f0aaad);
  a = Math.imul(a ^ (a >>> 15), 0x735a2d97);
  return ((a ^ (a >>> 15)) >>> 0) / 4294967296;
}
const money = (v: number) => `$${Math.round(v).toLocaleString('en-US')}`;
function fresh(name = 'Second Floor Studio'): StudioData {
  const founder = worker(
    'founder',
    'Alex',
    'Founder',
    '#e1ab62',
    'Resourceful',
    { design: 6, analysis: 4, engineering: 3, people: 5 },
    0,
    0,
  );
  founder.founder = true;
  founder.fatigue = 0;
  founder.deskId = 'desk-founder';
  founder.projectId = 'starter-project';
  const brief: StudioBrief = {
    id: 'starter-brief',
    client: 'Common Ground Café',
    title: 'An identity for the neighbourhood',
    description:
      'Your first client needs a warm visual identity for a small independent café. A compact job to prove your studio can deliver.',
    skill: 'design',
    work: 45,
    fee: 650,
    quality: 66,
    deadlineDays: 3,
    closes: DAY,
    rival: 'In-house team',
    rivalScore: 0,
    requirements: [],
  };
  return {
    careers: [],
    life: newLife(),
    version: 1,
    name: name.trim().slice(0, 48) || 'Second Floor Studio',
    seed: 74019,
    day: 1,
    minute: 0,
    phase: 'playing',
    cash: 1400,
    reputation: 38,
    delivered: 0,
    missed: 0,
    revenue: 0,
    debt: 0,
    debtUsed: false,
    expansion: 0,
    policy: 'balanced',
    workers: [founder],
    furniture: [
      { id: 'desk-founder', kind: 'desk', col: 1, row: 1, rotation: 0 },
      { id: 'desk-spare', kind: 'desk', col: 3, row: 1, rotation: 0 },
      { id: 'coffee-start', kind: 'coffee', col: 5, row: 0, rotation: 0 },
    ],
    briefs: [],
    projects: [
      {
        id: 'starter-project',
        brief,
        scope: 'full',
        approach: 'balanced',
        workDone: 0,
        workTotal: 45,
        qualitySum: 0,
        qualityWeight: 0,
        deadline: DAY * 3,
        fee: 650,
        requiredQuality: 66,
        status: 'active',
        rework: 0,
        manualDay: 0,
      },
    ],
    incident: null,
    logs: [
      {
        id: 'welcome',
        day: 1,
        title: 'The keys are yours',
        text: 'Your first client is already signed. Your founder works automatically; hire a specialist, assign a project, and leave room to reach every workstation.',
        kind: 'info',
      },
    ],
    reviews: [],
    serial: 1,
    dayRevenue: 0,
    rivalWins: 0,
    wonCelebrated: false,
  };
}

/** Deterministic simulation. Minutes are elapsed office time; it never reads a wall clock. */
export class StudioEngine implements StudioEngineAPI {
  state: StudioData;
  constructor(saved?: unknown, name?: string) {
    if (typeof saved === 'string') {
      try {
        saved = JSON.parse(saved);
      } catch {
        saved = undefined;
      }
    }
    this.state = this.restore(saved, name);
    if (!Array.isArray(obj(saved).briefs) && this.state.phase === 'playing') this.refreshBriefs();
    this.assignDesks();
    syncCareers(this.state);
    this.state.stories = restoreStudioStories(obj(saved).stories, this.state);
  }
  private has(kind: StudioFurnitureKind) {
    return this.state.furniture.some((f) => f.kind === kind);
  }
  private count(kind: StudioFurnitureKind) {
    return this.state.furniture.filter((f) => f.kind === kind).length;
  }
  private addLog(title: string, text: string, kind: 'good' | 'bad' | 'info' = 'info', id?: string) {
    const logId = id ?? `log-${this.state.serial++}`;
    if (this.state.logs.some((x) => x.id === logId)) return;
    this.state.logs.unshift({ id: logId, day: this.state.day, title, text, kind });
    const protectedLogs = this.state.logs.filter(
      (l) =>
        l.id.startsWith('negotiated-') &&
        this.state.projects.some((p) => live(p) && l.id === `negotiated-${p.id}`),
    );
    this.state.logs = protectedLogs
      .concat(
        this.state.logs
          .filter((l) => !protectedLogs.includes(l))
          .slice(0, 120 - protectedLogs.length),
      )
      .sort((a, b) => b.day - a.day);
  }
  private careerLog = (title: string, text: string, kind: 'good' | 'bad' | 'info' = 'info') =>
    this.addLog(title, text, kind);
  private result(ok: boolean, title: string, message: string): StudioResult {
    return { ok, title, message };
  }
  private assignDesks() {
    const desks = this.state.furniture.filter((f) => f.kind === 'desk');
    const used = new Set<string>();
    for (const w of this.state.workers) {
      if (!w.deskId || used.has(w.deskId) || !desks.some((f) => f.id === w.deskId)) w.deskId = null;
      if (w.deskId) used.add(w.deskId);
    }
    for (const w of this.state.workers) {
      if (!w.deskId) {
        const desk = desks.find((d) => !used.has(d.id));
        if (desk) {
          w.deskId = desk.id;
          used.add(desk.id);
        }
      }
    }
  }
  getSnapshot(): StudioSnapshot {
    const s = this.state;
    const [cols, rows] = GRID[s.expansion];
    const dailyBurn = this.burn();
    const activeProjects = s.projects.filter(live);
    const quality = activeProjects.length
      ? Math.round(
          activeProjects.reduce((sum, p) => sum + this.projectQuality(p), 0) /
            activeProjects.length,
        )
      : 0;
    return {
      state: s,
      catalog: clone(STUDIO_CATALOG),
      candidates: clone(
        CANDIDATES.filter((c) => !s.workers.some((w) => w.id === c.id)).map(
          (c) => s.life.alumni.find((w) => w.id === c.id) ?? c,
        ),
      ),
      cols,
      rows,
      dailyBurn,
      runway: dailyBurn ? Math.max(0, Math.floor(s.cash / dailyBurn)) : 99,
      quality,
      capacity: this.count('desk'),
      activeProjects,
      nextUnlock:
        s.expansion === 2
          ? 'Your studio has reached its largest floor plan.'
          : `Deliver ${s.expansion === 0 ? 2 : 6} projects to expand for ${money(s.expansion === 0 ? 700 : 1400)}.`,
      goal: { ...GOAL },
    };
  }
  save(): string {
    return JSON.stringify(this.state);
  }
  private burn() {
    return (
      this.state.workers.reduce((sum, w) => sum + w.salary, 0) +
      this.rent() +
      (this.state.debt > 0 ? Math.min(80, this.state.debt) : 0)
    );
  }
  private rent() {
    return [85, 135, 210][this.state.expansion] + this.count('server') * 8;
  }
  private projectQuality(p: StudioProject) {
    return p.qualityWeight > 0 ? clamp(p.qualitySum / p.qualityWeight) : 0;
  }
  private refreshBriefs() {
    const s = this.state;
    this.advanceRivals();
    const clients = [
      'Clover Books',
      'Juniper Health',
      'Northline Bikes',
      'Saffron Market',
      'Civic Lab',
      'Moss & Co.',
      'Lumen Studio',
      'Good Hours',
    ];
    const titles: Record<StudioSkill, string[]> = {
      design: [
        'Launch a distinctive identity',
        'Shape a product launch',
        'Redesign the customer journey',
      ],
      analysis: [
        'Find the growth bottleneck',
        'Make the numbers tell a story',
        'Test a new market',
      ],
      engineering: [
        'Build a reliable booking tool',
        'Automate the order pipeline',
        'Prototype a useful product',
      ],
      people: ['Run a team workshop', 'Repair a client handover', 'Plan a community launch'],
    };
    s.briefs = Array.from({ length: 3 }, (_, i) => {
      const skill = SKILLS[(s.day + i - 1) % 4];
      const large = i === 2 && s.day >= 3;
      const rng = random(s.seed, s.day * 11 + i);
      const work = Math.round((large ? 185 : 90 + i * 30) + (s.day > 7 ? 15 : 0) + rng * 20);
      const requirements: StudioFurnitureKind[] = large
        ? [skill === 'engineering' ? 'server' : 'meeting']
        : [];
      return {
        id: `brief-${s.day}-${i}`,
        client: clients[(s.day * 3 + i) % clients.length],
        title: titles[skill][(s.day + i) % 3],
        description: `${large ? 'A substantial commission' : 'A focused commission'} for a ${skill} specialist. The client compares your bid with a real competing offer. Match expertise, scope and your available time.`,
        skill,
        work,
        fee: Math.round((work * 8.5 + (large ? 150 : 0)) / 10) * 10,
        quality: Math.min(88, 65 + i * 5 + Math.floor(s.day / 6) * 2),
        deadlineDays: large ? 4 : 3,
        closes: s.day * DAY,
        rival: ['Form Bureau', 'Signal House', 'Assembly Co.'][(s.day + i) % 3],
        rivalScore: Math.round(
          39 +
            i * 4 +
            Math.min(13, s.day * 0.7) +
            rng * 6 +
            this.rivalBonus(
              ['Form Bureau', 'Signal House', 'Assembly Co.'][(s.day + i) % 3],
              skill,
            ),
        ),
        requirements,
      };
    });
    const client = s.life.clients
      .filter(
        (c) =>
          c.delivered > 0 &&
          c.trust >= 56 &&
          (c.invitationDay === 0 || s.day - c.invitationDay >= 3),
      )
      .sort(
        (a, b) =>
          a.invitationDay - b.invitationDay || b.trust - a.trust || a.name.localeCompare(b.name),
      )[0];
    if (client) {
      const prior = [...s.projects]
        .reverse()
        .find((p) => p.brief.client === client.name && p.status === 'delivered');
      if (prior) {
        const slot = s.briefs[0],
          skill = prior.brief.skill;
        const rival = s.life.rivals.find((r) => r.specialty === skill) ?? s.life.rivals[0];
        s.briefs[0] = {
          ...slot,
          id: `return-${s.day}-${client.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
          client: client.name,
          title: `A new chapter for ${client.name}`,
          description: `Your last delivery earned another invitation. ${client.name} values ${client.preference}; they still compare your promise with a competing studio.`,
          skill,
          rival: rival.name,
          rivalScore: Math.round(
            41 + Math.min(13, s.day * 0.7) + this.rivalBonus(rival.name, skill),
          ),
          returning: true,
        };
        client.invitationDay = s.day;
        this.addLog(
          'A client came back',
          `${client.name} invited your studio to pitch again. Their trust is ${Math.round(client.trust)}. The returning brief occupies one of today's three slots.`,
          'good',
        );
      }
    }
    const flagshipSkill: StudioSkill = ['design', 'engineering', 'analysis', 'people'][
      (s.day - 1) % 4
    ] as StudioSkill;
    const flagshipTitles = [
      'A neighbourhood, reintroduced',
      'A booking system that earns trust',
      'A growth plan for the next chapter',
      'A launch everyone can get behind',
    ];
    const flagshipRival =
      s.life.rivals.find((r) => r.specialty === flagshipSkill) ?? s.life.rivals[0];
    s.briefs.push({
      id: `flagship-${s.day}`,
      client: CLIENT_NAMES[(s.day - 1) % CLIENT_NAMES.length],
      title: flagshipTitles[(s.day - 1) % 4],
      description:
        'A flagship commission: research, production and handover are signed separately. Meet the client at each gate, earn milestone payments, and negotiate a real scope change.',
      skill: flagshipSkill,
      work: 240,
      fee: 2400,
      quality: 78 + Math.min(6, Math.floor(s.day / 8) * 2),
      deadlineDays: 4,
      closes: s.day * DAY,
      rival: flagshipRival.name,
      rivalScore: Math.round(
        47 + Math.min(10, s.day * 0.45) + this.rivalBonus(flagshipRival.name, flagshipSkill),
      ),
      requirements: ['meeting'],
      flagship: true,
    });
  }
  private rivalBonus(name: string, skill: StudioSkill) {
    const r = this.state.life.rivals.find((r) => r.name === name);
    return r ? (r.specialty === skill ? 3 : 0) + r.momentum : 0;
  }
  private advanceRivals() {
    const s = this.state;
    if (s.life.lastRivalDay >= s.day) return;
    for (const [i, r] of s.life.rivals.entries()) {
      const change = random(s.seed, s.day * 37 + i) < 0.45 ? -1 : 1;
      const recent = s.logs.filter(
        (l) => l.day === s.day - 1 && l.title === `${r.name} won the pitch`,
      ).length;
      r.momentum = clamp(r.momentum * 0.7 + change + Math.min(2, recent), -4, 8);
      r.lastMove = recent
        ? `Won ${recent} competing pitch${recent === 1 ? '' : 'es'} yesterday; pursuing another ${r.specialty} brief.`
        : change > 0
          ? `Sharpened its ${r.specialty} offer for day ${s.day}.`
          : `A crowded pipeline slowed its day ${s.day} proposals.`;
    }
    s.life.lastRivalDay = s.day;
  }
  private client(name: string): StudioClient | undefined {
    return this.state.life.clients.find((c) => c.name === name);
  }
  private bond(a: string, b: string): StudioBond | undefined {
    return this.state.life.bonds.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  }
  private busy(id: string) {
    return (
      this.state.life.sessions.some((x) => x.workerIds.includes(id)) ||
      studioStoryBusy(this.state, id)
    );
  }
  private archive(w: StudioWorker) {
    const saved = { ...clone(w), projectId: null, deskId: null, onBreak: false };
    this.state.life.alumni = this.state.life.alumni.filter((x) => x.id !== w.id).concat(saved);
  }
  private projectBonds(p: StudioProject, change: number) {
    const ids = Object.entries(p.contributions ?? {})
      .filter(([, amount]) => amount >= 5)
      .map(([id]) => id);
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        const b = this.bond(ids[i], ids[j]);
        if (b) b.trust = clamp(b.trust + change);
      }
  }
  private completeSessions() {
    const s = this.state;
    if (!s.life.sessions.length) return;
    const cutoff = now(s) + 1e-7;
    let hasFinished = false;
    for (const x of s.life.sessions) {
      if (x.ends <= cutoff) {
        hasFinished = true;
        break;
      }
    }
    if (!hasFinished) return;
    const finished: StudioSession[] = [],
      remaining: StudioSession[] = [];
    for (const x of s.life.sessions) {
      if (x.ends <= cutoff) finished.push(x);
      else remaining.push(x);
    }
    s.life.sessions = remaining;
    for (const session of finished) {
      const people = session.workerIds
        .map((id) => s.workers.find((w) => w.id === id))
        .filter((w): w is StudioWorker => !!w);
      if (people.length !== session.workerIds.length) continue;
      if (session.kind === 'training' && session.skill) {
        people[0].skills[session.skill] = Math.min(10, people[0].skills[session.skill] + 0.5);
        recordCareerTraining(s, people[0], session.skill, this.careerLog);
        this.addLog(
          'A skill put into practice',
          `${people[0].name} completed ${session.skill} training: ${people[0].skills[session.skill].toFixed(1)}/10. Their held assignment resumes.`,
          'good',
        );
      } else if (session.kind === 'mediation') {
        const b = this.bond(people[0].id, people[1].id);
        if (b) b.trust = clamp(b.trust + 15);
        for (const w of people) w.morale = clamp(w.morale + 6);
        this.addLog(
          'A better working relationship',
          `${people.map((w) => w.name).join(' and ')} finished their conversation. Trust +15; morale +6 each. Their assignments resume.`,
          'good',
        );
      } else if (session.kind === 'project-review') {
        this.finishProjectReview(session);
      } else if (session.kind === 'client-care') {
        const c = this.client(session.client ?? '');
        if (c) {
          c.trust = Math.max(c.trust, Math.min(70, c.trust + 6));
          this.addLog(
            'The relationship has a future',
            `${c.name} finished a follow-up with Alex. Trust is now ${Math.round(c.trust)}; client care can raise it to 70. Your founder returns to work.`,
            'good',
          );
        }
      }
    }
  }
  private currentStage(p: StudioProject): StudioStage | undefined {
    return p.production?.stages.find((stage) => stage.status === 'working');
  }
  private acceptsWork(p: StudioProject): boolean {
    return (
      p.status === 'active' &&
      (!p.production || (!!this.currentStage(p) && p.production.change?.status !== 'pending'))
    );
  }
  private syncProduction(p: StudioProject) {
    if (!p.production) return;
    const stages = p.production.stages;
    p.workTotal = stages.reduce((n, x) => n + x.workTotal, 0);
    p.workDone = stages.reduce((n, x) => n + x.workDone, 0);
    p.qualitySum = stages.reduce((n, x) => n + x.qualitySum, 0);
    p.qualityWeight = stages.reduce((n, x) => n + x.qualityWeight, 0);
  }
  private newProduction(work: number, quality: number, skill: StudioSkill): StudioProduction {
    const discovery = Math.round(work * 0.2),
      making = Math.round(work * 0.6);
    return {
      version: 1,
      paid: 0,
      change: null,
      stages: [
        {
          id: 'discovery',
          title: 'Discovery',
          description: 'Understand the client and sign a clear direction.',
          skill: 'analysis',
          workTotal: discovery,
          requiredQuality: Math.max(20, quality - 5),
        },
        {
          id: 'making',
          title: 'Production',
          description: 'Build the agreed work with the right specialist.',
          skill,
          workTotal: making,
          requiredQuality: quality,
        },
        {
          id: 'handover',
          title: 'Handover',
          description: 'Prepare the client to use what your studio created.',
          skill: 'people',
          workTotal: work - discovery - making,
          requiredQuality: Math.max(20, quality - 3),
        },
      ].map((x, i) => ({
        ...x,
        skill: x.skill as StudioSkill,
        workDone: 0,
        qualitySum: 0,
        qualityWeight: 0,
        status: i === 0 ? 'working' : 'locked',
        revisions: 0,
        conceded: false,
      })),
    };
  }
  private creditWork(
    p: StudioProject,
    w: StudioWorker,
    amount: number,
    quality: number,
    stageId?: string,
    careers?: Map<string, StudioCareer>,
  ): number {
    if (!this.acceptsWork(p)) return 0;
    const stage = this.currentStage(p);
    if (p.production && stage?.id !== stageId) return 0;
    const target = stage ?? p,
      skill = stage?.skill ?? p.brief.skill;
    amount = Math.min(Math.max(0, amount), target.workTotal - target.workDone);
    if (amount <= 0) return 0;
    target.workDone += amount;
    target.qualitySum += quality * amount;
    target.qualityWeight += amount;
    if (!p.contributions) p.contributions = {};
    p.contributions[w.id] = (p.contributions[w.id] ?? 0) + amount;
    recordCareerWork(this.state, w, skill, amount, this.careerLog, careers);
    if (target.workDone >= target.workTotal - 1e-7) {
      target.workDone = target.workTotal;
      if (stage) {
        stage.status = 'approval';
        this.addLog(
          'A phase needs your signature',
          `${p.brief.title}: ${stage.title} reached ${Math.round(stage.qualitySum / stage.qualityWeight)} quality. Work pauses until the client review.`,
          'good',
        );
      } else {
        p.status = 'review';
        this.addLog(
          'Ready for your signature',
          `${p.brief.title} is complete at ${Math.round(this.projectQuality(p))} quality. Deliver it before the deadline, or schedule rework.`,
          'good',
        );
      }
    }
    this.syncProduction(p);
    return amount;
  }
  private addProjectWork(p: StudioProject, amount: number) {
    if (!p.production) {
      p.workTotal += amount;
      p.status = 'active';
      return;
    }
    const stage =
      p.production.stages.find((x) => x.status === 'working' || x.status === 'approval') ??
      p.production.stages.at(-1)!;
    stage.workTotal += amount;
    stage.status = 'working';
    p.status = 'active';
    this.state.life.sessions = this.state.life.sessions.filter((x) => x.projectId !== p.id);
    this.syncProduction(p);
  }
  private finishProjectReview(session: StudioSession) {
    const s = this.state,
      p = s.projects.find((p) => p.id === session.projectId && p.status === 'active'),
      stage = p?.production?.stages.find(
        (x) => x.id === session.stageId && x.status === 'approval',
      );
    if (!p || !stage || !p.production || now(s) >= p.deadline) return;
    if (
      stage.qualityWeight <= 0 ||
      stage.qualitySum / stage.qualityWeight + 1e-6 < stage.requiredQuality
    ) {
      this.addLog(
        'The review needs another draft',
        `${stage.title} no longer meets its quality promise. Rework or renegotiate the standard.`,
        'bad',
      );
      return;
    }
    stage.status = 'signed';
    const index = p.production.stages.indexOf(stage);
    let payment = 0;
    if (index < 2) {
      payment = Math.min(
        Math.max(0, p.fee - p.production.paid),
        Math.round(p.fee * (index === 0 ? 0.2 : 0.3)),
      );
      p.production.paid += payment;
      s.cash += payment;
      s.revenue += payment;
      s.dayRevenue += payment;
    }
    if (index === 0) {
      p.production.change = {
        title: 'The client sees a bigger opportunity',
        body: 'The direction is approved. They now want a second launch format. Price the extra production, protect the signed scope, or absorb it to strengthen the relationship.',
        work: 30,
        fee: 400,
        status: 'pending',
      };
    }
    if (index < 2) p.production.stages[index + 1].status = 'working';
    else p.status = 'review';
    this.syncProduction(p);
    this.addLog(
      'A milestone signed',
      `${p.brief.client} signed ${stage.title}.${payment ? ` ${money(payment)} received; ${money(p.fee - p.production.paid)} remains.` : ' Every phase is approved. Deliver the final commission to collect the remaining balance.'}${index === 0 ? ' A scope decision is waiting before production can begin.' : ''}`,
      'good',
    );
  }
  private stageAction(
    action: Extract<StudioAction, { type: 'stage-review' | 'stage-revise' | 'stage-concede' }>,
  ): StudioResult {
    const s = this.state,
      p = s.projects.find((p) => p.id === action.projectId),
      stage = p?.production?.stages.find((x) => x.status === 'approval');
    if (!p || !stage || p.status !== 'active')
      return this.result(
        false,
        'Finish a phase first',
        'A completed flagship phase must be waiting for client approval.',
      );
    if (now(s) >= p.deadline) {
      this.expireProjects();
      return this.result(false, 'The deadline passed', 'The client has already moved on.');
    }
    if (s.life.sessions.some((x) => x.projectId === p.id))
      return this.result(
        false,
        'The client review is underway',
        'Let the current review finish before changing its signed terms.',
      );
    if (action.type === 'stage-revise') {
      if (stage.revisions >= 3)
        return this.result(
          false,
          'Three drafts are enough',
          'Concede on the standard or sign the phase if it meets the promise.',
        );
      const extra = Math.max(12, Math.ceil(stage.workTotal * 0.25));
      stage.workTotal += extra;
      stage.qualitySum *= 0.45;
      stage.qualityWeight *= 0.45;
      stage.revisions++;
      stage.status = 'working';
      this.syncProduction(p);
      return this.result(
        true,
        'Another draft is scheduled',
        `${extra} ${stage.skill} work added; earlier quality counts at 45% weight. Deadline unchanged.`,
      );
    }
    if (action.type === 'stage-concede') {
      if (stage.conceded)
        return this.result(
          false,
          'The concession is already used',
          'One quality concession is available per phase.',
        );
      const reduction = Math.min(8, Math.max(0, stage.requiredQuality - 45));
      if (!reduction)
        return this.result(
          false,
          'The minimum standard stays',
          'The client cannot accept a standard below 45.',
        );
      const discount = Math.round(Math.max(0, p.fee - p.production!.paid) * 0.08);
      stage.conceded = true;
      stage.requiredQuality -= reduction;
      p.fee -= discount;
      const client = this.client(p.brief.client);
      if (client) client.trust = clamp(client.trust - 4);
      return this.result(
        true,
        'A smaller promise, a smaller fee',
        `${stage.title} target −${reduction}; outstanding fee −${money(discount)}; client trust −4.`,
      );
    }
    const quality = stage.qualityWeight ? stage.qualitySum / stage.qualityWeight : 0;
    if (quality + 1e-6 < stage.requiredQuality)
      return this.result(
        false,
        'The phase is below the promise',
        `${Math.round(quality)} quality; ${stage.requiredQuality} required. Revise the phase or negotiate a concession.`,
      );
    const founder = s.workers.find((w) => w.founder);
    if (!this.has('meeting'))
      return this.result(
        false,
        'A table for the client',
        'Install a meeting table before reviewing a flagship phase.',
      );
    if (!founder || this.busy(founder.id))
      return this.result(
        false,
        'The founder is unavailable',
        'Finish the founder’s current session before meeting the client.',
      );
    if (s.minute + 30 > DAY || now(s) + 30 >= p.deadline)
      return this.result(
        false,
        'Leave time for the review',
        'This review needs 30 office minutes before closing and strictly before the deadline.',
      );
    const partner = s.workers.find(
      (w) => !w.founder && w.projectId === p.id && !w.onBreak && !this.busy(w.id),
    );
    s.life.sessions.push({
      id: `session-${s.serial++}`,
      kind: 'project-review',
      projectId: p.id,
      stageId: stage.id,
      workerIds: [founder.id, ...(partner ? [partner.id] : [])],
      starts: now(s),
      ends: now(s) + 30,
    });
    return this.result(
      true,
      'The client is coming to the table',
      `${stage.title} review takes 30 office minutes. Participants hold their assignments; payment follows approval.`,
    );
  }
  private resolveScope(action: Extract<StudioAction, { type: 'scope-change' }>): StudioResult {
    const p = this.state.projects.find((p) => p.id === action.projectId && p.status === 'active'),
      change = p?.production?.change;
    if (
      !p ||
      !change ||
      change.status !== 'pending' ||
      !['paid', 'protect', 'absorb'].includes(action.choice)
    )
      return this.result(
        false,
        'No scope decision is waiting',
        'Choose an unresolved scope request on a live flagship commission.',
      );
    if (now(this.state) >= p.deadline) {
      this.expireProjects();
      return this.result(false, 'The deadline passed', 'The client has already moved on.');
    }
    const client = this.client(p.brief.client);
    change.status = action.choice;
    if (action.choice !== 'protect') {
      this.addProjectWork(p, change.work);
      if (action.choice === 'paid') {
        p.fee += change.fee;
        p.deadline += 120;
      } else if (client) client.trust = clamp(client.trust + 5);
    } else if (client) client.trust = clamp(client.trust - 3);
    const text =
      action.choice === 'paid'
        ? `${change.work} production work added, ${money(change.fee)} added to the outstanding fee, deadline +120 minutes.`
        : action.choice === 'absorb'
          ? `${change.work} production work added with no extra fee or time. Client trust +5.`
          : 'Signed scope protected. Work, fee and deadline unchanged; client trust −3.';
    this.addLog('The scope has a boundary', text, 'info');
    return this.result(true, 'Production can begin', text);
  }
  previewBid(
    briefId: string,
    scope: StudioProject['scope'],
    approach: StudioProject['approach'],
  ): StudioBidPreview | null {
    const b = this.state.briefs.find((b) => b.id === briefId);
    if (!b) return null;
    scope = oneOf(scope, ['lean', 'full', 'premium'], 'full');
    approach = oneOf(approach, ['value', 'balanced', 'quality'], 'balanced');
    const s = this.state;
    const best = Math.max(...s.workers.map((w) => w.skills[b.skill]));
    const expertise = best * 4;
    const scopeScale = { lean: 0.76, full: 1, premium: 1.3 }[scope];
    const scopeFee = { lean: 0.8, full: 1, premium: 1.32 }[scope];
    const quality =
      b.quality +
      { lean: -7, full: 0, premium: 7 }[scope] +
      { value: -3, balanced: 0, quality: 4 }[approach];
    const approachBonus =
      approach === 'value' ? 12 : approach === 'quality' ? (best >= 7 ? 14 : 7) : 7;
    const client = this.client(b.client);
    const loyalty = client ? clamp((client.trust - 50) * 0.2, -4, 6) : 0;
    const matched =
      client &&
      (client.preference === approach ||
        (client.preference === 'partnership' && approach === 'balanced'))
        ? 2
        : 0;
    const score = Math.round(
      loyalty +
        matched +
        expertise +
        s.reputation * 0.43 +
        approachBonus +
        (scope === 'premium' ? -3 : scope === 'lean' ? 2 : 0) +
        (s.workers.some((w) => w.trait === 'Connector') ? 4 : 0) +
        (b.requirements.every((r) => this.has(r)) && b.requirements.length ? 4 : 0),
    );
    const unavailable =
      (b.flagship && s.delivered < 2) ||
      b.closes <= now(s) ||
      s.projects.filter(live).length >= 3 ||
      b.requirements.some((r) => !this.has(r));
    const reason =
      b.flagship && s.delivered < 2
        ? 'Deliver two focused commissions before taking on a flagship.'
        : b.closes <= now(s)
          ? 'This brief has closed.'
          : s.projects.filter(live).length >= 3
            ? 'Your three project slots are occupied.'
            : b.requirements.some((r) => !this.has(r))
              ? `Requires ${b.requirements
                  .filter((r) => !this.has(r))
                  .map((r) => CATALOG[r].name)
                  .join(' and ')}.`
              : `${best}/10 ${b.skill} expertise + ${Math.round(s.reputation)} reputation + ${approach} positioning. Client trust ${client ? Math.round(client.trust) : 50}: ${loyalty >= 0 ? '+' : ''}${loyalty.toFixed(1)} pitch${matched ? `; ${client!.preference} preference matched +2` : ''}. ${score >= b.rivalScore ? 'Your offer leads.' : 'The rival has a stronger offer; change your scope or hire the right specialist.'}`;
    return {
      score,
      rivalScore: b.rivalScore,
      wins: !unavailable && score >= b.rivalScore,
      fee: Math.round(b.fee * scopeFee * { value: 0.85, balanced: 1, quality: 1.08 }[approach]),
      work: Math.ceil(b.work * scopeScale),
      quality,
      deadlineDays: b.deadlineDays,
      reason,
    };
  }
  canPlace(
    kind: StudioFurnitureKind,
    col: number,
    row: number,
    rotation: 0 | 1,
    ignoreId?: string,
  ): { ok: boolean; reason: string } {
    if (
      !Object.hasOwn(CATALOG, kind) ||
      !Number.isInteger(col) ||
      !Number.isInteger(row) ||
      ![0, 1].includes(rotation)
    )
      return { ok: false, reason: 'Choose a valid grid square.' };
    if (ignoreId && !this.state.furniture.some((f) => f.id === ignoreId))
      return { ok: false, reason: 'That furniture is no longer here.' };
    const furniture = this.state.furniture
      .filter((f) => f.id !== ignoreId)
      .concat({ id: ignoreId ?? 'placement', kind, col, row, rotation });
    return this.layoutValid(furniture, this.state.expansion);
  }
  private layoutValid(
    furniture: StudioFurniture[],
    expansion: 0 | 1 | 2,
  ): { ok: boolean; reason: string } {
    const [cols, rows] = GRID[expansion];
    const occupied = new Set<number>();
    for (const f of furniture) {
      const item = CATALOG[f.kind];
      if (!item) return { ok: false, reason: 'Unknown furniture.' };
      const w = f.rotation ? item.height : item.width,
        h = f.rotation ? item.width : item.height;
      if (f.col < 0 || f.row < 0 || f.col + w > cols || f.row + h > rows)
        return { ok: false, reason: 'Keep the whole item inside the studio.' };
      for (let y = f.row; y < f.row + h; y++)
        for (let x = f.col; x < f.col + w; x++) {
          const key = y * cols + x;
          if (occupied.has(key)) return { ok: false, reason: 'Another item occupies that space.' };
          occupied.add(key);
        }
    }
    const entry = (rows - 1) * cols;
    if (occupied.has(entry))
      return { ok: false, reason: 'Leave the entrance in the lower-left corner clear.' };
    const reached = new Set([entry]);
    const queue = [entry];
    for (let i = 0; i < queue.length; i++) {
      const key = queue[i],
        x = key % cols,
        y = Math.floor(key / cols);
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        const n = ny * cols + nx;
        if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && !occupied.has(n) && !reached.has(n)) {
          reached.add(n);
          queue.push(n);
        }
      }
    }
    for (const f of furniture) {
      const item = CATALOG[f.kind],
        w = f.rotation ? item.height : item.width,
        h = f.rotation ? item.width : item.height;
      let accessible = false;
      for (let y = f.row; y < f.row + h; y++)
        for (let x = f.col; x < f.col + w; x++)
          for (const [nx, ny] of [
            [x - 1, y],
            [x + 1, y],
            [x, y - 1],
            [x, y + 1],
          ])
            if (nx >= 0 && nx < cols && ny >= 0 && ny < rows && reached.has(ny * cols + nx))
              accessible = true;
      if (!accessible)
        return {
          ok: false,
          reason: `Keep a walkable route from the entrance to every ${item.name.toLowerCase()}.`,
        };
    }
    return { ok: true, reason: 'Everyone can reach this layout.' };
  }
  tick(minutes: number): void {
    this.advanceTime(minutes);
  }
  private advanceTime(minutes: number, onFinish?: () => void): void {
    const s = this.state;
    if (s.phase !== 'playing' || !Number.isFinite(minutes) || minutes <= 0) return;
    let remaining = Math.min(minutes, DAY - s.minute);
    syncCareers(s);
    const careers = new Map<string, StudioCareer>();
    for (const c of s.careers) careers.set(c.workerId, c);
    let hasLounge = false,
      hasServer = false,
      hasMeeting = false,
      hasCoffee = false,
      plantCount = 0;
    for (const f of s.furniture) {
      if (f.kind === 'lounge') hasLounge = true;
      else if (f.kind === 'server') hasServer = true;
      else if (f.kind === 'meeting') hasMeeting = true;
      else if (f.kind === 'coffee') hasCoffee = true;
      else if (f.kind === 'plant') plantCount++;
    }
    const bonds = new Map<string, Map<string, StudioBond>>();
    for (const b of s.life.bonds) {
      let aMap = bonds.get(b.a);
      if (!aMap) {
        aMap = new Map();
        bonds.set(b.a, aMap);
      }
      aMap.set(b.b, b);
      let bMap = bonds.get(b.b);
      if (!bMap) {
        bMap = new Map();
        bonds.set(b.b, bMap);
      }
      bMap.set(b.a, b);
    }
    const tickCtx = {
      hasLounge,
      hasServer,
      hasMeeting,
      hasCoffee,
      plants: Math.min(3, plantCount),
      careers,
      bonds,
    };
    const incidentLogId = `incident-day-${s.day}`;
    let incidentLogged = s.day < 2 || s.logs.some((x) => x.id === incidentLogId);
    while (remaining > 1e-8 && s.phase === 'playing') {
      let end = Infinity;
      if (s.life.sessions.length) {
        const t = now(s);
        for (const x of s.life.sessions) {
          const rem = x.ends - t;
          if (rem < end) end = rem;
        }
      }
      const dt = Math.min(1, remaining, Math.max(1e-8, end));
      this.work(dt, tickCtx);
      s.minute = Math.min(DAY, s.minute + dt);
      remaining -= dt;
      if (remaining <= 1e-8 && onFinish) {
        onFinish();
        onFinish = undefined;
      }
      this.completeSessions();
      this.expireProjects();
      tickStudioStories(s, this.careerLog);
      if (!incidentLogged && s.minute >= 120 && !s.incident && !studioStoryDecisionToday(s)) {
        this.spawnIncident();
        incidentLogged = true;
      }
      if (s.incident && now(s) >= s.incident.expires) this.resolveIncident('ignore', true);
      if (s.minute >= DAY) this.endDay();
    }
    // Animation clocks carry fractional minutes. Never strand a finished shift
    // just below 17:00 when floating-point subtraction exhausts the remainder.
    if (s.phase === 'playing' && DAY - s.minute <= 1e-7) {
      s.minute = DAY;
      this.completeSessions();
      this.expireProjects();
      tickStudioStories(s, this.careerLog);
      this.endDay();
    }
  }
  private work(
    minutes: number,
    ctx: {
      hasLounge: boolean;
      hasServer: boolean;
      hasMeeting: boolean;
      hasCoffee: boolean;
      plants: number;
      careers: Map<string, StudioCareer>;
      bonds: Map<string, Map<string, StudioBond>>;
    },
  ) {
    const s = this.state,
      hours = minutes / 60,
      t = now(s);
    const busyWorkers = new Set<string>();
    for (const session of s.life.sessions) for (const id of session.workerIds) busyWorkers.add(id);
    if (s.stories) {
      for (const m of s.stories.moments)
        if (m.starts <= t && m.ends > t) for (const id of m.workerIds) busyWorkers.add(id);
      for (const a of s.stories.arcs) {
        if (a.step === 1 && a.status === 'waiting' && a.nextAt > t) {
          if (
            a.kind === 'mentorship' &&
            a.path.includes('protect-time') &&
            !a.path.includes('lesson-complete')
          ) {
            busyWorkers.add(a.workerId);
            if (a.partnerId) busyWorkers.add(a.partnerId);
          } else if (
            a.kind === 'client' &&
            a.path.includes('audit-running') &&
            !a.path.includes('audit-complete')
          )
            busyWorkers.add(a.workerId);
        }
      }
    }
    const activeProjects: StudioProject[] = [];
    const teamsByProject = new Map<string, StudioWorker[]>();
    for (const p of s.projects) {
      if (this.acceptsWork(p)) {
        activeProjects.push(p);
        teamsByProject.set(p.id, []);
      }
    }
    for (const w of s.workers) {
      if (busyWorkers.has(w.id)) continue;
      const team =
        !w.onBreak && w.deskId && w.projectId ? teamsByProject.get(w.projectId) : undefined;
      if (team) {
        team.push(w);
      } else {
        w.fatigue = clamp(w.fatigue - hours * (w.onBreak ? (ctx.hasLounge ? 14 : 10) : 3));
        if (w.onBreak) {
          w.morale = clamp(w.morale + hours * 1.7);
          recordCareerRest(s, w, minutes, this.careerLog, ctx.careers);
        }
      }
    }
    const policySpeed = s.policy === 'crunch' ? 1.32 : s.policy === 'craft' ? 0.8 : 1;
    const policyQuality = s.policy === 'craft' ? 8 : s.policy === 'crunch' ? -8 : 0;
    const policyFatigue =
      (s.policy === 'crunch' ? 6 : s.policy === 'craft' ? 2.5 : 3.2) * (ctx.hasCoffee ? 0.85 : 1);
    const bondDeltaRate = s.policy === 'crunch' ? -0.9 : 0.5;
    for (const p of activeProjects) {
      const team = teamsByProject.get(p.id)!;
      if (!team.length) continue;
      const stage = this.currentStage(p),
        target = stage ?? p,
        workSkill = stage?.skill ?? p.brief.skill;
      const serverSpeed = workSkill === 'engineering' && ctx.hasServer ? 1.15 : 1;
      const furnitureQuality =
        (ctx.hasMeeting && (workSkill === 'analysis' || workSkill === 'people') ? 5 : 0) +
        (ctx.hasServer && workSkill === 'engineering' ? 6 : 0) +
        ctx.plants;
      const output = new Array<{ w: StudioWorker; speed: number; quality: number; amount: number }>(
        team.length,
      );
      let total = 0;
      for (let i = 0; i < team.length; i++) {
        const w = team[i];
        let trust = 50;
        if (team.length > 1) {
          const wBonds = ctx.bonds.get(w.id);
          let sum = 0;
          for (let j = 0; j < team.length; j++)
            if (j !== i) sum += wBonds?.get(team[j].id)?.trust ?? 50;
          trust = sum / (team.length - 1);
        }
        const skill = w.skills[workSkill];
        const speed =
          skill *
          1.55 *
          policySpeed *
          Math.max(0.42, 1 - Math.max(0, w.fatigue - 35) * 0.008) *
          (w.morale < 30 ? 0.78 : 1) *
          serverSpeed *
          clamp(1 + (trust - 50) * 0.004, 0.88, 1.1);
        const quality = clamp(
          55 +
            skill * 5 -
            Math.max(0, w.fatigue - 25) * 0.33 +
            policyQuality +
            furnitureQuality +
            (w.trait === 'Perfectionist' ? 3 : 0) +
            (w.trait === 'Steady' ? 2 : 0) +
            clamp((trust - 50) * 0.1, -3, 3),
          20,
          99,
        );
        const amount = speed * hours;
        total += amount;
        output[i] = { w, speed, quality, amount };
      }
      const scale = Math.min(1, (target.workTotal - target.workDone) / total);
      if (!Number.isFinite(scale) || scale <= 0) continue;
      for (const x of output) {
        const amount = x.amount * scale;
        if (amount <= 0) continue;
        this.creditWork(p, x.w, amount, x.quality, stage?.id, ctx.careers);
        x.w.fatigue = clamp(
          x.w.fatigue + hours * scale * policyFatigue * (x.w.trait === 'Resilient' ? 0.72 : 1),
        );
        if (x.w.fatigue > 80) x.w.morale = clamp(x.w.morale - hours * scale * 1.3);
      }
      for (let i = 0; i < output.length; i++) {
        if (output[i].amount <= 0) continue;
        const iBonds = ctx.bonds.get(output[i].w.id);
        for (let j = i + 1; j < output.length; j++) {
          if (output[j].amount <= 0) continue;
          const b = iBonds?.get(output[j].w.id);
          if (b) {
            b.sharedMinutes += minutes * scale;
            b.trust = clamp(b.trust + hours * scale * bondDeltaRate);
          }
        }
      }
    }
  }
  private expireProjects() {
    const s = this.state,
      t = now(s);
    for (const p of s.projects) {
      if (!live(p) || t < p.deadline) continue;
      p.status = 'lost';
      if (s.life.sessions.length)
        s.life.sessions = s.life.sessions.filter((x) => x.projectId !== p.id);
      const client = this.client(p.brief.client);
      if (client) {
        client.trust = clamp(client.trust - 14);
        client.lost++;
      }
      this.projectBonds(p, -6);
      s.missed++;
      s.reputation = clamp(s.reputation - 8);
      this.releaseProject(p.id);
      for (const w of s.workers) w.morale = clamp(w.morale - 3);
      this.addLog(
        'A client walked away',
        `${p.brief.client} missed its deadline. The outstanding ${money(p.fee - (p.production?.paid ?? 0))} commission is lost; reputation −8.`,
        'bad',
      );
    }
  }
  private releaseProject(id: string) {
    for (const w of this.state.workers) if (w.projectId === id) w.projectId = null;
  }
  private goalsMet() {
    const s = this.state;
    return (
      s.delivered >= GOAL.delivered && s.revenue >= GOAL.revenue && s.reputation >= GOAL.reputation
    );
  }
  private endDay() {
    const s = this.state;
    if (s.phase !== 'playing') return;
    if (s.incident) this.resolveIncident('ignore', true);
    settleCareerRequests(s, this.careerLog);
    const wages = s.workers.reduce((sum, w) => sum + w.salary, 0);
    const rent = this.rent();
    const installment = Math.min(80, s.debt);
    s.debt = Math.max(0, s.debt - installment);
    s.cash -= wages + rent + installment;
    const encouraging = s.workers.some((w) => w.trait === 'Encouraging');
    for (const w of [...s.workers]) {
      w.fatigue = clamp(w.fatigue - 26 - (this.has('lounge') ? 8 : 0));
      w.morale = clamp(
        w.morale +
          (s.policy === 'crunch' ? -8 : s.policy === 'craft' ? 4 : 2) +
          (this.has('coffee') ? 2 : 0) +
          Math.min(3, this.count('plant')) +
          (encouraging ? 2 : 0) -
          (w.fatigue > 60 ? 6 : 0) -
          (s.cash < 0 ? 12 : 0),
      );
      if (w.morale < 26) {
        w.warningDays++;
        if (w.founder)
          this.addLog(
            'You are running on empty',
            'The founder needs breaks or a gentler work policy. Low morale slows the whole day.',
            'bad',
          );
        else if (w.warningDays >= 3) {
          this.archive(w);
          s.workers = s.workers.filter((x) => x.id !== w.id);
          this.addLog(
            `${w.name} resigned`,
            'Three evenings below 26 morale broke their trust. Their projects remain; reassign the work.',
            'bad',
          );
        } else
          this.addLog(
            `${w.name} needs a change`,
            `Morale ${Math.round(w.morale)}. ${3 - w.warningDays} more low-morale evening${3 - w.warningDays === 1 ? '' : 's'} will lead to resignation.`,
            'bad',
          );
      } else w.warningDays = 0;
    }
    const delivered = s.logs.filter((l) => l.day === s.day && l.title === 'A promise kept').length;
    const missed = s.logs.filter(
      (l) => l.day === s.day && l.title === 'A client walked away',
    ).length;
    let headline =
      s.dayRevenue > wages + rent + installment
        ? 'A day that paid for itself'
        : s.cash < 0
          ? 'Bills need your attention'
          : 'Tomorrow needs a clear priority';
    if (s.day === 20 && !s.wonCelebrated && !this.goalsMet())
      headline = 'The 20-day review: your studio missed its launch targets';
    if (this.goalsMet() && !s.wonCelebrated) headline = 'You built a studio clients believe in';
    s.reviews.unshift({
      day: s.day,
      revenue: Math.round(s.dayRevenue),
      wages,
      rent: rent + installment,
      net: Math.round(s.dayRevenue - wages - rent - installment),
      cash: Math.round(s.cash),
      delivered: Math.max(0, delivered),
      missed: Math.max(0, missed),
      headline,
    });
    s.reviews = s.reviews.slice(0, 120);
    s.phase = this.goalsMet() && !s.wonCelebrated ? 'won' : 'review';
    this.addLog(
      'Doors closed for the evening',
      `${money(wages)} wages + ${money(rent)} overhead${installment ? ` + ${money(installment)} loan installment` : ''}. Cash ${money(s.cash)}.`,
      s.cash < 0 ? 'bad' : 'info',
    );
    this.assignDesks();
  }
  private spawnIncident() {
    const s = this.state;
    const which = (s.day - 2) % 6;
    const exp = s.day * DAY;
    const definitions: StudioIncident[] = [
      {
        id: `incident-${s.day}`,
        title: 'A client wants just one more thing',
        body: 'The request sounds small. Your team knows it will take real time. The client is watching how you set boundaries.',
        expires: exp,
        options: [
          {
            id: 'paid-scope',
            label: 'Quote the extra scope',
            detail:
              '+$150 cash; add 18 work to the earliest active project. No active project: +$50 consultation fee.',
          },
          {
            id: 'boundaries',
            label: 'Protect the agreed scope',
            detail: '+5 team morale; −2 reputation. Keep every deadline and workload.',
          },
          {
            id: 'gift',
            label: 'Include it as a favour',
            detail: '+4 reputation; +12 fatigue for everyone. No cash.',
          },
        ],
      },
      {
        id: `incident-${s.day}`,
        title: 'A rival is courting your specialist',
        body: 'Someone mentioned a better offer over lunch. Your next move will tell the team what loyalty is worth.',
        expires: exp,
        options: [
          {
            id: 'bonus',
            label: 'Pay a retention bonus',
            detail: 'Costs $180; +16 morale for everyone.',
          },
          {
            id: 'listen',
            label: 'Make room to listen',
            detail:
              'Spend 45 office minutes; +10 morale and −8 fatigue for everyone. Projects keep moving.',
          },
          {
            id: 'shrug',
            label: 'Let your results speak',
            detail: 'No cash or time cost; −10 team morale.',
          },
        ],
      },
      {
        id: `incident-${s.day}`,
        title: 'The backup failed overnight',
        body: 'A corrupt handover needs a decision. A server can recover a clean copy, or the team can rebuild the missing work.',
        expires: exp,
        options: [
          {
            id: 'restore',
            label: 'Recover a clean backup',
            detail: 'Server installed: free. Otherwise costs $140. Protect every project.',
          },
          {
            id: 'rebuild',
            label: 'Rebuild it together',
            detail: 'Add 18 work to the earliest live project; +4 team morale. No cash cost.',
          },
          {
            id: 'shortcut',
            label: 'Ship the damaged version',
            detail: 'Every current project loses 8 quality; −3 reputation. No cash or time cost.',
          },
        ],
      },
      {
        id: `incident-${s.day}`,
        title: 'The team is arguing about quality',
        body: 'One person wants to polish every detail. Another is staring at the deadline. They need a direction they can trust.',
        expires: exp,
        options: [
          {
            id: 'craft-day',
            label: 'Give craft a real chance',
            detail: 'Switch to craft policy: 20% slower work, +8 quality. +6 team morale.',
          },
          {
            id: 'deadline',
            label: 'Make the deadline explicit',
            detail:
              'Switch to crunch: 32% faster, −8 quality, more fatigue. +2 reputation; −5 morale.',
          },
          {
            id: 'mediate',
            label: 'Mediate a workable compromise',
            detail:
              'Meeting table: free. Otherwise spend 30 minutes. Balanced policy and +7 morale.',
          },
        ],
      },
      {
        id: `incident-${s.day}`,
        title: 'A neighbourhood launch needs a studio',
        body: 'An independent venue can pay a little and recommend you to a lot of people. It also happens tonight.',
        expires: exp,
        options: [
          {
            id: 'show-up',
            label: 'Show up as a team',
            detail: 'Spend 60 office minutes and $80; +7 reputation, +5 morale.',
          },
          {
            id: 'sponsor',
            label: 'Fund the launch',
            detail: 'Costs $220; +5 reputation. No office time.',
          },
          {
            id: 'decline',
            label: 'Keep your commitments',
            detail: '+3 morale from a protected evening. No cash or reputation change.',
          },
        ],
      },
      {
        id: `incident-${s.day}`,
        title: 'An invoice landed in the wrong queue',
        body: 'A client has flagged an administrative mistake. How you resolve it will shape your standing.',
        expires: exp,
        options: [
          {
            id: 'own-it',
            label: 'Own the mistake',
            detail: 'Refund $90; +3 reputation and +3 morale.',
          },
          {
            id: 'audit',
            label: 'Audit the paperwork',
            detail: 'Spend 40 office minutes; receive $100 and +2 reputation.',
          },
          {
            id: 'defer',
            label: 'Leave it until later',
            detail: 'No immediate cost; −5 reputation.',
          },
        ],
      },
    ];
    s.incident = definitions[which];
    this.addLog(
      s.incident.title,
      'A decision is waiting. Unanswered by closing time: −3 reputation and −4 morale.',
      'info',
      `incident-day-${s.day}`,
    );
  }
  private resolveIncident(optionId: string, expired = false): StudioResult {
    const s = this.state,
      incident = s.incident;
    if (!incident) return this.result(false, 'Already resolved', 'There is no incident waiting.');
    if (!expired && !incident.options.some((o) => o.id === optionId))
      return this.result(false, 'Choose an option', 'That decision is not available.');
    const cashCosts: Record<string, number> = {
      bonus: 180,
      restore: this.has('server') ? 0 : 140,
      'show-up': 80,
      sponsor: 220,
      'own-it': 90,
    };
    const timeCosts: Record<string, number> = {
      listen: 45,
      mediate: this.has('meeting') ? 0 : 30,
      'show-up': 60,
      audit: 40,
    };
    const cost = cashCosts[optionId] ?? 0,
      time = timeCosts[optionId] ?? 0;
    if (!expired && s.cash < cost)
      return this.result(
        false,
        'Keep the books balanced',
        `This choice needs ${money(cost)} in cash.`,
      );
    if (!expired && s.minute + time > DAY)
      return this.result(
        false,
        'Not enough office time',
        'Choose an option that fits before closing time.',
      );
    s.incident = null;
    s.cash -= cost;
    const mood = (v: number) => {
      for (const w of s.workers) w.morale = clamp(w.morale + v);
    };
    const fatigue = (v: number) => {
      for (const w of s.workers) w.fatigue = clamp(w.fatigue + v);
    };
    const first = s.projects.filter(live).sort((a, b) => a.deadline - b.deadline)[0];
    if (expired) {
      s.reputation = clamp(s.reputation - 3);
      mood(-4);
      this.addLog(
        'The unanswered decision had a cost',
        `${incident.title}: reputation −3; team morale −4.`,
        'bad',
      );
      return this.result(true, 'The moment passed', 'Reputation −3 and team morale −4.');
    }
    switch (optionId) {
      case 'paid-scope':
        s.cash += first ? 150 : 50;
        if (first) this.addProjectWork(first, 18);
        break;
      case 'boundaries':
        mood(5);
        s.reputation = clamp(s.reputation - 2);
        break;
      case 'gift':
        s.reputation = clamp(s.reputation + 4);
        fatigue(12);
        break;
      case 'bonus':
        mood(16);
        break;
      case 'listen':
        mood(10);
        fatigue(-8);
        break;
      case 'shrug':
        mood(-10);
        break;
      case 'rebuild':
        if (first) this.addProjectWork(first, 18);
        mood(4);
        break;
      case 'shortcut':
        for (const p of s.projects.filter(live)) {
          if (p.production) {
            const stage =
              p.production.stages.find((x) => x.status === 'working' || x.status === 'approval') ??
              p.production.stages.at(-1)!;
            stage.qualitySum = Math.max(0, stage.qualitySum - stage.qualityWeight * 8);
            if (stage.status === 'signed') {
              stage.status = 'approval';
              p.status = 'active';
            }
            this.syncProduction(p);
          } else p.qualitySum = Math.max(0, p.qualitySum - p.qualityWeight * 8);
        }
        s.reputation = clamp(s.reputation - 3);
        break;
      case 'craft-day':
        s.policy = 'craft';
        mood(6);
        break;
      case 'deadline':
        s.policy = 'crunch';
        s.reputation = clamp(s.reputation + 2);
        mood(-5);
        break;
      case 'mediate':
        s.policy = 'balanced';
        mood(7);
        break;
      case 'show-up':
        s.reputation = clamp(s.reputation + 7);
        mood(5);
        break;
      case 'sponsor':
        s.reputation = clamp(s.reputation + 5);
        break;
      case 'decline':
        mood(3);
        break;
      case 'own-it':
        s.reputation = clamp(s.reputation + 3);
        mood(3);
        break;
      case 'audit':
        s.cash += 100;
        s.reputation = clamp(s.reputation + 2);
        break;
      case 'defer':
        s.reputation = clamp(s.reputation - 5);
        break;
    }
    const option = incident.options.find((o) => o.id === optionId)!;
    this.addLog(option.label, option.detail, 'info');
    if (time) this.tick(time);
    return this.result(true, option.label, option.detail);
  }
  act(action: StudioAction): StudioResult {
    const s = this.state;
    if (!action || typeof action !== 'object')
      return this.result(false, 'Choose an action', 'No action was supplied.');
    if (s.phase === 'closed')
      return this.result(
        false,
        'The studio has closed',
        'This run is complete. Start a new studio to try a different strategy.',
      );
    if (action.type === 'continue') {
      if (s.phase !== 'won')
        return this.result(
          false,
          'Keep building',
          'Endless mode opens after you meet all three launch goals.',
        );
      s.wonCelebrated = true;
      s.phase = s.minute >= DAY ? 'review' : 'playing';
      this.addLog(
        'The next chapter',
        'Your studio has proved itself. Keep building without the 20-day deadline.',
        'good',
      );
      return this.result(true, 'Build beyond the launch', 'Endless mode is now open.');
    }
    if (s.phase === 'won')
      return this.result(
        false,
        'A studio worth celebrating',
        'Choose continue to start the next chapter.',
      );
    if (action.type === 'loan') {
      if (s.debtUsed)
        return this.result(
          false,
          'Rescue credit already used',
          'There is one emergency loan per studio. Earn the next commission or reduce overhead.',
        );
      s.cash += 1200;
      s.debt = 1560;
      s.debtUsed = true;
      this.addLog(
        'A little breathing room',
        'Received $1,200. Repay $1,560 through $80 nightly installments, or pay the remaining balance early.',
        'info',
      );
      return this.result(
        true,
        'Rescue credit approved',
        '$1,200 added. The $1,560 balance costs $80 each evening.',
      );
    }
    if (action.type === 'repay') {
      if (s.debt <= 0)
        return this.result(false, 'No outstanding balance', 'The studio has no loan to repay.');
      if (s.cash < s.debt)
        return this.result(
          false,
          'Keep enough cash',
          `You need ${money(s.debt)} to repay the remaining balance.`,
        );
      const paid = s.debt;
      s.cash -= paid;
      s.debt = 0;
      this.addLog(
        'Debt-free again',
        `Repaid ${money(paid)}. The emergency credit line remains used.`,
        'good',
      );
      return this.result(true, 'Loan repaid', `${money(paid)} paid. No more nightly installments.`);
    }
    if (action.type === 'next-day') {
      if (s.phase !== 'review')
        return this.result(
          false,
          'Finish the current day',
          'The next day starts after your evening review.',
        );
      if (s.day >= 20 && !s.wonCelebrated && !this.goalsMet()) {
        s.phase = 'closed';
        this.addLog(
          'The launch review is final',
          'You did not reach all three launch targets in 20 days. Your studio story is saved; a new run starts with a clean slate.',
          'bad',
        );
        return this.result(
          true,
          'This studio story has ended',
          'Your 20-day launch review missed its targets. Start a new studio and use what you learned.',
        );
      }
      if (s.cash < 0) {
        if (!s.debtUsed)
          return this.result(
            false,
            'Resolve the unpaid bills',
            'Use the one-time rescue loan before opening the studio tomorrow.',
          );
        s.phase = 'closed';
        this.addLog(
          'The bills could not be covered',
          'Rescue credit was already used. The team could not return to a studio with unpaid bills.',
          'bad',
        );
        return this.result(
          true,
          'The studio has closed',
          'Your cash remained below zero after the rescue credit. This run is complete.',
        );
      }
      s.day++;
      s.minute = 0;
      s.dayRevenue = 0;
      s.phase = 'playing';
      s.incident = null;
      for (const w of s.workers) w.onBreak = false;
      this.refreshBriefs();
      openCareerRequests(s, this.careerLog);
      this.addLog(
        `Day ${s.day}: doors open`,
        'Three focused briefs and a flagship commission are available. Review deadlines, capacity and cash before you bid.',
        'info',
      );
      return this.result(
        true,
        'A new working day',
        'Fresh briefs are waiting. Your active projects and assignments continue.',
      );
    }
    if (s.phase !== 'playing')
      return this.result(
        false,
        'Review the day first',
        'Start the next working day to make this change.',
      );
    switch (action.type) {
      case 'story-choice':
        return actStudioStory(s, action.storyId, action.choiceId, this.careerLog);
      case 'stage-review':
      case 'stage-revise':
      case 'stage-concede':
        return this.stageAction(action);
      case 'scope-change':
        return this.resolveScope(action);
      case 'staff-request':
        return actStaffRequest(s, action.workerId, action.choice, this.careerLog);
      case 'train':
      case 'bond-session':
      case 'client-care':
        return this.startSession(action);
      case 'place': {
        const item = CATALOG[action.kind];
        if (!Object.hasOwn(CATALOG, action.kind))
          return this.result(false, 'Unknown item', 'Select furniture from the studio catalog.');
        const check = this.canPlace(action.kind, action.col, action.row, action.rotation);
        if (!check.ok) return this.result(false, 'This layout does not work', check.reason);
        if (s.cash < item.price)
          return this.result(false, 'Not enough cash', `${item.name} costs ${money(item.price)}.`);
        if (s.furniture.length >= 60)
          return this.result(
            false,
            'The floor is full',
            'Use or rearrange the furniture already here.',
          );
        s.cash -= item.price;
        s.furniture.push({
          id: `furniture-${s.serial++}`,
          kind: action.kind,
          col: action.col,
          row: action.row,
          rotation: action.rotation,
        });
        this.assignDesks();
        return this.result(true, `${item.name} installed`, item.description);
      }
      case 'move': {
        const f = s.furniture.find((f) => f.id === action.id);
        if (!f)
          return this.result(false, 'Item not found', 'Choose a piece of furniture in the studio.');
        const check = this.canPlace(f.kind, action.col, action.row, action.rotation, f.id);
        if (!check.ok) return this.result(false, 'Keep the studio walkable', check.reason);
        Object.assign(f, { col: action.col, row: action.row, rotation: action.rotation });
        return this.result(
          true,
          'A better place for it',
          'The new layout keeps every item accessible.',
        );
      }
      case 'sell': {
        const f = s.furniture.find((f) => f.id === action.id);
        if (!f)
          return this.result(false, 'Item not found', 'Choose a piece of furniture in the studio.');
        if (
          f.kind === 'meeting' &&
          this.count('meeting') === 1 &&
          s.life.sessions.some((x) => x.kind === 'mediation' || x.kind === 'project-review')
        )
          return this.result(
            false,
            'The table is in use',
            'Finish the scheduled conversation or client review before selling the last meeting table.',
          );
        if (
          f.kind === 'meeting' &&
          this.count('meeting') === 1 &&
          s.stories?.moments.some((m) => m.place === 'meeting' && m.ends > now(s))
        )
          return this.result(
            false,
            'The conversation needs its table',
            'Let the client conversation finish before removing the last meeting table.',
          );
        if (f.kind === 'desk' && this.count('desk') <= s.workers.length)
          return this.result(
            false,
            'Every person needs a seat',
            'Only spare workstations can be sold.',
          );
        const amount = Math.round(CATALOG[f.kind].price * 0.6);
        s.furniture = s.furniture.filter((x) => x.id !== f.id);
        s.cash += amount;
        this.assignDesks();
        return this.result(
          true,
          'Furniture sold',
          `${money(amount)} recovered: 60% of the purchase price.`,
        );
      }
      case 'hire': {
        const c = CANDIDATES.find((c) => c.id === action.id);
        if (!c || s.workers.some((w) => w.id === action.id))
          return this.result(
            false,
            'Candidate unavailable',
            'This person is already on your team or is not in the candidate pool.',
          );
        const storyReason = studioStoryCandidateReason(s, action.id);
        if (storyReason)
          return this.result(false, 'This engagement is still underway', storyReason);
        if (s.workers.length >= this.count('desk'))
          return this.result(
            false,
            'Build a workstation first',
            'Each person needs their own desk before joining the studio.',
          );
        if (s.cash < c.hireFee)
          return this.result(
            false,
            'Not enough cash',
            `${c.name} needs a ${money(c.hireFee)} signing fee.`,
          );
        s.cash -= c.hireFee;
        const returning = s.life.alumni.find((w) => w.id === c.id);
        s.workers.push({ ...clone(returning ?? c), projectId: null, deskId: null, onBreak: false });
        s.life.alumni = s.life.alumni.filter((w) => w.id !== c.id);
        this.assignDesks();
        syncCareers(s, this.careerLog);
        const salary = s.workers.find((w) => w.id === c.id)!.salary;
        this.addLog(
          `${c.name} joined the studio`,
          `${c.role}. ${money(salary)} per day. Assign a project to put their skills to work.`,
          'good',
        );
        return this.result(
          true,
          `Welcome, ${c.name}`,
          `Paid ${money(c.hireFee)}. Salary ${money(salary)} per day; assign their first project.`,
        );
      }
      case 'dismiss': {
        const w = s.workers.find((w) => w.id === action.id);
        if (!w || w.founder)
          return this.result(
            false,
            'The founder stays',
            'You can only dismiss hired team members.',
          );
        if (this.busy(w.id))
          return this.result(
            false,
            'Let the session finish',
            'A scheduled participant cannot be dismissed mid-session.',
          );
        if (s.cash < w.salary)
          return this.result(
            false,
            'Honor the final paycheck',
            `Keep ${money(w.salary)} available for one day of severance.`,
          );
        s.cash -= w.salary;
        this.archive(w);
        s.workers = s.workers.filter((x) => x.id !== w.id);
        for (const other of s.workers) other.morale = clamp(other.morale - 4);
        this.addLog(
          `${w.name} moved on`,
          `Paid ${money(w.salary)} in severance. Reassign any unfinished work.`,
          'info',
        );
        return this.result(
          true,
          `${w.name} has left`,
          `${money(w.salary)} severance paid. Team morale −4.`,
        );
      }
      case 'assign': {
        const w = s.workers.find((w) => w.id === action.workerId);
        if (!w || !w.deskId)
          return this.result(false, 'Worker unavailable', 'Choose someone with a workstation.');
        if (this.busy(w.id))
          return this.result(
            false,
            'Their assignment is held',
            'Wait for the scheduled session to finish before changing their assignment.',
          );
        if (
          action.projectId !== null &&
          !s.projects.some((p) => p.id === action.projectId && p.status === 'active')
        )
          return this.result(
            false,
            'Choose active work',
            'This project is not accepting more work.',
          );
        w.projectId = action.projectId;
        w.onBreak = false;
        return this.result(
          true,
          action.projectId ? `${w.name} is on it` : `${w.name} is available`,
          action.projectId
            ? 'Work progresses while the studio clock is running.'
            : 'They will recover a little fatigue while unassigned.',
        );
      }
      case 'break': {
        const w = s.workers.find((w) => w.id === action.workerId);
        if (!w) return this.result(false, 'Worker unavailable', 'Choose someone on your team.');
        if (this.busy(w.id))
          return this.result(
            false,
            'Their break status is held',
            'Wait for the scheduled session to finish before changing their break.',
          );
        w.onBreak = !w.onBreak;
        return this.result(
          true,
          w.onBreak ? `${w.name} is taking a break` : `${w.name} is back`,
          w.onBreak
            ? 'Their assignment is held. Fatigue falls and morale recovers while the clock runs.'
            : 'Their existing assignment resumes automatically.',
        );
      }
      case 'policy': {
        if (!['balanced', 'crunch', 'craft'].includes(action.policy))
          return this.result(false, 'Unknown policy', 'Choose balanced, craft or crunch.');
        s.policy = action.policy;
        return this.result(
          true,
          `${action.policy[0].toUpperCase() + action.policy.slice(1)} is the priority`,
          action.policy === 'balanced'
            ? 'Standard speed, quality and fatigue.'
            : action.policy === 'crunch'
              ? '32% faster work, −8 quality, faster fatigue and −8 overnight morale.'
              : '20% slower work, +8 quality, gentler fatigue and +4 overnight morale.',
        );
      }
      case 'bid': {
        if (
          !['lean', 'full', 'premium'].includes(action.scope) ||
          !['value', 'balanced', 'quality'].includes(action.approach)
        )
          return this.result(false, 'Choose an offer', 'Select a valid scope and approach.');
        const b = s.briefs.find((b) => b.id === action.briefId),
          preview = this.previewBid(action.briefId, action.scope, action.approach);
        if (!b || !preview)
          return this.result(false, 'Brief unavailable', 'Choose one of today’s available briefs.');
        if (
          (b.flagship && s.delivered < 2) ||
          b.closes <= now(s) ||
          s.projects.filter(live).length >= 3 ||
          b.requirements.some((r) => !this.has(r))
        )
          return this.result(false, 'Not ready to bid', preview.reason);
        s.briefs = s.briefs.filter((x) => x.id !== b.id);
        const rival = s.life.rivals.find((r) => r.name === b.rival);
        if (rival) {
          if (preview.wins) rival.lost++;
          else rival.won++;
        }
        if (!preview.wins) {
          s.rivalWins++;
          s.reputation = clamp(s.reputation - 1);
          this.addLog(
            `${b.rival} won the pitch`,
            `${preview.score} against ${preview.rivalScore}. ${b.title} went elsewhere; reputation −1.`,
            'bad',
          );
          return this.result(
            false,
            'The rival won this brief',
            `Your score ${preview.score}; ${b.rival} scored ${preview.rivalScore}. The brief is closed.`,
          );
        }
        const p: StudioProject = {
          id: `project-${s.serial++}`,
          brief: clone(b),
          scope: action.scope,
          approach: action.approach,
          workDone: 0,
          workTotal: preview.work,
          qualitySum: 0,
          qualityWeight: 0,
          deadline: now(s) + preview.deadlineDays * DAY,
          fee: preview.fee,
          requiredQuality: preview.quality,
          status: 'active',
          rework: 0,
          manualDay: 0,
          ...(b.flagship
            ? { production: this.newProduction(preview.work, preview.quality, b.skill) }
            : {}),
        };
        s.projects.push(p);
        s.projects = s.projects.filter(live).concat(s.projects.filter((p) => !live(p)).slice(-80));
        const free = s.workers
          .filter((w) => !w.projectId && !w.onBreak && !this.busy(w.id))
          .sort(
            (a, b) =>
              b.skills[this.currentStage(p)?.skill ?? p.brief.skill] -
              a.skills[this.currentStage(p)?.skill ?? p.brief.skill],
          );
        if (free[0]) free[0].projectId = p.id;
        this.addLog(
          'The studio won a new commission',
          `${b.client}: ${money(p.fee)}, ${p.workTotal} work, target ${p.requiredQuality} quality. ${preview.score} beat ${preview.rivalScore}.`,
          'good',
        );
        return this.result(
          true,
          'The client chose your studio',
          `${money(p.fee)} commission. ${free[0] ? `${free[0].name} is assigned automatically.` : 'Assign a team member before work begins.'}`,
        );
      }
      case 'deliver': {
        const p = s.projects.find((p) => p.id === action.projectId);
        if (!p || p.status !== 'review')
          return this.result(
            false,
            'Finish the work first',
            'Only a completed, undelivered project can be signed off.',
          );
        if (now(s) >= p.deadline) {
          this.expireProjects();
          return this.result(false, 'The deadline passed', 'The client has already moved on.');
        }
        const quality = this.projectQuality(p);
        if (p.production && !p.production.stages.every((x) => x.status === 'signed'))
          return this.result(
            false,
            'Every phase needs approval',
            'Meet the client and sign every phase before final delivery.',
          );
        if (!p.production && quality + 1e-6 < p.requiredQuality)
          return this.result(
            false,
            'The quality promise is not met',
            `${Math.round(quality)} quality; ${p.requiredQuality} promised. Rework with a stronger specialist or craft policy.`,
          );
        const payment = Math.max(0, p.fee - (p.production?.paid ?? 0));
        p.status = 'delivered';
        s.cash += payment;
        s.revenue += payment;
        s.dayRevenue += payment;
        if (p.production) p.production.paid = p.fee;
        s.delivered++;
        const rep = 2 + Math.max(0, Math.min(2, Math.floor((quality - p.requiredQuality) / 7)));
        s.reputation = clamp(s.reputation + rep);
        const client = this.client(p.brief.client);
        if (client) {
          client.trust = clamp(
            client.trust +
              6 +
              Math.max(0, Math.min(4, Math.floor((quality - p.requiredQuality) / 4))),
          );
          client.delivered++;
          client.lastDeliveryDay = s.day;
        }
        this.projectBonds(p, 4);
        for (const w of s.workers) {
          if ((p.contributions?.[w.id] ?? 0) >= 5) {
            w.morale = clamp(w.morale + 5);
            if (w.trait === 'Quick learner')
              w.skills[p.brief.skill] = Math.min(10, w.skills[p.brief.skill] + 0.25);
          }
        }
        this.releaseProject(p.id);
        this.addLog(
          'A promise kept',
          `${p.brief.client} paid ${money(payment)}${p.production ? ` final balance (${money(p.fee)} total)` : ''}. ${Math.round(quality)} quality; reputation +${rep}.`,
          'good',
        );
        recordStudioStoryDelivery(s, p);
        if (this.goalsMet() && !s.wonCelebrated) {
          s.phase = 'won';
          this.addLog(
            'Your studio made it',
            'Eight deliveries, $8,000 revenue and 65 reputation: you reached every launch goal.',
            'good',
          );
        }
        return this.result(
          true,
          'Delivered and paid',
          `${money(payment)} received. Reputation +${rep}.`,
        );
      }
      case 'rework': {
        const p = s.projects.find((p) => p.id === action.projectId);
        if (!p || p.status !== 'review')
          return this.result(
            false,
            'Finish a first version',
            'Rework opens when the existing version is complete.',
          );
        if (p.rework >= 3)
          return this.result(
            false,
            'Three review rounds are enough',
            'Deliver if the promise is met, or make room for other work.',
          );
        if (p.production) {
          const stage = p.production.stages.at(-1)!;
          if (stage.revisions >= 3)
            return this.result(
              false,
              'Three handover drafts are enough',
              'The final phase has used its three revision rounds. Deliver the signed version or release the deadline.',
            );
          const extra = Math.max(12, Math.ceil(stage.workTotal * 0.25));
          stage.workTotal += extra;
          stage.qualitySum *= 0.45;
          stage.qualityWeight *= 0.45;
          stage.status = 'working';
          stage.revisions = Math.min(3, stage.revisions + 1);
          p.rework++;
          p.status = 'active';
          this.syncProduction(p);
          return this.result(
            true,
            'Handover revision scheduled',
            `${extra} people work added; earlier handover quality counts at 45%. Signed earlier phases and payments stay intact.`,
          );
        }
        const extra = Math.max(20, Math.ceil(p.brief.work * 0.3));
        p.workTotal += extra;
        p.qualitySum *= 0.45;
        p.qualityWeight *= 0.45;
        p.rework++;
        p.status = 'active';
        this.addLog(
          'A better second draft',
          `${p.brief.title}: ${extra} more work. Earlier quality counts at 45% weight; the deadline stays put.`,
          'info',
        );
        return this.result(
          true,
          'Rework scheduled',
          `${extra} work added. Put a rested specialist on it; craft policy adds 8 quality.`,
        );
      }
      case 'negotiate': {
        const p = s.projects.find((p) => p.id === action.projectId);
        if (!p || !live(p))
          return this.result(false, 'No live agreement', 'Choose a current project.');
        if (s.logs.some((x) => x.id === `negotiated-${p.id}`))
          return this.result(
            false,
            'The extension is already used',
            'Each client grants one extension per commission.',
          );
        const client = this.client(p.brief.client);
        if (client) client.trust = clamp(client.trust - 3);
        p.deadline += DAY;
        p.fee = (p.production?.paid ?? 0) + Math.round((p.fee - (p.production?.paid ?? 0)) * 0.9);
        s.reputation = clamp(s.reputation - 2);
        this.addLog(
          'An honest deadline conversation',
          `${p.brief.client} agreed to one extra working day for 10% less of the unpaid commission. Reputation −2.`,
          'info',
          `negotiated-${p.id}`,
        );
        return this.result(
          true,
          'One extra working day',
          'Deadline +480 minutes, unpaid commission −10%, reputation −2.',
        );
      }
      case 'manual': {
        const p = s.projects.find((p) => p.id === action.projectId),
          founder = s.workers.find((w) => w.founder);
        if (!p || !this.acceptsWork(p) || !founder)
          return this.result(
            false,
            'Choose unfinished production',
            'The founder can contribute only while a phase is actively accepting work. Resolve its approval or scope decision first.',
          );
        if (this.busy(founder.id))
          return this.result(
            false,
            'Your founder is in a session',
            'Finish the scheduled session before starting hands-on work.',
          );
        if (!Number.isFinite(action.quality) || action.quality < 0 || action.quality > 1)
          return this.result(
            false,
            'Invalid challenge result',
            'Finish a hands-on challenge to contribute.',
          );
        if (p.manualDay === s.day)
          return this.result(
            false,
            'You already led this work today',
            'One hands-on contribution per project per day.',
          );
        if (s.minute > DAY - 60 || p.deadline <= now(s) + 60)
          return this.result(
            false,
            'Leave time to do it well',
            'This contribution needs 60 office minutes before closing and before the deadline.',
          );
        const stage = this.currentStage(p),
          skill = stage?.skill ?? p.brief.skill,
          prior = founder.projectId;
        founder.projectId = null;
        p.manualDay = s.day;
        const output = 14 + founder.skills[skill] * 1.3 + action.quality * 5,
          quality = clamp(50 + action.quality * 45 + (s.policy === 'craft' ? 5 : 0), 20, 99);
        let credited = 0;
        this.advanceTime(60, () => {
          credited = this.creditWork(p, founder, output, quality, stage?.id);
          founder.fatigue = clamp(founder.fatigue + 10);
          founder.morale = clamp(founder.morale - 1);
        });
        founder.projectId =
          prior && s.projects.some((x) => x.id === prior && x.status === 'active') ? prior : null;
        return this.result(
          true,
          credited ? 'Your contribution is in' : 'Your team finished the phase first',
          `${Math.round(credited)} work credited at ${Math.round(quality)} quality. 60 minutes used; work never crosses a client approval gate.`,
        );
      }
      case 'incident':
        return this.resolveIncident(action.optionId);
      case 'expand': {
        if (s.expansion >= 2)
          return this.result(
            false,
            'Room for the whole studio',
            'You already have the largest floor plan.',
          );
        const required = s.expansion === 0 ? 2 : 6,
          price = s.expansion === 0 ? 700 : 1400;
        if (s.delivered < required)
          return this.result(
            false,
            'Earn a larger lease',
            `Deliver ${required} commissions before expanding.`,
          );
        if (s.cash < price)
          return this.result(
            false,
            'Keep the deposit ready',
            `The larger floor costs ${money(price)}.`,
          );
        s.cash -= price;
        s.expansion = (s.expansion + 1) as 1 | 2;
        return this.result(
          true,
          'Room to grow',
          `Your floor is now ${GRID[s.expansion][0]} × ${GRID[s.expansion][1]}. Daily rent is ${money(this.rent())}.`,
        );
      }
      default:
        return this.result(false, 'Unknown action', 'Choose a studio control.');
    }
  }
  private startSession(
    action: Extract<StudioAction, { type: 'train' | 'bond-session' | 'client-care' }>,
  ): StudioResult {
    const s = this.state;
    let duration = 60,
      cost = 90,
      ids: string[] = [],
      kind: StudioSession['kind'] = 'training',
      skill: StudioSkill | undefined,
      clientName: string | undefined;
    if (action.type === 'train') {
      const w = s.workers.find((w) => w.id === action.workerId);
      if (!w || !w.deskId || !SKILLS.includes(action.skill))
        return this.result(
          false,
          'Choose a training plan',
          'Select someone with a workstation and a valid skill.',
        );
      if (
        w.skills[action.skill] >= 10 &&
        !s.careers.some(
          (c) =>
            c.workerId === w.id &&
            c.request?.status === 'promised' &&
            c.request.kind === 'training' &&
            c.request.skill === action.skill,
        )
      )
        return this.result(
          false,
          'Already a master',
          'That skill has reached 10. Choose another discipline.',
        );
      if (s.life.trainingDays[w.id] === s.day)
        return this.result(
          false,
          'Let the learning settle',
          'Each person can train once per office day.',
        );
      ids = [w.id];
      skill = action.skill;
    } else if (action.type === 'bond-session') {
      kind = 'mediation';
      duration = 45;
      cost = 60;
      ids = [action.workerA, action.workerB];
      if (ids[0] === ids[1] || ids.some((id) => !s.workers.some((w) => w.id === id)))
        return this.result(
          false,
          'Choose two colleagues',
          'Both people must currently work at your studio.',
        );
      if (!this.has('meeting'))
        return this.result(
          false,
          'A place to talk',
          'Install a meeting table before scheduling a team conversation.',
        );
      if (this.bond(ids[0], ids[1])?.lastSocialDay === s.day)
        return this.result(
          false,
          'Give it time',
          'This pair already has a conversation scheduled or completed today.',
        );
    } else {
      kind = 'client-care';
      duration = 30;
      cost = 60;
      clientName = action.client;
      const c = this.client(clientName),
        founder = s.workers.find((w) => w.founder);
      if (!c || c.delivered < 1 || !founder)
        return this.result(
          false,
          'Build a real relationship first',
          'Follow-ups open after your studio successfully delivers a commission for that client.',
        );
      if (c.trust >= 70)
        return this.result(
          false,
          'The work speaks for itself',
          'Client care raises trust to 70. Exceptional deliveries can take it further.',
        );
      if (c.lastContactDay > 0 && s.day - c.lastContactDay < 3)
        return this.result(
          false,
          'Give the client room',
          'A personal follow-up is available once every three office days.',
        );
      ids = [founder.id];
    }
    if (ids.some((id) => this.busy(id)))
      return this.result(
        false,
        'A session is already underway',
        'These participants must finish their current session first.',
      );
    const departure = s.stories?.arcs.find(
      (a) =>
        a.kind === 'offer' &&
        a.status === 'waiting' &&
        a.step === 2 &&
        a.path.includes('leave') &&
        ids.includes(a.workerId) &&
        a.nextAt <= now(s) + duration,
    );
    if (departure)
      return this.result(
        false,
        'The handover must respect the departure',
        'This person has already agreed to leave before this session would finish. Schedule someone staying at the studio.',
      );
    if (s.minute + duration > DAY)
      return this.result(
        false,
        'Leave time before closing',
        `This session needs ${duration} office minutes before 17:00.`,
      );
    if (s.cash < cost)
      return this.result(false, 'Keep the session funded', `This session costs ${money(cost)}.`);
    s.cash -= cost;
    const session: StudioSession = {
      id: `session-${s.serial++}`,
      kind,
      workerIds: ids,
      starts: now(s),
      ends: now(s) + duration,
      ...(skill ? { skill } : {}),
      ...(clientName ? { client: clientName } : {}),
    };
    s.life.sessions.push(session);
    if (kind === 'training') s.life.trainingDays[ids[0]] = s.day;
    if (kind === 'mediation') {
      const bond = this.bond(ids[0], ids[1]);
      if (bond) bond.lastSocialDay = s.day;
    }
    if (kind === 'client-care') {
      const client = this.client(clientName!);
      if (client) client.lastContactDay = s.day;
    }
    const names = ids.map((id) => s.workers.find((w) => w.id === id)!.name).join(' and '),
      title =
        kind === 'training'
          ? 'Training is on the calendar'
          : kind === 'mediation'
            ? 'A conversation has time to happen'
            : 'A client follow-up is booked';
    const message = `${money(cost)} paid. ${names} ${ids.length === 1 ? 'is' : 'are'} occupied for ${duration} office minutes. Assignments and break status are held; the rest of the studio keeps working.`;
    this.addLog(title, message, 'info');
    return this.result(true, title, message);
  }
  private restoreProduction(value: unknown, p: StudioProject) {
    const raw = obj(value),
      production = this.newProduction(p.workTotal, p.requiredQuality, p.brief.skill),
      items = Array.isArray(raw.stages) ? raw.stages : [];
    production.paid = finite(raw.paid, 0, 0, p.fee);
    let gate = false;
    production.stages = production.stages.map((base, i) => {
      const x = obj(items[i]),
        total = finite(x.workTotal, base.workTotal, 1, 1800),
        done = finite(x.workDone, 0, 0, total),
        weight = finite(x.qualityWeight, done, 0, 1800);
      const stage: StudioStage = {
        ...base,
        workTotal: total,
        workDone: done,
        qualityWeight: weight,
        qualitySum: finite(x.qualitySum, 0, 0, weight * 100),
        requiredQuality: finite(x.requiredQuality, base.requiredQuality, 20, 99),
        revisions: integer(x.revisions, 0, 0, 3),
        conceded: x.conceded === true,
      };
      if (!gate && x.status === 'signed') {
        stage.status = 'signed';
        stage.workDone = total;
      } else if (!gate) {
        gate = true;
        stage.status = done >= total - 1e-7 ? 'approval' : 'working';
      } else {
        stage.status = 'locked';
        stage.workDone = 0;
        stage.qualitySum = 0;
        stage.qualityWeight = 0;
      }
      return stage;
    });
    const change = obj(raw.change);
    if (production.stages[0].status === 'signed') {
      production.change = {
        title: 'The client sees a bigger opportunity',
        body: 'The approved direction prompted a second launch format. Decide who pays for the extra production.',
        work: 30,
        fee: 400,
        status: oneOf(change.status, ['pending', 'paid', 'protect', 'absorb'], 'pending'),
      };
      // Once production was signed, its scope decision is historical; never replay it on load.
      if (production.stages[1].status === 'signed' && production.change.status === 'pending')
        production.change.status = 'protect';
    }
    p.production = production;
    this.syncProduction(p);
    if (live(p))
      p.status = production.stages.every((x) => x.status === 'signed') ? 'review' : 'active';
    if (p.status === 'delivered') production.paid = p.fee;
  }
  private restoreLife(value: unknown, s: StudioData): StudioLife {
    const raw = obj(value),
      life = newLife();
    const hasLife = raw.version === 1;
    for (const c of life.clients) {
      const x = obj(
        (Array.isArray(raw.clients) ? raw.clients : []).find(
          (v: unknown) => obj(v).name === c.name,
        ),
      );
      if (hasLife) {
        c.trust = finite(x.trust, 50, 0, 100);
        c.delivered = integer(x.delivered, 0, 0, 100000);
        c.lost = integer(x.lost, 0, 0, 100000);
        c.lastDeliveryDay = integer(x.lastDeliveryDay, 0, 0, s.day);
        c.lastContactDay = integer(x.lastContactDay, 0, 0, s.day);
        c.invitationDay = integer(x.invitationDay, 0, 0, s.day);
      } else {
        const projects = s.projects.filter((p) => p.brief.client === c.name);
        c.delivered = projects.filter((p) => p.status === 'delivered').length;
        c.lost = projects.filter((p) => p.status === 'lost').length;
        c.trust = clamp(50 + c.delivered * 6 - c.lost * 14);
        c.lastDeliveryDay = c.delivered ? s.day : 0;
      }
    }
    for (const rival of life.rivals) {
      const x = obj(
        (Array.isArray(raw.rivals) ? raw.rivals : []).find((v: unknown) => obj(v).id === rival.id),
      );
      rival.momentum = finite(x.momentum, 0, -4, 8);
      rival.won = integer(x.won, 0, 0, 100000);
      rival.lost = integer(x.lost, 0, 0, 100000);
      rival.lastMove = str(x.lastMove, rival.lastMove, 200);
    }
    life.lastRivalDay = integer(raw.lastRivalDay, s.day, 1, s.day);
    for (const b of life.bonds) {
      const x = obj(
        (Array.isArray(raw.bonds) ? raw.bonds : []).find((v: unknown) => {
          const x = obj(v);
          return (x.a === b.a && x.b === b.b) || (x.a === b.b && x.b === b.a);
        }),
      );
      b.trust = finite(x.trust, b.trust, 0, 100);
      b.sharedMinutes = finite(x.sharedMinutes, 0, 0, 1e8);
      b.lastSocialDay = integer(x.lastSocialDay, 0, 0, s.day);
    }
    for (const id of WORKER_IDS) {
      const day = integer(obj(raw.trainingDays)[id], 0, 0, s.day);
      if (day) life.trainingDays[id] = day;
    }
    const alumniIds = new Set(s.workers.map((w) => w.id));
    for (const item of (Array.isArray(raw.alumni) ? raw.alumni : []).slice(0, 8)) {
      const x = obj(item),
        base = CANDIDATES.find((w) => w.id === x.id);
      if (!base || alumniIds.has(base.id)) continue;
      alumniIds.add(base.id);
      const skills = { ...base.skills };
      for (const k of SKILLS)
        skills[k] = finite(obj(x.skills)[k], base.skills[k], base.skills[k], 10);
      life.alumni.push({
        ...clone(base),
        salary: finite(x.salary, base.salary, base.salary, 100000),
        skills,
        morale: finite(x.morale, 78, 0, 100),
        fatigue: finite(x.fatigue, 8, 0, 100),
        warningDays: integer(x.warningDays, 0, 0, 3),
      });
    }
    const busy = new Set<string>(),
      sessionIds = new Set<string>();
    for (const item of (Array.isArray(raw.sessions) ? raw.sessions : []).slice(0, 9)) {
      const x = obj(item),
        kind = x.kind;
      if (!['training', 'mediation', 'client-care', 'project-review'].includes(kind)) continue;
      const ids = (Array.isArray(x.workerIds) ? x.workerIds : []).filter(
        (id: unknown) => typeof id === 'string' && s.workers.some((w) => w.id === id),
      );
      if (
        (kind === 'project-review'
          ? ![1, 2].includes(ids.length)
          : ids.length !== (kind === 'mediation' ? 2 : 1)) ||
        new Set(ids).size !== ids.length ||
        ids.some((id: string) => busy.has(id))
      )
        continue;
      const duration = kind === 'training' ? 60 : kind === 'mediation' ? 45 : 30,
        start = finite(x.starts, -1, 0, now(s)),
        end = finite(x.ends, -1, 0, s.day * DAY);
      if (
        start < (s.day - 1) * DAY ||
        Math.abs(end - start - duration) > 1e-6 ||
        end <= now(s) ||
        (s.phase !== 'playing' && !(s.phase === 'won' && s.minute < DAY))
      )
        continue;
      if (kind === 'training' && !SKILLS.includes(x.skill)) continue;
      if (
        (kind === 'mediation' || kind === 'project-review') &&
        !s.furniture.some((f) => f.kind === 'meeting')
      )
        continue;
      const client =
        kind === 'client-care'
          ? life.clients.find((c) => c.name === x.client && c.delivered > 0)
          : undefined;
      if (kind === 'client-care' && (!client || ids[0] !== 'founder')) continue;
      const project =
        kind === 'project-review'
          ? s.projects.find(
              (p) => p.id === x.projectId && p.status === 'active' && p.deadline > end,
            )
          : undefined;
      const stage = project?.production?.stages.find(
        (stage) => stage.id === x.stageId && stage.status === 'approval',
      );
      if (kind === 'project-review' && (!project || !stage || ids[0] !== 'founder')) continue;
      const id = str(x.id, `session-${s.serial++}`, 80);
      if (sessionIds.has(id)) continue;
      sessionIds.add(id);
      for (const id of ids) busy.add(id);
      life.sessions.push({
        id,
        kind,
        workerIds: ids,
        starts: start,
        ends: end,
        ...(kind === 'training' ? { skill: x.skill } : {}),
        ...(client ? { client: client.name } : {}),
        ...(project && stage ? { projectId: project.id, stageId: stage.id } : {}),
      });
      if (kind === 'training') life.trainingDays[ids[0]] = s.day;
      if (kind === 'mediation') {
        const bond = life.bonds.find((b) => ids.includes(b.a) && ids.includes(b.b));
        if (bond) bond.lastSocialDay = s.day;
      }
      if (client) client.lastContactDay = s.day;
    }
    return life;
  }
  private restore(value: unknown, name?: string): StudioData {
    const defaults = fresh(name),
      raw = obj(value);
    if (!Object.keys(raw).length) return defaults;
    const s: StudioData = {
      ...defaults,
      name: str(raw.name, defaults.name, 48),
      seed: integer(raw.seed, 74019, 0, 0x7fffffff),
      day: integer(raw.day, 1, 1, 10000),
      minute: finite(raw.minute, 0, 0, DAY),
      phase: oneOf(raw.phase, ['playing', 'review', 'won', 'closed'], 'playing'),
      cash: finite(raw.cash, 1400, -100000, 1e8),
      reputation: finite(raw.reputation, 38, 0, 100),
      delivered: integer(raw.delivered, 0, 0, 100000),
      missed: integer(raw.missed, 0, 0, 100000),
      revenue: finite(raw.revenue, 0, 0, 1e9),
      debt: finite(raw.debt, 0, 0, 1560),
      debtUsed: raw.debtUsed === true || finite(raw.debt, 0) > 0,
      expansion: integer(raw.expansion, 0, 0, 2) as 0 | 1 | 2,
      policy: oneOf(raw.policy, ['balanced', 'crunch', 'craft'], 'balanced'),
      serial: integer(raw.serial, 1, 1, 1e9),
      dayRevenue: finite(raw.dayRevenue, 0, 0, 1e8),
      rivalWins: integer(raw.rivalWins, 0),
      wonCelebrated: raw.wonCelebrated === true,
    };
    const ids = new Set<string>();
    s.furniture = [];
    for (const item of (Array.isArray(raw.furniture) ? raw.furniture : defaults.furniture).slice(
      0,
      60,
    )) {
      const x = obj(item),
        kind = oneOf(x.kind, Object.keys(CATALOG) as StudioFurnitureKind[], 'desk'),
        id = str(x.id, `restored-${s.serial++}`, 80);
      if (ids.has(id)) continue;
      const f: StudioFurniture = {
        id,
        kind,
        col: integer(x.col, 0, 0, 9),
        row: integer(x.row, 0, 0, 7),
        rotation: x.rotation === 1 ? 1 : 0,
      };
      if (this.layoutValid([...s.furniture, f], s.expansion).ok) {
        s.furniture.push(f);
        ids.add(id);
      }
    }
    if (!s.furniture.some((f) => f.kind === 'desk')) s.furniture = clone(defaults.furniture);
    const known = new Set<string>();
    s.workers = [];
    for (const item of (Array.isArray(raw.workers) ? raw.workers : defaults.workers).slice(0, 9)) {
      const x = obj(item);
      const base = x.id === 'founder' ? defaults.workers[0] : CANDIDATES.find((c) => c.id === x.id);
      if (!base || known.has(base.id)) continue;
      known.add(base.id);
      const skills = { ...base.skills };
      for (const skill of SKILLS)
        skills[skill] = finite(obj(x.skills)[skill], skills[skill], skills[skill], 10);
      s.workers.push({
        ...clone(base),
        name: base.name,
        salary: base.founder ? 0 : finite(x.salary, base.salary, base.salary, 100000),
        skills,
        morale: finite(x.morale, 78, 0, 100),
        fatigue: finite(x.fatigue, 8, 0, 100),
        projectId: typeof x.projectId === 'string' ? x.projectId.slice(0, 80) : null,
        deskId: typeof x.deskId === 'string' ? x.deskId.slice(0, 80) : null,
        onBreak: x.onBreak === true,
        warningDays: integer(x.warningDays, 0, 0, 3),
      });
    }
    if (!s.workers.some((w) => w.founder))
      s.workers.unshift({ ...defaults.workers[0], projectId: null, deskId: null });
    // Old or malformed layouts never strand paid staff without enough seats.
    if (s.workers.length > s.furniture.filter((f) => f.kind === 'desk').length)
      s.workers = s.workers
        .sort((a, b) => Number(b.founder) - Number(a.founder))
        .slice(0, s.furniture.filter((f) => f.kind === 'desk').length);
    const brief = (value: unknown): StudioBrief | null => {
      const x = obj(value);
      if (typeof x.id !== 'string' || !SKILLS.includes(x.skill)) return null;
      return {
        id: str(x.id, '', 80),
        client: str(x.client, 'A local client', 60),
        title: str(x.title, 'A new commission', 100),
        description: str(x.description, 'A focused client commission.', 600),
        skill: x.skill,
        work: finite(x.work, 60, 1, 2000),
        fee: finite(x.fee, 700, 1, 100000),
        quality: finite(x.quality, 70, 20, 99),
        deadlineDays: integer(x.deadlineDays, 3, 1, 10),
        closes: finite(x.closes, s.day * DAY, 0, 10000 * DAY),
        rival: str(x.rival, 'Another studio', 50),
        rivalScore: finite(x.rivalScore, 45, 0, 100),
        returning: x.returning === true,
        flagship: x.flagship === true,
        requirements: (Array.isArray(x.requirements) ? x.requirements : [])
          .filter((k: unknown) => typeof k === 'string' && Object.hasOwn(CATALOG, k))
          .slice(0, 6),
      };
    };
    s.briefs = [];
    const briefIds = new Set<string>();
    for (const b of (Array.isArray(raw.briefs) ? raw.briefs : []).slice(0, 4)) {
      const v = brief(b);
      if (v && !briefIds.has(v.id)) {
        briefIds.add(v.id);
        s.briefs.push(v);
      }
    }
    s.projects = [];
    const pids = new Set<string>();
    let activeCount = 0;
    for (const item of (Array.isArray(raw.projects) ? raw.projects : defaults.projects).slice(
      -83,
    )) {
      const x = obj(item),
        b = brief(x.brief);
      if (!b || typeof x.id !== 'string' || pids.has(x.id)) continue;
      let status = oneOf(x.status, ['active', 'review', 'delivered', 'lost'], 'active');
      if ((status === 'active' || status === 'review') && activeCount++ >= 3) status = 'lost';
      const total = finite(x.workTotal, b.work, 1, 3000),
        done = finite(x.workDone, 0, 0, total),
        weight = finite(x.qualityWeight, done, 0, 3000);
      const p: StudioProject = {
        id: str(x.id, '', 80),
        brief: b,
        scope: oneOf(x.scope, ['lean', 'full', 'premium'], 'full'),
        approach: oneOf(x.approach, ['value', 'balanced', 'quality'], 'balanced'),
        workDone: done,
        workTotal: total,
        qualitySum: finite(x.qualitySum, 0, 0, weight * 100),
        qualityWeight: weight,
        deadline: finite(x.deadline, now(s) + DAY * 3, 0, 10010 * DAY),
        fee: finite(x.fee, b.fee, 1, 100000),
        requiredQuality: finite(x.requiredQuality, b.quality, 20, 99),
        status:
          status === 'review' && done < total
            ? 'active'
            : status === 'active' && done >= total
              ? 'review'
              : status,
        rework: integer(x.rework, 0, 0, 3),
        manualDay: integer(x.manualDay, 0, 0, s.day),
        contributions: Object.fromEntries(
          Object.entries(obj(x.contributions))
            .filter(([id]) => WORKER_IDS.includes(id))
            .map(([id, n]) => [id, finite(n, 0, 0, total)]),
        ),
      };
      if (b.flagship && obj(x.production).version === 1) this.restoreProduction(x.production, p);
      s.projects.push(p);
      pids.add(p.id);
    }
    for (const w of s.workers)
      if (!s.projects.some((p) => p.id === w.projectId && live(p))) w.projectId = null;
    s.logs = [];
    const logIds = new Set<string>();
    for (const item of (Array.isArray(raw.logs) ? raw.logs : defaults.logs).slice(0, 120)) {
      const x = obj(item),
        id = str(x.id, `log-${s.serial++}`, 100);
      if (logIds.has(id)) continue;
      logIds.add(id);
      s.logs.push({
        id,
        day: integer(x.day, s.day, 1, s.day),
        title: str(x.title, 'Studio update', 120),
        text: str(x.text, '', 700),
        kind: oneOf(x.kind, ['good', 'bad', 'info'], 'info'),
      });
    }
    s.reviews = [];
    const reviewDays = new Set<number>();
    for (const item of (Array.isArray(raw.reviews) ? raw.reviews : []).slice(0, 120)) {
      const x = obj(item),
        day = integer(x.day, s.day, 1, s.day);
      if (reviewDays.has(day)) continue;
      reviewDays.add(day);
      s.reviews.push({
        day,
        revenue: finite(x.revenue, 0, 0, 1e8),
        wages: finite(x.wages, 0, 0, 1000000),
        rent: finite(x.rent, 85, 0, 100000),
        net: finite(x.net, 0, -1e6, 1e8),
        cash: finite(x.cash, 0, -1e6, 1e8),
        delivered: integer(x.delivered, 0, 0, 100),
        missed: integer(x.missed, 0, 0, 100),
        headline: str(x.headline, 'A day in your studio', 140),
      });
    }
    s.life = this.restoreLife(raw.life, s);
    s.careers = restoreCareers(s, raw.careers);
    // Incident content is regenerated from its day, not trusted as executable save data.
    s.incident = null;
    const inc = obj(raw.incident);
    if (
      typeof inc.id === 'string' &&
      inc.id === `incident-${s.day}` &&
      s.day >= 2 &&
      s.phase === 'playing' &&
      finite(inc.expires, 0) > now(s)
    ) {
      const prior = this.state;
      this.state = s;
      this.spawnIncident();
      this.state = prior;
    }
    if (s.minute >= DAY && s.phase === 'playing') s.phase = 'review';
    for (const id of [
      ...s.furniture.map((f) => f.id),
      ...s.projects.map((p) => p.id),
      ...s.logs.map((l) => l.id),
      ...s.life.sessions.map((x) => x.id),
    ]) {
      const match = /^(?:project|furniture|log|restored|session)-(\d{1,12})$/.exec(id);
      if (match) s.serial = Math.max(s.serial, Number(match[1]) + 1);
    }
    if (
      s.phase === 'won' &&
      !(
        s.delivered >= GOAL.delivered &&
        s.revenue >= GOAL.revenue &&
        s.reputation >= GOAL.reputation
      ) &&
      !s.wonCelebrated
    )
      s.phase = s.minute >= DAY ? 'review' : 'playing';
    return s;
  }
}
