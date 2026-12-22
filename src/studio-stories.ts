import { recordCareerTraining } from './studio-careers.ts';
import type {
  StudioCareer,
  StudioData,
  StudioProject,
  StudioResult,
  StudioSkill,
  StudioWorker,
} from './studio-contract.ts';
import type {
  StudioStories,
  StudioStory,
  StudioStoryChoice,
  StudioStoryPlace,
  StudioStoryView,
} from './studio-stories-contract.ts';

type Emit = (title: string, text: string, tone?: 'good' | 'bad' | 'info') => void;
const DAY = 480,
  SKILLS: StudioSkill[] = ['design', 'analysis', 'engineering', 'people'];
const IDS = ['founder', 'maya', 'theo', 'jules', 'leon', 'imani', 'noah', 'sora', 'eli'];
const clock = (s: StudioData) => (s.day - 1) * DAY + s.minute;
const clamp = (n: number, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const number = (x: unknown, d: number, a = 0, b = 1e8) =>
  typeof x === 'number' && Number.isFinite(x) ? clamp(x, a, b) : d;
const integer = (x: unknown, d: number, a = 0, b = 1e8) => Math.floor(number(x, d, a, b));
const object = (x: unknown): Record<string, any> =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, any>) : {};
const text = (x: unknown, d = '', max = 400) => (typeof x === 'string' ? x.slice(0, max) : d);
const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
const nextMorning = (s: StudioData) => s.day * DAY + 15;
const data = (s: StudioData) => {
  if (!s.stories) {
    s.stories = {
      version: 1,
      arcs: [],
      moments: [],
      lastStartedDay: 0,
      culture: { care: 0, craft: 0, voice: 0 },
    };
  }
  return s.stories;
};
const person = (s: StudioData, id: string) => s.workers.find((w) => w.id === id);
const name = (s: StudioData, id: string) =>
  person(s, id)?.name ??
  s.life.alumni.find((w) => w.id === id)?.name ??
  (id === 'founder' ? 'Alex' : id[0]?.toUpperCase() + id.slice(1));
const has = (a: StudioStory, p: string) => a.path.includes(p);
const quality = (p: StudioProject) => (p.qualityWeight ? p.qualitySum / p.qualityWeight : 0);
const pOf = (s: StudioData, a: StudioStory) => s.projects.find((p) => p.id === a.projectId);
const culture = (s: StudioData, key: 'care' | 'craft' | 'voice', n: number) => {
  const c = data(s).culture;
  c[key] = clamp(c[key] + n, -8, 8);
};
const morale = (s: StudioData, id: string, n: number) => {
  const w = person(s, id);
  if (w) w.morale = clamp(w.morale + n);
};
const bond = (s: StudioData, a: string, b: string, n: number) => {
  const x = s.life.bonds.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  if (x) x.trust = clamp(x.trust + n);
};
const trust = (s: StudioData, a: StudioStory, n: number) => {
  const c = s.life.clients.find((c) => c.name === a.client);
  if (c) c.trust = clamp(c.trust + n);
};
const contribution = (s: StudioData, id: string) =>
  s.projects.reduce((sum, p) => sum + (p.contributions?.[id] ?? 0), 0);
const workTotal = (s: StudioData, id: string, skill: StudioSkill) =>
  s.careers.find((c) => c.workerId === id)?.work[skill] ?? 0;
const actualPeople = (s: StudioData, a: StudioStory) =>
  [a.workerId, ...(a.partnerId ? [a.partnerId] : [])].filter((id) => person(s, id));
const momentPlace = (a: StudioStory): StudioStoryPlace =>
  a.kind === 'credit'
    ? 'coffee'
    : a.kind === 'offer'
      ? 'entrance'
      : a.kind === 'client'
        ? 'meeting'
        : 'desk';
const decisionLoad = (s: StudioData) =>
  data(s).arcs.filter(
    (a) =>
      a.status === 'decision' ||
      (a.kind === 'client' &&
        a.step === 1 &&
        a.status === 'waiting' &&
        has(a, 'audit-running') &&
        !has(a, 'audit-complete')),
  ).length;

function memory(
  s: StudioData,
  a: StudioStory,
  title: string,
  body: string,
  tone: 'good' | 'bad' | 'info',
  emit: Emit,
) {
  a.memories.push({ day: s.day, title, text: body, tone });
  a.memories = a.memories.slice(-9);
  emit(title, body, tone);
}
function make(
  s: StudioData,
  kind: StudioStory['kind'],
  workerId: string,
  project: StudioProject | null,
  partnerId: string | null = null,
): StudioStory {
  return {
    id: `story-${kind}-${s.serial++}`,
    kind,
    step: 0,
    status: 'waiting',
    workerId,
    partnerId,
    projectId: project?.id ?? null,
    client: project?.brief.client ?? null,
    rival: null,
    startedDay: s.day,
    nextAt: clock(s),
    dueAt: 0,
    path: [],
    memories: [],
    baseline: 0,
    skill: project?.brief.skill ?? 'design',
  };
}
function open(s: StudioData, a: StudioStory, emit: Emit) {
  const d = data(s);
  if (d.lastStartedDay === s.day || decisionLoad(s) >= 2 || s.incident || s.minute > DAY - 30)
    return false;
  a.status = 'decision';
  a.dueAt = (s.day + 1) * DAY;
  d.lastStartedDay = s.day;
  const ids = actualPeople(s, a).filter(
    (id) => !studioStoryBusy(s, id) && !s.life.sessions.some((x) => x.workerIds.includes(id)),
  );
  if (ids.length && !d.moments.some((m) => m.ends > clock(s)))
    d.moments.push({
      id: `moment-${s.serial++}`,
      storyId: a.id,
      starts: clock(s),
      ends: clock(s) + 15,
      workerIds: ids,
      place: momentPlace(a),
    });
  const view = storyView(s, a);
  memory(s, a, view.chapter, view.cause, 'info', emit);
  return true;
}
function wait(s: StudioData, a: StudioStory) {
  a.step++;
  a.status = 'waiting';
  a.nextAt = nextMorning(s);
  a.dueAt = 0;
  data(s).moments = data(s).moments.filter((m) => m.storyId !== a.id);
}
function finish(
  s: StudioData,
  a: StudioStory,
  title: string,
  body: string,
  tone: 'good' | 'bad' | 'info',
  emit: Emit,
) {
  a.step = 2;
  a.status = 'resolved';
  a.dueAt = 0;
  data(s).moments = data(s).moments.filter((m) => m.storyId !== a.id);
  memory(s, a, title, body, tone, emit);
}

