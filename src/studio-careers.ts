import type {
  StudioCareer,
  StudioData,
  StudioLog,
  StudioResult,
  StudioSkill,
  StudioStaffRequest,
  StudioWorker,
} from './studio-contract';

/** Career counters track actual activity after this feature is introduced. */
export type StudioCareerEmitter = (title: string, text: string, kind: StudioLog['kind']) => void;
const SKILLS: StudioSkill[] = ['design', 'analysis', 'engineering', 'people'];
const LIMIT = 1_000_000_000;
const ACTIVE = new Set<StudioStaffRequest['status']>(['open', 'promised']);
interface Ambition {
  skill: StudioSkill;
  title: string;
  description: string;
  kind: StudioStaffRequest['kind'];
  request: string;
  body: string;
}
const AMBITIONS: Record<string, Ambition> = {
  founder: {
    skill: 'design',
    title: 'Build a body of work',
    description:
      'Contribute 120 design work yourself. Your studio should carry your signature, too.',
    kind: 'ownership',
    request: '',
    body: '',
  },
  maya: {
    skill: 'design',
    title: 'A recognizable signature',
    description: 'Contribute 120 design work to develop a visual voice clients recognize.',
    kind: 'training',
    request: 'Room to refine the craft',
    body: 'Maya wants a design workshop, with protected time to try something beyond the next deadline.',
  },
  theo: {
    skill: 'analysis',
    title: 'Own the recommendation',
    description:
      'Contribute 120 analysis work and turn evidence into decisions the team can trust.',
    kind: 'ownership',
    request: 'Trust me with the research',
    body: 'Theo wants meaningful analysis responsibility, rather than watching the interesting work go elsewhere.',
  },
  jules: {
    skill: 'engineering',
    title: 'Make something that lasts',
    description: 'Contribute 120 engineering work to build reliable systems for the studio.',
    kind: 'rest',
    request: 'A pace I can sustain',
    body: 'Jules has been keeping the systems running and asks for a real break during office hours.',
  },
  leon: {
    skill: 'people',
    title: 'Become a trusted partner',
    description:
      'Contribute 120 people work and become the person clients trust with difficult conversations.',
    kind: 'ownership',
    request: 'Let me lead the conversation',
    body: 'Leon wants responsibility for people work and space to build relationships directly.',
  },
  imani: {
    skill: 'design',
    title: 'A voice of my own',
    description:
      'Contribute 120 design work and turn a broad skill set into a distinctive creative practice.',
    kind: 'training',
    request: 'Invest in my creative growth',
    body: 'Imani wants a design workshop to deepen their practice instead of always filling the gaps.',
  },
  noah: {
    skill: 'engineering',
    title: 'From junior to maker',
    description:
      'Contribute 120 engineering work and prove that a junior can build something dependable.',
    kind: 'training',
    request: 'Help me take the next step',
    body: 'Noah asks for engineering training and time to learn a technique the next commission will need.',
  },
  sora: {
    skill: 'analysis',
    title: 'Evidence that matters',
    description:
      'Contribute 120 analysis work and give careful research a place in important decisions.',
    kind: 'rest',
    request: 'Time to clear my head',
    body: 'Sora asks for protected rest during the workday so careful research can stay careful.',
  },
  eli: {
    skill: 'people',
    title: 'Bring the team together',
    description:
      'Contribute 120 people work and turn good intentions into a team that can deliver.',
    kind: 'ownership',
    request: 'Give me a piece to own',
    body: 'Eli wants meaningful people work and a chance to take responsibility for the team’s delivery.',
  },
};
const known = (workerId: string) => Object.hasOwn(AMBITIONS, workerId);
const bounded = (value: unknown, fallback = 0, min = 0, max = LIMIT) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
const day = (value: unknown, fallback: number, max: number) =>
  Math.floor(bounded(value, fallback, 0, max));
const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const clampMorale = (worker: StudioWorker, amount: number) => {
  worker.morale = Math.min(100, Math.max(0, worker.morale + amount));
};
const metric = (career: StudioCareer, kind: StudioStaffRequest['kind']) =>
  kind === 'training' ? career.training : kind === 'rest' ? career.rest : career.work[career.skill];
const needed = (kind: StudioStaffRequest['kind']) =>
  kind === 'training' ? 1 : kind === 'rest' ? 90 : 30;
