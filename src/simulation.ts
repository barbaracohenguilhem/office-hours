import { type AfterHoursData, sanitizeAfterHours } from './after-hours-state.ts';
import { type Discovery, restoreDiscovery } from './discovery.ts';
import { type DiaryPage, restoreDiary, writeDiary } from './evening-diary.ts';
import { type FirstDay, restoreFirstDay } from './first-day.ts';
/** Office Hours — deterministic career and life simulation. */
import { type FloorData, floorWorkPenalty, sanitizeFloor } from './floor-state.ts';
import { type OfficeLifeData, sanitizeOfficeLife } from './office-life-state.ts';
import { type PersonalData, sanitizePersonalLife } from './personal-life.ts';
import { type PoliticsData, sanitizePolitics } from './politics-state.ts';
import { type PressureData, pressureWorkPenalty, sanitizePressure } from './pressure-state.ts';
import { officeVault } from './save-vault.ts';
import { restoreReactions, type WorldReactions } from './world-reactions.ts';
export type Phase = 'office' | 'home' | 'summary' | 'ending';
export type WorkAction = 'inbox' | 'report' | 'printer' | 'meeting' | 'archive';
export interface Task {
  id: string;
  title: string;
  description: string;
  station: string;
  action: string;
  done: boolean;
  reward: number;
  quality?: number;
  optional?: boolean;
}
export interface DaySummary {
  day: number;
  earned: number;
  completed: number;
  total: number;
  grade: string;
  headline: string;
  reputation: number;
  salary: number;
  bonus: number;
  expenses: number;
  net: number;
  quality: number;
  reputationChange: number;
  career: string;
  energy: number;
  stress: number;
  friends: number;
  leftAt: number;
  baseSalary: number;
  paidFraction: number;
  reputationPay: number;
}
export interface ActionResult {
  ok: boolean;
  title: string;
  message: string;
  money?: number;
  xp?: number;
  quality?: number;
  achievement?: string;
  summary?: DaySummary;
  promotion?: string;
}
export interface DialogueChoice {
  label: string;
  text: string;
  description?: string;
}
export interface Dialogue {
  speaker: string;
  role: string;
  text: string;
  choices: DialogueChoice[];
  npcId?: string;
  relationship?: number;
  alreadySpoken?: boolean;
}
export interface Ending {
  title: string;
  description: string;
  style: string;
  score: number;
  career: string;
  friends: number;
  averageQuality: number;
}
export interface DailyStats {
  coffee: number;
  water: number;
  lunch: number;
  relax: number;
  chatted: string[];
  bonusMoney: number;
  qualityTotal: number;
  qualityCount: number;
  reputationStart: number;
  homeActivities: string[];
  support: number;
  breaks: number;
  homeSpent: number;
}
export interface GameState {
  diary?: DiaryPage[];
  reactions?: WorldReactions;
  discovery?: Discovery;
  firstDay?: FirstDay;
  version: number;
  name: string;
  day: number;
  minute: number;
  phase: Phase;
  money: number;
  xp: number;
  reputation: number;
  energy: number;
  hunger: number;
  stress: number;
  social: number;
  tasks: Task[];
  relations: Record<string, number>;
  inventory: string[];
  completed: number;
  totalEarned: number;
  history: DaySummary[];
  goal: string;
  characterColor: string;
  seed: number;
  endless: boolean;
  focus: 'craft' | 'people' | 'balance';
  dailyStats: DailyStats;
  storyFlags: string[];
  achievements: string[];
  ending: Ending | null;
  perfectTasks: number;
  daysBalanced: number;
  storageAvailable: boolean;
  personalLife?: PersonalData;
  officeLife?: OfficeLifeData;
  politics?: PoliticsData;
  pressure?: PressureData;
  afterHours?: AfterHoursData;
  floor?: FloorData;
}

export const CAREERS = [
  { title: 'New hire', xp: 0, salary: 85 },
  { title: 'Associate', xp: 135, salary: 115 },
  { title: 'Specialist', xp: 330, salary: 155 },
  { title: 'Team lead', xp: 610, salary: 205 },
  { title: 'Department head', xp: 980, salary: 275 },
] as const;

export const UPGRADES: {
  id: string;
  name: string;
  description: string;
  price: number;
  category: 'desk' | 'home' | 'skill';
}[] = [
  {
    id: 'plant',
    name: 'Desk plant',
    description: 'A small witness to your meetings. Every work task adds 2 less stress.',
    price: 70,
    category: 'desk',
  },
  {
    id: 'chair',
    name: 'A chair with lumbar support',
    description: 'Your spine has submitted a request. Work tasks use 25% less energy.',
    price: 155,
    category: 'desk',
  },
  {
    id: 'headphones',
    name: 'Noise-cancelling headphones',
    description: 'Reclaim your focus. Inbox, report and archive quality improve by 5%.',
    price: 120,
    category: 'desk',
  },
  {
    id: 'bed',
    name: 'A truly good mattress',
    description:
      'No more negotiating with the springs. Wake with 16 more energy and 5 less stress.',
    price: 190,
    category: 'home',
  },
  {
    id: 'kitchen',
    name: 'Kitchen essentials',
    description: 'Cook for $5 instead of $12, with a bigger fullness boost and better leftovers.',
    price: 110,
    category: 'home',
  },
  {
    id: 'bike',
    name: 'Secondhand city bike',
    description:
      'Evening exercise takes 30 minutes and restores extra calm. Adds 6 energy next morning.',
    price: 160,
    category: 'home',
  },
  {
    id: 'shortcuts',
    name: 'Practical spreadsheet course',
    description: 'Report, printer and archive tasks take 20% less time. Reports gain 4% quality.',
    price: 175,
    category: 'skill',
  },
  {
    id: 'negotiation',
    name: 'Negotiation workshop',
    description: 'Ask clearly, get paid fairly. Daily salary increases by 12%.',
    price: 225,
    category: 'skill',
  },
];

export const COWORKERS = [
  {
    id: 'maya',
    name: 'Maya',
    role: 'Design lead',
    color: '#cf7860',
    description: 'Thoughtful, overbooked, and allergic to the phrase “make it pop.”',
  },
  {
    id: 'theo',
    name: 'Theo',
    role: 'Data analyst',
    color: '#608daa',
    description: 'Quietly funny. Keeps a spreadsheet of things that do not need spreadsheets.',
  },
  {
    id: 'jules',
    name: 'Jules',
    role: 'Office manager',
    color: '#c6a44d',
    description:
      'Knows who actually fixes things, where the good tea is, and when you need a break.',
  },
  {
    id: 'leon',
    name: 'Leon',
    role: 'Account manager',
    color: '#9275a6',
    description:
      'Charismatic, ambitious, and trying to learn the difference between visible and useful.',
  },
] as const;

const WORK_START = 540;
const WORK_END = 1020;
const HOME_START = 1080;
const HOME_END = 1440;
const NPC_IDS = ['maya', 'theo', 'jules', 'leon', 'boss'];
const WORK: Record<WorkAction, { station: string; minutes: number; energy: number; xp: number }> = {
  inbox: { station: 'desk', minutes: 30, energy: 8, xp: 24 },
  report: { station: 'desk', minutes: 45, energy: 12, xp: 34 },
  printer: { station: 'printer', minutes: 20, energy: 6, xp: 20 },
  meeting: { station: 'meeting', minutes: 40, energy: 9, xp: 30 },
  archive: { station: 'archive', minutes: 25, energy: 7, xp: 24 },
};
const FLAGS = [
  'maya-helped',
  'maya-boundaries',
  'theo-honest',
  'theo-shortcuts',
  'jules-backed',
  'jules-care',
  'leon-shared',
  'leon-honest',
  'boss-ambition',
  'boss-boundaries',
  'boss-people',
];
const ACHIEVEMENTS = [
  'First paycheck',
  'Clean sweep',
  'A little greener',
  'Found your people',
  'Moving up',
  'Quality control',
  'A life outside work',
  'Friday, finally',
  'Office legend',
  'Open-ended contract',
];
const DAY_GOALS = [
  'Learn the office: finish your first five tasks, eat lunch, and meet someone.',
  'Make yourself useful without saying yes to absolutely everything.',
  'Own your work. A good result includes telling the truth about the numbers.',
  'Build a team that can do good work without living in the office.',
  'Finish the launch, share the credit, and decide what success looks like.',
];