/** Only an actual v10 delivery queues this story. Migration cannot invent a liability. */
export function recordStudioStoryDelivery(s: StudioData, p: StudioProject): void {
  const d = data(s);
  if (d.arcs.some((a) => a.kind === 'client' && a.client === p.brief.client) || d.arcs.length >= 48)
    return;
  const lead =
    Object.entries(p.contributions ?? {})
      .filter(([id, n]) => id !== 'founder' && n >= 5 && person(s, id))
      .sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'founder';
  const a = make(s, 'client', lead, p);
  a.nextAt = nextMorning(s);
  a.baseline = quality(p);
  d.arcs.push(a);
}

export function studioStoryBusy(s: StudioData, id: string): boolean {
  const d = s.stories,
    t = clock(s);
  if (!d) return false;
  return (
    d.moments.some((m) => m.starts <= t && m.ends > t && m.workerIds.includes(id)) ||
    d.arcs.some(
      (a) =>
        a.step === 1 &&
        a.status === 'waiting' &&
        a.nextAt > t &&
        ((a.kind === 'mentorship' &&
          has(a, 'protect-time') &&
          !has(a, 'lesson-complete') &&
          [a.workerId, a.partnerId].includes(id)) ||
          (a.kind === 'client' &&
            has(a, 'audit-running') &&
            !has(a, 'audit-complete') &&
            a.workerId === id)),
    )
  );
}
export function studioStoryActivity(
  s: StudioData,
  id: string,
): { title: string; ends: number } | null {
  if (!studioStoryBusy(s, id)) return null;
  const d = data(s),
    moment = d.moments.find((m) => m.ends > clock(s) && m.workerIds.includes(id));
  if (moment) {
    const a = d.arcs.find((a) => a.id === moment.storyId);
    return { title: a ? storyView(s, a).title : 'A studio conversation', ends: moment.ends };
  }
  const a = d.arcs.find(
    (a) =>
      a.status === 'waiting' &&
      a.nextAt > clock(s) &&
      [a.workerId, a.partnerId].includes(id) &&
      a.step === 1 &&
      ((a.kind === 'mentorship' && has(a, 'protect-time') && !has(a, 'lesson-complete')) ||
        (a.kind === 'client' && has(a, 'audit-running') && !has(a, 'audit-complete'))),
  );
  return a
    ? {
        title:
          a.kind === 'mentorship'
            ? 'Protected knowledge handover'
            : 'Checking the client’s evidence',
        ends: a.nextAt,
      }
    : null;
}
export function studioStoryDecisionToday(s: StudioData): boolean {
  return s.stories?.lastStartedDay === s.day;
}
export function studioStoryCandidateReason(s: StudioData, id: string): string | null {
  const a = s.stories?.arcs.find(
    (a) => a.kind === 'offer' && a.workerId === id && has(a, 'departed') && a.nextAt > clock(s),
  );
  return a
    ? `At ${a.rival ?? 'a rival studio'} for ${Math.ceil((a.nextAt - clock(s)) / DAY)} more office day${Math.ceil((a.nextAt - clock(s)) / DAY) === 1 ? '' : 's'}.`
    : null;
}

