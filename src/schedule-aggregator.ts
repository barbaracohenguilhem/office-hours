import type { AfterHours } from './after-hours.ts';
import { VENUE_NAMES } from './after-hours.ts';
import type { FloorEngine } from './floor-engine.ts';
import type { OfficeSnapshot } from './office-contract.ts';
import type { PoliticsSnapshot } from './politics-contract.ts';
import type { PressureSnapshot } from './pressure-contract.ts';

export type FloorSnapshot = ReturnType<FloorEngine['getSnapshot']>;
export type AfterHoursSnapshot = ReturnType<AfterHours['getSnapshot']>;

export type ScheduleSource = 'office' | 'projects' | 'politics' | 'floor' | 'evening';
export type ScheduleActionTarget = 'projects' | 'politics' | 'floor' | 'evening';

export interface ScheduleGates {
  contracts?: boolean;
  elections?: boolean;
  equipment?: boolean;
  ambitions?: boolean;
}

export interface ScheduleInput {
  office: OfficeSnapshot;
  pressure?: PressureSnapshot | null;
  politics?: PoliticsSnapshot | null;
  floor?: FloorSnapshot | null;
  evening?: AfterHoursSnapshot | null;
  gates?: ScheduleGates;
}

export interface ScheduleEntry {
  id: string;
  day: number;
  title: string;
  start: string;
  end: string;
  sortMinute: number;
  kind: string;
  detail: string;
  source: ScheduleSource;
  blocking: boolean;
  actionTarget?: ScheduleActionTarget;
  actionLabel?: string;
  urgent?: boolean;
}

export interface AggregatedSchedule {
  currentDay: number;
  days: number[];
  entries: ScheduleEntry[];
  byDay: Record<number, ScheduleEntry[]>;
  upcomingExternalCount: number;
}

const NON_BLOCKING_OFFICE_KINDS = new Set([
  'Team routine',
  'Delegated',
  'Delivered',
  'resolved',
  'missed',
  'Focus',
  'Shift',
]);

const OVERHEARD_WINDOWS = [
  { id: 'morning', start: 9 * 60 + 45, end: 11 * 60 + 55, label: 'Morning overheard window' },
  { id: 'afternoon', start: 12 * 60 + 45, end: 14 * 60 + 55, label: 'Afternoon overheard window' },
] as const;

export function parseClockMinutes(stamp: string): number {
  const m = stamp.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
  if (!m) return Number.NaN;
  let hours = Number(m[1]);
  if (m[3]) {
    hours %= 12;
    if (m[3].toUpperCase() === 'PM') hours += 12;
  }
  return hours * 60 + Number(m[2]);
}

