import { featureKnown } from './discovery.ts';
import { FLOOR_DEFINITIONS, type FloorEngine } from './floor-engine.ts';
import { type FloorPerson, floorReservedNpc, floorWorkPenalty } from './floor-state.ts';
import type {
  CoworkerView,
  Department,
  OfficeBridge,
  OfficeCase,
  OfficeSnapshot,
} from './office-contract.ts';
import type { PressureBridge, PressureProjectView, PressureSnapshot } from './pressure-contract.ts';
import { pressureWorkPenalty } from './pressure-state.ts';
import type { GameState, WorkAction } from './simulation.ts';

export type WorkdayTab = 'queue' | 'capacity' | 'team';

export interface WorkdaySources {
  office: OfficeBridge;
  pressure: PressureBridge;
  floor: FloorEngine;
  getState: () => GameState;
  getActionCost: (action: string) => number;
}

export interface DailyDelegateOption {
  npcId: string;
  name: string;
  role: string;
  workload: number;
  trust: number;
  rivalry: number;
  cost: number;
  minutes: number;
  quality: number;
  fit: boolean;
  available: boolean;
  reason: string;
}

export interface DailyTaskItem {
  id: string;
  title: string;
  description: string;
  action: string;
  station: string;
  stationName: string;
  minutes: number;
  reward: number;
  done: boolean;
  delegated: boolean;
  delegatedTo?: string;
  delegatedDue?: string;
  canWork: boolean;
  canDelegate: boolean;
  delegationLockedReason: string;
  delegationOptions: DailyDelegateOption[];
}

export interface FloorHelperOption {
  npcId: FloorPerson;
  name: string;
  trust: number;
  workload: number;
  minutes: number;
  available: boolean;
  budgetAvailable: boolean;
  budgetCost: number;
  favorCost: { relationship: number; trust: number };
  reason: string;
}

export interface FloorIncidentItem {
  id: string;
  title: string;
  body: string;
  speaker: string;
  step: 0 | 1 | 2;
  steps: [string, string, string];
  instruction: string;
  station: string;
  stationName: string;
  remaining: number;
  repairMinutes: number;
  serviceHealth: number;
  helpUsed: boolean;
  assistant: {
    npcId: FloorPerson;
    name: string;
    remaining: number;
    mode: 'carry' | 'extend';
  } | null;
  modes: readonly ('carry' | 'extend')[];
  helpers: FloorHelperOption[];
}

export interface QualityBreakdown {
  fatiguePenalty: number;
  floorPenalty: number;
  needsPenalty: number;
  needsReasons: string[];
  focusScheduled: boolean;
  focusRemaining: number;
  focusBonus: number;
  policyBonus: number;
  supportBonus: number;
  totalPenalty: number;
  totalBonus: number;
}

export interface ShiftCapacityForecast {
  rawAvailableMinutes: number;
  calendarReservedMinutes: number;
  availableMinutes: number;
  dailyTaskMinutes: number;
  commissionMinutes: number;
  floorRepairMinutes: number;
  committedMinutes: number;
  bufferMinutes: number;
  overloaded: boolean;
  utilizationPct: number;
}

export interface ActiveAssignmentView {
  id: string;
  npcId: string;
  npcName: string;
  kind: 'daily' | 'commission' | 'floor';
  title: string;
  statusLabel: string;
  dueLabel: string;
  quality?: number;
}

export interface WorkdaySnapshot {
  day: number;
  time: string;
  phase: string;
  department: Department;
  locationLabel: string;
  playerName: string;
  career: string;
  contractsKnown: boolean;
  equipmentKnown: boolean;
  office: OfficeSnapshot;
  pressure: PressureSnapshot;
  floor: ReturnType<FloorEngine['getSnapshot']>;
  floorIncident: FloorIncidentItem | null;
  activeCommissions: PressureProjectView[];
  dailyTasks: DailyTaskItem[];
  openCases: OfficeCase[];
  resolvedCases: OfficeCase[];
  openQueueCount: number;
  capacity: ShiftCapacityForecast;
  quality: QualityBreakdown;
  activeAssignments: ActiveAssignmentView[];
  coworkers: CoworkerView[];
  delegationCap: number;
  delegationsUsed: number;
  negotiateReason: string;
}

const FIT: Record<string, WorkAction[]> = {
  maya: ['meeting', 'report'],
  theo: ['report', 'archive'],
  jules: ['printer', 'archive'],
  leon: ['meeting', 'inbox'],
};

const STATION_NAMES: Record<string, string> = {
  desk: 'Your desk',
  printer: 'Print station',
  archive: 'Records archive',
  meeting: 'Meeting room',
  water: 'Water cooler',
  coffee: 'Coffee bar',
  lounge: 'Lounge',
};