function departure(s: StudioData, a: StudioStory, emit: Emit) {
  const w = person(s, a.workerId);
  if (w && !w.founder) {
    s.life.sessions = s.life.sessions.filter((x) => !x.workerIds.includes(w.id));
    s.life.alumni = s.life.alumni
      .filter((x) => x.id !== w.id)
      .concat({ ...w, skills: { ...w.skills }, projectId: null, deskId: null, onBreak: false });
    s.workers = s.workers.filter((x) => x.id !== w.id);
  }
  a.path.push('departed');
  a.nextAt = clock(s) + 4 * DAY;
  const r = s.life.rivals.find((r) => r.name === a.rival);
  if (r) {
    r.momentum = clamp(r.momentum + 2, -4, 8);
    r.lastMove = `${name(s, a.workerId)} joined a four-day ${a.skill} engagement.`;
  }
  finish(
    s,
    a,
    'A chair, temporarily empty',
    `${name(s, a.workerId)} starts a four-day engagement at ${a.rival}. Their skills, salary and history remain in the alumni record. Any unfinished assignment needs a new owner.`,
    'info',
    emit,
  );
}
function settle(s: StudioData, a: StudioStory, emit: Emit) {
  if (a.kind === 'client' && a.step === 1 && has(a, 'audit-running') && !has(a, 'audit-complete')) {
    if (!person(s, a.workerId)) {
      finish(
        s,
        a,
        'The verification could not finish',
        'The lead left before the follow-through was complete. The client still needs evidence before recommending the studio.',
        'info',
        emit,
      );
      return;
    }
    a.path.push('audit-complete');
    a.nextAt = clock(s);
    a.status = 'decision';
    a.dueAt = (s.day + 1) * DAY;
    memory(
      s,
      a,
      'The evidence is ready',
      'The project lead completed sixty office minutes of follow-through. You can now send the verified evidence to the client.',
      'good',
      emit,
    );
    return;
  }
  if (
    a.kind === 'mentorship' &&
    a.step === 1 &&
    has(a, 'protect-time') &&
    !has(a, 'lesson-complete')
  ) {
    const mentor = person(s, a.workerId),
      junior = person(s, a.partnerId ?? '');
    if (mentor && junior) {
      junior.skills[a.skill] = Math.min(10, junior.skills[a.skill] + 0.5);
      recordCareerTraining(s, junior, a.skill, emit);
      bond(s, mentor.id, junior.id, 8);
      a.path.push('lesson-complete');
      a.baseline = workTotal(s, junior.id, a.skill);
      memory(
        s,
        a,
        'Ninety minutes, actually protected',
        `${mentor.name} finished the ${a.skill} handover with ${junior.name}. ${junior.name} gained 0.5 skill; their next 10 real ${a.skill} work will show whether the lesson travelled.`,
        'good',
        emit,
      );
      a.nextAt = clock(s) + 2 * DAY;
      return;
    }
    finish(
      s,
      a,
      'The lesson could not happen',
      'A participant left before the protected session finished. The handover remains incomplete.',
      'info',
      emit,
    );
    return;
  }
  if (a.kind === 'credit' && a.step === 2) {
    const credited = has(a, 'name-author') || has(a, 'correct-record');
    finish(
      s,
      a,
      credited ? 'The name stayed on the work' : 'The studio name stayed on the work',
      credited
        ? `${name(s, a.workerId)} can now point to an authored piece. Their client-facing contribution is part of the studio's memory—and visible to other studios.`
        : `${name(s, a.workerId)} knows the difference between private gratitude and public ownership. The record of this choice stays with them.`,
      credited ? 'good' : 'info',
      emit,
    );
  } else if (a.kind === 'offer' && a.step === 2) {
    if (has(a, 'leave')) departure(s, a, emit);
    else
      finish(
        s,
        a,
        'A reason to stay',
        `${name(s, a.workerId)} stayed. ${has(a, 'counteroffer') ? 'The agreed salary increase remains on every payroll.' : has(a, 'coauthor') ? 'Their voice in the work, backed by the studio’s earlier conduct, mattered more than another title.' : 'The original terms still stand.'}`,
        'good',
        emit,
      );
  } else if (a.kind === 'client' && a.step === 2) {
    const p = pOf(s, a),
      margin = p ? quality(p) - p.requiredQuality : -100,
      proof = has(a, 'show-proof') && (has(a, 'audit-complete') || margin >= 8);
    if (has(a, 'honest-limits') || has(a, 'set-limits')) {
      trust(s, a, 3);
      finish(
        s,
        a,
        'A smaller, credible story',
        `${a.client} accepted a case study with its limits stated. Trust +3; no unearned referral or cash was added.`,
        'good',
        emit,
      );
    } else if (proof) {
      trust(s, a, 7);
      s.reputation = clamp(s.reputation + 2);
      const c = s.life.clients.find((c) => c.name === a.client);
      if (c) c.invitationDay = 0;
      finish(
        s,
        a,
        'They put their name behind yours',
        `${a.client} verified the ${has(a, 'audit-complete') ? 'paid follow-through' : 'exceptional delivery'} and recommended the studio. Trust +7, reputation +2; their next eligible returning pitch can reopen. A recommendation is not an automatic contract.`,
        'good',
        emit,
      );
    } else {
      trust(s, a, -7);
      finish(
        s,
        a,
        'The evidence did not match the headline',
        `${a.client} could not support the public claim with the work provided. Trust −7; the delivered fee was not clawed back.`,
        'bad',
        emit,
      );
    }
  } else if (a.kind === 'mentorship' && a.step === 2) {
    const amount = workTotal(s, a.partnerId ?? '', a.skill) - a.baseline;
    if (has(a, 'lesson-complete') && amount >= 10) {
      morale(s, a.partnerId ?? '', 6);
      finish(
        s,
        a,
        'Knowledge survived the handover',
        `${name(s, a.partnerId ?? 'founder')} contributed ${Math.floor(amount)} real ${a.skill} work after the lesson. Morale +6. ${name(s, a.workerId)} no longer holds that knowledge alone.`,
        'good',
        emit,
      );
    } else
      finish(
        s,
        a,
        has(a, 'keep-billing') ? 'The hours stayed billable' : 'A lesson waiting for practice',
        has(a, 'keep-billing')
          ? 'You protected the current workload. The team still depends on the same specialist.'
          : `${name(s, a.partnerId ?? 'founder')} learned, but has not yet applied 10 ${a.skill} work. The skill remains; confidence will have to come from the next piece of work.`,
        'info',
        emit,
      );
  }
}

function expire(s: StudioData, a: StudioStory, emit: Emit) {
  if (a.kind === 'credit') {
    morale(s, a.workerId, -3);
    finish(
      s,
      a,
      'Nobody answered the authorship question',
      `${name(s, a.workerId)} stopped waiting for a public answer. Morale −3; no public credit was recorded.`,
      'info',
      emit,
    );
  } else if (a.kind === 'offer') {
    if (a.step === 0) {
      a.path.push('leave');
      a.step = 2;
      a.status = 'waiting';
      a.nextAt = nextMorning(s);
      memory(
        s,
        a,
        'The unanswered offer has a departure date',
        `${name(s, a.workerId)} will leave tomorrow morning for a four-day engagement. Their current work is still yours to reassign.`,
        'info',
        emit,
      );
    } else {
      a.path.push('leave');
      a.step = 2;
      a.status = 'waiting';
      a.nextAt = nextMorning(s);
    }
  } else if (a.kind === 'client') {
    a.path.push('honest-limits');
    finish(
      s,
      a,
      'No public claim was made',
      `${a.client}'s delivery remains complete. The opportunity for a public case study passed; the original work still stands.`,
      'info',
      emit,
    );
  } else
    finish(
      s,
      a,
      'The handover found no time',
      'The team kept its existing assignments. No lesson or skill gain was recorded.',
      'info',
      emit,
    );
}

