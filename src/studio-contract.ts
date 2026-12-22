import type { StudioStories } from './studio-stories-contract';
export type StudioSkill = 'design' | 'analysis' | 'engineering' | 'people';
export type StudioFurnitureKind = 'desk' | 'meeting' | 'server' | 'lounge' | 'coffee' | 'plant';
export type StudioPolicy = 'balanced' | 'crunch' | 'craft';
export type StudioPhase = 'playing' | 'review' | 'won' | 'closed';
export interface StudioFurniture {
  id: string;
  kind: StudioFurnitureKind;
  col: number;
  row: number;
  rotation: 0 | 1;
}
export interface StudioWorker {
  id: string;
  name: string;
  role: string;
  color: string;
  trait: string;
  skills: Record<StudioSkill, number>;
  salary: number;
  hireFee: number;
  morale: number;
  fatigue: number;
  projectId: string | null;
  deskId: string | null;
  onBreak: boolean;
  founder: boolean;
  warningDays: number;
}
export interface StudioBrief {
  id: string;
  client: string;
  title: string;
  description: string;
  skill: StudioSkill;
  work: number;
  fee: number;
  quality: number;
  deadlineDays: number;
  closes: number;
  rival: string;
  rivalScore: number;
  requirements: StudioFurnitureKind[];
  returning?: boolean;
  flagship?: boolean;
}
export interface StudioProject {
  id: string;
  brief: StudioBrief;
  scope: 'lean' | 'full' | 'premium';
  approach: 'value' | 'balanced' | 'quality';
  workDone: number;
  workTotal: number;
  qualitySum: number;
  qualityWeight: number;
  deadline: number;
  fee: number;
  requiredQuality: number;
  status: 'active' | 'review' | 'delivered' | 'lost';
  rework: number;
  manualDay: number;
  contributions?: Record<string, number>;
  production?: StudioProduction;
}
export interface StudioIncident {
  id: string;
  title: string;
  body: string;
  expires: number;
  options: { id: string; label: string; detail: string }[];
}
export interface StudioLog {
  id: string;
  day: number;
  title: string;
  text: string;
  kind: 'good' | 'bad' | 'info';
}
export interface StudioDayReview {
  day: number;
  revenue: number;
  wages: number;
  rent: number;
  net: number;
  cash: number;
  delivered: number;
  missed: number;
  headline: string;
}
export interface StudioData {
  stories?: StudioStories;
  careers: StudioCareer[];
  life: StudioLife;
  version: 1;
  name: string;
  seed: number;
  day: number;
  minute: number;
  phase: StudioPhase;
  cash: number;
  reputation: number;
  delivered: number;
  missed: number;
  revenue: number;
  debt: number;
  debtUsed: boolean;
  expansion: 0 | 1 | 2;
  policy: StudioPolicy;
  workers: StudioWorker[];
  furniture: StudioFurniture[];
  briefs: StudioBrief[];
  projects: StudioProject[];
  incident: StudioIncident | null;
  logs: StudioLog[];
  reviews: StudioDayReview[];
  serial: number;
  dayRevenue: number;
  rivalWins: number;
  wonCelebrated: boolean;
}
export interface StudioCatalogItem {
  kind: StudioFurnitureKind;
  name: string;
  price: number;
  width: number;
  height: number;
  description: string;
}
export interface StudioResult {
  ok: boolean;
  title: string;
  message: string;
}
export type StudioAction =
  | { type: 'story-choice'; storyId: string; choiceId: string }
  | { type: 'stage-review' | 'stage-revise' | 'stage-concede'; projectId: string }
  | { type: 'scope-change'; projectId: string; choice: 'paid' | 'protect' | 'absorb' }
  | { type: 'staff-request'; workerId: string; choice: 'raise' | 'promise' | 'decline' }
  | { type: 'train'; workerId: string; skill: StudioSkill }
  | { type: 'bond-session'; workerA: string; workerB: string }
  | { type: 'client-care'; client: string }
  | { type: 'place'; kind: StudioFurnitureKind; col: number; row: number; rotation: 0 | 1 }
  | { type: 'move'; id: string; col: number; row: number; rotation: 0 | 1 }
  | { type: 'sell'; id: string }
  | { type: 'hire'; id: string }
  | { type: 'dismiss'; id: string }
  | { type: 'assign'; workerId: string; projectId: string | null }
  | { type: 'break'; workerId: string }
  | { type: 'policy'; policy: StudioPolicy }
  | {
      type: 'bid';
      briefId: string;
      scope: 'lean' | 'full' | 'premium';
      approach: 'value' | 'balanced' | 'quality';
    }
  | { type: 'deliver'; projectId: string }
  | { type: 'rework'; projectId: string }
  | { type: 'negotiate'; projectId: string }
  | { type: 'manual'; projectId: string; quality: number }
  | { type: 'incident'; optionId: string }
  | { type: 'expand' }
  | { type: 'loan' }
  | { type: 'repay' }
  | { type: 'next-day' }
  | { type: 'continue' };