const WORK_ACTIONS = new Set<string>(['inbox', 'report', 'printer', 'meeting', 'archive']);

const clamp = (value: number, min = 0, max = 100): number => Math.max(min, Math.min(max, value));

function minutesAt(stamp: string): number {
  const match = stamp.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!match) return Number.NaN;
  let hours = Number(match[1]);
  if (match[3]) {
    hours %= 12;
    if (match[3].toUpperCase() === 'PM') hours += 12;
  }
  return hours * 60 + Number(match[2]);
}

function calendarReservedMinutes(office: OfficeSnapshot, nowMinute: number): number {
  if (office.phase !== 'office') return 0;
  const intervals = office.calendar
    .filter(
      (e) =>
        ![
          'Team routine',
          'Delegated',
          'Delivered',
          'resolved',
          'missed',
          'Focus',
          'Shift',
        ].includes(e.kind),
    )
    .map((e) => [Math.max(nowMinute, minutesAt(e.start)), Math.min(1020, minutesAt(e.end))])
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((a, b) => a[0] - b[0]);
  let reserved = 0;
  let lastEnd = nowMinute;
  for (const [start, end] of intervals) {
    reserved += Math.max(0, end - Math.max(start, lastEnd));
    lastEnd = Math.max(lastEnd, end);
  }
  return Math.round(reserved);
}

/**
 * Read-only aggregation bridge that reads OfficeBridge, PressureBridge, and FloorEngine
 * snapshots into a single coherent Workday Desk view model without mutating save schemas.
 */
export class WorkdayBridge {
  private readonly sources: WorkdaySources;

  constructor(sources: WorkdaySources) {
    this.sources = sources;
  }