export function tickStudioStories(s: StudioData, emit: Emit): void {
  const d = data(s),
    t = clock(s);
  if (d.moments.length) {
    let needsPrune = false;
    for (let i = 0; i < d.moments.length; i++) {
      const m = d.moments[i];
      if (m.ends <= t || !m.workerIds.every((id) => person(s, id))) {
        needsPrune = true;
        break;
      }
    }
    if (needsPrune)
      d.moments = d.moments.filter((m) => m.ends > t && m.workerIds.every((id) => person(s, id)));
  }
  const mayStart =
    s.phase === 'playing' &&
    d.lastStartedDay !== s.day &&
    d.arcs.length < 48 &&
    s.minute <= DAY - 30 &&
    !s.incident;
  let load = 0;
  let creditWorkers: Set<string> | null = null;
  let offerWorkers: Set<string> | null = null;
  let mentorshipPairs: Set<string> | null = null;
  let resolvedCredits: StudioStory[] | null = null;
  for (let i = 0; i < d.arcs.length; i++) {
    const a = d.arcs[i];
    if (a.status !== 'resolved') {
      if (
        a.kind === 'mentorship' &&
        a.step === 1 &&
        a.status === 'waiting' &&
        has(a, 'lesson-complete') &&
        workTotal(s, a.partnerId ?? '', a.skill) - a.baseline >= 10
      ) {
        a.step = 2;
        a.nextAt = nextMorning(s);
      }
      if (a.status === 'decision' && t >= a.dueAt) {
        expire(s, a, emit);
      } else if (a.status === 'waiting' && t + 1e-7 >= a.nextAt) {
        if (
          a.step === 2 ||
          (a.kind === 'mentorship' &&
            a.step === 1 &&
            has(a, 'protect-time') &&
            !has(a, 'lesson-complete')) ||
          (a.kind === 'client' &&
            a.step === 1 &&
            has(a, 'audit-running') &&
            !has(a, 'audit-complete'))
        ) {
          settle(s, a, emit);
        } else if (a.kind === 'mentorship' && a.step === 1 && has(a, 'lesson-complete')) {
          a.step = 2;
          settle(s, a, emit);
        } else open(s, a, emit);
      }
      if (
        a.status === 'decision' ||
        (a.kind === 'client' &&
          a.step === 1 &&
          a.status === 'waiting' &&
          has(a, 'audit-running') &&
          !has(a, 'audit-complete'))
      )
        load++;
    }
    if (mayStart) {
      if (a.kind === 'credit') {
        creditWorkers ??= new Set();
        creditWorkers.add(a.workerId);
        if (a.status === 'resolved' && s.day >= a.startedDay + 3) {
          resolvedCredits ??= [];
          resolvedCredits.push(a);
        }
      } else if (a.kind === 'offer') {
        offerWorkers ??= new Set();
        offerWorkers.add(a.workerId);
      } else if (a.kind === 'mentorship' && s.day >= 3) {
        mentorshipPairs ??= new Set();
        mentorshipPairs.add(`${a.workerId}\0${a.partnerId ?? ''}`);
      }
    }
  }
  if (!mayStart || d.lastStartedDay === s.day || load >= 2) return;
  const workersById = new Map<string, StudioWorker>();
  for (const w of s.workers) workersById.set(w.id, w);
  const totalContributions = new Map<string, number>();
  const creditEligible = new Set<string>();
  const bestProject = new Map<string, { project: StudioProject; amount: number }>();
  for (const p of s.projects) {
    const contributions = p.contributions;
    if (!contributions) continue;
    for (const id in contributions) {
      const amount = contributions[id];
      if (!amount) continue;
      totalContributions.set(id, (totalContributions.get(id) ?? 0) + amount);
      if (amount >= 5) {
        if (amount >= 15 || p.status === 'delivered') creditEligible.add(id);
        const prev = bestProject.get(id);
        if (!prev || amount > prev.amount) bestProject.set(id, { project: p, amount });
      }
    }
  }
  // Credit is earned from actual contributions, including in-progress work in old saves.
  for (const w of s.workers) {
    if (w.founder || creditWorkers?.has(w.id) || !creditEligible.has(w.id)) continue;
    const best = bestProject.get(w.id)!;
    const a = make(s, 'credit', w.id, best.project, 'founder');
    a.baseline = best.amount;
    d.arcs.push(a);
    open(s, a, emit);
    return;
  }
  if (resolvedCredits) {
    let credit: StudioStory | undefined;
    for (const a of resolvedCredits) {
      if (workersById.has(a.workerId) && !offerWorkers?.has(a.workerId)) {
        credit = a;
        break;
      }
    }
    if (credit) {
      const w = workersById.get(credit.workerId)!;
      let skill = SKILLS[0];
      for (let i = 1; i < SKILLS.length; i++)
        if (w.skills[SKILLS[i]] > w.skills[skill]) skill = SKILLS[i];
      if (w.skills[skill] >= 8 && (totalContributions.get(w.id) ?? 0) >= 15) {
        const a = make(s, 'offer', w.id, pOf(s, credit) ?? null, 'founder');
        a.skill = skill;
        a.rival = s.life.rivals.find((r) => r.specialty === skill)?.name ?? 'Form Bureau';
        a.path.push(
          has(credit, 'name-author') || has(credit, 'correct-record')
            ? 'visible-author'
            : 'uncredited-specialist',
        );
        d.arcs.push(a);
        open(s, a, emit);
        return;
      }
    }
  }
  // One genuinely useful handover per mentor/junior pair. A weaker skill, not a job title, defines the junior.
  if (s.day < 3) return;
  const careersByWorker = new Map<string, StudioCareer>();
  for (const c of s.careers) careersByWorker.set(c.workerId, c);
  for (const mentor of s.workers) {
    if ((totalContributions.get(mentor.id) ?? 0) < 20) continue;
    for (const skill of SKILLS) {
      if (mentor.skills[skill] < 8) continue;
      for (const junior of s.workers) {
        if (junior.id === mentor.id || !junior.deskId || junior.skills[skill] > 6) continue;
        if (mentorshipPairs?.has(`${mentor.id}\0${junior.id}`)) continue;
        if ((careersByWorker.get(junior.id)?.work[skill] ?? 0) < 5) continue;
        const a = make(s, 'mentorship', mentor.id, null, junior.id);
        a.skill = skill;
        d.arcs.push(a);
        open(s, a, emit);
        return;
      }
    }
  }
}

