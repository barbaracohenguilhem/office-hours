import type { PressureDifficulty, ProjectScope } from './pressure-contract.ts';
import type { Phase, WorkAction } from './simulation.ts';

export interface PressureStageData {
  id: string;
  title: string;
  action: WorkAction;
  station: string;
  quality: number;
  attempts: number;
  complete: boolean;
  waived: boolean;
}
export interface PressureProjectData {
  id: string;
  template: number;
  title: string;
  client: string;
  brief: string;
  stretch: boolean;
  recovery: boolean;
  scope: ProjectScope;
  difficulty: PressureDifficulty;
  acceptedDay: number;
  deadlineDay: number;
  deadlineMinute: number;
  dependencyDay: number;
  dependencyMinute: number;
  status: 'active' | 'delivered' | 'missed';
  stages: PressureStageData[];
  debt: number;
  setback: 'forecast' | 'active' | 'resolved';
  setbackChoice: string;
  extended: boolean;
  escalated: boolean;
  reward: number;
  outcome: string;
}
export interface PressureJobData {
  id: string;
  projectId: string;
  stageId: string;
  npcId: string;
  day: number;
  dueDay: number;
  dueMinute: number;
  quality: number;
  status: 'working' | 'complete' | 'interrupted';
}
export interface PressureNote {
  id: string;
  day: number;
  title: string;
  body: string;
}
export interface PressureHistory {
  id: string;
  day: number;
  title: string;
  outcome: string;
  quality: number;
  reward: number;
  status: 'delivered' | 'missed';
}
export interface PressureData {
  version: 4;
  day: number;
  phase: Phase;
  startsDay: number;
  difficulty: PressureDifficulty;
  pendingDifficulty: PressureDifficulty | null;
  fatigue: number;
  standing: number;
  nextOfferDay: number;
  serial: number;
  projects: PressureProjectData[];
  jobs: PressureJobData[];
  journal: PressureNote[];
  history: PressureHistory[];
  observedTaskIds: string[];
  homeActivities: string[];
  recoveryApplied: boolean;
  dayPeakStress: number;
  lastMinute: number;
  lateMinutes: number;
}
const clamp = (n: number, min = 0, max = 100) => Math.min(max, Math.max(min, n));
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const n = (v: unknown, def: number, min = 0, max = 100) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : def;
const i = (v: unknown, def: number, min = 0, max = 10000) => Math.floor(n(v, def, min, max));
const str = (v: unknown, def = '', max = 180) =>
  typeof v === 'string'
    ? Array.from(v, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
        .join('')
        .slice(0, max)
    : def;
const one = <T extends string>(v: unknown, opts: readonly T[], def: T): T =>
  opts.includes(v as T) ? (v as T) : def;
const list = (v: unknown, max = 30): unknown[] => (Array.isArray(v) ? v.slice(-max) : []);
const unique = <T extends { id: string }>(items: T[]) =>
  items.filter((v, index) => v.id && items.findIndex((x) => x.id === v.id) === index);
export const PRESSURE_DIFFICULTIES: PressureDifficulty[] = ['relaxed', 'standard', 'demanding'];
export function pressureWorkPenalty(pressure?: PressureData): number {
  if (!pressure || pressure.day < pressure.startsDay) return 0;
  return Math.round(clamp((pressure.fatigue - 20) * 0.002, 0, 0.12) * 1000) / 1000;
}
export function sanitizePressure(
  value: unknown,
  day: number,
  phase: Phase,
  minute: number,
): PressureData {
  const v = rec(value),
    valid = v.version === 4;
  const freshStart =
    day === 1 && phase === 'office' && minute <= 540 ? day : Math.min(10000, day + 1);
  const data: PressureData = {
    version: 4,
    day: i(v.day, day, 1),
    phase: one(v.phase, ['office', 'home', 'summary', 'ending'], phase),
    startsDay: i(v.startsDay, freshStart, 1),
    difficulty: one(v.difficulty, PRESSURE_DIFFICULTIES, 'demanding'),
    pendingDifficulty: PRESSURE_DIFFICULTIES.includes(v.pendingDifficulty as PressureDifficulty)
      ? (v.pendingDifficulty as PressureDifficulty)
      : null,
    fatigue: n(v.fatigue, 0),
    standing: n(v.standing, 55),
    nextOfferDay: i(v.nextOfferDay, freshStart, 1),
    serial: i(v.serial, 0, 0, 1000000),
    projects: [],
    jobs: [],
    journal: [],
    history: [],
    observedTaskIds: [...new Set(list(v.observedTaskIds, 20).map((x) => str(x, '', 70)))],
    homeActivities: [
      ...new Set(
        list(v.homeActivities, 3)
          .filter((x) => ['exercise', 'read', 'cook'].includes(String(x)))
          .map(String),
      ),
    ],
    recoveryApplied: v.recoveryApplied === true,
    dayPeakStress: n(v.dayPeakStress, 0),
    lastMinute: n(v.lastMinute, minute, 540, 1440),
    lateMinutes: n(v.lateMinutes, 0, 0, 480),
  };
  if (!valid) return data;
  data.projects = unique(
    list(v.projects, 4).map((raw) => {
      const p = rec(raw);
      return {
        id: str(p.id, '', 80),
        template: i(p.template, 0, 0, 2),
        title: str(p.title, 'Client project', 100),
        client: str(p.client, 'Client', 80),
        brief: str(p.brief, 'Complete the agreed deliverables.', 450),
        stretch: p.stretch === true,
        recovery: p.recovery === true,
        scope: one(p.scope, ['lean', 'full', 'bold'], 'full'),
        difficulty: one(p.difficulty, PRESSURE_DIFFICULTIES, 'demanding'),
        acceptedDay: i(p.acceptedDay, day, 1),
        deadlineDay: i(p.deadlineDay, day + 2, 1),
        deadlineMinute: n(p.deadlineMinute, 900, 540, 1020),
        dependencyDay: i(p.dependencyDay, day + 1, 1),
        dependencyMinute: n(p.dependencyMinute, 630, 540, 1020),
        status: one(p.status, ['active', 'delivered', 'missed'], 'active'),
        stages: unique(
          list(p.stages, 4).map((item) => {
            const s = rec(item),
              action = one<WorkAction>(
                s.action,
                ['archive', 'report', 'meeting', 'printer', 'inbox'],
                'report',
              );
            return {
              id: str(s.id, '', 30),
              title: str(s.title, 'Project stage', 100),
              action,
              station: action === 'report' || action === 'inbox' ? 'desk' : action,
              quality: n(s.quality, 0, 0, 1),
              attempts: i(s.attempts, 0, 0, 1000),
              complete: s.complete === true,
              waived: s.waived === true,
            };
          }),
        ),
        debt: i(p.debt, 0, 0, 12),
        setback: one(p.setback, ['forecast', 'active', 'resolved'], 'forecast'),
        setbackChoice: str(p.setbackChoice, '', 30),
        extended: p.extended === true,
        escalated: p.escalated === true,
        reward: i(p.reward, 0, 0, 10000),
        outcome: str(p.outcome, '', 500),
      };
    }),
  ).filter((p) => p.stages.length >= 2);
  data.jobs = unique(
    list(v.jobs, 20).map((raw) => {
      const j = rec(raw);
      return {
        id: str(j.id, '', 100),
        projectId: str(j.projectId, '', 80),
        stageId: str(j.stageId, '', 30),
        npcId: one(j.npcId, ['maya', 'theo', 'jules', 'leon'], 'maya'),
        day: i(j.day, day, 1),
        dueDay: i(j.dueDay, day, 1),
        dueMinute: n(j.dueMinute, 1020, 540, 1020),
        quality: n(j.quality, 0.6, 0, 1),
        status: one(j.status, ['working', 'complete', 'interrupted'], 'working'),
      };
    }),
  ).filter((j) =>
    data.projects.some((p) => p.id === j.projectId && p.stages.some((s) => s.id === j.stageId)),
  );
  data.journal = unique(
    list(v.journal, 40).map((raw) => {
      const m = rec(raw);
      return {
        id: str(m.id, '', 110),
        day: i(m.day, day, 1),
        title: str(m.title, 'Project update', 100),
        body: str(m.body, '', 600),
      };
    }),
  );
  data.history = unique(
    list(v.history, 30).map((raw) => {
      const h = rec(raw);
      return {
        id: str(h.id, '', 80),
        day: i(h.day, day, 1),
        title: str(h.title, 'Client project', 100),
        outcome: str(h.outcome, '', 500),
        quality: n(h.quality, 0, 0, 1),
        reward: i(h.reward, 0, 0, 10000),
        status: one(h.status, ['delivered', 'missed'], 'missed'),
      };
    }),
  );
  return data;
}