const commitment = (career: StudioCareer, kind: StudioStaffRequest['kind']) =>
  kind === 'training'
    ? `one completed ${career.skill} training session`
    : kind === 'rest'
      ? '90 minutes actually on break'
      : `30 new ${career.skill} work`;
const result = (ok: boolean, title: string, message: string): StudioResult => ({
  ok,
  title,
  message,
});
function requestCopy(
  workerId: string,
  kind: StudioStaffRequest['kind'],
): { title: string; body: string } {
  const ambition = AMBITIONS[workerId];
  return kind === 'ownership' && ambition.kind === 'training'
    ? {
        title: 'Put my expertise to work',
        body: `Having mastered ${ambition.skill}, this teammate wants meaningful responsibility in that specialty.`,
      }
    : { title: ambition.request, body: ambition.body };
}

function newCareer(workerId: string, joinedDay: number): StudioCareer {
  const ambition = AMBITIONS[workerId];
  return {
    workerId,
    joinedDay,
    ambition: ambition.title,
    description: ambition.description,
    skill: ambition.skill,
    target: 120,
    work: { design: 0, analysis: 0, engineering: 0, people: 0 },
    training: 0,
    rest: 0,
    completedDay: 0,
    lastRequestDay: 0,
    request: null,
  };
}

/** Restore only known careers. Authored targets and prose cannot be replaced by save data. */
export function restoreCareers(state: StudioData, raw: unknown): StudioCareer[] {
  const careers: StudioCareer[] = [];
  const available = new Set([...state.workers, ...(state.life?.alumni ?? [])].map((w) => w.id));
  for (const item of (Array.isArray(raw) ? raw : []).slice(0, 32)) {
    const x = object(item),
      workerId = typeof x.workerId === 'string' ? x.workerId : '';
    if (!known(workerId) || careers.some((c) => c.workerId === workerId)) continue;
    // Known former staff retain their history, even after their alumni entry was consumed on rehire.
    const career = newCareer(workerId, Math.max(1, day(x.joinedDay, state.day, state.day)));
    const work = object(x.work);
    for (const skill of SKILLS) career.work[skill] = bounded(work[skill]);
    career.training = Math.floor(bounded(x.training));
    career.rest = bounded(x.rest);
    career.completedDay = day(x.completedDay, 0, state.day);
    // A malformed save cannot cash out already completed work as a fresh achievement.
    if (career.work[career.skill] >= career.target && !career.completedDay)
      career.completedDay = state.day;
    career.lastRequestDay = day(x.lastRequestDay, 0, state.day);
    const request = object(x.request),
      statuses: StudioStaffRequest['status'][] = [
        'open',
        'promised',
        'kept',
        'broken',
        'declined',
        'raised',
      ];
    if (
      workerId !== 'founder' &&
      Object.keys(request).length &&
      ['training', 'rest', 'ownership'].includes(String(request.kind)) &&
      statuses.includes(request.status as StudioStaffRequest['status'])
    ) {
      const kind = request.kind as StudioStaffRequest['kind'];
      // The authored personality determines the request; forged request types are discarded.
      if (
        kind === AMBITIONS[workerId].kind ||
        (kind === 'ownership' && AMBITIONS[workerId].kind === 'training')
      ) {
        const openedDay = Math.max(
          career.joinedDay,
          day(request.openedDay, career.joinedDay, state.day),
        );
        const baseline = bounded(request.baseline, 0, 0, metric(career, kind));
        career.request = {
          id: `staff-${workerId}-${openedDay}`,
          kind,
          ...requestCopy(workerId, kind),
          openedDay,
          dueDay: openedDay + 2,
          status: request.status as StudioStaffRequest['status'],
          baseline,
          target: Math.min(LIMIT, baseline + needed(kind)),
          skill: career.skill,
        };
        career.lastRequestDay = Math.max(career.lastRequestDay, openedDay);
      }
    }
    careers.push(career);
  }
  for (const workerId of available)
    if (known(workerId) && !careers.some((c) => c.workerId === workerId))
      careers.push(newCareer(workerId, state.day));
  return careers;
}

