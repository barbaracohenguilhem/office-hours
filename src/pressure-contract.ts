import type { ActionResult, WorkAction } from './simulation.ts';

export type PressureDifficulty = 'relaxed' | 'standard' | 'demanding';
export type ProjectScope = 'lean' | 'full' | 'bold';
export type WorkApproach = 'rush' | 'focused' | 'careful';
export interface PressureChoice {
  id: string;
  label: string;
  detail: string;
  disabled?: boolean;
  reason?: string;
}
export interface PressureApproach {
  id: WorkApproach;
  label: string;
  minutes: number;
  qualityModifier: number;
  fatigue: number;
  detail: string;
  disabled: boolean;
  reason?: string;
}
export interface PressureStageView {
  id: string;
  title: string;
  station: string;
  action: WorkAction;
  status: 'locked' | 'ready' | 'rework' | 'complete' | 'delegated' | 'waived';
  quality: number;
  requiredQuality: number;
  attempts: number;
  detail: string;
  reason: string;
  approaches: PressureApproach[];
  delegation: {
    npcId: string;
    name: string;
    quality: number;
    minutes: number;
    cost: number;
    available: boolean;
    reason: string;
  }[];
}
export interface PressureProjectView {
  id: string;
  title: string;
  client: string;
  brief: string;
  stretch: boolean;
  scope: ProjectScope;
  status: 'active' | 'delivered' | 'missed';
  deadline: string;
  deadlineDay: number;
  deadlineMinute: number;
  remainingMinutes: number;
  reward: number;
  standingReward: number;
  estimatedMinutes: number;
  capacityLabel: string;
  quality: number;
  qualityTarget: number;
  debt: number;
  stages: PressureStageView[];
  scopeChoices: PressureChoice[];
  choices: PressureChoice[];
  setback: {
    title: string;
    forecast: string;
    status: 'forecast' | 'active' | 'resolved';
    detail: string;
    choices: PressureChoice[];
  };
  deliverable: boolean;
  deliveryReason: string;
  outcome: string;
}
export interface PressureSnapshot {
  day: number;
  time: string;
  phase: string;
  active: boolean;
  startsDay: number;
  difficulty: PressureDifficulty;
  pendingDifficulty: PressureDifficulty | null;
  difficulties: { id: PressureDifficulty; label: string; detail: string }[];
  fatigue: number;
  qualityPenalty: number;
  recovery: string;
  standing: number;
  standingLabel: string;
  probation: boolean;
  workload: {
    availableMinutes: number;
    committedMinutes: number;
    dailyTaskMinutes: number;
    overloaded: boolean;
    detail: string;
  };
  projects: PressureProjectView[];
  stretchOffer: { available: boolean; title: string; detail: string; reason: string };
  jobs: {
    id: string;
    projectId: string;
    stageId: string;
    npcId: string;
    npcName: string;
    status: 'working' | 'complete' | 'interrupted';
    due: string;
    quality: number;
  }[];
  journal: { id: string; day: number; title: string; body: string }[];
  history: {
    id: string;
    day: number;
    title: string;
    outcome: string;
    quality: number;
    reward: number;
    status: 'delivered' | 'missed';
  }[];
  warnings: string[];
}
export type PressureAction =
  | { type: 'difficulty'; difficulty: PressureDifficulty }
  | { type: 'acceptStretch' }
  | { type: 'scope'; projectId: string; scope: ProjectScope }
  | { type: 'work'; projectId: string; stageId: string; approach: WorkApproach; quality: number }
  | { type: 'delegate'; projectId: string; stageId: string; npcId: string }
  | { type: 'review'; projectId: string }
  | { type: 'extend'; projectId: string }
  | { type: 'escalate'; projectId: string }
  | { type: 'resolve'; projectId: string; choice: 'verify' | 'specialist' | 'cut' }
  | { type: 'deliver'; projectId: string };
export interface PressureBridge {
  sync(): void;
  getSnapshot(): PressureSnapshot;
  act(action: PressureAction): ActionResult;
}