const DAY_TASKS: { action: WorkAction; title: string; description: string; reward: number }[][] = [
  [
    {
      action: 'inbox',
      title: 'Welcome to the inbox',
      description:
        'At your desk: sort five messages into Reply, Delegate or Archive. Read who actually needs to act.',
      reward: 16,
    },
    {
      action: 'printer',
      title: 'The printer has opinions',
      description:
        'At the printer: align three print passes. A clean onboarding packet makes a decent first impression.',
      reward: 12,
    },
    {
      action: 'archive',
      title: 'Find the actual final file',
      description:
        'At the archive shelves: put five documents in the right categories. FINAL_final_v7 is not a system.',
      reward: 14,
    },
    {
      action: 'report',
      title: 'Your first real numbers',
      description:
        'At your desk: check the report. Choose the answers supported by the data, even when the graph is attractive.',
      reward: 22,
    },
    {
      action: 'meeting',
      title: 'Learn the names in the room',
      description:
        'In the meeting area: listen and choose useful responses. You do not need to be the loudest person.',
      reward: 18,
    },
  ],
  [
    {
      action: 'inbox',
      title: '“Can you just…”',
      description: 'Separate actual requests from the conversational confetti in your inbox.',
      reward: 19,
    },
    {
      action: 'report',
      title: 'A budget grounded in reality',
      description:
        'Check the project totals before somebody builds a launch plan on a hopeful number.',
      reward: 25,
    },
    {
      action: 'printer',
      title: 'Client handout, no blue streaks',
      description: 'Print a readable client packet. The tiny chart labels were not your idea.',
      reward: 15,
    },
    {
      action: 'meeting',
      title: 'The twelve-minute alignment',
      description: 'Turn vague concerns into decisions, owners and one reasonable next step.',
      reward: 22,
    },
    {
      action: 'archive',
      title: 'Give the shared drive a floor',
      description: 'Sort the team files so your coworkers can find something without asking Jules.',
      reward: 18,
    },
    {
      action: 'inbox',
      title: 'Protect Friday’s calendar',
      description:
        'A second batch has arrived. Triage these requests before the week becomes solid meetings.',
      reward: 19,
    },
  ],
  [
    {
      action: 'report',
      title: 'A forecast is not a wish',
      description:
        'Find what the numbers actually say. An honest forecast is more useful than a confident one.',
      reward: 28,
    },
    {
      action: 'inbox',
      title: 'The client has thoughts',
      description: 'Handle feedback, scheduling noise and a request that belongs to another team.',
      reward: 21,
    },
    {
      action: 'archive',
      title: 'Version-control archaeology',
      description:
        'Put the living documents where people can find them, and the fossils where they belong.',
      reward: 20,
    },
    {
      action: 'meeting',
      title: 'A handover with actual context',
      description:
        'Connect the right people to the right next steps. Nobody can execute “circle back.”',
      reward: 24,
    },
    {
      action: 'printer',
      title: 'Board-pack rescue',
      description:
        'The big packet needs three clean passes. You have become the person who knows the printer.',
      reward: 16,
    },
    {
      action: 'report',
      title: 'Catch the suspicious total',
      description:
        'A second report needs a fresh review. Verify each answer before the numbers travel upstairs.',
      reward: 28,
    },
  ],
  [
    {
      action: 'inbox',
      title: 'The almost-Friday inbox',
      description:
        'Give urgent work a path forward without elevating every exclamation mark into an emergency.',
      reward: 23,
    },
    {
      action: 'report',
      title: 'The launch dashboard',
      description: 'Check the metrics the team will use tomorrow. Useful beats impressive.',
      reward: 31,
    },
    {
      action: 'printer',
      title: 'Leave-behinds that stay aligned',
      description:
        'Prepare the launch materials. For once, “paperless office” is not on the agenda.',
      reward: 18,
    },
    {
      action: 'meeting',
      title: 'Unblock the last mile',
      description: 'Listen for the actual obstacle beneath the busy language.',
      reward: 26,
    },
    {
      action: 'archive',
      title: 'Future-you deserves folders',
      description: 'Make the launch documents navigable. Future-you has enough problems already.',
      reward: 22,
    },
    {
      action: 'meeting',
      title: 'One final, useful rehearsal',
      description:
        'Help the team practise ownership and clear communication before the client arrives.',
      reward: 26,
    },
  ],
  [
    {
      action: 'inbox',
      title: 'Launch morning',
      description: 'Clear the important messages first. The celebratory GIF can wait four minutes.',
      reward: 25,
    },
    {
      action: 'report',
      title: 'The final numbers',
      description:
        'Check the launch figures with the care they deserve. Your reputation is in these cells.',
      reward: 35,
    },
    {
      action: 'printer',
      title: 'One last packet',
      description: 'Give the client the version with all the pages and none of the coffee stains.',
      reward: 20,
    },
    {
      action: 'meeting',
      title: 'The room is yours',
      description: 'Make the launch conversation clear, collaborative and actionable.',
      reward: 30,
    },
    {
      action: 'archive',
      title: 'Close the loop',
      description: 'File the deliverables so the handover is complete after everyone logs off.',
      reward: 24,
    },
    {
      action: 'inbox',
      title: 'Leave a clean handover',
      description: 'Sort the final requests. A useful Friday handover is a gift to Monday.',
      reward: 25,
    },
    {
      action: 'report',
      title: 'What did we learn?',
      description: 'Review the results and leave the next team a report they can trust.',
      reward: 35,
    },
  ],
];

const clamp = (value: number, min = 0, max = 100): number => Math.min(max, Math.max(min, value));
const finite = (value: unknown, fallback: number, min = 0, max = 1_000_000): number =>
  typeof value === 'number' && Number.isFinite(value) ? clamp(value, min, max) : fallback;
const integer = (value: unknown, fallback: number, min = 0, max = 1_000_000): number =>
  Math.floor(finite(value, fallback, min, max));