/** Pass emit on hire to settle any request whose deadline passed during a departure. */
export function syncCareers(state: StudioData, emit?: StudioCareerEmitter): void {
  if (!Array.isArray(state.careers)) state.careers = [];
  const byWorker = new Map<string, StudioCareer>();
  for (const c of state.careers) byWorker.set(c.workerId, c);
  for (const worker of state.workers)
    if (known(worker.id) && !byWorker.has(worker.id)) {
      const c = newCareer(worker.id, state.day);
      state.careers.push(c);
      byWorker.set(worker.id, c);
    }
  if (emit)
    for (const worker of state.workers) {
      const career = byWorker.get(worker.id),
        request = career?.request;
      if (career && request && ACTIVE.has(request.status) && state.day > request.dueDay)
        closeMissedRequest(worker, career, emit);
    }
}

/** Call only when opening a day, never on reload. */
export function openCareerRequests(state: StudioData, emit: StudioCareerEmitter): void {
  syncCareers(state);
  for (const worker of state.workers) {
    if (worker.founder) continue;
    const career = state.careers.find((c) => c.workerId === worker.id);
    if (
      !career ||
      (career.request && ACTIVE.has(career.request.status)) ||
      (career.lastRequestDay > 0 && state.day - career.lastRequestDay < 7)
    )
      continue;
    if (state.day <= career.joinedDay && SKILLS.reduce((n, s) => n + career.work[s], 0) < 20)
      continue;
    const ambition = AMBITIONS[worker.id],
      kind =
        ambition.kind === 'training' && worker.skills[career.skill] >= 10
          ? 'ownership'
          : ambition.kind,
      baseline = metric(career, kind),
      copy = requestCopy(worker.id, kind);
    career.request = {
      id: `staff-${worker.id}-${state.day}`,
      kind,
      ...copy,
      openedDay: state.day,
      dueDay: state.day + 2,
      status: 'open',
      baseline,
      target: Math.min(LIMIT, baseline + needed(kind)),
      skill: career.skill,
    };
    career.lastRequestDay = state.day;
    emit(
      `${worker.name} wants to talk`,
      `${copy.body} Reply by the end of day ${state.day + 2}.`,
      'info',
    );
  }
}

function keepPromise(
  state: StudioData,
  worker: StudioWorker,
  career: StudioCareer,
  emit: StudioCareerEmitter,
): void {
  const request = career.request;
  if (
    request?.status !== 'promised' ||
    state.day > request.dueDay ||
    Math.abs(request.target - request.baseline - needed(request.kind)) > 1e-7 ||
    metric(career, request.kind) + 1e-7 < request.target
  )
    return;
  request.status = 'kept';
  clampMorale(worker, 10);
  emit(
    `A promise kept to ${worker.name}`,
    `${worker.name} received ${commitment(career, request.kind)} after your promise. Morale +10.`,
    'good',
  );
}

function closeMissedRequest(
  worker: StudioWorker,
  career: StudioCareer,
  emit: StudioCareerEmitter,
): void {
  const request = career.request;
  if (!request || !ACTIVE.has(request.status)) return;
  const promised = request.status === 'promised';
  request.status = 'broken';
  clampMorale(worker, promised ? -14 : -8);
  emit(
    promised ? `A promise broken to ${worker.name}` : `${worker.name} never got an answer`,
    promised
      ? `The promised ${commitment(career, request.kind)} did not happen by day ${request.dueDay}. Morale −14.`
      : `The request reached its deadline without a reply. Morale −8.`,
    'bad',
  );
}

export function recordCareerWork(
  state: StudioData,
  worker: StudioWorker,
  skill: StudioSkill,
  amount: number,
  emit: StudioCareerEmitter,
  careers?: Map<string, StudioCareer>,
): void {
  if (!SKILLS.includes(skill) || !Number.isFinite(amount) || amount <= 0) return;
  let career: StudioCareer | undefined;
  if (careers) {
    career = careers.get(worker.id);
  } else {
    if (!state.workers.some((w) => w.id === worker.id)) return;
    syncCareers(state);
    career = state.careers.find((c) => c.workerId === worker.id);
  }
  if (!career) return;
  career.work[skill] = Math.min(LIMIT, career.work[skill] + Math.min(LIMIT, amount));
  if (!career.completedDay && career.work[career.skill] >= career.target - 1e-7) {
    career.completedDay = state.day;
    clampMorale(worker, 8);
    worker.skills[career.skill] = Math.min(10, worker.skills[career.skill] + 0.25);
    emit(
      `${worker.name}: ${career.ambition}`,
      `120 ${career.skill} work contributed. Morale +8; ${career.skill} skill +0.25. A personal milestone, earned once.`,
      'good',
    );
  }
  keepPromise(state, worker, career, emit);
}