function sessionReason(
  s: StudioData,
  a: StudioStory,
  duration: number,
  cost = 0,
): string | undefined {
  const ids = actualPeople(s, a);
  if (ids.length !== (a.partnerId ? 2 : 1)) return 'A participant no longer works here.';
  if (s.cash < cost) return `Needs ${money(cost)} in available cash.`;
  if (s.minute + duration > DAY) return `Needs ${duration} office minutes before closing.`;
  if (
    ids.some(
      (id) =>
        s.life.sessions.some((x) => x.workerIds.includes(id)) ||
        data(s).moments.some(
          (m) => m.storyId !== a.id && m.ends > clock(s) && m.workerIds.includes(id),
        ) ||
        data(s).arcs.some(
          (x) =>
            x.id !== a.id &&
            x.step === 1 &&
            x.status === 'waiting' &&
            x.nextAt > clock(s) &&
            ((x.kind === 'mentorship' &&
              has(x, 'protect-time') &&
              !has(x, 'lesson-complete') &&
              [x.workerId, x.partnerId].includes(id)) ||
              (x.kind === 'client' &&
                has(x, 'audit-running') &&
                !has(x, 'audit-complete') &&
                x.workerId === id)),
        ),
    )
  )
    return 'A participant must finish their scheduled session first.';
  return undefined;
}
function choices(s: StudioData, a: StudioStory): StudioStoryChoice[] {
  const w = person(s, a.workerId),
    d = data(s),
    p = pOf(s, a);
  if (a.status !== 'decision') return [];
  if (a.kind === 'credit')
    return a.step === 0
      ? [
          {
            id: 'name-author',
            label: `Name ${name(s, a.workerId)} as the author`,
            detail:
              'Public credit; their morale +7, founder relationship +5, voice +2. Other studios can notice them.',
          },
          {
            id: 'studio-first',
            label: 'Put the studio name first',
            detail:
              'Reputation +1; their morale −5 and founder relationship −4; voice −2. Their contribution is not erased.',
          },
          {
            id: 'private-thanks',
            label: 'Thank them privately',
            detail:
              'Their morale +3 and founder relationship +2; care +1. No public authorship claim.',
          },
        ]
      : [
          {
            id: 'correct-record',
            label: has(a, 'name-author')
              ? 'Let them present their own work'
              : 'Put their name on the record now',
            detail:
              'Their morale +3; client trust +2; voice +1. The client hears directly who did the work.',
          },
          {
            id: 'keep-record',
            label: has(a, 'name-author')
              ? 'Keep the public credit; lead the conversation'
              : 'Keep the studio as the sole public author',
            detail: has(a, 'name-author')
              ? 'The existing authorship remains; no extra reward.'
              : 'Their morale −3. The choice is remembered; no reputation reward.',
          },
        ];
  if (a.kind === 'offer') {
    if (a.step === 1)
      return [
        {
          id: 'confirm-stay',
          label: 'Put the agreement in writing',
          detail:
            'Confirm the terms already paid or promised. Their morale +3; a written agreement cannot be replayed.',
        },
        {
          id: 'leave',
          label: 'Arrange a respectful departure instead',
          detail:
            'They leave next morning for four office days. Any raise already agreed remains in their history; no payment is refunded.',
        },
      ];
    const increase = w ? Math.ceil(w.salary * 0.18) : 0;
    const voiceEnough = d.culture.voice >= 2 && d.culture.care >= 0 && has(a, 'visible-author');
    return [
      {
        id: 'counteroffer',
        label: 'Match the offer',
        detail: `${money(180)} retention payment now; permanent salary +${money(increase)}/day. Their morale +8; care +1.`,
        disabledReason: !w
          ? 'They no longer work here.'
          : s.cash < 180
            ? 'Needs $180 in available cash.'
            : undefined,
      },
      {
        id: 'coauthor',
        label: 'Offer an authored practice, not a bidding war',
        detail: voiceEnough
          ? 'Your record of credit makes this credible. Permanent salary +$8/day; morale +6, voice +1.'
          : 'Requires this person’s public authorship, culture voice ≥2 and care ≥0; permanent salary +$8/day.',
        disabledReason: !w
          ? 'They no longer work here.'
          : !voiceEnough
            ? 'This person needs a record of public authorship here, with voice ≥2 and care ≥0.'
            : undefined,
      },
      {
        id: 'leave',
        label: 'Support the next chapter',
        detail: `They stay until tomorrow morning, then take a four-day engagement at ${a.rival}. No bonus, no severance, no surprise firing.`,
      },
    ];
  }
  if (a.kind === 'client')
    return a.step === 0
      ? [
          {
            id: 'publish-claim',
            label: 'Pitch a public case study',
            detail: `Put the ${Math.round(a.baseline)}-quality delivery behind a public claim. The client will ask for evidence in a later conversation; no reward yet.`,
          },
          {
            id: 'honest-limits',
            label: 'Tell the story with its limits',
            detail:
              'Craft +1. State what the delivery actually did; next-day trust +3, no automatic referral.',
          },
        ]
      : [
          {
            id: 'show-proof',
            label: 'Show the delivered evidence',
            detail:
              quality(p ?? ({ qualityWeight: 0 } as StudioProject)) - (p?.requiredQuality ?? 100) >=
              8
                ? 'Delivery exceeded the target by at least 8. Send that evidence; next-day trust +7 and reputation +2.'
                : 'Evidence requires quality ≥ target +8 or a completed follow-through session.',
            disabledReason:
              (p ? quality(p) - p.requiredQuality : -100) < 8 && !has(a, 'audit-complete')
                ? 'Complete the follow-through or state the limits; the current quality does not support this claim.'
                : undefined,
          },
          {
            id: 'follow-through',
            label: 'Make time to verify the outcome',
            detail:
              '$80 and 60 office minutes from the project lead; no work or referral reward until completion.',
            disabledReason: has(a, 'audit-complete')
              ? 'The evidence is already ready.'
              : sessionReason(s, a, 60, 80),
          },
          {
            id: 'set-limits',
            label: 'Narrow the claim to what we can prove',
            detail: 'Craft +1; next-day trust +3. A modest, defensible account of the delivery.',
          },
        ];
  return [
    {
      id: 'protect-time',
      label: 'Protect ninety paid minutes',
      detail: `$60 preparation cost; ${name(s, a.workerId)} and ${name(s, a.partnerId ?? 'founder')} stop billing for 90 office minutes; normal wages continue. Then ${name(s, a.partnerId ?? 'founder')} gains 0.5 ${a.skill}. Apply 10 real work within two days to complete the handover.`,
      disabledReason: sessionReason(s, a, 90, 60),
    },
    {
      id: 'keep-billing',
      label: 'Keep this week billable',
      detail:
        'No time or cash cost; no skill gain. Care −1. The knowledge stays with its current owner.',
    },
  ];
}