export interface StudioBidPreview {
  score: number;
  rivalScore: number;
  wins: boolean;
  fee: number;
  work: number;
  quality: number;
  deadlineDays: number;
  reason: string;
}
export interface StudioSnapshot {
  state: StudioData;
  catalog: StudioCatalogItem[];
  candidates: StudioWorker[];
  cols: number;
  rows: number;
  dailyBurn: number;
  runway: number;
  quality: number;
  capacity: number;
  activeProjects: StudioProject[];
  nextUnlock: string;
  goal: { revenue: number; reputation: number; delivered: number };
}
export interface StudioEngineAPI {
  state: StudioData;
  tick(minutes: number): void;
  act(action: StudioAction): StudioResult;
  getSnapshot(): StudioSnapshot;
  previewBid(
    briefId: string,
    scope: StudioProject['scope'],
    approach: StudioProject['approach'],
  ): StudioBidPreview | null;
  canPlace(
    kind: StudioFurnitureKind,
    col: number,
    row: number,
    rotation: 0 | 1,
    ignoreId?: string,
  ): { ok: boolean; reason: string };
  save(): string;
}

// Persistent relationships and scheduled activities for Independent.
export interface StudioClient {
  name: string;
  trust: number;
  delivered: number;
  lost: number;
  lastDeliveryDay: number;
  lastContactDay: number;
  invitationDay: number;
  preference: 'value' | 'quality' | 'partnership';
}
export interface StudioRival {
  id: string;
  name: string;
  specialty: StudioSkill;
  momentum: number;
  won: number;
  lost: number;
  lastMove: string;
}
export interface StudioBond {
  a: string;
  b: string;
  trust: number;
  sharedMinutes: number;
  lastSocialDay: number;
}
export interface StudioSession {
  id: string;
  kind: 'training' | 'mediation' | 'client-care' | 'project-review';
  projectId?: string;
  stageId?: string;
  workerIds: string[];
  skill?: StudioSkill;
  client?: string;
  starts: number;
  ends: number;
}
export interface StudioLife {
  version: 1;
  clients: StudioClient[];
  rivals: StudioRival[];
  bonds: StudioBond[];
  sessions: StudioSession[];
  trainingDays: Record<string, number>;
  lastRivalDay: number;
  alumni: StudioWorker[];
}

// V9: optional staged commissions preserve all previously signed terms.
export interface StudioStage {
  id: string;
  title: string;
  description: string;
  skill: StudioSkill;
  workTotal: number;
  workDone: number;
  qualitySum: number;
  qualityWeight: number;
  requiredQuality: number;
  status: 'locked' | 'working' | 'approval' | 'signed';
  revisions: number;
  conceded: boolean;
}
export interface StudioScopeChange {
  title: string;
  body: string;
  work: number;
  fee: number;
  status: 'pending' | 'paid' | 'protect' | 'absorb';
}
export interface StudioProduction {
  version: 1;
  stages: StudioStage[];
  paid: number;
  change: StudioScopeChange | null;
}
export interface StudioStaffRequest {
  id: string;
  kind: 'training' | 'rest' | 'ownership';
  title: string;
  body: string;
  openedDay: number;
  dueDay: number;
  status: 'open' | 'promised' | 'kept' | 'broken' | 'declined' | 'raised';
  baseline: number;
  target: number;
  skill: StudioSkill;
}
export interface StudioCareer {
  workerId: string;
  joinedDay: number;
  ambition: string;
  description: string;
  skill: StudioSkill;
  target: number;
  work: Record<StudioSkill, number>;
  training: number;
  rest: number;
  completedDay: number;
  lastRequestDay: number;
  request: StudioStaffRequest | null;
}