const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
const safeText = (value: unknown, fallback: string, max = 200): string =>
  typeof value === 'string'
    ? Array.from(value, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
        .join('')
        .trim()
        .slice(0, max) || fallback
    : fallback;
const listOf = (value: unknown, allowed: readonly string[]): string[] =>
  Array.isArray(value)
    ? [
        ...new Set(value.filter((v): v is string => typeof v === 'string' && allowed.includes(v))),
      ].slice(0, allowed.length)
    : [];
const workAction = (value: string): value is WorkAction =>
  Object.prototype.hasOwnProperty.call(WORK, value);

function tasksFor(day: number, seed: number): Task[] {
  const index = (day - 1) % DAY_TASKS.length;
  const source = DAY_TASKS[index];
  // The same saved day produces the same brief. Endless contracts vary their order.
  const offset = day > 5 ? ((day * 17 + seed) >>> 0) % source.length : 0;
  return source.map((_, i) => {
    const task = source[(i + offset) % source.length];
    return {
      ...task,
      id: `d${day}-${task.action}-${i}`,
      title:
        day > 5
          ? `${task.title} · ${['Atlas', 'Orchard', 'Northstar', 'Juniper', 'Signal'][(day + seed) % 5]}`
          : task.title,
      station: WORK[task.action].station,
      done: false,
      reward: task.reward + (day > 5 ? Math.min(15, Math.floor((day - 5) / 3)) : 0),
    };
  });
}

function freshDaily(reputation: number): DailyStats {
  return {
    coffee: 0,
    water: 0,
    lunch: 0,
    relax: 0,
    chatted: [],
    bonusMoney: 0,
    qualityTotal: 0,
    qualityCount: 0,
    reputationStart: reputation,
    homeActivities: [],
    support: 0,
    breaks: 0,
    homeSpent: 0,
  };
}

function freshState(): GameState {
  return {
    version: 1,
    name: 'Alex',
    day: 1,
    minute: WORK_START,
    phase: 'office',
    money: 60,
    xp: 0,
    reputation: 45,
    energy: 88,
    hunger: 82,
    stress: 16,
    social: 52,
    tasks: tasksFor(1, 7429),
    relations: { maya: 20, theo: 20, jules: 20, leon: 20, boss: 20 },
    inventory: [],
    completed: 0,
    totalEarned: 0,
    history: [],
    goal: DAY_GOALS[0],
    characterColor: '#ed6a3e',
    seed: 7429,
    endless: false,
    focus: 'balance',
    dailyStats: freshDaily(45),
    storyFlags: [],
    achievements: [],
    ending: null,
    perfectTasks: 0,
    daysBalanced: 0,
    storageAvailable: true,
  };
}

function validSave(value: unknown): value is Record<string, unknown> {
  const data = record(value);
  return (
    !!data &&
    data.version === 1 &&
    typeof data.day === 'number' &&
    Number.isFinite(data.day) &&
    data.day >= 1 &&
    data.day <= 10000 &&
    ['office', 'home', 'summary', 'ending'].includes(String(data.phase)) &&
    Array.isArray(data.tasks) &&
    typeof data.money === 'number' &&
    Number.isFinite(data.money)
  );
}

function sanitizeSummary(value: unknown): DaySummary | null {
  const data = record(value);
  if (!data || typeof data.day !== 'number' || !Number.isFinite(data.day)) return null;
  const total = integer(data.total, 5, 0, 12);
  const salary = integer(data.salary, 0);
  const bonus = integer(data.bonus, 0);
  const expenses = integer(data.expenses, 35, 0, 35);
  return {
    day: integer(data.day, 1, 1, 10000),
    earned: salary + bonus,
    completed: integer(data.completed, 0, 0, total),
    total,
    grade: ['A+', 'A', 'B', 'C', 'D'].includes(String(data.grade)) ? String(data.grade) : 'C',
    headline: safeText(data.headline, 'Another day in the office.', 240),
    reputation: finite(data.reputation, 45, 0, 100),
    salary,
    bonus,
    expenses,
    net: salary + bonus - expenses,
    quality: finite(data.quality, 0, 0, 1),
    reputationChange: finite(data.reputationChange, 0, -100, 100),
    career: safeText(data.career, 'New hire', 50),
    energy: finite(data.energy, 50, 0, 100),
    stress: finite(data.stress, 50, 0, 100),
    friends: integer(data.friends, 0, 0, 4),
    leftAt: finite(data.leftAt, WORK_END, WORK_START, WORK_END),
    baseSalary: integer(data.baseSalary, integer(data.salary, 0)),
    paidFraction: finite(data.paidFraction, 1, 0, 1),
    reputationPay: integer(data.reputationPay, 0, -1000, 1000),
  };
}

function restore(value: unknown): GameState {
  const state = freshState();
  if (!validSave(value)) return state;
  const data = value;
  state.day = integer(data.day, 1, 1, 10000);
  state.phase = data.phase as Phase;
  state.seed = integer(data.seed, 7429, 0, 0x7fffffff);
  state.name = safeText(data.name, 'Alex', 28);
  state.characterColor =
    typeof data.characterColor === 'string' && /^#[0-9a-f]{6}$/i.test(data.characterColor)
      ? data.characterColor
      : '#ed6a3e';
  state.minute = finite(
    data.minute,
    state.phase === 'home' ? HOME_START : WORK_START,
    state.phase === 'home' ? HOME_START : WORK_START,
    state.phase === 'home' || state.phase === 'ending' ? HOME_END : WORK_END,
  );
  for (const key of ['energy', 'hunger', 'stress', 'social', 'reputation'] as const)
    state[key] = finite(data[key], state[key], 0, 100);
  for (const key of [
    'money',
    'xp',
    'completed',
    'totalEarned',
    'perfectTasks',
    'daysBalanced',
  ] as const)
    state[key] = integer(data[key], state[key], 0, 100_000_000);
  state.inventory = listOf(
    data.inventory,
    UPGRADES.map((item) => item.id),
  );
  state.achievements = listOf(data.achievements, ACHIEVEMENTS);
  state.storyFlags = listOf(data.storyFlags, FLAGS);
  state.discovery = restoreDiscovery(data.discovery, state.day);
  state.reactions = restoreReactions(data.reactions, state.day);
  state.diary = restoreDiary(data.diary, state.day);
  state.firstDay =
    state.day === 1 && state.phase === 'office' ? restoreFirstDay(data.firstDay) : undefined;
  state.focus = data.focus === 'craft' || data.focus === 'people' ? data.focus : 'balance';
  state.endless = data.endless === true;
  const relations = record(data.relations) || {};
  for (const id of NPC_IDS) state.relations[id] = finite(relations[id], 20, 0, 100);
  const sourceTasks = Array.isArray(data.tasks) ? data.tasks.slice(0, 12) : [];
  const seen = new Set<string>();
  state.tasks = sourceTasks.flatMap((item, index): Task[] => {
    const task = record(item);
    if (!task || typeof task.action !== 'string' || !workAction(task.action)) return [];
    const id = safeText(task.id, `d${state.day}-${task.action}-${index}`, 70);
    if (seen.has(id)) return [];
    seen.add(id);
    return [
      {
        id,
        action: task.action,
        station: WORK[task.action].station,
        title: safeText(task.title, 'Finish the assignment', 100),
        description: safeText(task.description, 'Complete the assignment at its station.', 300),
        done: task.done === true,
        reward: integer(task.reward, 18, 0, 100),
        ...(typeof task.quality === 'number' ? { quality: finite(task.quality, 0, 0, 1) } : {}),
        optional: task.optional === true,
      },
    ];
  });
  if (!state.tasks.length) state.tasks = tasksFor(state.day, state.seed);
  const daily = record(data.dailyStats) || {};
  state.dailyStats = freshDaily(state.reputation);
  for (const key of ['coffee', 'water', 'lunch', 'relax'] as const)
    state.dailyStats[key] = integer(
      daily[key],
      0,
      0,
      key === 'lunch' ? 1 : key === 'water' ? 3 : 2,
    );
  state.dailyStats.chatted = listOf(daily.chatted, NPC_IDS);
  state.dailyStats.homeActivities = listOf(daily.homeActivities, ['exercise', 'read', 'cook']);
  const completedTasks = state.tasks.filter((task) => task.done);
  state.dailyStats.bonusMoney = completedTasks.reduce(
    (sum, task) => sum + Math.round(task.reward * (0.25 + (task.quality ?? 0.65) * 0.75)),
    0,
  );
  state.dailyStats.qualityCount = completedTasks.length;
  state.dailyStats.qualityTotal = completedTasks.reduce(
    (sum, task) => sum + (task.quality ?? 0.65),
    0,
  );
  state.dailyStats.reputationStart = finite(daily.reputationStart, state.reputation, 0, 100);
  state.dailyStats.support = finite(daily.support, 0, 0, 0.15);
  state.dailyStats.breaks = integer(daily.breaks, 0, 0, 20);
  state.dailyStats.homeSpent = integer(daily.homeSpent, 0, 0, 1000);
  const history = Array.isArray(data.history) ? data.history : [];
  state.history = history
    .map(sanitizeSummary)
    .filter((v): v is DaySummary => v !== null && v.day <= state.day)
    .filter((v, i, all) => all.findIndex((item) => item.day === v.day) === i)
    .sort((a, b) => a.day - b.day)
    .slice(-60);
  state.goal =
    state.day <= 5
      ? DAY_GOALS[state.day - 1]
      : `Day ${state.day}: build a career and a life you can sustain.`;
  // A saved, already-paid day can never pay a second salary.
  if (state.phase === 'office' && state.history.some((summary) => summary.day === state.day))
    state.phase = 'summary';
  // A damaged summary cannot strand the UI or issue a replacement paycheck.
  if (state.phase === 'summary' && !state.history.some((summary) => summary.day === state.day)) {
    state.phase = 'home';
    state.minute = HOME_START;
  }
  if (state.phase === 'ending' && state.day < 5) {
    state.phase = 'home';
    state.minute = HOME_START;
  }
  const documentedCompleted =
    state.history.reduce((sum, day) => sum + day.completed, 0) +
    (state.history.some((day) => day.day === state.day) ? 0 : completedTasks.length);
  state.completed = Math.max(state.completed, documentedCompleted);
  if (data.personalLife !== undefined)
    state.personalLife = sanitizePersonalLife(
      data.personalLife,
      state.day,
      state.minute,
      state.phase,
    );
  if (data.floor !== undefined)
    state.floor = sanitizeFloor(data.floor, state.day, state.phase, state.minute);
  if (data.afterHours !== undefined)
    state.afterHours = sanitizeAfterHours(data.afterHours, state.day, state.phase);
  if (data.pressure !== undefined)
    state.pressure = sanitizePressure(data.pressure, state.day, state.phase, state.minute);
  else {
    state.pressure = sanitizePressure(undefined, state.day, state.phase, state.minute);
    state.pressure.startsDay = Math.min(10000, state.day + 1);
    state.pressure.nextOfferDay = state.pressure.startsDay;
  }
  if (data.politics !== undefined)
    state.politics = sanitizePolitics(
      data.politics,
      state.day,
      state.phase,
      state.minute,
      state.completed,
    );
  if (state.phase === 'ending') state.ending = makeEnding(state);
  if (data.officeLife !== undefined) {
    state.officeLife = sanitizeOfficeLife(data.officeLife, state.day, state.relations, state.phase);
    if (state.officeLife.day === state.day)
      state.dailyStats.bonusMoney += state.officeLife.storyIncome;
  }
  return state;
}

function careerFor(state: GameState): { title: string; xp: number; salary: number } {
  return state.politics?.director === 'player'
    ? { title: 'Studio director', xp: 0, salary: 325 }
    : [...CAREERS].reverse().find((level) => state.xp >= level.xp) || CAREERS[0];
}

function makeEnding(state: GameState): Ending {
  const firstWeek = state.history.filter((day) => day.day <= 5);
  const total = firstWeek.reduce((sum, day) => sum + day.total, 0);
  const done = firstWeek.reduce((sum, day) => sum + day.completed, 0);
  const averageQuality = firstWeek.length
    ? firstWeek.reduce((sum, day) => sum + day.quality, 0) / firstWeek.length
    : 0;
  const friends = COWORKERS.filter((npc) => state.relations[npc.id] >= 50).length;
  const career = careerFor(state);
  const common = {
    career: career.title,
    friends,
    averageQuality,
    score: Math.round(
      clamp(
        (done / Math.max(1, total)) * 40 +
          averageQuality * 25 +
          friends * 5 +
          state.daysBalanced * 3,
        0,
        100,
      ),
    ),
  };
  if (done <= total * 0.35)
    return {
      ...common,
      title: 'A different kind of fit',
      style: 'The independent spirit',
      description:
        'You learned the office is a place, not an identity. Your first week left a few loose ends, but it also showed you what you want to do differently. Monday is a chance to try your own approach—with lunch included.',
    };
  if (state.daysBalanced >= 3 && done >= total * 0.75)
    return {
      ...common,
      title: 'A life with office hours',
      style: 'The sustainable success',
      description: `You delivered good work and kept a person on the other side of the job. You finish Friday as ${career.title.toLowerCase()}, with routines that can survive Monday. The laptop is closed. The evening belongs to you.`,
    };
  if (friends >= 3 && done >= total * 0.55)
    return {
      ...common,
      title: 'The person people count on',
      style: 'The team builder',
      description: `The launch mattered. So did the people making it happen. ${friends} coworkers now call you a friend, and a week of small acts has made the whole place work better. On Friday someone saves you a seat without asking.`,
    };
  if (averageQuality >= 0.83 && done >= total * 0.8)
    return {
      ...common,
      title: 'Quietly indispensable',
      style: 'The craftsperson',
      description: `Your work holds up when someone looks closely. The numbers are right, the handovers make sense, and your new title—${career.title.toLowerCase()}—is earned. Next week, remember that being reliable also means being rested.`,
    };
  if (state.stress >= 65 || state.energy < 25)
    return {
      ...common,
      title: 'Successful, with a catch',
      style: 'The overachiever',
      description: `You got things done and climbed to ${career.title.toLowerCase()}, but the week followed you home. The promotion is real; so is the need for a life around it. Your next challenge is building a rhythm that does not spend all of you.`,
    };
  return {
    ...common,
    title: 'You found your feet',
    style: 'The rising colleague',
    description: `You arrived as the new person and finished as part of the office. There were good decisions, questionable coffees and work you can point to. ${career.title} is a beginning. You get to choose what comes next.`,
  };
}

interface Impact {
  relation?: number;
  stress?: number;
  energy?: number;
  social?: number;
  reputation?: number;
  xp?: number;
  minutes?: number;
  flag?: string;
  focus?: 'craft' | 'people' | 'balance';
  support?: number;
}
interface InternalChoice extends DialogueChoice {
  impact: Impact;
  reply: string;
}
interface InternalDialogue {
  text: string;
  choices: InternalChoice[];
}
const choice = (
  label: string,
  description: string,
  reply: string,
  impact: Impact,
): InternalChoice => ({ label, text: label, description, reply, impact });

/** Public state is intentionally plain data, so the UI can render and personalize it. */
export class Simulation {
  state: GameState;
  private officeSync?: () => void;

  setOfficeSync(sync: () => void): void {
    this.officeSync = sync;
  }

  constructor(saved?: unknown) {
    this.state = restore(saved);
  }

  getCareer(): { title: string; xp: number; salary: number } {
    return careerFor(this.state);
  }

  /** Useful for the station UI to check time BEFORE opening a minigame. */
  getActionCost(action: string): number {
    if (workAction(action)) {
      let time = WORK[action].minutes;
      if (this.has('shortcuts') && ['report', 'printer', 'archive'].includes(action)) time *= 0.8;
      if (this.state.storyFlags.includes('theo-shortcuts') && action === 'report') time *= 0.9;
      if (this.state.officeLife?.policy === 'craft') time *= 1.1;
      return Math.ceil(time);
    }
    return (
      (
        {
          coffee: 8,
          water: 5,
          lunch: 30,
          relax: 20,
          chat: 15,
          boss: 15,
          exercise: this.has('bike') ? 30 : 45,
          read: 60,
          cook: 45,
          sleep: 0,
        } as Record<string, number>
      )[action] || 0
    );
  }

  tick(realDt: number): ActionResult | null {
    if (this.state.phase !== 'office' || !Number.isFinite(realDt) || realDt <= 0) return null;
    if (this.state.minute >= WORK_END) return this.endDay();
    return this.advanceOffice(realDt);
  }

  /** Evenings advance through deliberate activities, never while reading or exploring. */
  advanceEvening(minutes: number): boolean {
    if (
      this.state.phase !== 'home' ||
      !Number.isFinite(minutes) ||
      minutes < 0 ||
      this.state.minute + minutes > 1440
    )
      return false;
    this.state.minute += minutes;
    this.officeSync?.();
    return true;
  }

  act(action: string, quality = 0.65, target?: string): ActionResult {
    if (['exercise', 'read', 'cook', 'sleep'].includes(action)) return this.homeAction(action);
    if (this.state.phase !== 'office')
      return this.no(
        'The office is closed',
        'Rest at home, review the day, or start your next shift.',
      );
    if (this.state.minute >= WORK_END) return this.endDay();
    if (workAction(action)) return this.work(action, quality);
    if (action === 'chat' || action === 'boss') {
      const id = action === 'boss' ? 'boss' : target || 'jules';
      if (!NPC_IDS.includes(id))
        return this.no('No colleague here', 'Choose Maya, Theo, Jules, Leon or Morgan to talk.');
      if (this.state.dailyStats.chatted.includes(id))
        return this.no(
          'You already caught up today',
          'Give them a little space. There will be a new conversation tomorrow.',
        );
      return {
        ok: true,
        title: 'A conversation, not a transaction',
        message:
          'Choose a response in the conversation. Listening has no cost until you decide what to say.',
      };
    }
    const time = this.getActionCost(action);
    if (!['coffee', 'water', 'lunch', 'relax'].includes(action))
      return this.no('Unknown activity', 'Choose one of the marked office activities.');
    const enoughTime = this.checkTime(time);
    if (enoughTime) return enoughTime;
    const daily = this.state.dailyStats;
    if (action === 'coffee') {
      if (daily.coffee >= 2)
        return this.no(
          'Your hands have had enough coffee',
          'Two cups is the daily limit. Try water, lunch or the lounge.',
        );
      if (this.state.money < 3)
        return this.no('The machine takes $3', 'Water is free, and the lounge is open.');
      this.state.money -= 3;
      daily.coffee++;
      this.bump({
        energy: daily.coffee === 1 ? 20 : 12,
        stress: daily.coffee === 1 ? 3 : 8,
        hunger: -2,
      });
      return this.finish(
        {
          ok: true,
          title: daily.coffee === 1 ? 'A very reasonable coffee' : 'The second coffee',
          message:
            daily.coffee === 1
              ? '+20 energy, +3 stress. The mug says “World’s Okayest Employee.”'
              : '+12 energy, +8 stress. You can now hear the spreadsheet.',
          money: -3,
        },
        time,
      );
    }
    if (action === 'water') {
      if (daily.water >= 3)
        return this.no(
          'Hydrated enough',
          'Three water breaks already. The cooler will still be here tomorrow.',
        );
      daily.water++;
      daily.breaks++;
      this.bump({ energy: 4, stress: -5 });
      return this.finish(
        {
          ok: true,
          title: 'A small, sensible reset',
          message: '+4 energy, −5 stress. Free water. Surprisingly good business model.',
        },
        time,
      );
    }
    if (action === 'lunch') {
      if (daily.lunch)
        return this.no(
          'Lunch is already covered',
          'Your next meal is dinner at home. A short lounge break can help with energy.',
        );
      const price = this.state.relations.jules >= 50 ? 9 : 12;
      if (this.state.money < price)
        return this.no(
          `Lunch costs $${price}`,
          'Finish an assignment to earn a task bonus, then come back.',
        );
      this.state.money -= price;
      daily.lunch++;
      daily.breaks++;
      this.bump({ hunger: 52, energy: 9, stress: -8, social: 5 });
      return this.finish(
        {
          ok: true,
          title: 'Lunch, away from your keyboard',
          message: `+52 fullness, +9 energy, −8 stress. ${price === 9 ? 'Jules put you on the office lunch discount.' : 'Eating a sandwich while standing is not a productivity technique.'}`,
          money: -price,
        },
        time,
      );
    }
    if (daily.relax >= 2)
      return this.no(
        'You have taken two lounge breaks',
        'You have given your brain some space. Check your remaining tasks or head home.',
      );
    daily.relax++;
    daily.breaks++;
    this.bump({ stress: -20, energy: 12, social: 3 });
    return this.finish(
      {
        ok: true,
        title: 'A break that is actually a break',
        message: '+12 energy, −20 stress. You looked out of a window without opening another tab.',
      },
      time,
    );
  }

  /** Finish a reserved task exactly once, before payroll, without consuming a second shift of time. */
  finishDelegatedTask(taskId: string, quality: number): ActionResult {
    const reservation = this.state.officeLife?.delegated.find(
      (item) => item.taskId === taskId && item.day === this.state.day && item.status === 'working',
    );
    const task = this.state.tasks.find((item) => item.id === taskId && !item.done);
    if (
      !reservation ||
      !task ||
      this.state.phase !== 'office' ||
      this.state.minute < reservation.due ||
      !workAction(task.action)
    )
      return this.no(
        'Work is not ready',
        'Only a completed, reserved assignment can be handed in.',
      );
    reservation.status = 'complete';
    return this.work(task.action, quality, task, true);
  }

  /** Office stories share the same experience, promotion and currency accounting as core actions. */
  applyOfficeImpact(
    impact: {
      money?: number;
      xp?: number;
      reputation?: number;
      energy?: number;
      hunger?: number;
      stress?: number;
      social?: number;
    },
    title: string,
    message: string,
  ): ActionResult {
    const before = this.getCareer().title;
    const money = Math.max(-this.state.money, Math.round(finite(impact.money, 0, -10000, 10000)));
    this.state.money += money;
    if (money > 0) {
      this.state.totalEarned += money;
      if (this.state.officeLife && this.state.phase === 'office') {
        this.state.officeLife.storyIncome += money;
        this.state.dailyStats.bonusMoney += money;
      }
    }
    const xp = Math.round(finite(impact.xp, 0, 0, 10000));
    this.state.xp += xp;
    this.bump({
      reputation: impact.reputation ?? 0,
      energy: impact.energy ?? 0,
      hunger: impact.hunger ?? 0,
      stress: impact.stress ?? 0,
      social: impact.social ?? 0,
    });
    const result: ActionResult = {
      ok: true,
      title,
      message,
      ...(money ? { money } : {}),
      ...(xp ? { xp } : {}),
    };
    this.notePromotion(before, result);
    return result;
  }

  private work(
    action: WorkAction,
    submittedQuality: number,
    specifiedTask?: Task,
    delegated = false,
  ): ActionResult {
    const task =
      specifiedTask ??
      this.state.tasks.find(
        (item) =>
          item.action === action &&
          !item.done &&
          !this.state.officeLife?.delegated.some(
            (d) => d.taskId === item.id && d.status === 'working',
          ),
      );
    if (!task)
      return this.no(
        'All done here',
        'There are no unfinished assignments for this activity today. Check the task board for what is still open.',
      );
    const minutes = delegated ? 0 : this.getActionCost(action);
    const enoughTime = delegated ? null : this.checkTime(minutes);
    if (enoughTime) return enoughTime;
    const careerBefore = this.getCareer().title;
    const input = finite(submittedQuality, 0, 0, 1);
    const sustainedFatigue = delegated ? 0 : pressureWorkPenalty(this.state.pressure);
    let effectiveness = 1 - sustainedFatigue - (delegated ? 0 : floorWorkPenalty(this.state.floor));
    if (this.state.energy < 25) effectiveness -= 0.12;
    if (this.state.hunger < 25) effectiveness -= 0.1;
    if (this.state.stress > 75) effectiveness -= 0.12;
    if (this.state.social < 20) effectiveness -= 0.06;
    let bonus = delegated ? 0 : this.state.dailyStats.support;
    const life = this.state.officeLife;
    if (!delegated && life?.policy === 'craft') bonus += 0.04;
    if (!delegated && life && life.focusRemaining > 0) {
      bonus += 0.08;
      life.focusRemaining--;
    }
    if (this.has('headphones') && ['inbox', 'report', 'archive'].includes(action)) bonus += 0.05;
    if (this.has('shortcuts') && action === 'report') bonus += 0.04;
    // Equipment improves good work but never turns random answers into perfect work.
    const quality =
      Math.round(clamp(delegated ? input : input * (effectiveness + bonus), 0, 1) * 100) / 100;
    if (!delegated) this.state.dailyStats.support = 0;
    const pay = Math.round(task.reward * (0.25 + quality * 0.75));
    const xp = Math.round(WORK[action].xp * (0.3 + quality * 0.85) * (delegated ? 0.45 : 1));
    const rep = quality >= 0.85 ? 3 : quality >= 0.65 ? 1 : quality >= 0.4 ? -1 : -4;
    task.done = true;
    task.quality = quality;
    this.state.completed++;
    this.state.money += pay;
    this.state.totalEarned += pay;
    this.state.xp += xp;
    this.state.dailyStats.bonusMoney += pay;
    this.state.dailyStats.qualityTotal += quality;
    this.state.dailyStats.qualityCount++;
    if (quality >= 0.95) this.state.perfectTasks++;
    this.bump({
      energy: delegated
        ? -1
        : -WORK[action].energy * (this.has('chair') ? 0.75 : 1) -
          (life?.policy === 'growth' ? 2 : 0),
      stress: delegated
        ? 1
        : 8 -
          quality * 6 -
          (this.has('plant') ? 2 : 0) +
          (life?.policy === 'growth' ? 2 : life?.policy === 'balanced' ? -2 : 0),
      reputation: rep,
      social: delegated ? 2 : action === 'meeting' ? 7 : -1,
    });
    if (life) {
      life.confidence = clamp(life.confidence + (quality >= 0.8 ? 1 : quality < 0.5 ? -2 : 0));
      life.budget = clamp(life.budget + (life.policy === 'growth' ? 5 : 2), 0, 2000);
    }
    const evaluation =
      quality >= 0.85
        ? 'Careful work. People can use this without a follow-up meeting.'
        : quality >= 0.65
          ? 'Solid work. A few details could be sharper.'
          : quality >= 0.4
            ? 'Delivered, with corrections needed. The next assignment is another chance.'
            : 'Submitted, but it needs a serious review. Slow down and look after your energy.';
    const fatigue =
      !delegated && effectiveness < 1
        ? ` ${sustainedFatigue > 0 ? 'Accumulated fatigue, as well as today’s needs, can reduce quality. Recover at home or reduce your commitments.' : 'Low energy, fullness, social connection or high stress reduced your effective quality.'}`
        : '';
    const result: ActionResult = {
      ok: true,
      title: task.title,
      message: `${evaluation}${fatigue}`,
      money: pay,
      xp,
      quality,
    };
    this.notePromotion(careerBefore, result);
    if (this.state.tasks.every((item) => item.done)) this.award('Clean sweep', result);
    if (this.state.perfectTasks >= 10) this.award('Quality control', result);
    return delegated ? result : this.finish(result, minutes);
  }

  getDialogue(npcId: string): Dialogue {
    const npc = COWORKERS.find((person) => person.id === npcId);
    const speaker = npcId === 'boss' ? 'Morgan' : npc?.name || 'Colleague';
    const role = npcId === 'boss' ? 'Department manager' : npc?.role || 'Office';
    if (!NPC_IDS.includes(npcId))
      return { speaker, role, text: 'Pick a colleague to start a conversation.', choices: [] };
    if (this.state.phase !== 'office')
      return { speaker, role, text: 'We are off the clock. Let’s catch up tomorrow.', choices: [] };
    if (this.state.dailyStats.chatted.includes(npcId))
      return {
        speaker,
        role,
        npcId,
        relationship: this.state.relations[npcId],
        alreadySpoken: true,
        text:
          this.state.relations[npcId] >= 50
            ? 'Good talking today. Go finish your day—I’ll see you tomorrow.'
            : 'I should get back to this. Let’s catch up tomorrow.',
        choices: [],
      };
    const dialogue = this.dialogueFor(npcId);
    return {
      speaker,
      role,
      npcId,
      relationship: this.state.relations[npcId],
      text: dialogue.text,
      choices: dialogue.choices.map(({ label, text, description }) => ({
        label,
        text,
        description,
      })),
    };
  }

  chooseDialogue(npcId: string, choiceIndex: number): ActionResult {
    if (this.state.phase !== 'office')
      return this.no('Off the clock', 'Talk with your colleagues during your next office day.');
    if (!NPC_IDS.includes(npcId))
      return this.no('Choose a colleague', 'That conversation is not available.');
    if (this.state.dailyStats.chatted.includes(npcId))
      return this.no(
        'Already caught up',
        'Today’s conversation is complete. Come back tomorrow for the next part.',
      );
    const dialogue = this.dialogueFor(npcId);
    if (!Number.isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= dialogue.choices.length)
      return this.no('Choose a response', 'Select one of the conversation options.');
    const selected = dialogue.choices[choiceIndex];
    const minutes = selected.impact.minutes ?? 15;
    const enoughTime = this.checkTime(minutes);
    if (enoughTime) return enoughTime;
    const beforeCareer = this.getCareer().title;
    const impact = selected.impact;
    this.state.dailyStats.chatted.push(npcId);
    this.state.relations[npcId] = clamp(this.state.relations[npcId] + (impact.relation ?? 0));
    this.bump({
      stress: impact.stress ?? 0,
      energy: impact.energy ?? -1,
      social: impact.social ?? 13,
      reputation: impact.reputation ?? 0,
    });
    this.state.xp += impact.xp ?? 0;
    if (impact.focus) this.state.focus = impact.focus;
    if (impact.flag && !this.state.storyFlags.includes(impact.flag))
      this.state.storyFlags.push(impact.flag);
    if (impact.support)
      this.state.dailyStats.support = clamp(
        this.state.dailyStats.support + impact.support,
        0,
        0.15,
      );
    const name = npcId === 'boss' ? 'Morgan' : COWORKERS.find((npc) => npc.id === npcId)!.name;
    const result: ActionResult = {
      ok: true,
      title: `A moment with ${name}`,
      message: selected.reply,
      xp: impact.xp || undefined,
    };
    this.notePromotion(beforeCareer, result);
    if (COWORKERS.every((npc) => this.state.relations[npc.id] >= 45))
      this.award('Found your people', result);
    return this.finish(result, minutes);
  }

  buy(id: string): ActionResult {
    if (this.state.phase !== 'home')
      return this.no(
        'Shop after work',
        'You can buy upgrades from your apartment after reviewing the day.',
      );
    const item = UPGRADES.find((upgrade) => upgrade.id === id);
    if (!item)
      return this.no(
        'That item is not in the shop',
        'Choose one of the available desk, home or skill upgrades.',
      );
    if (this.has(id))
      return this.no(
        'You already own this',
        'This upgrade is permanent and does not need to be bought twice.',
      );
    if (this.state.money < item.price)
      return this.no(
        'A little more saving first',
        `You need $${item.price - this.state.money} more for ${item.name.toLowerCase()}.`,
      );
    this.state.money -= item.price;
    this.state.inventory.push(id);
    this.state.dailyStats.homeSpent += item.price;
    const result: ActionResult = {
      ok: true,
      title: 'A worthwhile upgrade',
      message: `${item.name} is yours. ${item.description}`,
      money: -item.price,
    };
    if (id === 'plant') this.award('A little greener', result);
    return result;
  }

  endDay(): ActionResult {
    this.officeSync?.();
    if (this.state.phase !== 'office') {
      const summary = this.state.history.find((day) => day.day === this.state.day);
      return {
        ok: false,
        title: 'This shift is already closed',
        message: 'Salary is paid once per day. Continue to your evening or next shift.',
        ...(summary ? { summary } : {}),
      };
    }
    const alreadyPaid = this.state.history.find((day) => day.day === this.state.day);
    if (alreadyPaid) {
      this.state.phase = 'summary';
      return {
        ok: false,
        title: 'Already paid',
        message: 'Your salary for this shift is already in your balance.',
        summary: alreadyPaid,
      };
    }
    // Settle open decisions when leaving early, before their consequences enter payroll.
    // Ready delegations were delivered by the office sync above; unfinished ones are not paid.
    this.state.phase = 'summary';
    this.officeSync?.();
    const completed = this.state.tasks.filter((task) => task.done).length;
    const total = this.state.tasks.length;
    const quality = this.state.dailyStats.qualityCount
      ? this.state.dailyStats.qualityTotal / this.state.dailyStats.qualityCount
      : 0;
    const completion = completed / Math.max(1, total);
    const score = completion * 0.65 + quality * 0.35;
    const grade =
      score >= 0.94 ? 'A+' : score >= 0.83 ? 'A' : score >= 0.68 ? 'B' : score >= 0.45 ? 'C' : 'D';
    const unfinished = total - completed;
    this.bump({ reputation: unfinished ? -Math.min(10, unfinished * 2) : 3 });
    const baseSalary = Math.round(this.getCareer().salary * (this.has('negotiation') ? 1.12 : 1));
    const paidFraction = clamp((this.state.minute - WORK_START) / 360, 0, 1);
    const proratedSalary = Math.round(baseSalary * paidFraction);
    const reputationPay =
      this.state.reputation >= 75
        ? Math.round(proratedSalary * 0.08)
        : this.state.reputation < 25
          ? -Math.round(proratedSalary * 0.1)
          : 0;
    const salary = proratedSalary + reputationPay;
    // Bills cannot manufacture negative cash or reward an instantly skipped day.
    const expenses = Math.min(35, this.state.money + salary);
    const bonus = this.state.dailyStats.bonusMoney;
    const balanced =
      completion >= 0.8 &&
      this.state.stress <= 45 &&
      this.state.energy >= 25 &&
      this.state.dailyStats.breaks >= 1;
    if (balanced) this.state.daysBalanced++;
    const headline =
      grade === 'A+'
        ? 'The work is done. And done well.'
        : balanced
          ? 'Good work, with a person left for the evening.'
          : grade === 'A'
            ? 'People noticed the care you put in.'
            : grade === 'B'
              ? 'A useful day. Room to make tomorrow easier.'
              : grade === 'C'
                ? 'Some progress, some loose ends. Tomorrow is a reset.'
                : 'A rough shift is information, not your identity.';
    const summary: DaySummary = {
      day: this.state.day,
      earned: salary + bonus,
      completed,
      total,
      grade,
      headline,
      reputation: Math.round(this.state.reputation),
      salary,
      bonus,
      expenses,
      net: salary + bonus - expenses,
      quality: Math.round(quality * 100) / 100,
      reputationChange: Math.round(this.state.reputation - this.state.dailyStats.reputationStart),
      career: this.getCareer().title,
      energy: Math.round(this.state.energy),
      stress: Math.round(this.state.stress),
      friends: COWORKERS.filter((npc) => this.state.relations[npc.id] >= 50).length,
      leftAt: this.state.minute,
      baseSalary,
      paidFraction: Math.round(paidFraction * 100) / 100,
      reputationPay,
    };
    this.state.phase = 'summary';
    this.state.money += salary - expenses;
    this.state.totalEarned += salary;
    this.state.history.push(summary);
    this.state.diary = [
      ...(this.state.diary ?? []).filter((p) => p.day !== this.state.day),
      writeDiary(this.state),
    ].slice(-60);
    if (this.state.history.length > 60)
      this.state.history.splice(0, this.state.history.length - 60);
    const result: ActionResult = {
      ok: true,
      title: `Day ${this.state.day} complete · ${grade}`,
      message: `$${salary} salary paid${paidFraction < 1 ? ` (${Math.round(paidFraction * 100)}% of base pay for an early finish; full pay from 15:00)` : ''}; $${expenses} for rent and daily bills. ${reputationPay > 0 ? `Includes a $${reputationPay} reliability bonus. ` : reputationPay < 0 ? `Low reputation reduced pay by $${-reputationPay}. ` : ''}${unfinished ? `${unfinished} unfinished assignment${unfinished === 1 ? '' : 's'} affected your reputation.` : 'Every assignment is complete.'}`,
      money: salary - expenses,
      summary,
    };
    this.award('First paycheck', result);
    if (this.state.daysBalanced >= 3) this.award('A life outside work', result);
    if (this.state.day === 5) this.award('Friday, finally', result);
    if (this.getCareer().title === CAREERS[CAREERS.length - 1].title)
      this.award('Office legend', result);
    return result;
  }

  goHome(): void {
    if (this.state.phase !== 'summary') return;
    this.state.phase = 'home';
    this.state.minute = HOME_START;
    this.bump({ stress: -8, social: -2 });
    this.officeSync?.();
  }

  nextDay(): ActionResult {
    if (this.state.phase !== 'home')
      return this.no(
        'Finish your evening first',
        'Review the shift, then go home before starting another day.',
      );
    this.officeSync?.();
    if (this.state.day >= 5 && !this.state.endless) {
      this.state.phase = 'ending';
      this.officeSync?.();
      this.state.ending = makeEnding(this.state);
      return { ok: true, title: this.state.ending.title, message: this.state.ending.description };
    }
    const activities = this.state.dailyStats.homeActivities;
    const exercise = activities.includes('exercise');
    const cooked = activities.includes('cook');
    this.state.energy = clamp(
      66 +
        this.state.energy * 0.18 -
        this.state.stress * 0.065 +
        (this.has('bed') ? 16 : 0) +
        (exercise ? 6 : 0) +
        (this.has('bike') ? 6 : 0),
    );
    this.state.hunger = clamp(
      30 + this.state.hunger * 0.3 + (cooked ? (this.has('kitchen') ? 30 : 24) : 0),
    );
    this.state.stress = clamp(
      this.state.stress - 27 - (this.has('bed') ? 5 : 0) - (exercise ? 7 : 0),
      5,
      100,
    );
    this.state.social = clamp(this.state.social - 3);
    this.state.day++;
    this.state.minute = WORK_START;
    this.state.phase = 'office';
    this.state.tasks = tasksFor(this.state.day, this.state.seed);
    this.state.goal =
      this.state.day <= 5
        ? DAY_GOALS[this.state.day - 1]
        : `Day ${this.state.day}: build a career and a life you can sustain.`;
    this.state.dailyStats = freshDaily(this.state.reputation);
    this.state.ending = null;
    this.officeSync?.();
    return {
      ok: true,
      title: `Day ${this.state.day} · ${this.dayName()}`,
      message: `${this.state.goal} ${cooked ? 'Dinner left you a proper breakfast.' : 'Breakfast was a little improvised; remember to eat lunch.'}`,
    };
  }

  continueEndless(): void {
    if (this.state.phase !== 'ending') return;
    this.state.endless = true;
    this.state.phase = 'home';
    this.award('Open-ended contract');
    this.nextDay();
  }

  serialize(): string {
    this.officeSync?.();
    // Personalized names and colors are normalized before saving, too.
    this.state.name = safeText(this.state.name, 'Alex', 28);
    if (!/^#[0-9a-f]{6}$/i.test(this.state.characterColor)) this.state.characterColor = '#ed6a3e';
    if (this.state.officeLife)
      this.state.officeLife = sanitizeOfficeLife(
        this.state.officeLife,
        this.state.day,
        this.state.relations,
        this.state.phase,
      );
    if (this.state.politics)
      this.state.politics = sanitizePolitics(
        this.state.politics,
        this.state.day,
        this.state.phase,
        this.state.minute,
        this.state.completed,
      );
    if (this.state.pressure)
      this.state.pressure = sanitizePressure(
        this.state.pressure,
        this.state.day,
        this.state.phase,
        this.state.minute,
      );
    if (this.state.floor)
      this.state.floor = sanitizeFloor(
        this.state.floor,
        this.state.day,
        this.state.phase,
        this.state.minute,
      );
    if (this.state.afterHours)
      this.state.afterHours = sanitizeAfterHours(
        this.state.afterHours,
        this.state.day,
        this.state.phase,
      );
    if (this.state.personalLife)
      this.state.personalLife = sanitizePersonalLife(
        this.state.personalLife,
        this.state.day,
        this.state.minute,
        this.state.phase,
      );
    if (this.state.diary) this.state.diary = restoreDiary(this.state.diary, this.state.day);
    if (this.state.reactions)
      this.state.reactions = restoreReactions(this.state.reactions, this.state.day);
    return JSON.stringify(this.state);
  }

  save(checkpoint = false): string {
    const json = this.serialize();
    this.state.storageAvailable = officeVault.write(json, { checkpoint }).ok;
    return json;
  }

  static load(): Simulation | null {
    const raw = officeVault.read();
    if (!raw) return null;
    try {
      return new Simulation(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  reset(): void {
    this.state = freshState();
    officeVault.clear();
  }

  private homeAction(action: string): ActionResult {
    if (this.state.phase !== 'home')
      return this.no(
        'An after-work activity',
        'Head home after your shift to cook, read, exercise or sleep.',
      );
    if (action === 'sleep') return this.nextDay();
    if (this.state.dailyStats.homeActivities.includes(action))
      return this.no(
        'A good thing, already done',
        'You have done this activity tonight. Choose something else or get some sleep.',
      );
    const minutes = this.getActionCost(action);
    if (this.state.minute + minutes > HOME_END)
      return this.no(
        'It is getting late',
        'There is not enough evening left for that. Sleep will do more for you now.',
      );
    if (action === 'cook' && this.state.money < (this.has('kitchen') ? 5 : 12))
      return this.no(
        'Groceries need a little budget',
        `Cooking costs $${this.has('kitchen') ? 5 : 12}. You can still sleep and get breakfast in the morning.`,
      );
    const careerBefore = this.getCareer().title;
    this.state.dailyStats.homeActivities.push(action);
    this.state.minute += minutes;
    const result: ActionResult = { ok: true, title: '', message: '' };
    if (action === 'exercise') {
      this.bump({ energy: -9, hunger: -7, stress: this.has('bike') ? -27 : -19 });
      result.title = this.has('bike')
        ? 'A ride with no agenda'
        : 'Your body is not an office chair';
      result.message = `−9 energy now, better recovery tomorrow. ${this.has('bike') ? 'The city is larger than your inbox.' : 'A walk and a stretch put the day back in proportion.'}`;
    } else if (action === 'read') {
      this.bump({ energy: -4, stress: -10 });
      this.state.xp += 12;
      result.title = [
        'One good chapter',
        'Learn something with the laptop shut',
        'An hour for your own mind',
      ][(this.state.day - 1) % 3];
      result.message =
        '+12 experience, −10 stress. You finish a chapter about clear thinking. It does not suggest waking up at 4 a.m.';
      result.xp = 12;
    } else {
      const cost = this.has('kitchen') ? 5 : 12;
      this.state.money -= cost;
      this.state.dailyStats.homeSpent += cost;
      this.bump({ hunger: this.has('kitchen') ? 60 : 48, energy: 7, stress: -9 });
      result.title = [
        'Dinner with an actual plate',
        'Something warm, made by you',
        'Leftovers are a strategy',
      ][(this.state.day - 1) % 3];
      result.message = `+${this.has('kitchen') ? 60 : 48} fullness, +7 energy, −9 stress. You saved a little for breakfast, too.`;
      result.money = -cost;
    }
    this.notePromotion(careerBefore, result);
    return result;
  }

  private advanceOffice(minutes: number): ActionResult | null {
    const elapsed = Math.min(Math.max(0, minutes), WORK_END - this.state.minute);
    this.state.minute += elapsed;
    this.bump({
      energy: -elapsed * 0.034,
      hunger: -elapsed * 0.08,
      social: -elapsed * 0.022,
      stress:
        elapsed * (this.state.hunger < 20 || this.state.energy < 20 ? 0.028 : 0.008) +
        (this.state.social < 20 ? elapsed * 0.012 : 0),
    });
    this.officeSync?.();
    return this.state.minute >= WORK_END - 0.0001 ? this.endDay() : null;
  }

  private finish(result: ActionResult, minutes: number): ActionResult {
    const ending = this.advanceOffice(minutes);
    if (ending?.summary) {
      result.summary = ending.summary;
      result.message += ` Your shift is complete. ${ending.message}`;
      if (ending.achievement)
        result.achievement = result.achievement
          ? `${result.achievement} · ${ending.achievement}`
          : ending.achievement;
    }
    return result;
  }

  private checkTime(minutes: number): ActionResult | null {
    if (this.state.minute + minutes <= WORK_END + 0.0001) return null;
    return this.no(
      'Not enough time before five',
      `This needs ${minutes} minutes; ${Math.max(0, Math.floor(WORK_END - this.state.minute))} remain. Choose a shorter activity or finish your shift at the exit.`,
    );
  }

  private bump(
    changes: Partial<Pick<GameState, 'energy' | 'hunger' | 'stress' | 'social' | 'reputation'>>,
  ): void {
    for (const key of ['energy', 'hunger', 'stress', 'social', 'reputation'] as const) {
      const delta = changes[key];
      if (typeof delta === 'number' && Number.isFinite(delta))
        this.state[key] = clamp(this.state[key] + delta);
    }
  }

  private notePromotion(before: string, result: ActionResult): void {
    const career = this.getCareer();
    if (career.title === before) return;
    result.promotion = career.title;
    result.message += ` You have been promoted to ${career.title.toLowerCase()}. Base salary is now $${career.salary} per day.`;
    this.award('Moving up', result);
  }

  private award(name: string, result?: ActionResult): void {
    if (this.state.achievements.includes(name)) return;
    this.state.achievements.push(name);
    if (result) result.achievement = result.achievement ? `${result.achievement} · ${name}` : name;
  }

  private has(id: string): boolean {
    return this.state.inventory.includes(id);
  }
  private no(title: string, message: string): ActionResult {
    return { ok: false, title, message };
  }
  private dayName(): string {
    return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'][(this.state.day - 1) % 5];
  }

  private dialogueFor(id: string): InternalDialogue {
    const day = ((this.state.day - 1) % 5) + 1;
    const friend = this.state.relations[id] >= 45;
    const flag = (name: string) => this.state.storyFlags.includes(name);
    if (id === 'boss') return this.bossDialogue(day);
    if (id === 'maya') {
      const stories: InternalDialogue[] = [
        {
          text: '“Welcome. The onboarding deck says we are a family. We are actually twelve people with inconsistent file names. What helps you settle into a new place?”',
          choices: [
            choice(
              'Ask who needs help, and what can wait.',
              'Build trust · 15 min',
              '“That is a surprisingly useful first question.” Maya walks you through the real priorities. +10 relationship; your next task gets 8% focus support.',
              { relation: 10, stress: -3, flag: 'maya-helped', support: 0.08 },
            ),
            choice(
              'Find one thing and do it properly.',
              'Build professional respect · +6 XP',
              '“Good. Start small enough to finish.” She points out the cleanest project brief. +7 relationship, +6 experience.',
              { relation: 7, xp: 6, focus: 'craft' },
            ),
            choice(
              'Honestly? Learn where lunch happens.',
              'Ease the first-day pressure',
              '“Correct answer. Nobody does their best work as a haunted stomach.” You both laugh. +8 relationship, −7 stress.',
              { relation: 8, stress: -7, social: 16 },
            ),
          ],
        },
        {
          text: flag('maya-helped')
            ? '“That priorities question helped yesterday. Today the client has asked for a ‘quieter but louder’ design. I could use a second brain.”'
            : 'Maya turns her screen toward you. “The feedback says ‘quieter but louder.’ I am trying to turn that into something a person can do.”',
          choices: [
            choice(
              'Ask what they want the viewer to notice first.',
              'A useful design question · +8 XP',
              '“Hierarchy. Yes. That gives us something to test.” The conversation makes your own next task clearer. +11 relationship; 8% focus support.',
              { relation: 11, xp: 8, support: 0.08, minutes: 20 },
            ),
            choice(
              'Offer to take the entire redesign.',
              'Good intentions, extra strain',
              '“I appreciate it, but you have your own queue.” The offer is kind; the imaginary second job is stressful. +5 relationship, +9 stress.',
              { relation: 5, stress: 9, energy: -5 },
            ),
            choice(
              'Suggest a break before interpreting that sentence.',
              'Make room to think',
              '“Five minutes away from this adjective would help.” You step away together. +9 relationship, −10 stress.',
              { relation: 9, stress: -10, social: 17 },
            ),
          ],
        },
        {
          text: '“I keep agreeing to last-minute revisions,” Maya says. “Then everyone thinks the deadline was realistic. Does being helpful have an off switch?”',
          choices: [
            choice(
              'Offer a trade: this change, or the original deadline.',
              'Set a boundary without blame',
              '“A choice, instead of a silent yes. I can do that.” She sends a clear response. +12 relationship, +2 reputation.',
              {
                relation: 12,
                reputation: 2,
                stress: -5,
                flag: 'maya-boundaries',
                focus: 'balance',
              },
            ),
            choice(
              'Say yes now and work it out after hours.',
              'Win approval, spend your energy',
              'She sighs. “That is the system I was hoping to escape.” The advice makes the room feel smaller. −4 relationship, +8 stress.',
              { relation: -4, stress: 8, social: 7 },
            ),
            choice(
              'Ask which part of the work she wants to protect.',
              'Listen before solving',
              '“The thinking part. The part nobody puts in the timeline.” Being heard helps. +11 relationship, −5 stress.',
              { relation: 11, stress: -5, social: 18 },
            ),
          ],
        },
        {
          text: friend
            ? '“I used the boundary we discussed. The deadline moved. The sky did not fall.” Maya grins. “Want an honest second opinion on your report?”'
            : '“We are nearly at launch. I am trying to make the handover useful for whoever gets this next.” Maya taps a long checklist.',
          choices: [
            choice(
              'Trade a quick review of each other’s work.',
              'Peer review · 20 min',
              'You each catch one thing the other missed. +11 relationship, +7 experience; your next task gets 12% focus support.',
              { relation: 11, xp: 7, support: 0.12, minutes: 20 },
            ),
            choice(
              'Ask what should be cut from the checklist.',
              'Simplify the handover',
              '“The five things we added because we were anxious.” The checklist becomes a page people will read. +9 relationship, −7 stress.',
              { relation: 9, stress: -7, xp: 4 },
            ),
            choice(
              'Say you are too busy, but suggest a time tomorrow.',
              'A clear, respectful no',
              '“Fair. Thanks for giving me a real answer.” You keep the boundary without making it personal. +5 relationship, −3 stress, only 8 minutes.',
              { relation: 5, stress: -3, minutes: 8 },
            ),
          ],
        },
        {
          text: friend
            ? '“We shipped it,” Maya says. “And it still looks like people made it with care. I am getting dinner with friends tonight. You should have a Friday, too.”'
            : 'Maya closes the launch file. “A week ago you did not know where anything was. Now you have opinions about the shared drive. That is growth.”',
          choices: [
            choice(
              'Thank her for making room for the new person.',
              'Make the appreciation specific',
              '“I remember being new.” She saves you a place in next week’s project review. +14 relationship, +2 reputation.',
              { relation: 14, reputation: 2, social: 20, stress: -7 },
            ),
            choice(
              'Ask what one thing you should practise next.',
              'Learn from the week · +12 XP',
              '“Ask a good question before doing a fast thing.” You write that one down. +9 relationship, +12 experience.',
              { relation: 9, xp: 12, focus: 'craft' },
            ),
            choice(
              'Promise you will both leave on time.',
              'Protect a life outside work',
              '“Deal. If I reopen the file, intervene.” A boundary is easier with company. +12 relationship, −12 stress.',
              { relation: 12, stress: -12, focus: 'balance' },
            ),
          ],
        },
      ];
      return stories[day - 1];
    }
    if (id === 'theo') {
      const stories: InternalDialogue[] = [
        {
          text: 'Theo looks up from two monitors. “The Wi-Fi password is on the wall. The real office password is ‘which version?’ Welcome.”',
          choices: [
            choice(
              'Ask him to show you one useful shortcut.',
              'Practical help · future reports 10% faster',
              'He shows you a small, boring trick that saves real time. +10 relationship, +5 experience. Reports now take 10% less time.',
              { relation: 10, xp: 5, flag: 'theo-shortcuts', minutes: 20 },
            ),
            choice(
              'Ask what he works on when nobody is interrupting.',
              'Get to know the person',
              '“Making the numbers tell the truth. And a very unnecessary chess engine.” +11 relationship, +17 social.',
              { relation: 11, social: 17 },
            ),
            choice(
              'Say you are already excellent at spreadsheets.',
              'A bold opening',
              '“Great. Then you know the most dangerous cell is the one you are sure about.” +2 relationship, +2 experience.',
              { relation: 2, xp: 2, stress: 3 },
            ),
          ],
        },
        {
          text: '“A formula is broken,” Theo says. “Only a little. The kind of little that gets very expensive once someone presents it.”',
          choices: [
            choice(
              'Help trace it, then tell the report owner.',
              'Care and transparency · 20 min',
              'You find a duplicated row and flag it before the meeting. +12 relationship, +3 reputation, +8 experience.',
              { relation: 12, reputation: 3, xp: 8, flag: 'theo-honest', minutes: 20 },
            ),
            choice(
              'Quietly patch the result and say nothing.',
              'The quick fix has a cost',
              '“That changes the number, not the process.” He fixes it properly afterward. −4 relationship, −2 reputation.',
              { relation: -4, reputation: -2, xp: 2 },
            ),
            choice(
              'Ask him to explain it so you can catch it next time.',
              'Learn the check · +10 XP',
              'He draws the formula on a scrap of paper. It is immediately less frightening. +10 relationship, +10 experience.',
              { relation: 10, xp: 10, support: 0.08, minutes: 20 },
            ),
          ],
        },
        {
          text: flag('theo-honest')
            ? '“The report owner thanked us for flagging the error.” Theo pauses. “Apparently bad news delivered early is good news. Terrible branding.”'
            : '“Someone caught a bad assumption in the forecast. Better today than Friday.” Theo has made tea in a mug labelled NULL.',
          choices: [
            choice(
              'Build a two-minute check into the process.',
              'Fix the system · +12 XP',
              '“Yes. A check that a tired person can still follow.” Your next task gets 10% focus support. +10 relationship, +12 experience.',
              { relation: 10, xp: 12, support: 0.1, reputation: 1 },
            ),
            choice(
              'Ask about that unnecessary chess engine.',
              'Give work a little less space',
              'He lights up. The engine has a bug that makes it sacrifice every bishop. +13 relationship, −8 stress.',
              { relation: 13, stress: -8, social: 20 },
            ),
            choice(
              'Tell him mistakes happen to less careful people.',
              'Confidence without curiosity',
              'He looks at you for a moment. “They happen to systems with no checks.” −7 relationship.',
              { relation: -7, stress: 3, social: 5 },
            ),
          ],
        },
        {
          text: friend
            ? 'Theo slides you a tiny checklist. “For tomorrow. I wrote it for humans, not analysts.” At the bottom: Have you eaten anything?'
            : '“Tomorrow’s dashboard is almost ready. I am checking the definitions. A metric can be numerically right and completely unhelpful.”',
          choices: [
            choice(
              'Review the definitions with him.',
              'A stronger launch · 20 min',
              'You agree on what each number means before the meeting. +10 relationship, +3 reputation; 12% focus support.',
              { relation: 10, reputation: 3, support: 0.12, minutes: 20 },
            ),
            choice(
              'Point out that the lunch check is excellent.',
              'Care goes both ways',
              '“I forgot mine yesterday.” You remind each other to stop for lunch. +12 relationship, −6 stress.',
              { relation: 12, stress: -6, social: 17 },
            ),
            choice(
              'Ask for one thing to remember under pressure.',
              'A useful rule · +7 XP',
              '“If the answer looks surprising, check the input before celebrating.” +8 relationship, +7 experience.',
              { relation: 8, xp: 7 },
            ),
          ],
        },
        {
          text: friend
            ? '“The numbers held,” Theo says. “Also the chess engine finally kept a bishop. Big week for both of us.”'
            : 'Theo closes a spreadsheet. “Nobody asked which version during the launch. I am counting that as a team achievement.”',
          choices: [
            choice(
              'Credit him for the checks that made it work.',
              'Recognize the invisible work',
              '“Thanks for noticing that part.” +14 relationship, +3 reputation. The quiet work becomes visible.',
              { relation: 14, reputation: 3, social: 18 },
            ),
            choice(
              'Ask him to teach you another trick next week.',
              'Keep learning · +12 XP',
              '“One trick. Then lunch.” +10 relationship, +12 experience.',
              { relation: 10, xp: 12, focus: 'craft' },
            ),
            choice(
              'Invite him to do something without a spreadsheet.',
              'Carry a friendship past five',
              '“I can probably manage a walk without logging it.” +15 relationship, −10 stress.',
              { relation: 15, stress: -10, social: 22, focus: 'people' },
            ),
          ],
        },
      ];
      return stories[day - 1];
    }
    if (id === 'jules') {
      const stories: InternalDialogue[] = [
        {
          text: '“I’m Jules. If you need a key, a charger or an honest answer about the coffee, come to me. If you need to ‘pick my brain,’ bring a specific question.”',
          choices: [
            choice(
              'Ask what makes their day unnecessarily difficult.',
              'Notice the work behind the work',
              '“People leaving problems without context.” You agree to describe things properly. +12 relationship, +2 reputation.',
              { relation: 12, reputation: 2, flag: 'jules-care' },
            ),
            choice(
              'Ask where people go when they need a real break.',
              'Learn a healthy office habit',
              '“The lounge. The window. Anywhere your email is not.” +10 relationship, −8 stress.',
              { relation: 10, stress: -8, focus: 'balance' },
            ),
            choice(
              'Ask if the snack drawer is truly unlimited.',
              'An understandable first question',
              '“In spirit. In budget, absolutely not.” You get a short, entertaining tour. +7 relationship, +17 social.',
              { relation: 7, social: 17 },
            ),
          ],
        },
        {
          text: 'Jules is moving chairs. “We have a meeting about collaboration. Nobody thought to help me make the room usable.”',
          choices: [
            choice(
              'Help with the chairs, then ask about their week.',
              'Useful help · costs a little energy',
              '“That is more collaboration than the slide deck.” +14 relationship, −4 energy, +2 reputation.',
              { relation: 14, energy: -4, reputation: 2, flag: 'jules-backed', minutes: 20 },
            ),
            choice(
              'Suggest putting room setup into the meeting plan.',
              'Give hidden work an owner',
              '“With a name next to it? Beautiful.” +11 relationship, +6 experience.',
              { relation: 11, xp: 6, flag: 'jules-backed' },
            ),
            choice(
              'Say someone should definitely help with that.',
              'Sympathy without a hand',
              '“Someone is a very busy employee.” They go back to the chairs. −3 relationship.',
              { relation: -3, social: 5, minutes: 8 },
            ),
          ],
        },
        {
          text:
            this.state.relations.jules >= 50
              ? '“You are on the lunch list now,” Jules says. “Nine dollars instead of twelve. It is technically a bulk-order discount, but I choose to call it friendship.”'
              : '“People keep skipping lunch and then writing dramatic emails at three. I am investigating a possible connection.”',
          choices: [
            choice(
              'Agree to take lunch seriously today.',
              'A small sustainable promise',
              '“Revolutionary. A mammal eats at midday.” +11 relationship, −7 stress.',
              { relation: 11, stress: -7, flag: 'jules-care', focus: 'balance' },
            ),
            choice(
              'Ask how the office budget actually works.',
              'Understand the constraints · +10 XP',
              'They show you what keeps the lights on—and what gets forgotten. +9 relationship, +10 experience.',
              { relation: 9, xp: 10, minutes: 20 },
            ),
            choice(
              'Insist coffee is basically a meal.',
              'A joke with familiar consequences',
              '“And an email signature is basically a personality.” You laugh. +6 relationship, +14 social.',
              { relation: 6, social: 14 },
            ),
          ],
        },
        {
          text: flag('jules-backed')
            ? '“The setup checklist worked. Someone else moved the chairs.” Jules looks almost suspicious. “I had ten quiet minutes. I recommend them.”'
            : '“Launch tomorrow. I have the room, the supplies and a backup plan for the backup plan. What I do not have is a spare pair of hands.”',
          choices: [
            choice(
              'Take one concrete item off the list.',
              'Share the load · 20 min',
              'You label the client materials and check the room. +13 relationship, +3 reputation, −4 energy.',
              { relation: 13, reputation: 3, energy: -4, minutes: 20 },
            ),
            choice(
              'Make sure their contribution is in the launch credits.',
              'Credit the people who keep things running',
              '“I do not need a parade. A name on the slide would be nice.” +12 relationship, +2 reputation.',
              { relation: 12, reputation: 2, flag: 'jules-backed' },
            ),
            choice(
              'Ask if they want company for a five-minute break.',
              'Make space, not more work',
              '“Yes. No problem-solving allowed.” +11 relationship, −11 stress, only 10 minutes.',
              { relation: 11, stress: -11, minutes: 10 },
            ),
          ],
        },
        {
          text: friend
            ? '“First week survived,” Jules says, handing you the good tea. “You learned to ask clear questions and eat lunch. Management material, honestly.”'
            : 'Jules leans against the now-tidy meeting table. “Nothing visibly caught fire. People underestimate that achievement.”',
          choices: [
            choice(
              'Thank them for everything that quietly went right.',
              'Name the invisible contribution',
              '“That means more than you think.” +16 relationship, +2 reputation.',
              { relation: 16, reputation: 2, social: 20 },
            ),
            choice(
              'Ask what the office needs to improve next week.',
              'Build something sustainable',
              '“Fewer assumptions that I will sort it out.” You agree on one process to fix. +12 relationship, +10 experience.',
              { relation: 12, xp: 10, focus: 'people' },
            ),
            choice(
              'Ask if the good tea has a secret membership tier.',
              'End the week with a laugh',
              '“Yes. The tier is called washing your mug.” +11 relationship, −12 stress.',
              { relation: 11, stress: -12, social: 19 },
            ),
          ],
        },
      ];
      return stories[day - 1];
    }
    const stories: InternalDialogue[] = [
      {
        text: '“Leon. Accounts. Welcome aboard.” He points at a wall of client logos. “Those represent partnerships. And about seventeen passwords nobody remembers.”',
        choices: [
          choice(
            'Ask what the clients actually need from the team.',
            'Start with the useful question',
            '“Clear answers, mostly. We sometimes forget that.” +10 relationship, +6 experience.',
            { relation: 10, xp: 6 },
          ),
          choice(
            'Ask what surprised him when he first joined.',
            'Meet the person behind the pitch',
            '“How much Jules knows. And how little my job title explains.” +11 relationship, +17 social.',
            { relation: 11, social: 17 },
          ),
          choice(
            'Ask how quickly people get promoted here.',
            'Show ambition',
            '“Fast enough if people trust your work. Slower if you only talk about it.” +7 relationship, +4 experience, +3 stress.',
            { relation: 7, xp: 4, stress: 3, focus: 'craft' },
          ),
        ],
      },
      {
        text: '“The client wants a promise before we have the estimate,” Leon says. “I could say Friday and let the universe handle the details.”',
        choices: [
          choice(
            'Offer a range and confirm the scope first.',
            'Honest expectations · +8 XP',
            '“Less impressive in the moment. Much better on Friday.” +12 relationship, +3 reputation.',
            { relation: 12, reputation: 3, xp: 8, flag: 'leon-honest' },
          ),
          choice(
            'Promise Friday. Confidence is contagious.',
            'An easy promise, a harder week',
            'He sends the message and immediately looks worried. +3 relationship, +9 stress, −2 reputation.',
            { relation: 3, stress: 9, reputation: -2 },
          ),
          choice(
            'Ask who would do the extra work behind that promise.',
            'Make the cost visible',
            'He looks toward Maya’s desk. “Right. I should ask them first.” +10 relationship, +2 reputation.',
            { relation: 10, reputation: 2, flag: 'leon-honest' },
          ),
        ],
      },
      {
        text: '“Morgan liked the client deck,” Leon says. “I presented it, but most of the useful slides were everyone else’s. How do I talk about that without sounding rehearsed?”',
        choices: [
          choice(
            'Name who made each useful part.',
            'Share the credit clearly',
            '“Maya made the story clear. Theo checked the numbers. Jules made the room exist.” He writes it down. +12 relationship, +3 reputation.',
            { relation: 12, reputation: 3, flag: 'leon-shared', focus: 'people' },
          ),
          choice(
            'Keep the spotlight. You did the presenting.',
            'Visibility at a cost',
            '“Maybe.” He does not sound convinced. +2 relationship, −3 reputation.',
            { relation: 2, reputation: -3, stress: 3 },
          ),
          choice(
            'Tell him a specific thing he did well, too.',
            'Credit does not have to be scarce',
            '“I did make the next steps clear.” He relaxes and adds the team’s names. +13 relationship, −5 stress.',
            { relation: 13, stress: -5, flag: 'leon-shared' },
          ),
        ],
      },
      {
        text: flag('leon-honest')
          ? '“The client accepted the realistic scope. Apparently trust is more useful than an impressive deadline.” Leon looks relieved.'
          : '“Tomorrow is the launch. I am trying to make every promise on this page mean something specific.”',
        choices: [
          choice(
            'Rehearse the difficult client question together.',
            'Prepare, rather than improvise · 20 min',
            'You practise saying what you know and what you need to check. +11 relationship, +9 experience; 10% focus support.',
            { relation: 11, xp: 9, support: 0.1, minutes: 20 },
          ),
          choice(
            'Ask what he is doing when the launch is over.',
            'Remember there is an after',
            '“My sister’s birthday. I nearly forgot.” He puts it in his calendar. +13 relationship, −8 stress.',
            { relation: 13, stress: -8, social: 19 },
          ),
          choice(
            'Tell him not to worry about questions until they happen.',
            'Less preparation, less confidence',
            '“That is one strategy.” He goes back to his notes. +2 relationship, +4 stress.',
            { relation: 2, stress: 4, minutes: 8 },
          ),
        ],
      },
      {
        text: flag('leon-shared')
          ? '“I put everyone’s name on the closing slide. The client thanked the whole team.” Leon smiles. “Turns out sharing credit does not use it up.”'
          : '“That was a week.” Leon straightens the client packets. “I am still figuring out how to be ambitious without making everyone tired.”',
        choices: [
          choice(
            'Say the best part was how the team worked together.',
            'Recognize a shared win',
            '“Same. I would like to do more of that.” +15 relationship, +3 reputation.',
            { relation: 15, reputation: 3, social: 20, focus: 'people' },
          ),
          choice(
            'Ask for candid feedback on your contribution.',
            'An honest review · +12 XP',
            '“You made things clearer. Keep doing that—and ask for help a little earlier.” +10 relationship, +12 experience.',
            { relation: 10, xp: 12, focus: 'craft' },
          ),
          choice(
            'Remind him to leave for his sister’s birthday.',
            'Keep the life attached to the career',
            '“Right. Thank you.” He closes the laptop instead of opening another tab. +14 relationship, −10 stress.',
            { relation: 14, stress: -10, focus: 'balance' },
          ),
        ],
      },
    ];
    return stories[day - 1];
  }

  private bossDialogue(day: number): InternalDialogue {
    const done = this.state.tasks.filter((task) => task.done).length;
    const stories: InternalDialogue[] = [
      {
        text: 'Morgan looks up from a remarkably short to-do list. “Welcome. The first week is about finding your rhythm. What do you want people to be able to count on you for?”',
        choices: [
          choice(
            'Careful work that holds up under scrutiny.',
            'Choose a craft-focused first week',
            '“Then do the check before the confident answer.” +8 relationship, +8 experience. Your ambition has a direction.',
            { relation: 8, xp: 8, focus: 'craft', flag: 'boss-ambition' },
          ),
          choice(
            'Helping people do good work together.',
            'Choose a people-focused first week',
            '“Good. Start by learning what their work actually involves.” +10 relationship, +2 reputation.',
            { relation: 10, reputation: 2, focus: 'people', flag: 'boss-people' },
          ),
          choice(
            'Being reliable without making overwork the plan.',
            'Choose a sustainable first week',
            '“That is a better promise than unlimited availability.” +9 relationship, −5 stress.',
            { relation: 9, stress: -5, focus: 'balance', flag: 'boss-boundaries' },
          ),
        ],
      },
      {
        text: `“How is the workload feeling? I can see ${done} assignment${done === 1 ? '' : 's'} done today. I cannot see how much energy it took.”`,
        choices: [
          choice(
            'Give a clear status and name your main constraint.',
            'Useful communication · +3 reputation',
            '“That I can work with. Keep telling me before a deadline gets strange.” +10 relationship, +3 reputation, −5 stress.',
            { relation: 10, reputation: 3, stress: -5 },
          ),
          choice(
            'Say everything is fine, regardless.',
            'Keep the pressure to yourself',
            '“All right.” The conversation ends, but the work does not get smaller. +2 relationship, +8 stress.',
            { relation: 2, stress: 8, minutes: 8 },
          ),
          choice(
            'Ask which result matters most today.',
            'Clarify the priority · focus support',
            '“An accurate report and a clear handover. Those matter more than looking busy.” +8 relationship; 10% focus support.',
            { relation: 8, support: 0.1, xp: 5 },
          ),
        ],
      },
      {
        text: '“The launch is getting attention upstairs,” Morgan says. “Attention can make people hide uncertainty. I would rather hear a useful doubt now than a confident surprise on Friday.”',
        choices: [
          choice(
            'Explain one check you are using to catch mistakes.',
            'Show the process · +10 XP',
            '“Good. A repeatable check beats a heroic rescue.” +11 relationship, +3 reputation, +10 experience.',
            { relation: 11, reputation: 3, xp: 10 },
          ),
          choice(
            'Credit someone whose work made yours better.',
            'Make teamwork visible',
            '“I will make sure that contribution is in the review.” +10 relationship, +3 reputation.',
            { relation: 10, reputation: 3, focus: 'people' },
          ),
          choice(
            'Promise there will be absolutely no problems.',
            'An impossible guarantee',
            '“I asked for visibility, not certainty.” The room becomes slightly more formal. −5 relationship, +6 stress.',
            { relation: -5, stress: 6, reputation: -2 },
          ),
        ],
      },
      {
        text: '“One day to launch. What would make tomorrow work better?” Morgan turns the laptop so the project plan is visible to both of you.',
        choices: [
          choice(
            'Give every open question an owner and a deadline.',
            'Turn uncertainty into a plan',
            '“Excellent. Nobody has to guess what ‘we’ means.” +10 relationship, +3 reputation; 10% focus support.',
            { relation: 10, reputation: 3, support: 0.1, minutes: 20 },
          ),
          choice(
            'Protect enough time for the team to rest tonight.',
            'Treat capacity as part of the plan',
            '“Agreed. Tired people are not a contingency strategy.” +12 relationship, −10 stress.',
            { relation: 12, stress: -10, flag: 'boss-boundaries' },
          ),
          choice(
            'Volunteer to personally cover every possible gap.',
            'Ambitious, expensive in energy',
            '“I need a team, not one exhausted backup plan.” +3 relationship, −7 energy, +9 stress.',
            { relation: 3, energy: -7, stress: 9 },
          ),
        ],
      },
      {
        text: `“First week review,” Morgan says. “You are a ${this.getCareer().title.toLowerCase()} now. I have seen the work. What do you want to carry into next week?”`,
        choices: [
          choice(
            'A harder problem, with clear support and expectations.',
            'Keep growing deliberately · +15 XP',
            '“Good. Growth with a plan.” +12 relationship, +15 experience, +3 reputation.',
            { relation: 12, xp: 15, reputation: 3, focus: 'craft' },
          ),
          choice(
            'The team habits that made the launch easier.',
            'Build a better place to work',
            '“Write down what worked. We should not have to reinvent a good week.” +13 relationship, +4 reputation.',
            { relation: 13, reputation: 4, focus: 'people' },
          ),
          choice(
            'Good work, a real lunch, and evenings that are mine.',
            'Define success on purpose',
            '“That sounds like someone we can count on for more than a week.” +12 relationship, −12 stress, +2 reputation.',
            { relation: 12, stress: -12, reputation: 2, focus: 'balance' },
          ),
        ],
      },
    ];
    return stories[day - 1];
  }
}