export function actStudioStory(
  s: StudioData,
  storyId: string,
  choiceId: string,
  emit: Emit,
): StudioResult {
  const a = data(s).arcs.find((a) => a.id === storyId);
  if (s.phase !== 'playing' || !a || a.status !== 'decision')
    return {
      ok: false,
      title: 'That moment has passed',
      message: 'Choose a current story decision during an open working day.',
    };
  if (clock(s) >= a.dueAt) {
    expire(s, a, emit);
    return {
      ok: false,
      title: 'The answer arrived too late',
      message: 'The story has moved on. Its consequence is in the studio memory.',
    };
  }
  const choice = choices(s, a).find((c) => c.id === choiceId);
  if (!choice)
    return {
      ok: false,
      title: 'Choose a current response',
      message: 'This response does not belong to the current chapter.',
    };
  if (choice.disabledReason)
    return {
      ok: false,
      title: 'This needs a different commitment',
      message: choice.disabledReason,
    };
  a.path.push(choiceId);
  const w = person(s, a.workerId);
  if (a.kind === 'credit') {
    if (choiceId === 'name-author') {
      morale(s, a.workerId, 7);
      bond(s, 'founder', a.workerId, 5);
      culture(s, 'voice', 2);
    }
    if (choiceId === 'studio-first') {
      s.reputation = clamp(s.reputation + 1);
      morale(s, a.workerId, -5);
      bond(s, 'founder', a.workerId, -4);
      culture(s, 'voice', -2);
    }
    if (choiceId === 'private-thanks') {
      morale(s, a.workerId, 3);
      bond(s, 'founder', a.workerId, 2);
      culture(s, 'care', 1);
    }
    if (choiceId === 'correct-record') {
      morale(s, a.workerId, 3);
      trust(s, a, 2);
      culture(s, 'voice', 1);
    }
    if (choiceId === 'keep-record' && !has(a, 'name-author')) morale(s, a.workerId, -3);
    memory(s, a, choice.label, choice.detail, 'info', emit);
    wait(s, a);
  } else if (a.kind === 'offer') {
    if (choiceId === 'counteroffer' && w) {
      s.cash -= 180;
      w.salary += Math.ceil(w.salary * 0.18);
      morale(s, w.id, 8);
      culture(s, 'care', 1);
    }
    if (choiceId === 'coauthor' && w) {
      w.salary += 8;
      morale(s, w.id, 6);
      culture(s, 'voice', 1);
    }
    if (choiceId === 'confirm-stay') morale(s, a.workerId, 3);
    memory(s, a, choice.label, choice.detail, 'info', emit);
    if (choiceId === 'leave') {
      a.step = 2;
      a.status = 'waiting';
      a.nextAt = nextMorning(s);
      a.dueAt = 0;
      data(s).moments = data(s).moments.filter((m) => m.storyId !== a.id);
    } else wait(s, a);
  } else if (a.kind === 'client') {
    if (choiceId === 'follow-through') {
      s.cash -= 80;
      a.status = 'waiting';
      a.nextAt = clock(s) + 60;
      a.dueAt = clock(s);
      a.path.push('audit-running');
      data(s).moments = data(s).moments.filter((m) => m.storyId !== a.id);
      memory(
        s,
        a,
        'A claim needs evidence',
        'The project lead has 60 paid office minutes to check the outcome. $80 spent; no referral awarded yet.',
        'info',
        emit,
      );
    } else {
      if (choiceId === 'honest-limits' || choiceId === 'set-limits') {
        culture(s, 'craft', 1);
        a.step = 1;
      }
      memory(s, a, choice.label, choice.detail, 'info', emit);
      wait(s, a);
    }
  } else {
    if (choiceId === 'protect-time') {
      s.cash -= 60;
      culture(s, 'care', 2);
      culture(s, 'craft', 1);
      a.step = 1;
      a.status = 'waiting';
      a.nextAt = clock(s) + 90;
      a.dueAt = clock(s);
    } else {
      culture(s, 'care', -1);
      a.step = 2;
      a.status = 'waiting';
      a.nextAt = nextMorning(s);
      a.dueAt = 0;
    }
    data(s).moments = data(s).moments.filter((m) => m.storyId !== a.id);
    memory(s, a, choice.label, choice.detail, 'info', emit);
  }
  return { ok: true, title: choice.label, message: choice.detail };
}

