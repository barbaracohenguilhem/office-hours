import { AMBITIONS, EVENING_CHAPTERS } from './after-hours-content.ts';
import {
  type AmbitionId,
  EVENING_PEOPLE,
  type EveningAppointment,
  type EveningPerson,
  type EveningVenue,
  sanitizeAfterHours,
} from './after-hours-state.ts';
import { type ActionResult, COWORKERS, type Simulation } from './simulation.ts';

export const VENUE_NAMES: Record<EveningVenue, string> = {
  cafe: 'Café Afterglow',
  park: 'Willow Square',
  bookshop: 'Second Chapter',
};
export const EVENING_ACTIVITIES = [
  {
    id: 'practice',
    venue: 'bookshop' as EveningVenue,
    title: 'Make something of your own',
    description: 'Use the bookshop’s open studio table. A page, a sketch, a small beginning.',
    minutes: 60,
    cost: 6,
    energy: -5,
    stress: -10,
    social: 0,
    fulfillment: 9,
    fatigue: -3,
  },
  {
    id: 'cafe',
    venue: 'cafe' as EveningVenue,
    title: 'Dinner with the city',
    description: 'A hot plate, a window seat and no laptop. The café stays open until 23:00.',
    minutes: 45,
    cost: 10,
    energy: 8,
    stress: -9,
    social: 5,
    fulfillment: 5,
    fatigue: -3,
  },
  {
    id: 'park',
    venue: 'park' as EveningVenue,
    title: 'Take the long way',
    description:
      'Walk around the fountain and let the unfinished things wait. Free, once each evening.',
    minutes: 40,
    cost: 0,
    energy: -3,
    stress: -14,
    social: 0,
    fulfillment: 6,
    fatigue: -7,
  },
] as const;
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const time = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const fail = (title: string, message: string): ActionResult => ({ ok: false, title, message });
export type EveningAction =
  | { type: 'invite'; npcId: EveningPerson }
  | { type: 'cancel' }
  | { type: 'travel'; area: 'home' | 'neighborhood' }
  | { type: 'wait' }
  | { type: 'choice'; choiceId: string; venue: EveningVenue }
  | { type: 'activity'; id: string; venue: EveningVenue }
  | { type: 'ambition'; id: AmbitionId }
  | { type: 'reserve'; amount: 25 | 50 | -25 }
  | { type: 'claim'; id: string };

