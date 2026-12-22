import { featureKnown } from './discovery.ts';
import { floorReservedNpc, floorWorkPenalty } from './floor-state.ts';
import type {
  PressureAction,
  PressureBridge,
  PressureChoice,
  PressureDifficulty,
  PressureProjectView,
  PressureSnapshot,
  PressureStageView,
  ProjectScope,
  WorkApproach,
} from './pressure-contract.ts';
import {
  PRESSURE_DIFFICULTIES,
  type PressureData,
  type PressureJobData,
  type PressureProjectData,
  type PressureStageData,
  pressureWorkPenalty,
  sanitizePressure,
} from './pressure-state.ts';
import {
  type ActionResult,
  COWORKERS,
  type GameState,
  type Simulation,
  type WorkAction,
} from './simulation.ts';
import { rememberClient } from './world-reactions.ts';

const clamp = (n: number, min = 0, max = 100) => Math.min(max, Math.max(min, n));
const round = (n: number) => Math.round(n * 100) / 100;
const time = (m: number) =>
  `${Math.floor(m / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(m % 60)
    .toString()
    .padStart(2, '0')}`;
const stamp = (day: number, minute: number) => `Day ${day} · ${time(minute)}`;
const fail = (title: string, message: string): ActionResult => ({ ok: false, title, message });
const SCOPES: ProjectScope[] = ['lean', 'full', 'bold'];
const APPROACH = {
  rush: { label: 'Rush', minutes: 20, modifier: -0.18, fatigue: 10 },
  focused: { label: 'Focused', minutes: 40, modifier: 0, fatigue: 3 },
  careful: { label: 'Careful', minutes: 55, modifier: 0.08, fatigue: 1 },
} as const;
const TARGET: Record<PressureDifficulty, number> = { relaxed: 0.6, standard: 0.7, demanding: 0.76 };
const FIT: Record<string, WorkAction[]> = {
  maya: ['meeting', 'report'],
  theo: ['report', 'archive'],
  jules: ['printer', 'archive'],
  leon: ['meeting', 'inbox'],
};
const TEMPLATES = [
  {
    title: 'Northstar launch',
    client: 'Northstar',
    brief:
      'Build an evidence-based launch pitch. The client releases the final brief tomorrow at 10:30. Provisional campaign numbers may need verification.',
    stages: ['Audience evidence', 'Launch forecast', 'Client pitch', 'Launch handover'],
    setback: 'A source behind the forecast is missing',
    forecast:
      'Campaign numbers are provisional. Expect one verification decision after the evidence stage.',
    detail:
      'The attractive forecast cites an export nobody can locate. Reconstruct the source, pay for an independent check, or promise a smaller launch.',
  },
  {
    title: 'Orchard migration',
    client: 'Orchard',
    brief:
      'Move a client account without losing its history. Validation arrives tomorrow at 11:00. One legacy export has not been checked.',
    stages: ['Source inventory', 'Reconciliation model', 'Cutover approval', 'Migration handover'],
    setback: 'The legacy export does not reconcile',
    forecast:
      'One legacy export remains unverified. Allow time for a reconciliation decision after the inventory.',
    detail:
      'The archived total disagrees with the new model. Verify the records, commission an independent check, or migrate only the core accounts.',
  },
  {
    title: 'Juniper renewal',
    client: 'Juniper',
    brief:
      'Win a renewal with promises the team can keep. Client priorities arrive tomorrow at 10:00. Service reliability may matter more than extra features.',
    stages: ['Client history', 'Recovery plan', 'Renewal negotiation', 'Account handover'],
    setback: 'The client changes the priority',
    forecast:
      'Service may outrank features. Reserve time to revisit the promise after reading the client history.',
    detail:
      'The client wants dependable service before additional features. Tailor the plan, consult a specialist, or offer a smaller service commitment.',
  },
] as const;