function storyView(s: StudioData, a: StudioStory): StudioStoryView {
  const who = name(s, a.workerId),
    other = name(s, a.partnerId ?? 'founder'),
    p = pOf(s, a),
    title = p?.brief.title ?? 'the studio’s work';
  let heading = '',
    chapter = '',
    cause = '',
    summary = '',
    lines: { speaker: string; text: string }[] = [];
  if (a.kind === 'credit') {
    heading = 'Who gets to say “I made this”?';
    chapter = [
      '01 · The name on the work',
      '02 · The client asks who made it',
      '03 · An authorship remembered',
    ][a.step];
    cause = `${who} contributed ${Math.floor(a.baseline)} actual work to “${title}”.`;
    summary =
      a.step === 0
        ? 'The work is becoming recognisable. The name beside it is still yours to choose.'
        : a.step === 1
          ? `${a.client} wants to know who shaped the work. Your earlier answer is now a public decision.`
          : 'A name on a piece of work becomes a part of someone’s career.';
    lines =
      a.step === 0
        ? [
            {
              speaker: who,
              text: `“That ${a.skill} direction—the part on ${title}—I can recognise my thinking in it. Will there be room for my name?”`,
            },
            {
              speaker: 'Alex',
              text: '“The client hired the studio. But the studio did not make this alone.”',
            },
          ]
        : a.step === 1
          ? [
              {
                speaker: a.client ?? 'Client',
                text: has(a, 'name-author')
                  ? `“Can ${who} explain the choices? We noticed the credit.”`
                  : '“Who should we ask about the decisions behind this piece?”',
              },
              {
                speaker: who,
                text: has(a, 'private-thanks')
                  ? '“I appreciated what you said. I still cannot put private thanks in my portfolio.”'
                  : has(a, 'studio-first')
                    ? '“I know whose name is on the invoice. I am asking whose thinking is on the page.”'
                    : '“I would like to speak for my own decisions.”',
              },
            ]
          : [
              {
                speaker: who,
                text:
                  has(a, 'correct-record') || has(a, 'name-author')
                    ? '“I have something I can point to now.”'
                    : '“I remember what happened. So will the next conversation.”',
              },
            ];
  } else if (a.kind === 'offer') {
    heading = 'A different set of keys';
    chapter = ['01 · Someone noticed', '02 · Terms worth writing down', '03 · The next morning'][
      a.step
    ];
    cause = `${who}'s real ${a.skill} work and ${has(a, 'visible-author') ? 'public authorship' : 'uncredited contribution'} caught ${a.rival}'s attention.`;
    summary =
      a.step === 0
        ? `${a.rival} offered a four-day specialist engagement. The conversation starts with the work this person did here.`
        : a.step === 1
          ? 'The initial response is not the end of the conversation. Make the agreement explicit.'
          : has(a, 'departed')
            ? 'The desk is empty for a reason. Their next chapter is already underway.'
            : 'The decision to stay has terms that continue to matter.';
    lines = [
      {
        speaker: who,
        text:
          a.step === 0
            ? `“${a.rival} called. They were specific about the work I did. I have not said yes. I want to know what staying here would mean.”`
            : has(a, 'counteroffer')
              ? '“The money matters. So does knowing this is in the actual payroll, not just today’s conversation.”'
              : has(a, 'coauthor')
                ? '“You have made room for my name before. That makes this offer sound real.”'
                : has(a, 'departed')
                  ? '“I want to leave the work in good hands.”'
                  : '“I need the decision to be respected, whichever way it goes.”',
      },
      {
        speaker: 'Alex',
        text: '“If I ask you to stay, I need to offer something I have shown I can keep.”',
      },
    ];
  } else if (a.kind === 'client') {
    heading = 'The work after the invoice';
    chapter = [
      '01 · Can we tell this story?',
      '02 · What can we actually prove?',
      '03 · A recommendation earned',
    ][a.step];
    cause = `${a.client} received “${title}” at ${Math.round(a.baseline)} quality against a ${p?.requiredQuality ?? 'signed'} target.`;
    summary =
      a.step === 0
        ? 'A finished delivery creates an opportunity to tell a public story. It does not prove every outcome.'
        : a.step === 1
          ? 'The client asks for the evidence behind the headline. Exceptional work or paid follow-through can answer; honest limits remain an option.'
          : 'A client’s recommendation should come from something they can stand behind.';
    lines = [
      {
        speaker: a.client ?? 'Client',
        text:
          a.step === 0
            ? '“We like what you delivered. Before our name goes into a case study, what exactly would you say it achieved?”'
            : a.step === 1
              ? '“Show us the evidence for that sentence. Not the invoice. The evidence.”'
              : '“We remember whether you made us look good—or merely claimed to.”',
      },
      {
        speaker: who,
        text: has(a, 'audit-complete')
          ? '“I checked it. The follow-through is complete; we can send the evidence.”'
          : `“The delivered work scored ${Math.round(a.baseline)}. We should be precise about what that supports.”`,
      },
    ];
  } else {
    heading = 'What only one person knows';
    chapter = [
      '01 · A bottleneck has a name',
      '02 · The protected handover',
      '03 · Knowledge, used',
    ][a.step];
    cause = `${who} has ${person(s, a.workerId)?.skills[a.skill].toFixed(1) ?? 'specialist'} ${a.skill}; ${other} has already contributed in that discipline and has room to learn.`;
    summary =
      a.step === 0
        ? 'You can buy more billable hours today, or let someone else become capable of tomorrow’s work.'
        : has(a, 'lesson-complete')
          ? `${other} needs 10 real ${a.skill} work after the lesson. Current progress: ${Math.max(0, Math.floor(workTotal(s, a.partnerId ?? '', a.skill) - a.baseline))}/10.`
          : 'Ninety office minutes are reserved for two people. Their normal pay continues; their assignments wait.';
    lines = [
      {
        speaker: who,
        text: '“I can keep fixing it myself. Or I can show someone why I make those choices. I cannot do both in the same ninety minutes.”',
      },
      {
        speaker: other,
        text: has(a, 'lesson-complete')
          ? '“Let me take the next piece. I want to find out if I understood it.”'
          : '“Give me time beside the work, not just a link after hours.”',
      },
    ];
  }
  if (a.status === 'resolved' && a.memories.length) summary = a.memories.at(-1)!.text;
  return {
    id: a.id,
    kind: a.kind,
    title: heading,
    chapter,
    cause,
    summary,
    status: a.status,
    place: momentPlace(a),
    workerIds: actualPeople(s, a),
    visitor:
      a.kind === 'client'
        ? { name: a.client ?? 'Client', role: 'Client', color: '#baa17b' }
        : a.kind === 'offer' && a.step === 0
          ? { name: a.rival ?? 'Rival', role: 'Rival studio', color: '#92a3b9' }
          : null,
    lines,
    choices: choices(s, a),
    dueAt: a.dueAt,
    nextAt: a.nextAt,
    memories: a.memories.map((m) => ({ ...m })),
  };
}
export function getStudioStoryViews(s: StudioData): StudioStoryView[] {
  return (s.stories?.arcs ?? [])
    .map((a) => storyView(s, a))
    .sort(
      (a, b) =>
        Number(b.status === 'decision') - Number(a.status === 'decision') ||
        Number(a.status === 'resolved') - Number(b.status === 'resolved'),
    );
}
export function getActiveStudioMoment(s: StudioData): StudioStoryView | null {
  const d = s.stories,
    t = clock(s);
  if (!d) return null;
  const moment = d.moments.find((m) => m.starts <= t && m.ends > t),
    arc = moment
      ? d.arcs.find((a) => a.id === moment.storyId)
      : d.arcs.find(
          (a) =>
            a.status === 'waiting' &&
            a.step === 1 &&
            a.nextAt > t &&
            ((a.kind === 'mentorship' && has(a, 'protect-time') && !has(a, 'lesson-complete')) ||
              (a.kind === 'client' && has(a, 'audit-running') && !has(a, 'audit-complete'))),
        );
  if (!arc) return null;
  const view = storyView(s, arc);
  if (moment) view.workerIds = [...moment.workerIds];
  return view;
}
export function getStudioWhispers(s: StudioData): { workerId: string; text: string }[] {
  const active = getActiveStudioMoment(s);
  if (active)
    return active.workerIds.map((workerId, i) => ({
      workerId,
      text: active.lines[i % active.lines.length]?.text ?? active.summary,
    }));
  return (s.stories?.arcs ?? [])
    .filter((a) => a.status === 'decision' && person(s, a.workerId))
    .slice(0, 2)
    .map((a) => ({
      workerId: a.workerId,
      text:
        a.kind === 'offer'
          ? '“Could we talk before I answer them?”'
          : a.kind === 'credit'
            ? '“Whose name goes beside the work?”'
            : a.kind === 'mentorship'
              ? '“Could we protect ninety minutes?”'
              : '“What does the evidence actually say?”',
    }));
}