export function formatClockMinutes(minutes: number): string {
  const clamped = Math.max(0, Math.floor(minutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Pure read-only aggregator that normalizes schedule items from all five
 * Office Life subsystems using their public getSnapshot() outputs.
 */
export function aggregateSchedule(input: ScheduleInput): AggregatedSchedule {
  const { office, pressure, politics, floor, evening } = input;
  const gates: Required<ScheduleGates> = {
    contracts: input.gates?.contracts ?? true,
    elections: input.gates?.elections ?? true,
    equipment: input.gates?.equipment ?? true,
    ambitions: input.gates?.ambitions ?? true,
  };

  const currentDay = office.day;
  const parsedNow = parseClockMinutes(office.time);
  const nowMinute = Number.isFinite(parsedNow) ? parsedNow : 9 * 60;
  const entries: ScheduleEntry[] = [];

  // 1. Core OfficeLife calendar items
  for (const event of office.calendar) {
    const startMin = parseClockMinutes(event.start);
    entries.push({
      id: `office-${event.id}`,
      day: currentDay,
      title: event.title,
      start: event.start,
      end: event.end,
      sortMinute: Number.isFinite(startMin) ? startMin : 0,
      kind: event.kind,
      detail: event.detail,
      source: 'office',
      blocking: !NON_BLOCKING_OFFICE_KINDS.has(event.kind),
    });
  }

  // 2. OfficePressure multi-day client commissions
  if (gates.contracts && pressure?.active) {
    for (const project of pressure.projects) {
      if (project.status !== 'active') continue;
      const dueDay = Math.max(currentDay, project.deadlineDay);
      const dueStamp = formatClockMinutes(project.deadlineMinute);
      const remaining = Math.max(0, Math.ceil(project.remainingMinutes));
      const summary = project.deliverable
        ? 'Ready to deliver.'
        : `Est. ${Math.round(project.estimatedMinutes)} min left · Target ${Math.round(project.qualityTarget * 100)}% quality.`;
      entries.push({
        id: `project-${project.id}`,
        day: dueDay,
        title: `${project.title} · ${project.client}`,
        start: dueStamp,
        end: dueDay === currentDay ? `${remaining} min left` : `Day ${dueDay}`,
        sortMinute: project.deadlineMinute,
        kind: project.stretch ? 'Stretch deadline' : 'Client deadline',
        detail: `${project.capacityLabel}. ${summary}`,
        source: 'projects',
        blocking: false,
        actionTarget: 'projects',
        actionLabel: 'Open Projects',
        urgent: dueDay === currentDay && remaining <= 120,
      });
    }
  }

  // 3. OfficePolitics director selection deadline and overheard windows
  if (gates.elections && politics && politics.status !== 'resolved') {
    const endDay = Math.max(currentDay, politics.endDay);
    const prepNote = politics.applied
      ? `Shortlisted (${politics.preparation}/3 pitch prep).`
      : 'Not yet applied.';
    const remainingNote =
      politics.daysRemaining === 0
        ? 'Final day to prepare and earn endorsements.'
        : `${politics.daysRemaining} day${politics.daysRemaining === 1 ? '' : 's'} remaining.`;
    entries.push({
      id: `politics-deadline-${politics.cycle}`,
      day: endDay,
      title: 'Studio director vote & verdict',
      start: '15:00',
      end: 'Verdict',
      sortMinute: 15 * 60,
      kind: 'Director selection',
      detail: `${politics.deadline} · ${prepNote} ${remainingNote}`,
      source: 'politics',
      blocking: false,
      actionTarget: 'politics',
      actionLabel: 'Open Director selection',
      urgent: endDay === currentDay,
    });

    if (politics.status === 'open' && office.phase === 'office') {
      const encounter = politics.activeEncounter;
      let matchedEncounter = false;
      for (const win of OVERHEARD_WINDOWS) {
        const isLiveHere =
          !!encounter && encounter.start >= win.start && encounter.start <= win.end;
        if (isLiveHere && encounter) {
          matchedEncounter = true;
          entries.push({
            id: `politics-encounter-${encounter.id}`,
            day: currentDay,
            title: 'Live studio conversation',
            start: formatClockMinutes(encounter.start),
            end: formatClockMinutes(encounter.end),
            sortMinute: encounter.start,
            kind: 'Overheard window',
            detail: politics.listeningHint,
            source: 'politics',
            blocking: false,
            actionTarget: 'politics',
            actionLabel: 'Open Director selection',
            urgent: true,
          });
        } else if (nowMinute < win.end) {
          entries.push({
            id: `politics-window-${politics.cycle}-${win.id}`,
            day: currentDay,
            title: win.label,
            start: formatClockMinutes(win.start),
            end: formatClockMinutes(win.end),
            sortMinute: win.start,
            kind: 'Overheard window',
            detail:
              'Keep an ear out in the studio during this window. Walk close and listen to record clues.',
            source: 'politics',
            blocking: false,
            actionTarget: 'politics',
            actionLabel: 'Open Director selection',
          });
        }
      }
      if (encounter && !matchedEncounter) {
        entries.push({
          id: `politics-encounter-${encounter.id}`,
          day: currentDay,
          title: 'Live studio conversation',
          start: formatClockMinutes(encounter.start),
          end: formatClockMinutes(encounter.end),
          sortMinute: encounter.start,
          kind: 'Overheard window',
          detail: politics.listeningHint,
          source: 'politics',
          blocking: false,
          actionTarget: 'politics',
          actionLabel: 'Open Director selection',
          urgent: true,
        });
      }
    }
  }

  // 4. FloorEngine active incident countdown or next check timer
  if (gates.equipment && floor && office.phase === 'office') {
    if (floor.active) {
      const active = floor.active;
      const helperNote = active.assistant
        ? ` ${active.assistant.name} is helping (${active.assistant.remaining} min until handover).`
        : '';
      entries.push({
        id: `floor-active-${active.id}`,
        day: currentDay,
        title: active.title,
        start: `${active.remaining} min`,
        end: formatClockMinutes(active.deadline),
        sortMinute: nowMinute,
        kind: 'Floor incident',
        detail: `${active.speaker} needs a hand · ${active.instruction}.${helperNote}`,
        source: 'floor',
        blocking: false,
        actionTarget: 'floor',
        actionLabel: 'Open Office floor',
        urgent: active.remaining < 30,
      });
    } else if (floor.nextIncidentIn !== null) {
      const eta = Math.min(17 * 60, nowMinute + floor.nextIncidentIn);
      entries.push({
        id: `floor-next-${currentDay}`,
        day: currentDay,
        title: 'Next floor equipment check',
        start: `~${formatClockMinutes(eta)}`,
        end: `in ${floor.nextIncidentIn} min`,
        sortMinute: eta,
        kind: 'Floor timer',
        detail: `Expected in about ${floor.nextIncidentIn} game minutes. Office reliability is ${floor.serviceHealth}%.`,
        source: 'floor',
        blocking: false,
        actionTarget: 'floor',
        actionLabel: 'Open Office floor',
      });
    }
  }

  // 5. AfterHours scheduled evening appointment
  if (gates.ambitions && evening?.appointment) {
    const appt = evening.appointment;
    const apptDay = Math.max(currentDay, appt.day);
    entries.push({
      id: `evening-${appt.id}`,
      day: apptDay,
      title: `${appt.name} · ${VENUE_NAMES[appt.venue]}`,
      start: '18:30',
      end: '22:00',
      sortMinute: 18 * 60 + 30,
      kind: 'Evening plan',
      detail: `${appt.chapter.title}. Sleeping without showing up costs 6 trust and 4 closeness.`,
      source: 'evening',
      blocking: false,
      actionTarget: 'evening',
      actionLabel: 'Open After-Hours',
    });
  }

  const byDay: Record<number, ScheduleEntry[]> = { [currentDay]: [] };
  for (const entry of entries) {
    if (!byDay[entry.day]) byDay[entry.day] = [];
    byDay[entry.day].push(entry);
  }
  const days = Object.keys(byDay)
    .map(Number)
    .sort((a, b) => a - b);
  for (const day of days) {
    byDay[day].sort((a, b) => a.sortMinute - b.sortMinute || a.title.localeCompare(b.title));
  }

  const upcomingExternalCount = entries.filter((e) => e.source !== 'office').length;
  return { currentDay, days, entries, byDay, upcomingExternalCount };
}

/**
 * Computes reserved personal shift minutes for Meridian Sheets using only
 * blocking entries on the current day. Overlapping intervals are merged once.
 */
export function computeReservedShiftMinutes(
  entries: Pick<ScheduleEntry, 'day' | 'start' | 'end' | 'blocking'>[],
  nowMinute: number,
  currentDay: number,
  shiftEndMinute = 17 * 60,
): number {
  const intervals = entries
    .filter((e) => e.day === currentDay && e.blocking)
    .map((e) => [
      Math.max(nowMinute, parseClockMinutes(e.start)),
      Math.min(shiftEndMinute, parseClockMinutes(e.end)),
    ])
    .filter(([start, end]) => Number.isFinite(start) && Number.isFinite(end) && end > start)
    .sort((a, b) => a[0] - b[0]);

  let reserved = 0;
  let lastEnd = nowMinute;
  for (const [start, end] of intervals) {
    reserved += Math.max(0, end - Math.max(start, lastEnd));
    lastEnd = Math.max(lastEnd, end);
  }
  return reserved;
}