/** Evening promises use the same people, money and clock as the working day. */
export class AfterHours {
  private sim: Simulation;
  private syncing = false;
  constructor(sim: Simulation) {
    this.sim = sim;
    sim.state.afterHours = sanitizeAfterHours(sim.state.afterHours, sim.state.day, sim.state.phase);
    this.sync();
  }
  private get s() {
    return this.sim.state;
  }
  private get d() {
    return this.s.afterHours!;
  }
  private note(id: string, title: string, body: string) {
    if (this.d.memories.some((x) => x.id === id)) return;
    this.d.memories.push({ id, day: this.s.day, title, body });
    this.d.memories = this.d.memories.slice(-40);
  }
  private person(id: EveningPerson) {
    return COWORKERS.find((n) => n.id === id)!;
  }
  private chapter(a: EveningAppointment) {
    return EVENING_CHAPTERS.find((c) => c.id === a.chapterId && c.npcId === a.npcId);
  }
  private relationship(id: EveningPerson, relation: number, trust: number, rivalry = 0) {
    this.s.relations[id] = clamp((this.s.relations[id] || 0) + relation);
    const c = this.s.officeLife?.colleagues[id];
    if (c) {
      c.trust = clamp(c.trust + trust);
      c.rivalry = clamp(c.rivalry + rivalry);
      c.mood = clamp(c.mood + relation);
      c.observedRelation = this.s.relations[id];
    }
  }
  private miss(a: EveningAppointment) {
    if (a.status !== 'planned') return;
    a.status = 'missed';
    this.d.missed++;
    this.d.fulfillment = clamp(this.d.fulfillment - 4);
    this.relationship(a.npcId, -4, -6);
    this.note(
      `${a.id}-missed`,
      'An empty chair',
      `${this.person(a.npcId).name} waited at ${VENUE_NAMES[a.venue]}. Trust −6, closeness −4. The story is still available another evening; a missed plan does not end a friendship.`,
    );
  }
  sync() {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const s = this.s,
        d = this.d;
      for (const a of d.appointments.filter((a) => a.status === 'planned'))
        if (
          a.day < s.day ||
          (a.day === s.day && (s.phase === 'ending' || (s.phase === 'home' && s.minute >= 1320)))
        )
          this.miss(a);
      if (d.day !== s.day) {
        d.day = s.day;
        d.area = 'home';
        d.activitiesToday = [];
        d.homeSeen = [];
      }
      if (s.phase !== 'home') d.area = 'home';
      if (s.phase === 'home')
        for (const a of s.dailyStats.homeActivities) {
          if (d.homeSeen.includes(a)) continue;
          d.homeSeen.push(a);
          d.fulfillment = clamp(d.fulfillment + 2);
          if (d.homeSeen.length === 2) d.restfulEvenings++;
        }
      for (const f of d.followups.filter((f) => f.due <= s.day)) {
        this.note(f.id, f.title, f.body);
        const l = s.officeLife;
        if (l && !l.chats.some((c) => c.id === f.id)) {
          l.chats.push({
            id: f.id,
            day: s.day,
            minute: s.minute,
            channel: '#team',
            speaker: 'Life beyond Meridian',
            body: f.body,
          });
          l.chats = l.chats.slice(-90);
        }
      }
      d.followups = d.followups.filter((f) => f.due > s.day);
      d.phase = s.phase;
    } finally {
      this.syncing = false;
    }
  }
  closeEvening() {
    this.sync();
    if (this.s.phase !== 'home') return;
    for (const a of this.d.appointments.filter(
      (a) => a.day === this.s.day && a.status === 'planned',
    ))
      this.miss(a);
    this.d.area = 'home';
  }
  private room(minutes: number, cost = 0, close = 1440) {
    return this.s.phase !== 'home'
      ? 'Your shift comes first. Head home after clocking out.'
      : this.s.minute + minutes > close
        ? `Not enough time: this takes ${minutes} minutes and finishes by ${time(close)}.`
        : this.s.money < cost
          ? `You need $${cost}. The park is free.`
          : '';
  }
  private inviteReason(id: EveningPerson) {
    const s = this.s,
      d = this.d;
    if (!['office', 'home'].includes(s.phase)) return 'Plan this when your day resumes.';
    if (d.chapters[id] >= 3)
      return 'The three chapters are complete. Your friendship continues at work.';
    if (d.appointments.some((a) => a.day === s.day && a.npcId === id))
      return 'You have already made a plan with them today.';
    if (d.appointments.some((a) => a.day === s.day && ['planned', 'kept'].includes(a.status)))
      return 'One real commitment per evening. Leave room to be present.';
    if (s.phase === 'home' && s.minute > 1245) return 'Too late to arrange tonight. Try tomorrow.';
    if ((s.day + EVENING_PEOPLE.indexOf(id)) % 5 === 0)
      return 'They have their own plans tonight. Try another day.';
    return '';
  }
  private choiceReason(a: EveningAppointment, minutes: number, cost: number, venue?: EveningVenue) {
    return (
      this.room(minutes, cost, 1320) ||
      (this.d.area !== 'neighborhood'
        ? 'Walk into the neighborhood first.'
        : venue && venue !== a.venue
          ? `Meet at ${VENUE_NAMES[a.venue]}.`
          : this.s.minute < 1110
            ? 'They arrive at 18:30. You can wait when you reach the venue.'
            : '')
    );
  }
  private milestones() {
    const d = this.d,
      distinct = EVENING_PEOPLE.filter((id) => d.chapters[id] > 0).length,
      finished = EVENING_PEOPLE.some((id) => d.chapters[id] === 3);
    const values: Record<
      AmbitionId,
      Array<{ progress: number; target: number; detail: string }>
    > = {
      craft: [
        { progress: d.practice, target: 2, detail: 'Complete 2 open-studio sessions.' },
        {
          progress: Math.min(d.practice, 4) + Math.min(d.visits.bookshop, 1),
          target: 5,
          detail: 'Complete 4 studio sessions and visit the bookshop.',
        },
        {
          progress: Math.min(d.practice, 6) + Math.min(d.kept, 2),
          target: 8,
          detail: 'Complete 6 studio sessions and keep 2 evening plans.',
        },
      ],
      connection: [
        {
          progress: Math.min(d.kept, 2) + Math.min(distinct, 2),
          target: 4,
          detail: 'Keep 2 evening plans with 2 different people.',
        },
        {
          progress: Math.min(d.kept, 4) + Math.min(distinct, 3),
          target: 7,
          detail: 'Keep 4 plans and get to know 3 people outside work.',
        },
        {
          progress: Math.min(d.kept, 6) + (finished ? 1 : 0),
          target: 7,
          detail: 'Keep 6 plans and complete one person’s 3-chapter story.',
        },
      ],
      independence: [
        {
          progress: Math.min(d.reserve, 75),
          target: 75,
          detail: 'Set aside $75 in your personal fund.',
        },
        {
          progress: Math.min(d.reserve, 175) + Math.min(d.restfulEvenings, 2) * 25,
          target: 225,
          detail: 'Set aside $175 and spend 2 evenings doing at least 2 home activities.',
        },
        {
          progress: Math.min(d.reserve, 300) + Math.min(d.kept, 3) * 25,
          target: 375,
          detail: 'Set aside $300 and keep 3 evening plans.',
        },
      ],
    };
    return values[d.ambition].map((v, i) => ({
      id: `${d.ambition}-${i}`,
      index: i,
      ...v,
      progress: Math.min(v.progress, v.target),
      claimed: d.claimed.includes(`${d.ambition}-${i}`),
      ready:
        v.progress >= v.target &&
        !d.claimed.includes(`${d.ambition}-${i}`) &&
        (i === 0 || d.claimed.includes(`${d.ambition}-${i - 1}`)),
    }));
  }
  getSnapshot() {
    this.sync();
    const s = this.s,
      d = this.d,
      a = d.appointments.find((a) => a.day === s.day && a.status === 'planned'),
      chapter = a ? this.chapter(a) : undefined;
    return {
      day: s.day,
      phase: s.phase,
      time: time(s.minute),
      minute: s.minute,
      area: d.area,
      money: s.money,
      fulfillment: d.fulfillment,
      ambition: d.ambition,
      ambitions: AMBITIONS,
      reserve: d.reserve,
      kept: d.kept,
      missed: d.missed,
      practice: d.practice,
      restfulEvenings: d.restfulEvenings,
      people: EVENING_PEOPLE.map((id) => {
        const c = EVENING_CHAPTERS.find(
            (c) => c.npcId === id && c.id === `${id}-${d.chapters[id]}`,
          ),
          reason = this.inviteReason(id);
        return {
          ...this.person(id),
          chapters: d.chapters[id],
          trust: Math.round(s.officeLife?.colleagues[id]?.trust ?? 0),
          relation: Math.round(s.relations[id] || 0),
          next: c,
          available: !reason,
          reason,
        };
      }),
      appointment:
        a && chapter
          ? {
              ...a,
              name: this.person(a.npcId).name,
              chapter,
              arrived: s.phase === 'home' && d.area === 'neighborhood',
              ready: s.minute >= 1110 && s.minute < 1320,
              choices: chapter.choices.map((c) => ({
                ...c,
                reason: this.choiceReason(a, c.minutes, c.cost),
              })),
            }
          : null,
      activities: EVENING_ACTIVITIES.map((a) => ({
        ...a,
        reason: d.activitiesToday.includes(a.id)
          ? 'Enjoyed this evening.'
          : this.room(
              a.minutes,
              a.cost,
              a.venue === 'bookshop' ? 1320 : a.venue === 'cafe' ? 1380 : 1440,
            ),
      })),
      milestones: this.milestones(),
      memories: d.memories.map((m) => ({ ...m })),
      mementos: [...d.mementos],
      history: d.appointments
        .filter((a) => a.status !== 'planned')
        .map((a) => ({
          ...a,
          name: this.person(a.npcId).name,
          title: this.chapter(a)?.title || 'An evening together',
        })),
    };
  }
  act(action: EveningAction): ActionResult {
    this.sync();
    const s = this.s,
      d = this.d;
    if (action.type === 'invite') {
      if (!EVENING_PEOPLE.includes(action.npcId))
        return fail('Choose a person', 'Pick someone you know.');
      const reason = this.inviteReason(action.npcId);
      if (reason) return fail('Another evening', reason);
      const chapter = EVENING_CHAPTERS.find(
        (c) => c.id === `${action.npcId}-${d.chapters[action.npcId]}`,
      )!;
      const a: EveningAppointment = {
        id: `evening-${s.day}-${action.npcId}`,
        day: s.day,
        npcId: action.npcId,
        chapterId: chapter.id,
        venue: chapter.venue,
        status: 'planned',
        choice: '',
      };
      d.appointments.push(a);
      d.appointments = d.appointments.slice(-30);
      this.note(
        `${a.id}-planned`,
        'Something to look forward to',
        `${this.person(a.npcId).name} · ${VENUE_NAMES[a.venue]} · 18:30–22:00. Plan enough time for the conversation; each choice shows its cost.`,
      );
      return {
        ok: true,
        title: 'A plan for tonight',
        message: `Meet ${this.person(a.npcId).name} at ${VENUE_NAMES[a.venue]} from 18:30. Cancel in advance if your plans change.`,
      };
    }
    if (action.type === 'cancel') {
      const a = d.appointments.find((a) => a.day === s.day && a.status === 'planned');
      if (!a) return fail('No open plan', 'You have not promised an evening yet.');
      a.status = 'cancelled';
      const late = s.phase === 'home';
      if (late) this.relationship(a.npcId, -1, -2);
      this.note(
        `${a.id}-cancelled`,
        'You let them know',
        `${this.person(a.npcId).name} will make another plan.${late ? ' Trust −2, closeness −1.' : ' No relationship penalty for advance notice.'}`,
      );
      return {
        ok: true,
        title: 'Plan cancelled',
        message: late
          ? 'You let them know. A late cancellation costs 2 trust and 1 closeness; another evening is possible.'
          : 'You gave advance notice. No relationship penalty.',
      };
    }
    if (action.type === 'ambition') {
      if (!['craft', 'connection', 'independence'].includes(action.id))
        return fail('Choose an ambition', 'Choose creativity, connection or independence.');
      d.ambition = action.id;
      return {
        ok: true,
        title: 'Something that is yours',
        message: 'Your past progress stays with you. The next milestone is shown in Your life.',
      };
    }
    if (action.type === 'reserve') {
      if (![25, 50, -25].includes(action.amount))
        return fail('Choose an amount', 'Set aside $25 or $50; withdraw $25.');
      if (action.amount > 0 && d.reserve + action.amount > 100000)
        return fail('Your fund is full', 'Your personal fund holds up to $100,000.');
      if ((action.amount > 0 && s.money < action.amount) || (action.amount < 0 && d.reserve < 25))
        return fail(
          'Not enough in that balance',
          'Your wallet and personal fund are kept separate.',
        );
      s.money -= action.amount;
      d.reserve += action.amount;
      return {
        ok: true,
        title: action.amount > 0 ? 'A little room to choose' : 'Your savings are available',
        message:
          action.amount > 0
            ? `$${action.amount} moved to your personal fund. You can withdraw it later.`
            : '$25 returned to your wallet. Earned milestones remain yours.',
      };
    }
    if (action.type === 'claim') {
      const m = this.milestones().find((m) => m.id === action.id);
      if (!m?.ready)
        return fail('Still taking shape', 'Meet the milestone and claim earlier steps first.');
      d.claimed.push(m.id);
      d.mementos.push(m.id);
      d.fulfillment = clamp(d.fulfillment + 12);
      this.note(
        `milestone-${m.id}`,
        'A life taking shape',
        `${m.detail} Completed on day ${s.day}. A new memento is displayed in your apartment.`,
      );
      return this.sim.applyOfficeImpact(
        { xp: 15, stress: -5 },
        'This part is yours',
        'A personal milestone, +12 fulfillment and a keepsake for your apartment.',
      );
    }
    if (action.type === 'travel') {
      if (!['home', 'neighborhood'].includes(action.area))
        return fail('Choose a place', 'Your apartment or the neighborhood.');
      if (s.phase !== 'home') return fail('After the shift', 'Clock out and head home first.');
      if (d.area === action.area) return fail('Already here', 'Choose a place to walk to.');
      const minutes = action.area === 'home' ? Math.min(10, 1440 - s.minute) : 10,
        reason = this.room(minutes);
      if (reason) return fail('Tomorrow is another evening', reason);
      d.area = action.area;
      this.sim.advanceEvening(minutes);
      return {
        ok: true,
        title: action.area === 'home' ? 'Your own front door' : 'The city keeps going',
        message:
          action.area === 'home'
            ? 'Back home. Cook, read, rearrange your space or sleep.'
            : 'The café, bookshop and pocket park are open. Choose a marker or walk there.',
      };
    }
    if (action.type === 'wait') {
      const a = d.appointments.find((a) => a.day === s.day && a.status === 'planned');
      if (!a || d.area !== 'neighborhood' || s.phase !== 'home' || s.minute >= 1110)
        return fail('No need to wait', 'Head to the agreed venue when your plan is ready.');
      this.sim.advanceEvening(1110 - s.minute);
      return {
        ok: true,
        title: 'They have arrived',
        message: `It is 18:30. ${this.person(a.npcId).name} is waiting at ${VENUE_NAMES[a.venue]}.`,
      };
    }
    if (action.type === 'activity') {
      const a = EVENING_ACTIVITIES.find((a) => a.id === action.id);
      if (!a) return fail('Choose an activity', 'Explore one of the neighborhood places.');
      const reason = d.activitiesToday.includes(a.id)
        ? 'Already enjoyed this evening.'
        : this.room(
            a.minutes,
            a.cost,
            a.venue === 'bookshop' ? 1320 : a.venue === 'cafe' ? 1380 : 1440,
          );
      if (reason) return fail('Another time', reason);
      if (d.area !== 'neighborhood' || action.venue !== a.venue)
        return fail('Be there for it', `Walk to ${VENUE_NAMES[a.venue]} first.`);
      d.activitiesToday.push(a.id);
      d.visits[a.venue]++;
      if (a.id === 'practice') d.practice++;
      d.fulfillment = clamp(d.fulfillment + a.fulfillment);
      if (s.pressure) s.pressure.fatigue = clamp(s.pressure.fatigue + a.fatigue);
      s.dailyStats.homeSpent += a.cost;
      const r = this.sim.applyOfficeImpact(
        {
          money: -a.cost,
          energy: a.energy,
          stress: a.stress,
          social: a.social,
          ...(a.id === 'cafe' ? { hunger: 45 } : {}),
        },
        a.title,
        `${a.minutes} minutes spent on your life. Fulfillment +${a.fulfillment}; accumulated fatigue ${a.fatigue}.`,
      );
      this.note(`activity-${s.day}-${a.id}`, a.title, a.description);
      this.sim.advanceEvening(a.minutes);
      return r;
    }
    const a = d.appointments.find((a) => a.day === s.day && a.status === 'planned'),
      chapter = a ? this.chapter(a) : undefined,
      c = chapter?.choices.find((c) => c.id === action.choiceId);
    if (!a || !chapter || !c)
      return fail('That moment has passed', 'Choose an available response to tonight’s plan.');
    const reason = this.choiceReason(a, c.minutes, c.cost, action.venue);
    if (reason) return fail('Make room for the conversation', reason);
    a.status = 'kept';
    a.choice = c.id;
    d.chapters[a.npcId] = Math.min(3, d.chapters[a.npcId] + 1);
    d.lastMet[a.npcId] = s.day;
    d.kept++;
    d.visits[a.venue]++;
    d.fulfillment = clamp(d.fulfillment + c.fulfillment);
    this.relationship(a.npcId, c.relation, c.trust, c.rivalry);
    s.dailyStats.homeSpent += c.cost;
    this.note(`${a.id}-kept`, chapter.title, c.outcome);
    const colleague = s.officeLife?.colleagues[a.npcId];
    if (colleague) {
      colleague.memories.push({ id: a.id, day: s.day, title: chapter.title, body: c.memory });
      colleague.memories = colleague.memories.slice(-8);
    }
    d.followups.push({
      id: `followup-${a.id}`,
      due: s.day + 1,
      title: `${this.person(a.npcId).name}, the next morning`,
      body: chapter.followup,
    });
    if (d.chapters[a.npcId] === 3 && !d.mementos.includes(`friend-${a.npcId}`)) {
      d.mementos.push(`friend-${a.npcId}`);
      this.note(
        `friend-${a.npcId}`,
        'A person beyond the job',
        `${this.person(a.npcId).name} left you a keepsake. All three chapters are now part of your shared history.`,
      );
    }
    const r = this.sim.applyOfficeImpact(
      { money: -c.cost, social: 15, stress: -8, energy: -3 },
      'An evening that stays with you',
      c.outcome,
    );
    this.sim.advanceEvening(c.minutes);
    return r;
  }
}
