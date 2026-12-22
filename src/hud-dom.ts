import { DISCOVERY_STORIES, featureKnown, type Feature } from './discovery.ts';
import type { FloorActiveView } from './floor-engine.ts';
import type { Department } from './office-contract.ts';
import type { GameState, Task } from './simulation.ts';
import { STORIES } from './shared-moments.ts';
import { VENUE_NAMES, type EveningActiveAppointment } from './after-hours.ts';

export const escapeHtml = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export interface DomElementLike {
  textContent: string | null;
  innerHTML: string;
  hidden: boolean | string;
  style: Record<string, string> | CSSStyleDeclaration;
  classList: { toggle(token: string, force?: boolean): boolean };
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

export class HudDomCache {
  private values = new Map<string, string | boolean | null>();

  reset(): void {
    this.values.clear();
  }

  setHTML(key: string, el: Pick<DomElementLike, 'innerHTML'> | null | undefined, html: string): boolean {
    if (!el || this.values.get(key) === html) return false;
    this.values.set(key, html);
    el.innerHTML = html;
    return true;
  }

  setText(key: string, el: Pick<DomElementLike, 'textContent'> | null | undefined, text: string): boolean {
    if (!el || this.values.get(key) === text) return false;
    this.values.set(key, text);
    el.textContent = text;
    return true;
  }

  setHidden(key: string, el: Pick<DomElementLike, 'hidden'> | null | undefined, hidden: boolean): boolean {
    if (!el || this.values.get(key) === hidden) return false;
    this.values.set(key, hidden);
    el.hidden = hidden;
    return true;
  }

  setStyle(
    key: string,
    el: Pick<DomElementLike, 'style'> | null | undefined,
    prop: 'width' | 'left' | 'top' | 'background',
    value: string,
  ): boolean {
    if (!el || this.values.get(key) === value) return false;
    this.values.set(key, value);
    (el.style as Record<string, string>)[prop] = value;
    return true;
  }

  setAttr(
    key: string,
    el: Pick<DomElementLike, 'setAttribute' | 'removeAttribute'> | null | undefined,
    attr: string,
    value: string | null,
  ): boolean {
    if (!el || this.values.get(key) === value) return false;
    this.values.set(key, value);
    if (value === null) el.removeAttribute(attr);
    else el.setAttribute(attr, value);
    return true;
  }

  setClass(
    key: string,
    el: Pick<DomElementLike, 'classList'> | null | undefined,
    cls: string,
    force: boolean,
  ): boolean {
    if (!el || this.values.get(key) === force) return false;
    this.values.set(key, force);
    el.classList.toggle(cls, force);
    return true;
  }
}

export type WalkingMomentId = keyof typeof STORIES;

export interface MobileActionInput {
  state: GameState;
  walkingMoment: WalkingMomentId | null;
  discovery: Feature | null | undefined;
  issue: FloorActiveView | null;
  delegated: ReadonlySet<string>;
}

export type MobileActionChoice =
  | { label: string; kind: 'walking' }
  | { label: string; kind: 'discovery'; discovery: Feature }
  | { label: string; kind: 'home' }
  | { label: string; kind: 'floor' }
  | { label: string; kind: 'lunch' }
  | { label: string; kind: 'task'; station: string; action: Task['action'] }
  | { label: string; kind: 'leave' };

export function selectMobileAction(input: MobileActionInput): MobileActionChoice {
  const { state, walkingMoment, discovery, issue, delegated } = input;
  if (walkingMoment) return { label: 'Meet ' + STORIES[walkingMoment].name + ' now', kind: 'walking' };
  if (discovery) return { label: DISCOVERY_STORIES[discovery].action, kind: 'discovery', discovery };
  if (state.phase === 'home') {
    return {
      label: state.dailyStats.homeActivities.includes('cook') ? 'Enjoy the rest of my evening' : 'Make time for dinner',
      kind: 'home',
    };
  }
  if (issue) return { label: issue.instruction, kind: 'floor' };
  if (state.hunger < 25) return { label: 'Take a proper lunch', kind: 'lunch' };
  for (let i = 0; i < state.tasks.length; i++) {
    const t = state.tasks[i];
    if (!t.done && !delegated.has(t.id)) {
      return { label: t.title, kind: 'task', station: t.station, action: t.action };
    }
  }
  return { label: 'Clock out for the evening', kind: 'leave' };
}

export function formatTimeHTML(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = Math.floor(minute % 60);
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m).padStart(2, '0')}<small>${h >= 12 ? 'PM' : 'AM'}</small>`;
}

export function formatInnerThought(
  walkingMoment: WalkingMomentId | null,
  visit: { name: string; invite: string } | null,
  mood: { name: string; thought: string },
): { hasInvite: boolean; html: string } {
  const hasInvite = !!(visit || walkingMoment);
  const html = walkingMoment
    ? '<span>Walking with ' + escapeHtml(STORIES[walkingMoment].name) + ' · Meet now →</span><em>Skip the walk, or move to cancel.</em>'
    : visit
      ? '<span>' + escapeHtml(visit.name) + ' · Join for 8 min →</span><em>“' + escapeHtml(visit.invite) + '”</em>'
      : `<span>${escapeHtml(mood.name)}</span><em>“${escapeHtml(mood.thought)}”</em>`;
  return { hasInvite, html };
}

export function formatFloorSpeechHTML(speaker: string, body: string): string {
  return `<strong>${escapeHtml(speaker)}</strong><span>${escapeHtml(body.length > 135 ? body.slice(0, 132) + '…' : body)}</span>`;
}

export interface HudElements {
  mobileNext: DomElementLike | null;
  innerThought: DomElementLike | null;
  floorButton: DomElementLike | null;
  lifeButton: DomElementLike | null;
  lifeButtonSpan: DomElementLike | null;
  projectsButton: DomElementLike | null;
  projectAlert: DomElementLike | null;
  promotionButton: DomElementLike | null;
  tasksButtonSpan: DomElementLike | null;
  dayLabel: DomElementLike | null;
  timeLabel: DomElementLike | null;
  dayProgressFill: DomElementLike | null;
  phaseLabel: DomElementLike | null;
  speedButton: DomElementLike | null;
  playerLabel: DomElementLike | null;
  profileInitial: DomElementLike | null;
  careerLabel: DomElementLike | null;
  moneyLabel: DomElementLike | null;
  objectiveButton: DomElementLike | null;
  objectiveText: DomElementLike | null;
  objectiveMeta: DomElementLike | null;
  taskCount: DomElementLike | null;
  mailCount: DomElementLike | null;
  computerButtonSpan: DomElementLike | null;
  needs: Record<'energy' | 'hunger' | 'stress' | 'social', {
    value: DomElementLike | null;
    track?: DomElementLike | null;
    bar: DomElementLike | null;
    wrap: DomElementLike | null;
  }>;
  pauseButton: DomElementLike | null;
  saveLabel: DomElementLike | null;
  fatigueChip?: DomElementLike | null;
  fatigueValue?: DomElementLike | null;
  fatiguePenalty?: DomElementLike | null;
}

export interface HudUpdateInput {
  state: GameState;
  openingActive: boolean;
  modalOpen: boolean;
  paused: boolean;
  speed: number;
  walkingMoment: WalkingMomentId | null;
  visit: { name: string; invite: string } | null;
  mood: { name: string; thought: string };
  department: Department;
  delegated: ReadonlySet<string>;
  unreadMessages: number;
  eveningArea: 'home' | 'neighborhood';
  appointment: EveningActiveAppointment | null;
  workloadAlert: { active: boolean; overloaded: boolean; hasAlert: boolean; fatigue?: number; qualityPenalty?: number };
  issue: FloorActiveView | null;
  discovery: Feature | null | undefined;
  careerTitle: string;
  moneyText: string;
  pauseIconHtml: string;
  saveLabel: string;
}

const DAY_NAMES = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'] as const;
const DEPT_LABELS: Record<Department, string> = {
  studio: 'MERIDIAN STUDIO',
  operations: 'OPERATIONS',
  terrace: 'ROOF GARDEN',
};
const NEED_KEYS = ['energy', 'hunger', 'stress', 'social'] as const;

export function applyHudUpdate(cache: HudDomCache, els: HudElements, input: HudUpdateInput): void {
  const {
    state: s,
    openingActive,
    modalOpen,
    paused,
    speed,
    walkingMoment,
    visit,
    mood,
    department,
    delegated,
    unreadMessages,
    eveningArea,
    appointment,
    workloadAlert,
    issue,
    discovery,
    careerTitle,
    moneyText,
    pauseIconHtml,
    saveLabel,
  } = input;

  const mobile = selectMobileAction({ state: s, walkingMoment, discovery, issue, delegated });
  cache.setText('mobile-next', els.mobileNext, mobile.label);

  if (els.innerThought) {
    const thought = formatInnerThought(walkingMoment, visit, mood);
    cache.setClass('inner-thought:invite', els.innerThought, 'has-invite', thought.hasInvite);
    cache.setHTML('inner-thought:html', els.innerThought, thought.html);
  }

  cache.setHidden('floor-button:hidden', els.floorButton, s.phase !== 'office' || !featureKnown(s, 'equipment'));
  cache.setHidden('life-button:hidden', els.lifeButton, !featureKnown(s, 'ambitions'));
  cache.setHidden('projects-button:hidden', els.projectsButton, s.phase === 'home' || !featureKnown(s, 'contracts'));
  cache.setHidden('promotion-button:hidden', els.promotionButton, s.phase === 'home' || !featureKnown(s, 'elections'));
  cache.setText('life-button:span', els.lifeButtonSpan, 'Your life');
  cache.setText('tasks-button:span', els.tasksButtonSpan, s.phase === 'home' ? 'Home' : 'Tasks');

  cache.setHidden('project-alert:hidden', els.projectAlert, !workloadAlert.active || !workloadAlert.hasAlert);
  cache.setAttr(
    'projects-button:aria',
    els.projectsButton,
    'aria-label',
    workloadAlert.active && workloadAlert.overloaded ? 'Projects · overcommitted' : 'Projects',
  );

  cache.setText('day-label', els.dayLabel, `${DAY_NAMES[(s.day - 1) % 5]} / DAY ${String(s.day).padStart(2, '0')}`);
  cache.setHTML('time-label', els.timeLabel, formatTimeHTML(s.minute));
  cache.setStyle('day-progress:width', els.dayProgressFill, 'width', `${Math.max(0, Math.min(100, ((s.minute - 540) / 480) * 100))}%`);

  const phaseText = modalOpen || paused
    ? 'TAKING A MOMENT'
    : s.phase === 'office'
      ? DEPT_LABELS[department]
      : eveningArea === 'neighborhood'
        ? 'THE NEIGHBORHOOD'
        : 'HOME / OFF THE CLOCK';
  cache.setText('phase-label', els.phaseLabel, phaseText);
  cache.setText('speed-button', els.speedButton, `${speed}×`);
  cache.setAttr('speed-button:aria', els.speedButton, 'aria-label', `${speed}× · Change game speed`);
  cache.setText('player-label', els.playerLabel, s.name);
  cache.setText('profile-initial:text', els.profileInitial, s.name.slice(0, 1).toUpperCase());
  cache.setStyle('profile-initial:bg', els.profileInitial, 'background', s.characterColor);
  cache.setText('career-label', els.careerLabel, careerTitle);
  cache.setText('money-label', els.moneyLabel, moneyText);

  let nextTask: Task | undefined;
  let done = 0;
  for (let i = 0; i < s.tasks.length; i++) {
    const t = s.tasks[i];
    if (t.done) done++;
    else if (!nextTask && !delegated.has(t.id)) nextTask = t;
  }

  let objectiveText: string;
  let objectiveMeta: string;
  let isFloorObjective = false;
  let objectiveAria: string | null = null;
  if (discovery && !openingActive) {
    objectiveMeta = DISCOVERY_STORIES[discovery].speaker.toUpperCase() + ' · A MOMENT TOGETHER';
    objectiveText = DISCOVERY_STORIES[discovery].invitation;
  } else if (s.phase === 'office' && issue) {
    objectiveText = issue.instruction;
    objectiveMeta = `LIVE · ${Math.ceil(issue.remaining)} MIN LEFT · ${issue.step + 1}/3`;
    isFloorObjective = true;
    objectiveAria = `${issue.title}. ${issue.instruction}. ${Math.ceil(issue.remaining)} minutes left`;
  } else {
    objectiveText = s.phase === 'home'
      ? appointment
        ? `Meet ${appointment.name} · ${VENUE_NAMES[appointment.venue]}`
        : 'The neighborhood is waiting'
      : nextTask?.title || (delegated.size ? 'Your team is working. Check your computer.' : 'Your list is clear. Enjoy the day.');
    objectiveMeta = s.phase === 'home'
      ? appointment
        ? 'TONIGHT · 18:30–22:00'
        : 'BEYOND THE DESK'
      : `${done} / ${s.tasks.length} DAILY TASKS COMPLETE`;
  }
  cache.setText('objective-text', els.objectiveText, objectiveText);
  cache.setText('objective-meta', els.objectiveMeta, objectiveMeta);
  cache.setClass('objective:floor', els.objectiveButton, 'floor-objective', isFloorObjective);
  cache.setAttr('objective:aria', els.objectiveButton, 'aria-label', objectiveAria);

  cache.setText('task-count:text', els.taskCount, String(s.tasks.length - done));
  cache.setHidden('task-count:hidden', els.taskCount, s.phase !== 'office');
  cache.setText('mail-count:text', els.mailCount, String(unreadMessages));
  cache.setHidden('mail-count:hidden', els.mailCount, s.phase !== 'office' || !unreadMessages);
  cache.setText('computer-button:span', els.computerButtonSpan, s.phase === 'home' ? 'Style' : 'Computer');

  for (let i = 0; i < NEED_KEYS.length; i++) {
    const key = NEED_KEYS[i];
    const rawVal = Math.round(key === 'stress' ? 100 - s.stress : s[key]);
    const val = Math.max(0, Math.min(100, rawVal));
    const needEls = els.needs[key];
    cache.setText(`need-val:${key}`, needEls.value, String(rawVal));
    cache.setAttr(`need-valuenow:${key}`, needEls.track, 'aria-valuenow', String(val));
    cache.setAttr(`need-valuetext:${key}`, needEls.track, 'aria-valuetext', `${val}%`);
    cache.setStyle(`need-bar:${key}`, needEls.bar, 'width', `${val}%`);
    cache.setClass(`need-low:${key}`, needEls.wrap, 'low', rawVal < 25);
  }

  if (els.fatigueChip) {
    const showFatigue = workloadAlert.active;
    cache.setHidden('fatigue-chip:hidden', els.fatigueChip, !showFatigue);
    if (showFatigue) {
      const f = Math.round(workloadAlert.fatigue ?? 0);
      const qualityPenalty = workloadAlert.qualityPenalty ?? 0;
      const pts = Math.round(qualityPenalty * 100);
      cache.setClass('fatigue-chip:warning', els.fatigueChip, 'is-warning', qualityPenalty > 0);
      cache.setText('fatigue-value', els.fatigueValue, `${f} / 100`);
      cache.setText('fatigue-penalty', els.fatiguePenalty, pts > 0 ? `−${pts} pts quality` : 'No quality penalty');
      cache.setAttr(
        'fatigue-chip:aria',
        els.fatigueChip,
        'aria-label',
        pts > 0
          ? `Fatigue ${f} out of 100, minus ${pts} points quality penalty`
          : `Fatigue ${f} out of 100, no quality penalty`,
      );
    }
  }

  cache.setHTML('pause-button:html', els.pauseButton, pauseIconHtml);
  cache.setAttr('pause-button:aria', els.pauseButton, 'aria-label', paused ? 'Resume game' : 'Pause game');
  cache.setText('save-label', els.saveLabel, saveLabel);
}

export function applyFloorSpeechUpdate(
  cache: HudDomCache,
  speechEl: DomElementLike | null,
  visible: boolean,
  x: number,
  y: number,
  speaker: string,
  body: string,
): void {
  if (!speechEl) return;
  if (!visible) {
    cache.setHidden('floor-speech:hidden', speechEl, true);
    return;
  }
  cache.setHidden('floor-speech:hidden', speechEl, false);
  cache.setStyle('floor-speech:left', speechEl, 'left', `${x}px`);
  cache.setStyle('floor-speech:top', speechEl, 'top', `${y}px`);
  cache.setHTML('floor-speech:html', speechEl, formatFloorSpeechHTML(speaker, body));
}