export class OfficePressure implements PressureBridge {
  private syncing = false;
  private sim: Simulation;
  constructor(sim: Simulation) {
    this.sim = sim;
    const wasPresent = !!this.s.pressure;
    this.s.pressure = sanitizePressure(this.s.pressure, this.s.day, this.s.phase, this.s.minute);
    if (!wasPresent)
      this.data.observedTaskIds = this.s.tasks.filter((t) => t.done).map((t) => t.id);
    this.sync();
  }
  private get s(): GameState & { pressure?: PressureData } {
    return this.sim.state;
  }
  private get data(): PressureData {
    return this.s.pressure!;
  }
  private note(id: string, title: string, body: string): void {
    const d = this.data;
    if (d.journal.some((n) => n.id === id)) return;
    d.journal.push({ id, day: this.s.day, title, body });
    d.journal = d.journal.slice(-40);
  }
  private roomFor(minutes: number): string {
    const s = this.s;
    return s.phase !== 'office'
      ? 'Return to the office next shift.'
      : s.day < this.data.startsDay
        ? `Commitments begin on Day ${this.data.startsDay}.`
        : s.minute + minutes > 1020
          ? `This needs ${minutes} minutes; there is not enough shift left.`
          : '';
  }
  private finish(result: ActionResult, minutes = 0): ActionResult {
    const openIds = this.data.projects.filter((p) => p.status === 'active').map((p) => p.id);
    const advanced = minutes > 0 ? this.sim.tick(minutes) : null;
    this.sync();
    const missed = this.data.projects.filter(
      (p) => openIds.includes(p.id) && p.status === 'missed',
    );
    if (missed.length) {
      result.title = 'The deadline passed during this action';
      result.message += ' ' + missed.map((p) => `${p.title}: ${p.outcome}`).join(' ');
    }
    if (advanced?.summary) {
      result.summary = advanced.summary;
      result.message += ' Your shift is complete.';
    }
    return result;
  }
  private needsPenalty(): number {
    const s = this.s;
    return (
      floorWorkPenalty(s.floor) +
      (s.energy < 25 ? 0.08 : 0) +
      (s.hunger < 25 ? 0.06 : 0) +
      (s.stress > 75 ? 0.06 : 0)
    );
  }
  private target(p: PressureProjectData): number {
    return round(
      TARGET[p.difficulty] +
        (p.scope === 'lean' ? -0.1 : p.scope === 'bold' ? 0.1 : 0) -
        (p.recovery ? 0.08 : 0),
    );
  }
  private remaining(p: PressureProjectData): number {
    return Math.max(0, (p.deadlineDay - this.s.day) * 480 + p.deadlineMinute - this.s.minute);
  }
  private reward(p: PressureProjectData): number {
    return Math.round(
      (p.recovery ? 65 : p.stretch ? 100 : 120) *
        (p.scope === 'lean' ? 0.65 : p.scope === 'bold' ? 1.5 : 1) *
        (p.extended ? 0.85 : 1),
    );
  }
  private required(p: PressureProjectData): PressureStageData[] {
    return p.stages.filter((s) => !s.waived);
  }
  private projectQuality(p: PressureProjectData): number {
    const stages = this.required(p);
    return round(stages.reduce((a, s) => a + s.quality, 0) / Math.max(1, stages.length));
  }
  private jobFor(p: PressureProjectData, stage: PressureStageData): PressureJobData | undefined {
    return this.data.jobs.find(
      (j) => j.projectId === p.id && j.stageId === stage.id && j.status === 'working',
    );
  }
  private stageReason(p: PressureProjectData, stage: PressureStageData): string {
    if (p.status !== 'active') return 'This contract is closed.';
    if (stage.waived) return 'Outside the agreed scope.';
    if (this.jobFor(p, stage)) return 'A colleague is working on this stage.';
    if (stage.complete && stage.quality >= this.target(p))
      return 'This stage already meets the agreed quality.';
    const index = p.stages.indexOf(stage);
    if (
      p.stages.slice(0, index).some((s) => !s.waived && (!s.complete || s.quality < this.target(p)))
    )
      return 'Finish the preceding stage first.';
    if (index > 0 && p.setback !== 'resolved') return 'Resolve the flagged project problem first.';
    if (
      index > 0 &&
      (this.s.day < p.dependencyDay ||
        (this.s.day === p.dependencyDay && this.s.minute < p.dependencyMinute))
    )
      return `Client input arrives ${stamp(p.dependencyDay, p.dependencyMinute)}.`;
    return '';
  }
  private deliveryReason(p: PressureProjectData): string {
    if (p.status !== 'active') return 'This contract is already closed.';
    if (p.setback !== 'resolved') return 'Resolve the project problem before delivery.';
    if (this.required(p).some((s) => !s.complete || s.quality < this.target(p)))
      return `Every required stage must reach ${Math.round(this.target(p) * 100)}% quality.`;
    if (p.debt > 0)
      return `Review the ${p.debt} outstanding correction point${p.debt === 1 ? '' : 's'} before delivery.`;
    if (this.remaining(p) < 10)
      return 'A final handover takes 10 minutes; the deadline is too close. Request an extension if available.';
    return this.roomFor(10);
  }
  private create(stretch = false): void {
    const d = this.data,
      s = this.s;
    d.serial++;
    const template = (d.serial - 1) % TEMPLATES.length,
      def = TEMPLATES[template],
      recovery = d.standing < 35;
    const actions: WorkAction[] = ['archive', 'report', 'meeting', 'printer'];
    const project: PressureProjectData = {
      id: `project-${d.serial}`,
      template,
      title: recovery ? `${def.client}: rebuild trust` : def.title,
      client: def.client,
      brief: recovery
        ? 'A smaller recovery contract: check the evidence and agree on a dependable next step. No outside approval is needed. A clean delivery restores 20 client standing.'
        : def.brief,
      stretch,
      recovery,
      scope: recovery ? 'lean' : 'full',
      difficulty: d.difficulty,
      acceptedDay: s.day,
      deadlineDay: s.day + (d.difficulty === 'relaxed' ? 3 : 2),
      deadlineMinute: d.difficulty === 'demanding' ? 900 : 990,
      dependencyDay: recovery ? s.day : s.day + 1,
      dependencyMinute: recovery ? 540 : [630, 660, 600][template],
      status: 'active',
      stages: actions.map((action, index) => ({
        id: `stage-${index + 1}`,
        title: recovery
          ? index === 0
            ? 'Check the evidence'
            : index === 2
              ? 'Agree on the recovery'
              : def.stages[index]
          : def.stages[index],
        action,
        station: action === 'report' ? 'desk' : action,
        quality: 0,
        attempts: 0,
        complete: false,
        waived: index === 3 || (recovery && index === 1),
      })),
      debt: 0,
      setback: recovery ? 'resolved' : 'forecast',
      setbackChoice: '',
      extended: false,
      escalated: false,
      reward: 0,
      outcome: '',
    };
    d.projects = d.projects
      .filter((p) => p.status === 'active')
      .concat(project)
      .slice(-4);
    this.note(
      `${project.id}-accepted`,
      stretch ? 'A second promise' : 'A client commitment',
      `${project.title}: ${stamp(project.deadlineDay, project.deadlineMinute)}. ${recovery ? 'This smaller brief is your route back to good standing.' : def.forecast}`,
    );
  }
  sync(): void {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const s = this.s,
        d = this.data;
      if (!featureKnown(s, 'contracts')) {
        if (d.day !== s.day && d.pendingDifficulty) {
          d.difficulty = d.pendingDifficulty;
          d.pendingDifficulty = null;
        }
        d.day = s.day;
        d.phase = s.phase;
        d.lastMinute = s.minute;
        d.observedTaskIds = s.tasks.filter((t) => t.done).map((t) => t.id);
        return;
      }
      if (d.day !== s.day) {
        // Jobs cannot complete overnight when the player ended the assigned shift early.
        for (const j of d.jobs.filter((j) => j.status === 'working' && j.dueDay < s.day))
          this.interrupt(j);
        const elapsed = Math.max(1, s.day - d.day),
          recovery = d.difficulty === 'relaxed' ? 22 : d.difficulty === 'standard' ? 16 : 12;
        d.fatigue = clamp(d.fatigue - recovery * elapsed + (d.dayPeakStress > 75 ? 4 : 0));
        if (s.day >= d.startsDay) s.energy = clamp(s.energy - Math.min(12, d.fatigue * 0.15));
        if (d.pendingDifficulty) {
          d.difficulty = d.pendingDifficulty;
          d.pendingDifficulty = null;
          this.note(
            `difficulty-${s.day}`,
            'A different pace',
            `${d.difficulty[0].toUpperCase() + d.difficulty.slice(1)} mode begins today. Accepted contracts keep their original terms.`,
          );
        }
        d.day = s.day;
        d.observedTaskIds = [];
        d.homeActivities = [];
        d.recoveryApplied = false;
        d.dayPeakStress = 0;
        d.lateMinutes = 0;
        d.lastMinute = 540;
      }
      const active = featureKnown(s, 'contracts') && s.day >= d.startsDay;
      if (active) {
        for (const task of s.tasks.filter((t) => t.done && !d.observedTaskIds.includes(t.id))) {
          d.observedTaskIds.push(task.id);
          if (!s.officeLife?.delegated.some((j) => j.taskId === task.id))
            d.fatigue = clamp(
              d.fatigue +
                (d.difficulty === 'demanding' ? 2 : d.difficulty === 'standard' ? 1.5 : 1),
            );
        }
        if (s.phase === 'office') {
          d.dayPeakStress = Math.max(d.dayPeakStress, s.stress);
          const late = Math.max(0, s.minute - Math.max(960, d.lastMinute));
          d.lateMinutes = clamp(d.lateMinutes + late, 0, 480);
          d.fatigue = clamp(d.fatigue + late / 20);
        }
        if (s.phase === 'home' && d.phase !== 'home' && s.minute > 1080) {
          const carried = Math.min(12, (s.minute - 1080) / 15);
          d.fatigue = clamp(d.fatigue + carried);
          this.note(
            `afterhours-${s.day}`,
            'Work followed you home',
            `${Math.round(s.minute - 1080)} minutes of evening commitments added ${Math.round(carried)} accumulated fatigue. Evening activities can still help you recover.`,
          );
        }
        if (s.phase === 'home' || s.phase === 'ending')
          for (const activity of s.dailyStats.homeActivities) {
            if (d.homeActivities.includes(activity)) continue;
            d.homeActivities.push(activity);
            d.fatigue = clamp(
              d.fatigue - (activity === 'exercise' ? 8 : activity === 'read' ? 6 : 4),
            );
          }
      }
      d.lastMinute = s.minute;
      for (const j of d.jobs.filter((j) => j.status === 'working')) {
        if (j.dueDay === s.day && s.minute >= j.dueMinute && s.phase === 'office')
          this.completeJob(j);
        else if (s.phase !== 'office' || j.dueDay < s.day) this.interrupt(j);
      }
      for (const p of d.projects.filter((p) => p.status === 'active')) {
        for (const stage of p.stages)
          stage.complete = stage.attempts > 0 && stage.quality >= this.target(p);
        if (p.stages[0].complete && p.setback === 'forecast') {
          p.setback = 'active';
          this.note(`${p.id}-setback`, TEMPLATES[p.template].setback, TEMPLATES[p.template].detail);
        }
        if (
          s.day > p.deadlineDay ||
          (s.day === p.deadlineDay && (s.minute >= p.deadlineMinute || s.phase !== 'office'))
        )
          this.miss(p);
      }
      if (
        active &&
        s.phase === 'office' &&
        s.day >= d.nextOfferDay &&
        !d.projects.some((p) => !p.stretch && p.status === 'active')
      ) {
        this.create(false);
        d.nextOfferDay = s.day + 1;
      }
      d.phase = s.phase;
      d.jobs = d.jobs.slice(-20);
    } finally {
      this.syncing = false;
    }
  }
  private interrupt(job: PressureJobData): void {
    job.status = 'interrupted';
    const p = this.data.projects.find((p) => p.id === job.projectId);
    this.release(job, 12);
    this.note(
      `${job.id}-interrupted`,
      'The handover needs another shift',
      `${COWORKERS.find((n) => n.id === job.npcId)?.name} could not finish ${p?.title ?? 'the project'} before you closed the shift. The stage is available again; its coordination fee was already spent.`,
    );
  }
  private release(job: PressureJobData, amount = 18): void {
    const c = this.s.officeLife?.colleagues[job.npcId];
    if (c) c.workload = clamp(c.workload - amount);
  }
  private completeJob(job: PressureJobData): void {
    const p = this.data.projects.find((p) => p.id === job.projectId),
      stage = p?.stages.find((s) => s.id === job.stageId);
    job.status = 'complete';
    this.release(job);
    if (!p || !stage || p.status !== 'active') return;
    this.recordStage(p, stage, job.quality, false);
    this.note(
      `${job.id}-completed`,
      'A colleague delivered their stage',
      `${COWORKERS.find((n) => n.id === job.npcId)?.name}: ${stage.title}, ${Math.round(stage.quality * 100)}% quality. ${stage.complete ? 'Ready for the next dependency.' : 'A revision is needed before this can advance.'}`,
    );
  }
  private recordStage(
    p: PressureProjectData,
    stage: PressureStageData,
    quality: number,
    rushed: boolean,
  ): void {
    stage.attempts++;
    stage.quality = Math.max(stage.quality, round(clamp(quality, 0, 1)));
    stage.complete = stage.quality >= this.target(p);
    if (rushed) p.debt = clamp(p.debt + 2, 0, 12);
    if (!stage.complete) p.debt = clamp(p.debt + 1, 0, 12);
    if (stage === p.stages[0] && stage.complete && p.setback === 'forecast') {
      p.setback = 'active';
      this.note(`${p.id}-setback`, TEMPLATES[p.template].setback, TEMPLATES[p.template].detail);
    }
  }
  private miss(p: PressureProjectData): void {
    if (p.status !== 'active') return;
    const standingBefore = this.data.standing;
    p.status = 'missed';
    p.reward = 0;
    this.data.standing = clamp(
      this.data.standing -
        (p.difficulty === 'relaxed' ? 10 : p.difficulty === 'standard' ? 14 : 18),
    );
    p.outcome = `The agreed deadline passed without a ready handover. Client standing fell by ${p.difficulty === 'relaxed' ? 10 : p.difficulty === 'standard' ? 14 : 18}. A fresh brief is available next shift; a smaller recovery contract opens below 35 standing.`;
    for (const j of this.data.jobs.filter((j) => j.projectId === p.id && j.status === 'working'))
      this.interrupt(j);
    this.data.nextOfferDay = Math.max(this.data.nextOfferDay, this.s.day + 1);
    this.data.history.push({
      id: p.id,
      day: this.s.day,
      title: p.title,
      outcome: p.outcome,
      quality: this.projectQuality(p),
      reward: 0,
      status: 'missed',
    });
    this.data.history = this.data.history.slice(-30);
    rememberClient(this.s, p, 'missed', this.data.standing - standingBefore);
    this.note(`${p.id}-missed`, 'A commitment was missed', `${p.title}. ${p.outcome}`);
    this.sim.applyOfficeImpact(
      { reputation: -3, stress: 6 },
      'A client deadline passed',
      p.outcome,
    );
  }
  private delegateOption(p: PressureProjectData, stage: PressureStageData, npcId: string) {
    const s = this.s,
      c = s.officeLife?.colleagues[npcId],
      fit = FIT[npcId]?.includes(stage.action),
      busy =
        floorReservedNpc(s.floor, npcId) ||
        this.data.jobs.some((j) => j.npcId === npcId && j.status === 'working') ||
        s.officeLife?.delegated.some((j) => j.npcId === npcId && j.status === 'working');
    const quality = round(
      clamp(
        0.6 +
          (fit ? 0.18 : 0) +
          (c?.trust ?? 20) * 0.0015 -
          (c?.workload ?? 50) * 0.0015 -
          (c?.rivalry ?? 0) * 0.001 +
          (s.officeLife?.policy === 'craft' ? 0.05 : 0),
        0.35,
        0.95,
      ),
    );
    const minutes = Math.ceil((fit ? 55 : 80) + (c?.workload ?? 50) * 0.3),
      cost = 18;
    const reason =
      this.stageReason(p, stage) ||
      (!c
        ? 'Meet your team first.'
        : busy
          ? 'Already handling another assignment.'
          : c.workload > 82
            ? 'This colleague is overloaded.'
            : c.trust < 20 || c.rivalry > 75
              ? 'Build trust before asking for a handover.'
              : (s.officeLife?.budget ?? 0) < cost
                ? 'Needs $18 of team budget.'
                : this.roomFor(minutes + 8));
    return {
      npcId,
      name: COWORKERS.find((n) => n.id === npcId)!.name,
      quality,
      minutes,
      cost,
      available: !reason,
      reason,
    };
  }
  private estimate(p: PressureProjectData): number {
    return (
      this.required(p).filter((s) => !s.complete).length * 40 +
      (p.setback === 'resolved' ? 0 : 40) +
      Math.ceil(p.debt / 4) * 25 +
      10
    );
  }
  getSnapshot(): PressureSnapshot {
    this.sync();
    const s = this.s,
      d = this.data,
      active = featureKnown(s, 'contracts') && s.day >= d.startsDay;
    const projects = d.projects.map((p) => this.projectView(p)),
      dailyTaskMinutes = s.tasks
        .filter(
          (t) =>
            !t.done &&
            !s.officeLife?.delegated.some((j) => j.taskId === t.id && j.status === 'working'),
        )
        .reduce((n, t) => n + this.sim.getActionCost(t.action), 0);
    const today = s.phase === 'office' ? Math.max(0, 1020 - s.minute) : 0,
      committed =
        projects
          .filter((p) => p.status === 'active')
          .reduce(
            (n, p) => n + Math.ceil(p.estimatedMinutes / Math.max(1, p.deadlineDay - s.day + 1)),
            0,
          ) + dailyTaskMinutes;
    const stretchReason = !active
      ? `Opens on Day ${d.startsDay}.`
      : s.phase !== 'office'
        ? 'Review new commitments during your shift.'
        : d.standing < 35
          ? 'Rebuild client standing to 35 before taking extra work.'
          : d.projects.some((p) => p.stretch && p.status === 'active')
            ? 'You already have a stretch commitment.'
            : !d.projects.some((p) => !p.stretch && p.status === 'active')
              ? 'Finish the current cycle; new offers arrive next shift.'
              : this.roomFor(10);
    const nextDef = TEMPLATES[d.serial % TEMPLATES.length],
      nextDeadline = stamp(
        s.day + (d.difficulty === 'relaxed' ? 3 : 2),
        d.difficulty === 'demanding' ? 900 : 990,
      ),
      nextInput = stamp(s.day + 1, [630, 660, 600][d.serial % TEMPLATES.length]);
    const warnings: string[] = [];
    if (floorWorkPenalty(s.floor) > 0)
      warnings.push(
        `Office reliability reduces self-completed quality by ${Math.round(floorWorkPenalty(s.floor) * 100)} points. Resolve live incidents from the Office panel.`,
      );
    if (d.fatigue >= 40)
      warnings.push(
        `Accumulated fatigue reduces your own work quality by ${Math.round(pressureWorkPenalty(d) * 100)} percentage points. Rest tonight or use a careful approach.`,
      );
    if (committed > today && s.phase === 'office')
      warnings.push(
        `Today's work forecast needs ${Math.ceil(committed)} minutes; ${Math.floor(today)} minutes remain. Reduce a promise, delegate or move work to another day.`,
      );
    for (const p of projects.filter(
      (p) => p.status === 'active' && p.remainingMinutes < p.estimatedMinutes,
    ))
      warnings.push(
        `${p.title}: the ${p.estimatedMinutes}-minute plan exceeds the time before its deadline. Renegotiate or reduce scope.`,
      );
    if (d.standing < 35)
      warnings.push(
        'Client probation: new contracts are smaller recovery briefs. A clean recovery delivery restores 20 standing.',
      );
    return {
      day: s.day,
      time: time(s.minute),
      phase: s.phase,
      active,
      startsDay: d.startsDay,
      difficulty: d.difficulty,
      pendingDifficulty: d.pendingDifficulty,
      difficulties: [
        {
          id: 'relaxed',
          label: 'Relaxed',
          detail:
            'Lower quality targets, an extra contract day and stronger overnight recovery. New contracts only.',
        },
        {
          id: 'standard',
          label: 'Standard',
          detail:
            'Three-day briefs, 70% full-scope quality and steady recovery. New contracts only.',
        },
        {
          id: 'demanding',
          label: 'Demanding',
          detail:
            'Three-day briefs due at 15:00, 76% full-scope quality and fatigue that rewards protected evenings. New contracts only.',
        },
      ],
      fatigue: Math.round(d.fatigue),
      qualityPenalty: pressureWorkPenalty(d),
      recovery:
        'Exercise removes 8 fatigue, reading 6 and cooking 4; each once per evening. Sleep removes 12 / 16 / 22 in demanding / standard / relaxed. Peak stress above 75 adds 4 overnight. Fatigue can reduce morning energy by up to 12.',
      standing: Math.round(d.standing),
      standingLabel:
        d.standing < 35
          ? 'Client probation'
          : d.standing >= 75
            ? 'Trusted partner'
            : d.standing >= 50
              ? 'Reliable, with expectations'
              : 'Trust needs repair',
      probation: d.standing < 35,
      workload: {
        availableMinutes: Math.floor(today),
        committedMinutes: Math.ceil(committed),
        dailyTaskMinutes: Math.ceil(dailyTaskMinutes),
        overloaded: committed > today,
        detail:
          'Forecast spreads remaining project work across its remaining shifts, then adds today’s daily tasks. Travel, meals and unexpected decisions still need room.',
      },
      projects,
      stretchOffer: {
        available: !stretchReason,
        title: `Stretch brief: ${nextDef.title}`,
        detail: `Due ${nextDeadline}; full-scope target ${Math.round(TARGET[d.difficulty] * 100)}%; $100 on delivery. Three stages and a verification decision; client input ${nextInput}. It shares your time, fatigue and coworkers. Declining has no penalty.`,
        reason: stretchReason,
      },
      jobs: d.jobs.map((j) => ({
        id: j.id,
        projectId: j.projectId,
        stageId: j.stageId,
        npcId: j.npcId,
        npcName: COWORKERS.find((n) => n.id === j.npcId)!.name,
        status: j.status,
        due: stamp(j.dueDay, j.dueMinute),
        quality: j.quality,
      })),
      journal: d.journal.map((n) => ({ ...n })),
      history: d.history.map((h) => ({ ...h })),
      warnings,
    };
  }
  private projectView(p: PressureProjectData): PressureProjectView {
    const s = this.s,
      target = this.target(p),
      def = TEMPLATES[p.template],
      deliveryReason = this.deliveryReason(p),
      officeReason = this.roomFor(0);
    const choice = (id: string, label: string, detail: string, reason = ''): PressureChoice => ({
      id,
      label,
      detail,
      disabled: !!reason,
      reason,
    });
    const stages: PressureStageView[] = p.stages.map((stage) => {
      const reason = this.stageReason(p, stage),
        job = this.jobFor(p, stage);
      return {
        id: stage.id,
        title: stage.title,
        station: stage.station,
        action: stage.action,
        status: stage.waived
          ? 'waived'
          : job
            ? 'delegated'
            : stage.complete
              ? 'complete'
              : reason
                ? 'locked'
                : stage.attempts > 0
                  ? 'rework'
                  : 'ready',
        quality: stage.quality,
        requiredQuality: target,
        attempts: stage.attempts,
        reason,
        detail:
          stage.attempts && !stage.complete
            ? 'This result needs a stronger revision. New work preserves the best previous quality.'
            : 'Complete the activity at its physical station. Quality, dependencies and the agreed scope all count.',
        approaches: (Object.keys(APPROACH) as WorkApproach[]).map((id) => {
          const a = APPROACH[id],
            why = reason || this.roomFor(a.minutes);
          return {
            id,
            label: a.label,
            minutes: a.minutes,
            qualityModifier: a.modifier - pressureWorkPenalty(this.data) - this.needsPenalty(),
            fatigue: a.fatigue,
            detail: `${a.minutes} minutes · ${a.modifier >= 0 ? '+' : ''}${Math.round(a.modifier * 100)} quality points before fatigue · +${a.fatigue} fatigue${id === 'rush' ? ' · adds 2 correction points' : ''}${1 + a.modifier - pressureWorkPenalty(this.data) - this.needsPenalty() < target ? ' · even a perfect result needs revision at this pace' : ''}`,
            disabled: !!why,
            reason: why,
          };
        }),
        delegation: COWORKERS.map((n) => this.delegateOption(p, stage, n.id)),
      };
    });
    const scopeChoices = SCOPES.map((scope) => {
      const raising = SCOPES.indexOf(scope) > SCOPES.indexOf(p.scope),
        reason =
          p.status !== 'active'
            ? 'This contract is closed.'
            : scope === p.scope
              ? 'Already agreed.'
              : p.recovery && scope !== 'lean'
                ? 'Recovery contracts keep a deliberately small promise.'
                : raising && p.stages.some((s) => s.attempts > 0)
                  ? 'You can expand scope only before starting any stage.'
                  : this.data.jobs.some((j) => j.projectId === p.id && j.status === 'working')
                    ? 'Wait for the active handover before changing scope.'
                    : this.roomFor(10);
      return choice(
        scope,
        scope === 'lean' ? 'Promise less' : scope === 'full' ? 'Full brief' : 'Bold brief',
        scope === 'lean'
          ? 'Two stages: evidence and client agreement. Waives the analysis and print stages; −10 quality points and 35% less pay. 10 minutes to agree.'
          : scope === 'bold'
            ? '+10 quality points, a fourth print stage and 50% extra pay. 10 minutes to agree.'
            : 'Three stages at the standard contract target and payout. 10 minutes to agree.',
        reason,
      );
    });
    const closed = p.status !== 'active' ? 'This contract is closed.' : '';
    const choices = [
      choice(
        'review',
        'Review the corrections',
        '25 minutes, −4 correction points, +1 fatigue. Review clears process debt; low-quality stages still need real revisions.',
        closed || (p.debt <= 0 ? 'No correction points remain.' : this.roomFor(25)),
      ),
      choice(
        'extend',
        'Negotiate one extra day',
        '15 minutes, −5 client standing and 15% lower payout. Accepted quality and scope remain unchanged.',
        closed || (p.extended ? 'The extension has already been used.' : this.roomFor(15)),
      ),
      choice(
        'escalate',
        'Ask Morgan for support',
        '10 minutes, −6 client standing; adds $30 team budget once for this project. It does not complete stages.',
        closed ||
          (p.escalated ? 'Support was already granted for this project.' : this.roomFor(10)),
      ),
      choice(
        'deliver',
        'Deliver the commitment',
        `10 minutes. Pays $${this.reward(p)} once; restores ${p.recovery ? 20 : p.scope === 'bold' ? 14 : p.scope === 'lean' ? 7 : 11} client standing.`,
        deliveryReason,
      ),
    ];
    const resolveReason =
      closed || (p.setback !== 'active' ? 'No unresolved project problem.' : officeReason);
    return {
      id: p.id,
      title: p.title,
      client: p.client,
      brief: p.brief,
      stretch: p.stretch,
      scope: p.scope,
      status: p.status,
      deadline: stamp(p.deadlineDay, p.deadlineMinute),
      deadlineDay: p.deadlineDay,
      deadlineMinute: p.deadlineMinute,
      remainingMinutes: Math.round(this.remaining(p)),
      reward: this.reward(p),
      standingReward: p.recovery ? 20 : p.scope === 'bold' ? 14 : p.scope === 'lean' ? 7 : 11,
      estimatedMinutes: this.estimate(p),
      capacityLabel: `${this.estimate(p)} minutes of focused work and checks remain`,
      quality: this.projectQuality(p),
      qualityTarget: target,
      debt: p.debt,
      stages,
      scopeChoices,
      choices,
      setback: {
        title: def.setback,
        forecast: def.forecast,
        status: p.setback,
        detail:
          p.setback === 'forecast'
            ? def.forecast
            : p.setback === 'resolved'
              ? p.recovery
                ? 'Recovery briefs avoid uncertain outside dependencies.'
                : `Resolved: ${p.setbackChoice || 'agreed scope'}.`
              : def.detail,
        choices: [
          choice(
            'verify',
            'Verify it yourself',
            '40 minutes and 8 energy. Preserves the full promise and client standing.',
            resolveReason || this.roomFor(40),
          ),
          choice(
            'specialist',
            'Commission a specialist',
            '5 minutes and $25 team budget, then 2 correction points to review. Preserves scope; does not finish the next stage.',
            resolveReason ||
              ((s.officeLife?.budget ?? 0) < 25
                ? 'Needs $25 team budget; Morgan can provide support.'
                : this.roomFor(5)),
          ),
          choice(
            'cut',
            'Reduce the promise',
            '10 minutes, −2 client standing and lean-scope payout. Removes uncertainty by committing to less.',
            resolveReason || this.roomFor(10),
          ),
        ],
      },
      deliverable: !deliveryReason,
      deliveryReason,
      outcome: p.outcome,
    };
  }
  act(action: PressureAction): ActionResult {
    this.sync();
    const s = this.s,
      d = this.data;
    if (action.type === 'difficulty') {
      if (!PRESSURE_DIFFICULTIES.includes(action.difficulty))
        return fail('Choose a valid pace', 'Choose relaxed, standard or demanding.');
      d.pendingDifficulty = action.difficulty === d.difficulty ? null : action.difficulty;
      return {
        ok: true,
        title: d.pendingDifficulty ? 'Pace set for next shift' : 'Current pace retained',
        message: d.pendingDifficulty
          ? `${action.difficulty} begins next shift. Existing contracts keep their original deadlines and quality targets.`
          : 'Your current pace will continue.',
      };
    }
    if (!featureKnown(this.s, 'contracts'))
      return fail(
        'Talk with Morgan first',
        'No client deadline is running until you look through the brief together.',
      );
    if (action.type === 'acceptStretch') {
      const offer = this.getSnapshot().stretchOffer;
      if (!offer.available) return fail('No extra commitment right now', offer.reason);
      this.create(true);
      return this.finish(
        {
          ok: true,
          title: 'A second promise is on the board',
          message:
            'The stretch brief shares your time and team. Its forecast and deadline are visible before you begin.',
        },
        10,
      );
    }
    const p = d.projects.find((p) => p.id === action.projectId);
    if (!p || p.status !== 'active')
      return fail(
        'That commitment is closed',
        'Choose an active project. Completed rewards are paid once.',
      );
    let reason = this.roomFor(0);
    if (reason) return fail('Not available right now', reason);
    if (action.type === 'scope') {
      if (!SCOPES.includes(action.scope))
        return fail('Choose a valid scope', 'Choose lean, full or bold.');
      const option = this.projectView(p).scopeChoices.find((c) => c.id === action.scope)!;
      if (option.disabled) return fail('Scope cannot change', option.reason!);
      this.setScope(p, action.scope);
      this.note(
        `${p.id}-scope-${action.scope}`,
        'A smaller or clearer promise',
        `${p.title}: ${action.scope} scope. Target ${Math.round(this.target(p) * 100)}%, payout $${this.reward(p)}.`,
      );
      return this.finish(
        {
          ok: true,
          title: 'Scope agreed',
          message: `${p.title} now has ${action.scope} scope. Required quality ${Math.round(this.target(p) * 100)}%; payout $${this.reward(p)}.`,
        },
        10,
      );
    }
    if (action.type === 'work' || action.type === 'delegate') {
      const stage = p.stages.find((x) => x.id === action.stageId);
      if (!stage) return fail('Choose a project stage', 'That stage does not exist.');
      reason = this.stageReason(p, stage);
      if (reason) return fail('This stage is not ready', reason);
      if (action.type === 'delegate') {
        if (!COWORKERS.some((n) => n.id === action.npcId))
          return fail('Choose a colleague', 'Choose one of your four teammates.');
        const option = this.delegateOption(p, stage, action.npcId);
        if (!option.available) return fail('Handover unavailable', option.reason);
        const c = s.officeLife!.colleagues[action.npcId];
        s.officeLife!.budget -= option.cost;
        c.workload = clamp(c.workload + 24);
        const count = d.jobs
          .filter((j) => j.projectId === p.id && j.stageId === stage.id)
          .reduce((max, j) => Math.max(max, Number(j.id.split('-job-').at(-1)) || 0), 0);
        d.jobs.push({
          id: `${p.id}-${stage.id}-job-${count + 1}`,
          projectId: p.id,
          stageId: stage.id,
          npcId: action.npcId,
          day: s.day,
          dueDay: s.day,
          dueMinute: s.minute + 8 + option.minutes,
          quality: option.quality,
          status: 'working',
        });
        return this.finish(
          {
            ok: true,
            title: `Handed to ${option.name}`,
            message: `$18 team budget used. Expected ${Math.round(option.quality * 100)}% quality at ${time(s.minute + 8 + option.minutes)}. ${option.quality < this.target(p) ? 'This forecast is below the required quality; plan a revision.' : 'The forecast meets the current target.'} Closing the shift before handover interrupts the assignment.`,
          },
          8,
        );
      }
      if (
        !Object.hasOwn(APPROACH, action.approach) ||
        typeof action.quality !== 'number' ||
        !Number.isFinite(action.quality) ||
        action.quality < 0 ||
        action.quality > 1
      )
        return fail(
          'A real work result is required',
          'Complete the project minigame and submit its quality.',
        );
      const approach = APPROACH[action.approach];
      reason = this.roomFor(approach.minutes);
      if (reason) return fail('Not enough time', reason);
      const needsPenalty = this.needsPenalty(),
        quality = clamp(
          action.quality + approach.modifier - pressureWorkPenalty(d) - needsPenalty,
          0,
          1,
        );
      this.recordStage(p, stage, quality, action.approach === 'rush');
      d.fatigue = clamp(d.fatigue + approach.fatigue);
      const result = this.sim.applyOfficeImpact(
        {
          energy: -(action.approach === 'careful' ? 10 : action.approach === 'focused' ? 8 : 6),
          stress: action.approach === 'rush' ? 6 : 2,
          xp: stage.attempts === 1 ? 12 : 0,
        },
        stage.complete ? 'Stage ready' : 'A revision is needed',
        `${stage.title}: ${Math.round(stage.quality * 100)}%, target ${Math.round(this.target(p) * 100)}%. ${stage.complete ? 'The agreed standard is met.' : 'Repeat the activity with a stronger result or negotiate a smaller scope.'} ${p.debt ? `${p.debt} correction points require review. ` : ''}${needsPenalty ? 'Low energy, fullness or high stress reduced this result. ' : ''}The best result is preserved.`,
      );
      result.quality = stage.quality;
      return this.finish(result, approach.minutes);
    }
    if (action.type === 'resolve') {
      if (!['verify', 'specialist', 'cut'].includes(action.choice))
        return fail(
          'Choose a resolution',
          'Verify, commission a specialist, or reduce the promise.',
        );
      const option = this.projectView(p).setback.choices.find((c) => c.id === action.choice)!;
      if (option.disabled) return fail('Resolution unavailable', option.reason!);
      p.setback = 'resolved';
      p.setbackChoice =
        action.choice === 'verify'
          ? 'source verified'
          : action.choice === 'specialist'
            ? 'independent specialist review'
            : 'a smaller client promise';
      if (action.choice === 'specialist') {
        s.officeLife!.budget -= 25;
        p.debt = clamp(p.debt + 2, 0, 12);
      }
      if (action.choice === 'cut') {
        this.setScope(p, 'lean');
        d.standing = clamp(d.standing - 2);
      }
      if (action.choice === 'verify') {
        d.fatigue = clamp(d.fatigue + 2);
        this.sim.applyOfficeImpact(
          { energy: -8, stress: 2 },
          'Verification complete',
          'The missing evidence is now documented.',
        );
      }
      this.note(
        `${p.id}-resolved`,
        'The project has a path forward',
        `${p.title}: ${p.setbackChoice}. Client input still arrives ${stamp(p.dependencyDay, p.dependencyMinute)}.`,
      );
      return this.finish(
        {
          ok: true,
          title: 'Project problem resolved',
          message: `${p.setbackChoice}. ${action.choice === 'specialist' ? 'The external handover adds 2 correction points, requiring a 25-minute review. ' : ''}Continue when the client input arrives ${stamp(p.dependencyDay, p.dependencyMinute)}.`,
        },
        action.choice === 'verify' ? 40 : action.choice === 'specialist' ? 5 : 10,
      );
    }
    const option = this.projectView(p).choices.find((c) => c.id === action.type);
    if (!option || option.disabled)
      return fail('Action unavailable', option?.reason || 'Choose a valid project action.');
    if (action.type === 'review') {
      p.debt = Math.max(0, p.debt - 4);
      d.fatigue = clamp(d.fatigue + 1);
      return this.finish(
        {
          ok: true,
          title: 'Corrections reviewed',
          message: `${p.debt} correction points remain. Stages below the agreed quality still need a real revision.`,
        },
        25,
      );
    }
    if (action.type === 'extend') {
      const standingBefore = d.standing;
      p.extended = true;
      p.deadlineDay = Math.min(10000, p.deadlineDay + 1);
      d.standing = clamp(d.standing - 5);
      rememberClient(s, p, 'extended', d.standing - standingBefore);
      this.note(
        `${p.id}-extended`,
        'An honest renegotiation',
        `${p.title} now closes ${stamp(p.deadlineDay, p.deadlineMinute)}. Standing −5 and payout −15%; a broken promise costs more.`,
      );
      return this.finish(
        {
          ok: true,
          title: 'One extra day agreed',
          message: `New deadline ${stamp(p.deadlineDay, p.deadlineMinute)}. Client standing −5; revised payout $${this.reward(p)}.`,
        },
        15,
      );
    }
    if (action.type === 'escalate') {
      if (!s.officeLife) return fail('Meet your team first', 'Team support is not available yet.');
      p.escalated = true;
      s.officeLife.budget = clamp(s.officeLife.budget + 30, 0, 2000);
      d.standing = clamp(d.standing - 6);
      return this.finish(
        {
          ok: true,
          title: 'Morgan arranged support',
          message:
            '$30 added to team budget, −6 client standing. Use the budget for a specialist or handover; the project still needs its agreed deliverables.',
        },
        10,
      );
    }
    if (action.type === 'deliver') {
      const standingBefore = d.standing;
      p.status = 'delivered';
      p.reward = this.reward(p);
      const gain = p.recovery ? 20 : p.scope === 'bold' ? 14 : p.scope === 'lean' ? 7 : 11;
      d.standing = clamp(d.standing + gain);
      p.outcome = `Delivered at ${Math.round(this.projectQuality(p) * 100)}% quality. $${p.reward} paid once; client standing +${gain}.`;
      d.history.push({
        id: p.id,
        day: s.day,
        title: p.title,
        outcome: p.outcome,
        quality: this.projectQuality(p),
        reward: p.reward,
        status: 'delivered',
      });
      d.history = d.history.slice(-30);
      d.nextOfferDay = Math.max(d.nextOfferDay, s.day + 1);
      rememberClient(s, p, 'delivered', d.standing - standingBefore);
      this.note(`${p.id}-delivered`, 'A promise kept', `${p.title}. ${p.outcome}`);
      return this.finish(
        this.sim.applyOfficeImpact(
          { money: p.reward, xp: p.recovery ? 35 : 60, reputation: 4, stress: -5 },
          'Client delivery accepted',
          p.outcome,
        ),
        10,
      );
    }
    return fail('Choose a valid action', 'The project board has the available choices.');
  }
  private setScope(p: PressureProjectData, scope: ProjectScope): void {
    p.scope = scope;
    for (let index = 0; index < p.stages.length; index++) {
      const stage = p.stages[index];
      stage.waived = (index === 3 && scope !== 'bold') || (scope === 'lean' && index === 1);
      stage.complete = stage.attempts > 0 && stage.quality >= this.target(p);
    }
  }
}