/** Validate only. Restoring a save never pays, teaches, fires, or resolves a choice. */
export function restoreStudioStories(value: unknown, s: StudioData): StudioStories {
  const raw = object(value),
    d: StudioStories = {
      version: 1,
      arcs: [],
      moments: [],
      lastStartedDay: integer(raw.lastStartedDay, 0, 0, s.day),
      culture: {
        care: number(object(raw.culture).care, 0, -8, 8),
        craft: number(object(raw.culture).craft, 0, -8, 8),
        voice: number(object(raw.culture).voice, 0, -8, 8),
      },
    };
  if (raw.version !== 1) return d;
  const kinds = ['credit', 'offer', 'client', 'mentorship'],
    seen = new Set<string>(),
    subjects = new Set<string>();
  const allowed = [
    'name-author',
    'studio-first',
    'private-thanks',
    'correct-record',
    'keep-record',
    'counteroffer',
    'coauthor',
    'leave',
    'confirm-stay',
    'visible-author',
    'uncredited-specialist',
    'departed',
    'publish-claim',
    'honest-limits',
    'show-proof',
    'follow-through',
    'set-limits',
    'audit-running',
    'audit-complete',
    'protect-time',
    'keep-billing',
    'lesson-complete',
  ];
  for (const item of (Array.isArray(raw.arcs) ? raw.arcs : []).slice(0, 48)) {
    const x = object(item);
    if (
      !kinds.includes(x.kind) ||
      !IDS.includes(x.workerId) ||
      typeof x.id !== 'string' ||
      seen.has(x.id) ||
      !/^story-(credit|offer|client|mentorship)-\d{1,12}$/.test(x.id)
    )
      continue;
    seen.add(x.id);
    const path = (Array.isArray(x.path) ? x.path : [])
      .filter((p: unknown) => typeof p === 'string' && allowed.includes(p))
      .slice(0, 12);
    const a: StudioStory = {
      id: x.id,
      kind: x.kind,
      step: integer(x.step, 0, 0, 2),
      status: ['waiting', 'decision', 'resolved'].includes(x.status) ? x.status : 'resolved',
      workerId: x.workerId,
      partnerId: IDS.includes(x.partnerId) && x.partnerId !== x.workerId ? x.partnerId : null,
      projectId: s.projects.some((p) => p.id === x.projectId) ? x.projectId : null,
      client: s.life.clients.some((c) => c.name === x.client) ? x.client : null,
      rival: s.life.rivals.some((r) => r.name === x.rival) ? x.rival : null,
      startedDay: integer(x.startedDay, s.day, 1, s.day),
      nextAt: number(x.nextAt, clock(s), 0, clock(s) + 4 * DAY),
      dueAt: number(x.dueAt, clock(s), 0, clock(s) + 2 * DAY),
      path,
      memories: [],
      baseline: number(x.baseline, 0, 0, 1e7),
      skill: SKILLS.includes(x.skill) ? x.skill : 'design',
    };
    const subject = `${a.kind}:${a.kind === 'client' ? a.client : a.workerId}${a.kind === 'mentorship' ? `:${a.partnerId}` : ''}`;
    if (subjects.has(subject)) continue;
    subjects.add(subject);
    for (const item of (Array.isArray(x.memories) ? x.memories : []).slice(-9)) {
      const m = object(item);
      a.memories.push({
        day: integer(m.day, s.day, 1, s.day),
        title: text(m.title, 'Studio memory', 120),
        text: text(m.text, '', 700),
        tone: ['good', 'bad', 'info'].includes(m.tone) ? m.tone : 'info',
      });
    }
    if (a.kind === 'mentorship' && !a.partnerId) a.status = 'resolved';
    if (a.status === 'resolved') a.step = 2;
    // Missing people invalidate a future lesson or negotiation, without inventing a reward or penalty.
    if (a.status !== 'resolved' && !person(s, a.workerId) && a.kind !== 'client')
      a.status = 'resolved';
    if (
      a.status === 'decision' &&
      d.arcs.filter(
        (x) =>
          x.status === 'decision' ||
          (x.kind === 'client' &&
            x.step === 1 &&
            x.status === 'waiting' &&
            has(x, 'audit-running') &&
            !has(x, 'audit-complete')),
      ).length >= 2
    )
      a.status = 'waiting';
    d.arcs.push(a);
    const serial = Number(a.id.split('-').at(-1));
    s.serial = Math.max(s.serial, serial + 1);
  }
  const reserved = new Set(s.life.sessions.flatMap((x) => x.workerIds));
  for (const item of (Array.isArray(raw.moments) ? raw.moments : []).slice(0, 2)) {
    const x = object(item),
      a = d.arcs.find((a) => a.id === x.storyId);
    if (!a || a.status === 'resolved') continue;
    const ids = (Array.isArray(x.workerIds) ? x.workerIds : []).filter(
      (id: unknown): id is string =>
        typeof id === 'string' && [a.workerId, a.partnerId].includes(id) && !!person(s, id),
    );
    const starts = number(x.starts, -1, 0, clock(s)),
      ends = number(x.ends, -1, 0, s.day * DAY);
    if (
      !ids.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => reserved.has(id)) ||
      Math.abs(ends - starts - 15) > 1e-6 ||
      ends <= clock(s)
    )
      continue;
    for (const id of ids) reserved.add(id);
    d.moments.push({
      id: text(x.id, `moment-${s.serial++}`, 80),
      storyId: a.id,
      starts,
      ends,
      workerIds: ids,
      place: momentPlace(a),
    });
  }
  return d;
}