  getSnapshot(): WorkdaySnapshot {
    const state = this.sources.getState();
    const office = this.sources.office.getSnapshot();
    const pressure = this.sources.pressure.getSnapshot();
    const floor = this.sources.floor.getSnapshot();

    const contractsKnown = featureKnown(state, 'contracts');
    const equipmentKnown = featureKnown(state, 'equipment');

    const delegationCap = state.politics?.director === 'player' ? 5 : state.xp >= 980 ? 4 : 2;
    const delegationsUsed = office.management.delegated.length;
    const coworkerMap = new Map(office.coworkers.map((c) => [c.id, c]));

    // Active floor incident (gated behind equipment discovery)
    let floorIncident: FloorIncidentItem | null = null;
    if (equipmentKnown && floor.active) {
      const active = floor.active;
      const def = FLOOR_DEFINITIONS.find((d) => d.id === active.scenario);
      const repairMinutes = active.step === 0 ? 15 : active.step === 1 ? 11 : 7;
      floorIncident = {
        id: active.id,
        title: active.title,
        body: active.body,
        speaker: active.speaker,
        step: active.step,
        steps: def ? def.steps : ['Collect parts', 'Deliver parts', 'Calibrate equipment'],
        instruction: active.instruction,
        station: active.station,
        stationName: active.stationName,
        remaining: active.remaining,
        repairMinutes,
        serviceHealth: floor.serviceHealth,
        helpUsed: active.helpUsed,
        assistant: active.assistant
          ? {
              npcId: active.assistant.npcId,
              name: active.assistant.name,
              remaining: active.assistant.remaining,
              mode: active.assistant.mode,
            }
          : null,
        modes: active.step === 2 ? (['extend'] as const) : (['carry', 'extend'] as const),
        helpers: floor.helpers.map((h) => ({
          npcId: h.npcId,
          name: h.name,
          trust: h.trust,
          workload: coworkerMap.get(h.npcId)?.workload ?? 50,
          minutes: h.minutes,
          available: h.available,
          budgetAvailable: h.budgetAvailable,
          budgetCost: h.budgetCost,
          favorCost: h.favorCost,
          reason: h.reason,
        })),
      };
    }

    // Active client commissions (gated behind contracts discovery)
    const activeCommissions =
      contractsKnown && pressure.active
        ? pressure.projects.filter((p) => p.status === 'active')
        : [];

    // Daily tasks with inline delegation options matching OfficeLife.delegate rules
    const dailyTasks: DailyTaskItem[] = state.tasks.map((task) => {
      const delegatedRecord = office.management.delegated.find((d) => d.taskId === task.id);
      const isWorkingDelegated = delegatedRecord?.status === 'working';
      const minutes = this.sources.getActionCost(task.action);
      const isWorkAction = WORK_ACTIONS.has(task.action);
      const canWork =
        office.phase === 'office' && !task.done && !isWorkingDelegated && isWorkAction;

      let delegationLockedReason = '';
      if (office.phase !== 'office') delegationLockedReason = 'Available next shift.';
      else if (!office.management.unlocked)
        delegationLockedReason = 'Unlocks at Team lead (610 XP).';
      else if (delegationsUsed >= delegationCap)
        delegationLockedReason = `${delegationCap} handovers are already assigned today.`;
      else if (office.management.budget < 12) delegationLockedReason = 'Requires $12 team budget.';

      const delegationOptions: DailyDelegateOption[] = office.coworkers.map((c) => {
        const fit = FIT[c.id]?.includes(task.action as WorkAction) ?? false;
        const duration = Math.ceil(minutes * (fit ? 1.1 : 1.65) + 12 + c.workload * 0.2);
        const quality =
          Math.round(
            clamp(
              0.57 +
                (fit ? 0.19 : 0) +
                c.trust * 0.0015 -
                c.workload * 0.0015 -
                c.rivalry * 0.001 +
                (office.management.morale - 50) * 0.001 +
                (office.management.policy === 'craft' ? 0.05 : 0),
              0.35,
              0.98,
            ) * 100,
          ) / 100;

        let reason = delegationLockedReason;
        if (!reason) {
          if (floorReservedNpc(state.floor, c.id)) reason = 'Helping on the floor.';
          else if (state.pressure?.jobs.some((j) => j.npcId === c.id && j.status === 'working'))
            reason = 'On a client project.';
          else if (
            office.management.delegated.some((d) => d.npcId === c.id && d.status === 'working')
          )
            reason = 'Handling another task.';
          else if (c.workload > 82) reason = 'At capacity (>82% workload).';
          else if (c.trust < 20) reason = 'Needs 20 trust first.';
          else if (c.rivalry > 75) reason = 'Repair rivalry first.';
          else if (state.minute + duration + 6 > 1020)
            reason = `Needs ${duration + 6} min before 17:00.`;
        }

        return {
          npcId: c.id,
          name: c.name,
          role: c.role,
          workload: c.workload,
          trust: c.trust,
          rivalry: c.rivalry,
          cost: 12,
          minutes: duration,
          quality,
          fit,
          available: !reason,
          reason,
        };
      });

      return {
        id: task.id,
        title: task.title,
        description: task.description,
        action: task.action,
        station: task.station,
        stationName: STATION_NAMES[task.station] || task.station,
        minutes,
        reward: task.reward,
        done: task.done,
        delegated: isWorkingDelegated,
        delegatedTo: delegatedRecord?.npcName,
        delegatedDue: delegatedRecord?.due,
        canWork,
        canDelegate: !task.done && !isWorkingDelegated && isWorkAction,
        delegationLockedReason,
        delegationOptions,
      };
    });

    const openCases = office.cases.filter((c) => c.status === 'open');
    const resolvedCases = office.cases.filter((c) => c.status !== 'open');

    // Combined shift capacity forecast
    const rawAvailableMinutes =
      office.phase === 'office' ? Math.max(0, Math.floor(1020 - state.minute)) : 0;
    const reservedMinutes = calendarReservedMinutes(office, state.minute);
    const availableMinutes = Math.max(0, rawAvailableMinutes - reservedMinutes);
    const dailyTaskMinutes = dailyTasks
      .filter((t) => !t.done && !t.delegated)
      .reduce((sum, t) => sum + t.minutes, 0);
    const commissionMinutes = activeCommissions.reduce(
      (sum, p) => sum + Math.ceil(p.estimatedMinutes / Math.max(1, p.deadlineDay - state.day + 1)),
      0,
    );
    const floorRepairMinutes = floorIncident ? floorIncident.repairMinutes : 0;
    const committedMinutes = dailyTaskMinutes + commissionMinutes + floorRepairMinutes;
    const bufferMinutes = availableMinutes - committedMinutes;
    const utilizationPct =
      availableMinutes > 0
        ? Math.min(100, Math.round((committedMinutes / availableMinutes) * 100))
        : committedMinutes > 0
          ? 100
          : 0;

    // Combined work quality impact breakdown
    const fatiguePenalty = pressureWorkPenalty(state.pressure);
    const floorPenalty = equipmentKnown ? floorWorkPenalty(state.floor) : 0;
    const needsReasons: string[] = [];
    let needsPenalty = 0;
    if (state.energy < 25) {
      needsPenalty += 0.12;
      needsReasons.push('Low energy (−12%)');
    }
    if (state.hunger < 25) {
      needsPenalty += 0.1;
      needsReasons.push('Hungry (−10%)');
    }
    if (state.stress > 75) {
      needsPenalty += 0.12;
      needsReasons.push('High stress (−12%)');
    }
    if (state.social < 20) {
      needsPenalty += 0.06;
      needsReasons.push('Low social (−6%)');
    }
    needsPenalty = Math.round(needsPenalty * 1000) / 1000;

    const focusRemaining = state.officeLife?.focusRemaining ?? 0;
    const focusBonus = office.focusScheduled && focusRemaining > 0 ? 0.08 : 0;
    const policyBonus = office.management.policy === 'craft' ? 0.04 : 0;
    const supportBonus = Math.round((state.dailyStats.support ?? 0) * 1000) / 1000;

    const quality: QualityBreakdown = {
      fatiguePenalty,
      floorPenalty,
      needsPenalty,
      needsReasons,
      focusScheduled: office.focusScheduled,
      focusRemaining,
      focusBonus,
      policyBonus,
      supportBonus,
      totalPenalty: Math.round((fatiguePenalty + floorPenalty + needsPenalty) * 1000) / 1000,
      totalBonus: Math.round((focusBonus + policyBonus + supportBonus) * 1000) / 1000,
    };

    // Active assignments across all three subsystems
    const activeAssignments: ActiveAssignmentView[] = [];
    if (floorIncident?.assistant) {
      activeAssignments.push({
        id: `floor-${floorIncident.id}`,
        npcId: floorIncident.assistant.npcId,
        npcName: floorIncident.assistant.name,
        kind: 'floor',
        title: floorIncident.title,
        statusLabel: floorIncident.assistant.mode === 'carry' ? 'Handling handover' : 'Buying time',
        dueLabel: `${floorIncident.assistant.remaining} min left`,
      });
    }
    if (contractsKnown) {
      for (const job of pressure.jobs.filter((j) => j.status === 'working')) {
        const proj = pressure.projects.find((p) => p.id === job.projectId);
        const stage = proj?.stages.find((s) => s.id === job.stageId);
        activeAssignments.push({
          id: `pressure-${job.id}`,
          npcId: job.npcId,
          npcName: job.npcName,
          kind: 'commission',
          title: stage
            ? `${stage.title} · ${proj?.title ?? ''}`
            : (proj?.title ?? 'Commission stage'),
          statusLabel: 'Working',
          dueLabel: `Due ${job.due}`,
          quality: job.quality,
        });
      }
    }
    for (const del of office.management.delegated.filter((d) => d.status === 'working')) {
      activeAssignments.push({
        id: `daily-${del.taskId}`,
        npcId: del.npcId,
        npcName: del.npcName,
        kind: 'daily',
        title: del.title,
        statusLabel: 'Working',
        dueLabel: `Due ${del.due}`,
        quality: del.quality,
      });
    }

    const openDailyCount = dailyTasks.filter((t) => !t.done && !t.delegated).length;
    const openQueueCount =
      (floorIncident ? 1 : 0) + activeCommissions.length + openDailyCount + openCases.length;

    const negotiateReason =
      office.phase !== 'office'
        ? 'Available next shift.'
        : !office.management.unlocked
          ? 'Unlocks at Team lead (610 XP).'
          : office.management.negotiated
            ? 'Today’s deadline has already been renegotiated.'
            : !openCases.length
              ? 'No open situation to extend.'
              : office.management.clientConfidence < 35
                ? 'Requires 35 client confidence.'
                : office.management.budget < 20
                  ? 'Requires $20 team budget.'
                  : '';

    const locationLabel =
      office.phase === 'office'
        ? { studio: 'MERIDIAN STUDIO', operations: 'OPERATIONS', terrace: 'ROOF GARDEN' }[
            office.department
          ] || 'MERIDIAN STUDIO'
        : 'OFF THE CLOCK';

    return {
      day: office.day,
      time: office.time,
      phase: office.phase,
      department: office.department,
      locationLabel,
      playerName: office.playerName,
      career: office.career,
      contractsKnown,
      equipmentKnown,
      office,
      pressure,
      floor,
      floorIncident,
      activeCommissions,
      dailyTasks,
      openCases,
      resolvedCases,
      openQueueCount,
      capacity: {
        rawAvailableMinutes,
        calendarReservedMinutes: reservedMinutes,
        availableMinutes,
        dailyTaskMinutes,
        commissionMinutes,
        floorRepairMinutes,
        committedMinutes,
        bufferMinutes,
        overloaded: bufferMinutes < 0,
        utilizationPct,
      },
      quality,
      activeAssignments,
      coworkers: office.coworkers,
      delegationCap,
      delegationsUsed,
      negotiateReason,
    };
  }
}