export function recordCareerRest(
  state: StudioData,
  worker: StudioWorker,
  minutes: number,
  emit: StudioCareerEmitter,
  careers?: Map<string, StudioCareer>,
): void {
  if (!worker.onBreak || !Number.isFinite(minutes) || minutes <= 0) return;
  let career: StudioCareer | undefined;
  if (careers) {
    career = careers.get(worker.id);
  } else {
    if (!state.workers.some((w) => w.id === worker.id)) return;
    syncCareers(state);
    career = state.careers.find((c) => c.workerId === worker.id);
  }
  if (!career) return;
  career.rest = Math.min(LIMIT, career.rest + Math.min(480, minutes));
  keepPromise(state, worker, career, emit);
}

/** Call once per completed session. Only specialty training fulfills this authored ambition. */
export function recordCareerTraining(
  state: StudioData,
  worker: StudioWorker,
  skill: StudioSkill,
  emit: StudioCareerEmitter,
): void {
  if (!state.workers.some((w) => w.id === worker.id)) return;
  syncCareers(state);
  const career = state.careers.find((c) => c.workerId === worker.id);
  if (!career || career.skill !== skill) return;
  career.training = Math.min(LIMIT, career.training + 1);
  keepPromise(state, worker, career, emit);
}

/** Close unanswered and missed requests once, before the existing morale/resignation rule. */
export function settleCareerRequests(state: StudioData, emit: StudioCareerEmitter): void {
  syncCareers(state);
  for (const career of state.careers) {
    const worker = state.workers.find((w) => w.id === career.workerId),
      request = career.request;
    if (!worker || !request || !ACTIVE.has(request.status)) continue;
    keepPromise(state, worker, career, emit);
    if (!ACTIVE.has(request.status) || state.day < request.dueDay) continue;
    closeMissedRequest(worker, career, emit);
  }
}

export function actStaffRequest(
  state: StudioData,
  workerId: string,
  choice: 'raise' | 'promise' | 'decline',
  emit: StudioCareerEmitter,
): StudioResult {
  if (state.phase !== 'playing')
    return result(
      false,
      'Open the studio first',
      'Staff conversations are available during the working day.',
    );
  const worker = state.workers.find((w) => w.id === workerId),
    career = state.careers.find((c) => c.workerId === workerId),
    request = career?.request;
  if (!worker || worker.founder || !career || !request || request.status !== 'open')
    return result(
      false,
      'No unanswered request',
      'Choose a team member with an open request. A promise already made must be carried out.',
    );
  if (state.day > request.dueDay)
    return result(
      false,
      'The deadline has passed',
      'This request is overdue and will be settled at closing.',
    );
  if (choice === 'raise') {
    const increase = Math.ceil(worker.salary * 0.15);
    if (worker.salary + increase > 100_000)
      return result(
        false,
        'Salary limit reached',
        'Use the request’s practical commitment or decline it.',
      );
    worker.salary += increase;
    request.status = 'raised';
    clampMorale(worker, 10);
    const message = `Permanent salary +$${increase} to $${worker.salary}/day, starting with today’s wages. Morale +10; this request is settled.`;
    emit(`${worker.name} accepted a raise`, message, 'info');
    return result(true, 'A permanent raise agreed', message);
  }
  if (choice === 'promise') {
    if (metric(career, request.kind) > LIMIT - needed(request.kind))
      return result(
        false,
        'Career record at its limit',
        'Offer a raise or decline this request. This career counter cannot record another full commitment.',
      );
    request.baseline = metric(career, request.kind);
    request.target = Math.min(LIMIT, request.baseline + needed(request.kind));
    request.status = 'promised';
    clampMorale(worker, 2);
    const message = `Provide ${commitment(career, request.kind)} from now until the end of day ${request.dueDay}. Morale +2 now; +10 if kept, −14 if broken.`;
    emit(`A promise to ${worker.name}`, message, 'info');
    return result(true, 'Your promise is on record', message);
  }
  if (choice === 'decline') {
    request.status = 'declined';
    clampMorale(worker, -5);
    const message = 'The answer was honest, but disappointing. Morale −5; this request is settled.';
    emit(`${worker.name} received your answer`, message, 'info');
    return result(true, 'Request declined', message);
  }
  return result(false, 'Choose a response', 'Offer a raise, make a practical promise, or decline.');
}
