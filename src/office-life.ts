import { floorReservedNpc } from './floor-state.ts';
import { CASE_DEFINITIONS, type CaseChoiceDef, type CaseImpact } from './office-cases.ts';
import type {
  CoworkerView,
  OfficeAction,
  OfficeBridge,
  OfficeCalendarEvent,
  OfficeChoice,
  OfficeSnapshot,
} from './office-contract';
import { type LifeCase, type OfficeLifeData, sanitizeOfficeLife } from './office-life-state.ts';
import { type ActionResult, COWORKERS, type Simulation } from './simulation.ts';
import { captureOffice, latestReaction, reactionWhy, rememberOffice } from './world-reactions.ts';

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const time = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(Math.floor(minute % 60)).padStart(2, '0')}`;
const fail = (title: string, message: string): ActionResult => ({ ok: false, title, message });
const PROFILES: Record<string, { personality: string; ambition: string; fit: string[] }> = {
  maya: {
    personality: 'Thoughtful perfectionist; protective of quiet time and shared credit.',
    ambition: 'Build a design team that can do beautiful work and go home on time.',
    fit: ['meeting', 'report'],
  },
  theo: {
    personality: 'Exacting, dryly funny and slow to trust unsupported claims.',
    ambition: 'Own the analytics practice and stop being called at the last minute.',
    fit: ['report', 'archive'],
  },
  jules: {
    personality: 'Practical, observant and the first person to notice invisible work.',
    ambition: 'Make operations a respected department with an actual budget.',
    fit: ['printer', 'archive'],
  },
  leon: {
    personality: 'Warm and persuasive, with a competitive streak he is learning to manage.',
    ambition: 'Win the next major account without losing the team behind it.',
    fit: ['inbox', 'meeting'],
  },
};

/** Persisted office stories. The snapshot is read-only; sync handles world-time consequences. */
export class OfficeLife implements OfficeBridge {
  private sim: Simulation;
  private syncing = false;
  constructor(sim: Simulation) {
    this.sim = sim;
    sim.state.officeLife = sanitizeOfficeLife(
      sim.state.officeLife,
      sim.state.day,
      sim.state.relations,
      sim.state.phase,
    );
    sim.setOfficeSync(() => this.sync());
    this.sync();
  }
  private get data(): OfficeLifeData {
    if (!this.sim.state.officeLife)
      this.sim.state.officeLife = sanitizeOfficeLife(
        undefined,
        this.sim.state.day,
        this.sim.state.relations,
        this.sim.state.phase,
      );
    return this.sim.state.officeLife;
  }
  private note(id: string, title: string, body: string, npcId?: string): void {
    const d = this.data;
    if (!d.journal.some((n) => n.id === id))
      d.journal.push({ id, day: this.sim.state.day, title, body });
    d.journal = d.journal.slice(-40);
    if (npcId && d.colleagues[npcId] && !d.colleagues[npcId].memories.some((n) => n.id === id)) {
      d.colleagues[npcId].memories.push({ id, day: this.sim.state.day, title, body });
      d.colleagues[npcId].memories = d.colleagues[npcId].memories.slice(-8);
    }
  }
  private post(
    id: string,
    speaker: string,
    body: string,
    channel = '#team',
    minute = this.sim.state.minute,
  ): void {
    const d = this.data;
    if (d.chats.some((c) => c.id === id)) return;
    d.chats.push({ id, day: this.sim.state.day, minute, speaker, body, channel });
    d.chats = d.chats.slice(-90);
  }
  private senderId(sender: string): string | undefined {
    return COWORKERS.find((n) => sender.split(' · ')[0].trim().toLowerCase() === n.id)?.id;
  }
  private change(impact: CaseImpact, title: string, message: string): ActionResult {
    const d = this.data,
      s = this.sim.state,
      before = captureOffice(s);
    d.morale = clamp(d.morale + (impact.morale ?? 0));
    d.confidence = clamp(d.confidence + (impact.confidence ?? 0));
    d.budget = clamp(d.budget + (impact.budget ?? 0), 0, 2000);
    if (impact.support)
      s.dailyStats.support = clamp(s.dailyStats.support + impact.support, 0, 0.15);
    d.eveningMinutes = clamp(d.eveningMinutes + (impact.eveningMinutes ?? 0), 0, 180);
    for (const r of [...(impact.relation ? [impact.relation] : []), ...(impact.relations ?? [])]) {
      const col = d.colleagues[r.npc];
      if (!col) continue;
      s.relations[r.npc] = clamp((s.relations[r.npc] ?? 20) + r.amount);
      col.trust = clamp(col.trust + (r.trust ?? r.amount * 0.5));
      col.rivalry = clamp(col.rivalry + (r.rivalry ?? 0));
      col.mood = clamp(col.mood + r.amount * 0.6);
      col.observedRelation = s.relations[r.npc];
    }
    const result = this.sim.applyOfficeImpact(impact, title, message);
    rememberOffice(s, before, title, message);
    return result;
  }
  private spend(minutes: number): ActionResult | null {
    return minutes > 0 ? this.sim.tick(minutes) : null;
  }
  private roomFor(minutes: number): ActionResult | null {
    const s = this.sim.state;
    if (s.phase !== 'office')
      return fail(
        'Off the clock',
        'Your colleagues will be here next shift. You can still read your computer and decorate at home.',
      );
    if (s.minute + minutes > 1020)
      return fail(
        'Not enough time today',
        `This takes ${minutes} minutes. There is not enough shift left; pick it up tomorrow.`,
      );
    return null;
  }
  private finish(result: ActionResult, minutes = 0): ActionResult {
    const advanced = this.spend(minutes);
    this.sync();
    if (advanced?.summary) {
      result.summary = advanced.summary;
      result.message += ` Your shift is now complete. ${advanced.message}`;
    }
    return result;
  }

  sync(): void {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const s = this.sim.state,
        d = this.data;
      if (d.day !== s.day) {
        // Closed-shift cases and their callbacks survive a save and every route to the next day.
        for (const c of d.cases.filter((c) => c.day < s.day && c.status === 'open')) this.miss(c);
        d.day = s.day;
        d.department = 'studio';
        d.focusScheduled = false;
        d.focusRemaining = 0;
        d.negotiated = false;
        d.chatsToday = [];
        d.dialogueSeen = [];
        d.routineEvents = [];
        d.delegated = [];
        d.eveningMinutes = 0;
        d.carryingPacket = false;
        d.packetDelivered = false;
        d.storyIncome = 0;
        for (const [id, c] of Object.entries(d.colleagues)) {
          c.workload = clamp(
            28 +
              ((s.day * 13 + id.length * 7) % 23) +
              (d.policy === 'growth' ? 15 : d.policy === 'balanced' ? -5 : 0),
          );
          c.mood = clamp(45 + d.morale * 0.4 - c.rivalry * 0.12);
        }
        const policyBefore = captureOffice(s);
        d.morale = clamp(d.morale + (d.policy === 'balanced' ? 3 : d.policy === 'growth' ? -4 : 1));
        rememberOffice(
          s,
          policyBefore,
          `${d.policy} policy · morning workload`,
          'The active team policy changed morale at the start of this shift.',
        );
        d.budget = clamp(
          d.budget +
            (d.policy === 'growth' ? 30 : 15) +
            (s.politics?.director === 'player' ? 40 : s.xp >= 980 ? 25 : 0),
          0,
          2000,
        );
      }
      if (d.phase !== s.phase) {
        if (s.phase !== 'office') d.department = 'studio';
        if (s.phase === 'home' && d.eveningMinutes > 0) {
          const minutes = d.eveningMinutes;
          d.eveningMinutes = 0;
          s.minute = Math.min(1440, s.minute + minutes);
          this.note(
            `d${s.day}-evening-work`,
            'A promise followed you home',
            `${minutes} minutes of your evening went to the handover you agreed to finish. There is less time left for dinner, exercise and rest.`,
          );
        }
        d.phase = s.phase;
      }
      for (const c of d.cases) {
        if (c.day < s.day && !c.callbackDone && c.status !== 'open') {
          c.callbackDone = true;
          const def = CASE_DEFINITIONS[c.definition],
            chosen = def.choices.find((x) => x.id === c.choice);
          const body = c.status === 'resolved' && chosen ? chosen.callback : def.missedCallback;
          if (chosen && c.status === 'resolved')
            this.change(chosen.callbackImpact, 'Yesterday followed you in', body);
          this.note(`${c.id}-callback`, `Aftermath: ${def.title}`, body, this.senderId(def.from));
          for (const relation of [
            ...(chosen?.callbackImpact.relation ? [chosen.callbackImpact.relation] : []),
            ...(chosen?.callbackImpact.relations ?? []),
          ])
            this.note(`${c.id}-callback`, `Aftermath: ${def.title}`, body, relation.npc);
          this.post(`${c.id}-callback`, def.from, body, '#decisions');
        }
      }
      if (s.phase === 'office' && s.minute < 960 && !d.cases.some((c) => c.day === s.day)) {
        const regular = CASE_DEFINITIONS.map((def, index) => ({ def, index })).filter(
          ({ def }) => def.id !== 'dinner-or-deadline',
        );
        const { index, def } = regular[(s.day - 1) % regular.length];
        const deadline = Math.max(def.deadline, Math.min(1015, s.minute + 90));
        d.cases.push({
          id: `d${s.day}-${def.id}`,
          day: s.day,
          definition: index,
          deadline,
          status: 'open',
          choice: '',
          callbackDone: false,
          read: false,
        });
        const eveningIndex = CASE_DEFINITIONS.findIndex((c) => c.id === 'dinner-or-deadline');
        if (s.day % 5 === 2 && eveningIndex >= 0) {
          const evening = CASE_DEFINITIONS[eveningIndex];
          d.cases.push({
            id: `d${s.day}-${evening.id}`,
            day: s.day,
            definition: eveningIndex,
            deadline: evening.deadline,
            status: 'open',
            choice: '',
            callbackDone: false,
            read: false,
          });
          this.post(`d${s.day}-evening-briefing`, evening.from, evening.summary, '#team');
        }
        d.cases = d.cases.slice(-30);
        this.post(
          `d${s.day}-briefing`,
          'Morgan',
          `${def.title}. ${def.summary} Please decide by ${time(deadline)}.`,
          '#studio',
        );
        this.note(
          `d${s.day}-arrival`,
          s.day === 1
            ? 'A workplace with a memory'
            : `Day ${s.day}: people carry yesterday forward`,
          s.day === 1
            ? 'Read your inbox, choose how to handle the day’s situation, and watch the response in company chat. Choices affect colleagues, budgets and tomorrow.'
            : `The ${d.policy} team policy is active. Morale ${Math.round(d.morale)}; client confidence ${Math.round(d.confidence)}. Colleagues have fresh schedules and remember previous decisions.`,
        );
      }
      // Bring pre-existing conversations into the same social model.
      for (const [id, c] of Object.entries(d.colleagues)) {
        const change = (s.relations[id] ?? 20) - c.observedRelation;
        if (change) {
          c.trust = clamp(c.trust + change * 0.5);
          c.mood = clamp(c.mood + change * 0.45);
          c.observedRelation = s.relations[id] ?? 20;
        }
        if (s.dailyStats.chatted.includes(id) && !d.dialogueSeen.includes(id)) {
          d.dialogueSeen.push(id);
          const flag = s.storyFlags.filter((f) => f.startsWith(id + '-')).at(-1);
          const body = flag
            ? `Your conversation stayed with ${id[0].toUpperCase() + id.slice(1)}. ${this.flagMemory(flag)}`
            : `${id[0].toUpperCase() + id.slice(1)} remembers that you took time to talk today.`;
          this.note(`d${s.day}-${id}-conversation`, 'A conversation that matters', body, id);
        }
      }
      if (s.phase === 'office') {
        this.advanceRoutines();
        for (const work of d.delegated.filter(
          (w) => w.day === s.day && w.status === 'working' && w.due <= s.minute,
        )) {
          const result = this.sim.finishDelegatedTask(work.taskId, work.quality);
          if (result.ok) {
            const npc = COWORKERS.find((n) => n.id === work.npcId)!;
            d.colleagues[work.npcId].workload = clamp(d.colleagues[work.npcId].workload - 12);
            this.post(
              `${work.taskId}-delivered`,
              npc.name,
              `Delivered “${work.title}” at ${Math.round(work.quality * 100)}% quality. The task bonus is in the ledger; you earned ${result.xp} leadership XP.`,
              '#studio',
            );
            this.note(
              `${work.taskId}-delivered`,
              'A handover, completed',
              `${npc.name} finished ${work.title}. Quality ${Math.round(work.quality * 100)}%; $${result.money} task bonus paid once.`,
              work.npcId,
            );
          } else if (s.tasks.find((t) => t.id === work.taskId)?.done) work.status = 'complete';
        }
      }
      d.delegated = d.delegated.filter((w) => s.tasks.some((t) => t.id === w.taskId));
      for (const c of d.cases.filter((c) => c.day === s.day && c.status === 'open'))
        if (s.phase !== 'office' || s.minute >= c.deadline) this.miss(c);
    } finally {
      this.syncing = false;
    }
  }
  private advanceRoutines(): void {
    const s = this.sim.state,
      d = this.data;
    const event = (id: string, at: number, run: () => void) => {
      if (s.minute < at || d.routineEvents.includes(id)) return;
      d.routineEvents.push(id);
      run();
    };
    const remember = (id: string, title: string, body: string, people: string[]) => {
      for (const npc of people) this.note(`d${s.day}-routine-${id}`, title, body, npc);
    };
    event('planning', 655, () => {
      const smooth = d.morale >= 50 && d.bonds['maya-leon'] >= 40;
      d.bonds['maya-leon'] = clamp(d.bonds['maya-leon'] + (smooth ? 3 : -3));
      for (const id of ['maya', 'leon']) {
        const c = d.colleagues[id];
        c.workload = clamp(c.workload + (smooth ? -5 : 5));
        c.mood = clamp(c.mood + (smooth ? 3 : -4));
      }
      const body = smooth
        ? 'Maya and I agreed on what the client actually needs. We cut an optional review and left each other room to finish.'
        : 'Maya and I are still arguing over scope. We booked another review, which means more work before either of us can finish.';
      this.post(`d${s.day}-routine-planning`, 'Leon', body, '#studio', 655);
      remember('planning', 'Colleagues make their own plans', body, ['maya', 'leon']);
    });
    event('lunch', 760, () => {
      const reconnect = d.morale >= 48;
      d.bonds['maya-theo'] = clamp(d.bonds['maya-theo'] + (reconnect ? 4 : -3));
      for (const id of ['maya', 'theo'])
        d.colleagues[id].mood = clamp(d.colleagues[id].mood + (reconnect ? 5 : -3));
      if (reconnect)
        for (const id of ['maya', 'theo'])
          d.colleagues[id].workload = clamp(d.colleagues[id].workload - 3);
      const body = reconnect
        ? 'Theo and I talked over lunch. He offered to check my source numbers before the next review. It is easier to ask before everything is urgent.'
        : 'Theo ate alone and I needed a quiet lunch too. We are keeping our reviews in writing until the pressure comes down.';
      this.post(`d${s.day}-routine-lunch`, 'Maya', body, '#team', 760);
      remember(
        'lunch',
        reconnect ? 'A friendship grows over lunch' : 'Colleagues need breathing room',
        body,
        ['maya', 'theo'],
      );
    });
    event('review', 870, () => {
      const collaborate = d.bonds['maya-theo'] >= 48 && d.morale >= 45;
      d.morale = clamp(d.morale + (collaborate ? 2 : -2));
      d.bonds['maya-theo'] = clamp(d.bonds['maya-theo'] + (collaborate ? 3 : -2));
      d.colleagues.maya.workload = clamp(d.colleagues.maya.workload + (collaborate ? -6 : 5));
      d.colleagues.theo.mood = clamp(d.colleagues.theo.mood + (collaborate ? 4 : -4));
      const body = collaborate
        ? 'Maya asked for a second pair of eyes. We found the error together, and her review can go out without another meeting.'
        : 'My comments landed badly with Maya. We are taking a break before revisiting the draft. I need to make the next review more useful.';
      this.post(`d${s.day}-routine-review`, 'Theo', body, '#studio', 870);
      remember('review', collaborate ? 'Trust changes the work' : 'A review leaves a mark', body, [
        'maya',
        'theo',
      ]);
    });
    event('handover', 975, () => {
      const overloaded = Object.entries(d.colleagues).sort(
        (a, b) => b[1].workload - a[1].workload,
      )[0];
      const help = d.morale >= 55;
      if (help) {
        overloaded[1].workload = clamp(overloaded[1].workload - 8);
        overloaded[1].mood = clamp(overloaded[1].mood + 4);
        d.morale = clamp(d.morale + 1);
      } else {
        for (const c of Object.values(d.colleagues)) c.mood = clamp(c.mood - 3);
        d.confidence = clamp(d.confidence - 1);
      }
      const name = COWORKERS.find((c) => c.id === overloaded[0])!.name;
      const body = help
        ? `${name === 'Jules' ? 'Leon helped me' : `I helped ${name}`} close the last handover. Nobody should have to hide unfinished work just to leave on time.`
        : 'Everyone is guarding their own queue today. I have written down the gaps so tomorrow’s shift knows what still needs an owner.';
      this.post(`d${s.day}-routine-handover`, 'Jules', body, '#operations', 975);
      remember(
        'handover',
        help ? 'The team closes the loop' : 'Tomorrow inherits the loose ends',
        body,
        ['jules', overloaded[0]],
      );
    });
  }
  private flagMemory(flag: string): string {
    const memories: Record<string, string> = {
      'maya-helped': 'You helped protect the work from an impossible brief.',
      'maya-boundaries': 'You supported boundaries instead of praising overwork.',
      'theo-honest': 'You chose numbers that could withstand scrutiny.',
      'theo-shortcuts': 'You took the time to learn a better workflow.',
      'jules-backed': 'You made the office’s invisible work visible.',
      'jules-care': 'You noticed the person keeping things running.',
      'leon-shared': 'You shared credit when you could have kept it.',
      'leon-honest': 'You pushed for an honest promise to the client.',
    };
    return memories[flag] ?? 'You helped decide what kind of team this will be.';
  }
  private miss(c: LifeCase): void {
    if (c.status !== 'open') return;
    c.status = 'missed';
    c.choice = '';
    const def = CASE_DEFINITIONS[c.definition];
    this.change(
      { minutes: 0, reputation: -3, confidence: -7, morale: -3 },
      'The deadline passed',
      def.missed,
    );
    this.note(
      `${c.id}-resolved`,
      `${def.title}: deadline missed`,
      def.missed,
      this.senderId(def.from),
    );
    this.post(`${c.id}-resolved`, def.from, def.missed, '#decisions');
  }
  private choice(c: LifeCase, option: CaseChoiceDef): OfficeChoice {
    const d = this.data,
      s = this.sim.state;
    let reason = '';
    if (c.status !== 'open') reason = 'This decision has already been recorded.';
    else if (s.phase !== 'office' || c.day !== s.day)
      reason = 'This is a record from a closed shift.';
    else if (option.requiresDepartment && d.department !== option.requiresDepartment)
      reason = `Visit ${option.requiresDepartment} to investigate this option.`;
    else if (
      option.requiresTrust &&
      (d.colleagues[option.requiresTrust.npc]?.trust ?? 0) < option.requiresTrust.minimum
    )
      reason = `Requires ${option.requiresTrust.minimum} trust with ${option.requiresTrust.npc}.`;
    else if (option.requiresCarry && !d.packetDelivered)
      reason = 'Pick up the packet in the studio, then carry it to operations and deliver it.';
    else if (s.money + (option.impact.money ?? 0) < 0)
      reason = `You need $${-(option.impact.money ?? 0)} available.`;
    else if (d.budget + (option.impact.budget ?? 0) < 0)
      reason = 'The team budget cannot cover this option.';
    else if (s.minute + option.impact.minutes > c.deadline)
      reason = 'There is not enough time before this case deadline.';
    return {
      id: option.id,
      label: option.label,
      detail: `${option.detail} ${option.impact.minutes} min${option.impact.money ? ` · ${option.impact.money < 0 ? '−' : '+'}$${Math.abs(option.impact.money)}` : ''}${option.impact.budget ? ` · team budget ${option.impact.budget > 0 ? '+' : ''}$${option.impact.budget}` : ''}.`,
      ...(reason ? { disabled: true, reason } : {}),
    };
  }
  private routine(id: string): { station: string; activity: string } {
    const s = this.sim.state,
      m = s.minute,
      d = this.data;
    if (s.phase !== 'office')
      return { station: 'exit', activity: 'Off duty · tomorrow’s work can wait' };
    if (floorReservedNpc(s.floor, id))
      return {
        station: s.floor!.active!.assistant!.station,
        activity: 'Helping on the floor · capacity reserved',
      };
    if (s.pressure?.jobs.some((w) => w.npcId === id && w.status === 'working'))
      return { station: id, activity: 'Delivering a client project · capacity reserved' };
    if (d.delegated.some((w) => w.npcId === id && w.status === 'working'))
      return { station: id, activity: 'Working on your delegated assignment' };
    if (m >= 720 && m < 760)
      return {
        station: id === 'theo' && d.bonds['maya-theo'] < 48 ? 'water' : 'lounge',
        activity:
          id === 'theo' && d.bonds['maya-theo'] < 48
            ? 'A quiet lunch and a podcast'
            : 'Lunch with colleagues',
      };
    if (m >= 600 && m < 655 && ['maya', 'leon'].includes(id))
      return { station: 'meeting', activity: 'Client planning session' };
    if (m >= 660 && m < 705 && id === 'theo')
      return { station: 'archive', activity: 'Checking source data against yesterday’s files' };
    if (m >= 660 && m < 720 && id === 'jules')
      return { station: 'printer', activity: 'Checking deliveries and helping operations' };
    if (m >= 840 && m < 870 && d.colleagues[id].mood < 35)
      return { station: 'lounge', activity: 'Taking a needed break after a difficult morning' };
    if (m >= 840 && m < 870)
      return {
        station: id === 'maya' ? 'water' : id === 'jules' ? 'lounge' : id,
        activity:
          id === 'maya'
            ? 'A short reset away from the screen'
            : id === 'jules'
              ? 'Checking in with the team'
              : 'Protecting an afternoon focus block',
      };
    if (m >= 975) return { station: 'exit', activity: 'Writing a handover and preparing to leave' };
    return {
      station: id,
      activity:
        {
          maya: 'Design review · turning feedback into a clear brief',
          theo: 'Deep work · validating a forecast',
          jules: 'Operations planning · making tomorrow less chaotic',
          leon: 'Client follow-ups · keeping promises realistic',
        }[id] ?? 'Working',
    };
  }
  private colleagues(): CoworkerView[] {
    return COWORKERS.map((n) => {
      const c = this.data.colleagues[n.id],
        profile = PROFILES[n.id];
      return {
        ...n,
        role: this.sim.state.politics?.director === n.id ? 'Studio director' : n.role,
        ...profile,
        ...this.routine(n.id),
        relationship: Math.round(this.sim.state.relations[n.id]),
        trust: Math.round(c.trust),
        rivalry: Math.round(c.rivalry),
        workload: Math.round(c.workload),
        reaction: latestReaction(this.sim.state, n.id),
        mood:
          c.workload > 82
            ? 'Overloaded'
            : c.mood < 35
              ? 'Frustrated'
              : c.rivalry > 50
                ? 'Competitive'
                : c.mood > 78
                  ? 'Encouraged'
                  : c.mood > 55
                    ? 'Steady'
                    : 'Preoccupied',
        available:
          this.sim.state.phase === 'office' &&
          !floorReservedNpc(this.sim.state.floor, n.id) &&
          !this.sim.state.pressure?.jobs.some((w) => w.npcId === n.id && w.status === 'working') &&
          c.workload <= 82 &&
          !this.data.delegated.some((w) => w.npcId === n.id && w.status === 'working'),
        memories: c.memories.map((m) => `Day ${m.day}: ${m.body}`),
      };
    });
  }
  getSnapshot(): OfficeSnapshot {
    const s = this.sim.state,
      d = this.data,
      active = d.cases.filter((c) => c.day === s.day),
      career = this.sim.getCareer().title;
    const cases = active.map((c) => {
      const def = CASE_DEFINITIONS[c.definition],
        selected = def.choices.find((x) => x.id === c.choice);
      return {
        id: c.id,
        title: def.title,
        summary: def.summary,
        department: def.department,
        deadline: time(c.deadline),
        status: c.status,
        choices: def.choices.map((x) => this.choice(c, x)),
        ...(c.status === 'open'
          ? {}
          : {
              consequence:
                c.status === 'missed'
                  ? def.missed
                  : (selected?.reply ?? 'Your decision was recorded.'),
            }),
      };
    });
    const messages = [
      {
        id: 'welcome',
        sender: 'Morgan · Department manager',
        subject: 'Your desk has a working computer',
        body: `${s.name}, welcome back. The inbox and company chat refer to the same office decisions: replying once updates both. Your calendar reserves focus time; the task ledger shows the work that actually gets paid. Team leadership opens at 610 XP. Today’s policy is ${d.policy}.`,
        time: '09:00',
        read: d.welcomeRead,
        tag: 'Orientation',
        choices: [],
        resolved: true,
      },
      ...d.cases
        .slice(-6)
        .reverse()
        .map((c) => {
          const def = CASE_DEFINITIONS[c.definition],
            selected = def.choices.find((x) => x.id === c.choice);
          return {
            id: c.id,
            sender: def.from,
            subject: def.title,
            body: def.summary,
            time: `Day ${c.day} · 09:00`,
            read: c.read,
            tag:
              c.status === 'open'
                ? `Reply by ${time(c.deadline)}`
                : c.status === 'missed'
                  ? 'Deadline missed'
                  : 'Decision recorded',
            choices: c.day === s.day ? def.choices.map((x) => this.choice(c, x)) : [],
            resolved: c.status !== 'open',
            ...(c.status === 'open'
              ? {}
              : {
                  reply:
                    c.status === 'missed' ? def.missed : (selected?.reply ?? 'Decision recorded.'),
                }),
          };
        }),
    ];
    for (const r of s.reactions?.entries.filter((e) => e.target.startsWith('client:')).slice(-6) ??
      [])
      messages.unshift({
        id: r.id,
        sender: r.speaker,
        subject: `Following up: ${r.cause}`,
        body: r.line + '\n' + reactionWhy(r),
        time: `Day ${r.day}`,
        read: r.read,
        tag: 'Client follow-up',
        choices: [],
        resolved: true,
      });
    const calendar: OfficeCalendarEvent[] = [
      {
        id: 'morning',
        title: 'Maya + Leon · client planning',
        start: '10:00',
        end: '10:55',
        kind: 'Team routine',
        detail: 'Find Maya and Leon in the meeting area during this block.',
      },
      {
        id: 'lunch',
        title: 'Lunch away from the desk',
        start: '12:00',
        end: '12:40',
        kind: 'Personal',
        detail:
          'Coworkers move to the lounge and water cooler. Eat and give your energy a chance to recover.',
      },
      ...active.map((c) => ({
        id: c.id,
        title: CASE_DEFINITIONS[c.definition].title,
        start: time(c.deadline - 30),
        end: time(c.deadline),
        kind: c.status === 'open' ? 'Decision deadline' : c.status,
        detail:
          c.status === 'open'
            ? 'Choose a response in Inbox or Decisions before this deadline.'
            : 'The outcome is in your inbox and journal.',
      })),
      {
        id: 'shift',
        title: 'Office closes',
        start: '17:00',
        end: '17:00',
        kind: 'Shift',
        detail:
          'Delegated work due by this time is credited before payroll. Open cases close when your shift ends.',
      },
    ];
    if (d.eveningMinutes > 0)
      calendar.push({
        id: 'evening-handover',
        title: 'The handover you promised',
        start: '18:00',
        end: time(1080 + d.eveningMinutes),
        kind: 'Evening commitment',
        detail: `${d.eveningMinutes} minutes are reserved for work when you get home. This leaves less time for your personal evening.`,
      });
    if (d.focusScheduled)
      calendar.push({
        id: 'focus',
        title: 'Protected focus · next two assignments',
        start: 'Now',
        end: `${d.focusRemaining} uses left`,
        kind: 'Focus',
        detail:
          'Your next two self-completed tasks receive an 8% quality multiplier bonus. Company chat knows you are unavailable.',
      });
    for (const w of d.delegated)
      calendar.push({
        id: `delegate-${w.taskId}`,
        title: `${COWORKERS.find((n) => n.id === w.npcId)?.name}: ${w.title}`,
        start: 'In progress',
        end: time(w.due),
        kind: w.status === 'complete' ? 'Delivered' : 'Delegated',
        detail: `Expected ${Math.round(w.quality * 100)}% quality. Time passes while you do other work.`,
      });
    return {
      day: s.day,
      time: time(s.minute),
      phase: s.phase,
      playerName: s.name,
      career,
      coworkers: this.colleagues(),
      messages,
      chats: d.chats.map((c) => ({ ...c, stamp: `D${c.day} · ${time(c.minute)}` })),
      cases,
      calendar,
      management: {
        unlocked: s.xp >= 610 || s.politics?.director === 'player',
        level: career,
        policy: d.policy,
        morale: Math.round(d.morale),
        clientConfidence: Math.round(d.confidence),
        budget: Math.round(d.budget),
        culture:
          d.morale >= 75
            ? 'People have each other’s backs'
            : d.morale < 40
              ? 'Trust needs rebuilding'
              : d.policy === 'growth'
                ? 'Ambitious, with a full calendar'
                : d.policy === 'craft'
                  ? 'Careful work, realistic reviews'
                  : 'Steady work and protected evenings',
        delegated: d.delegated.map((w) => ({
          taskId: w.taskId,
          title: w.title,
          npcId: w.npcId,
          npcName: COWORKERS.find((n) => n.id === w.npcId)!.name,
          due: time(w.due),
          status: w.status,
          quality: w.quality,
        })),
        negotiated: d.negotiated,
        briefing:
          s.politics?.director === 'player'
            ? 'You won the director selection. Delegate up to five assignments per day, one active task per colleague. Director funding adds $40 to your daily team budget. Your platform sets the direction; your team still needs support.'
            : s.xp >= 980
              ? 'Lead the department: delegate up to four assignments per day, with one active task per colleague. Department funding adds $25 to your daily team budget. Set the policy, negotiate scope and protect team morale.'
              : s.xp >= 610
                ? 'Delegate up to two assignments per day. Match skills, trust and workload; results arrive in game time. Team budget funds help and deadline changes.'
                : 'Team leadership opens at 610 XP. Until then, earn trust, use focus blocks, and see how your decisions affect team morale and client confidence.',
      },
      tasks: s.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        action: t.action,
        done: t.done,
        delegated: d.delegated.some((w) => w.taskId === t.id && w.status === 'working'),
      })),
      journal: [
        ...d.journal.map((n) => ({ ...n })),
        ...(s.reactions?.entries.map((r) => ({
          id: r.id,
          day: r.day,
          title: `${r.speaker}: ${r.cause}`,
          body: r.line + ' ' + reactionWhy(r),
        })) ?? []),
      ],
      room: { ...d.room },
      department: d.department,
      focusScheduled: d.focusScheduled,
    };
  }

  act(action: OfficeAction): ActionResult {
    this.sync();
    const s = this.sim.state,
      d = this.data;
    if (action.type === 'read') {
      const receipt = s.reactions?.entries.find(
        (r) => r.id === action.id && r.target.startsWith('client:'),
      );
      if (receipt) {
        receipt.read = true;
        return {
          ok: true,
          title: 'Follow-up read',
          message: 'The client’s response stays in your correspondence.',
        };
      }
      if (action.id === 'welcome') {
        d.welcomeRead = true;
        return {
          ok: true,
          title: 'Message read',
          message: 'The office guide is ready whenever you need it.',
        };
      }
      const c = d.cases.find((c) => c.id === action.id);
      if (!c) return fail('Message unavailable', 'That message is no longer in the inbox.');
      c.read = true;
      return { ok: true, title: 'Message read', message: 'Choose a reply to make a decision.' };
    }
    if (action.type === 'decorate') {
      if (
        (action.layout && !['classic', 'window', 'social'].includes(action.layout)) ||
        (action.palette && !['sage', 'clay', 'ink'].includes(action.palette)) ||
        (action.desk && !['minimal', 'creative', 'focused'].includes(action.desk))
      )
        return fail('Choose a preset', 'Use one of the available room and desk presets.');
      if (action.layout) d.room.layout = action.layout;
      if (action.palette) d.room.palette = action.palette;
      if (action.desk) d.room.desk = action.desk;
      return {
        ok: true,
        title: 'A place that feels like yours',
        message: `${d.room.layout} apartment layout, ${d.room.palette} palette and ${d.room.desk} desk. Your choices are saved and visible in the world.`,
      };
    }
    if (action.type === 'case' || action.type === 'reply') {
      const c = d.cases.find((c) => c.id === action.id);
      if (!c) return fail('Case unavailable', 'Choose one of today’s decisions.');
      const def = CASE_DEFINITIONS[c.definition],
        selected = def.choices.find((x) => x.id === action.choice);
      if (!selected) return fail('Choose a response', 'That response is not part of this case.');
      const view = this.choice(c, selected);
      if (view.disabled) return fail('That option is unavailable', view.reason!);
      c.status = 'resolved';
      c.choice = selected.id;
      c.read = true;
      const result = this.change(
        selected.impact,
        `${def.title} — ${selected.label}`,
        selected.reply,
      );
      this.note(
        `${c.id}-resolved`,
        def.title,
        selected.reply,
        selected.impact.relation?.npc ?? this.senderId(def.from),
      );
      for (const relation of selected.impact.relations ?? [])
        this.note(`${c.id}-resolved`, def.title, selected.reply, relation.npc);
      this.post(`${c.id}-reply`, s.name, selected.reply, '#decisions');
      return this.finish(result, selected.impact.minutes);
    }
    if (action.type === 'department') {
      if (!['studio', 'operations', 'terrace'].includes(action.department))
        return fail('Unknown department', 'Choose Studio, Operations or Terrace.');
      if (d.department === action.department)
        return fail('You are already here', `You are in ${action.department}.`);
      const minutes = action.department === 'terrace' ? 6 : 8,
        blocked = this.roomFor(minutes);
      if (blocked) return blocked;
      d.department = action.department;
      return this.finish(
        {
          ok: true,
          title: `Arrived at ${action.department}`,
          message:
            action.department === 'operations'
              ? 'Deliveries, filing and the less glamorous parts of keeping promises happen here. Some decisions can now be investigated.'
              : action.department === 'terrace'
                ? 'A quieter place to sit down, take a breath and see beyond your inbox.'
                : 'Back on the studio floor. Your desk, colleagues and workstations are ready.',
        },
        minutes,
      );
    }
    if (action.type === 'focus') {
      const blocked = this.roomFor(5);
      if (blocked) return blocked;
      if (d.focusScheduled)
        return fail(
          'Focus is already reserved',
          'You can protect one focus block per shift. The bonus applies to your next two self-completed assignments.',
        );
      d.focusScheduled = true;
      d.focusRemaining = 2;
      this.post(
        `d${s.day}-focus`,
        s.name,
        'I’m protecting a focus block for my next two assignments. Please leave non-urgent requests here.',
        '#studio',
      );
      return this.finish(
        this.change(
          { minutes: 0, stress: -3 },
          'Focus time protected',
          'Five minutes to plan. Your next two self-completed tasks gain an 8% quality multiplier bonus.',
        ),
        5,
      );
    }
    if (action.type === 'chat') return this.chat(action.npcId, action.topic);
    if (action.type === 'delegate') return this.delegate(action.taskId, action.npcId);
    if (action.type === 'policy') {
      if (s.xp < 610 && s.politics?.director !== 'player')
        return fail(
          'Team lead responsibility',
          'Reach Team lead at 610 XP to set the team policy.',
        );
      if (!['balanced', 'craft', 'growth'].includes(action.policy))
        return fail('Choose a policy', 'Choose Balanced, Craft or Growth.');
      if (action.policy === d.policy)
        return fail(
          'This policy is active',
          'The current policy is already shaping the team’s work.',
        );
      const blocked = this.roomFor(10);
      if (blocked) return blocked;
      d.policy = action.policy;
      const detail = {
        balanced: 'Work adds 2 less stress. Daily morale recovers and workloads ease.',
        craft: 'Self-completed assignments take 10% longer and gain a 4% quality multiplier bonus.',
        growth:
          'Completed tasks build $5 team budget instead of $2; daily budget grows faster, but work uses more energy and adds stress.',
      }[action.policy];
      this.post(
        `d${s.day}-policy-${action.policy}-${Math.floor(s.minute)}`,
        'Morgan',
        `The team is adopting ${action.policy}. ${detail}`,
        '#team',
      );
      return this.finish(
        {
          ok: true,
          title: `${action.policy[0].toUpperCase() + action.policy.slice(1)} policy adopted`,
          message: detail,
        },
        10,
      );
    }
    if (action.type === 'negotiate') {
      if (s.xp < 610 && s.politics?.director !== 'player')
        return fail(
          'Team lead responsibility',
          'Reach Team lead at 610 XP to negotiate on behalf of the department.',
        );
      const blocked = this.roomFor(10);
      if (blocked) return blocked;
      if (d.negotiated)
        return fail(
          'Already negotiated today',
          'The client agreed to one revised deadline for this shift.',
        );
      const current = d.cases.find((c) => c.day === s.day && c.status === 'open');
      if (!current)
        return fail(
          'No open deadline',
          'Resolve an open case before it expires; closed decisions cannot be reopened.',
        );
      if (d.confidence < 35)
        return fail(
          'Rebuild client confidence',
          'The client needs confidence of at least 35 before accepting another promise.',
        );
      if (d.budget < 20)
        return fail(
          'The team needs $20',
          'A revised handover uses $20 from the department budget.',
        );
      d.negotiated = true;
      d.budget -= 20;
      current.deadline = Math.min(1015, current.deadline + 75);
      this.post(
        `d${s.day}-negotiated`,
        'Leon',
        `The client agreed: “${CASE_DEFINITIONS[current.definition].title}” is now due at ${time(current.deadline)}. We used $20 of coordination budget.`,
        '#decisions',
      );
      return this.finish(
        {
          ok: true,
          title: 'A realistic deadline',
          message: `Today’s open case now closes at ${time(current.deadline)}. $20 team budget used; 10 minutes spent agreeing on scope.`,
        },
        10,
      );
    }
    if (action.type === 'physical') {
      if (action.activity === 'coffee') return this.finish(this.sim.act('coffee'));
      if (action.activity === 'rest') return this.finish(this.sim.act('relax'));
      if (action.activity !== 'carry')
        return fail('Unknown activity', 'Choose a marked physical activity.');
      if (d.packetDelivered)
        return fail(
          'Delivery complete',
          'Operations already has the packet. One delivery is needed per shift.',
        );
      if (!d.carryingPacket) {
        const blocked = this.roomFor(5);
        if (blocked) return blocked;
        if (d.department !== 'studio')
          return fail(
            'Collect it in the studio',
            'Pick up today’s paper packet from the studio before taking it to Operations.',
          );
        d.carryingPacket = true;
        return this.finish(
          {
            ok: true,
            title: 'Packet collected',
            message:
              'You are carrying the packet. Visit Operations, then choose Carry / Deliver again to finish the handover.',
          },
          5,
        );
      }
      if (d.department !== 'operations')
        return fail(
          'Operations is expecting it',
          'Visit Operations with the packet, then deliver it.',
        );
      const blocked = this.roomFor(8);
      if (blocked) return blocked;
      d.packetDelivered = true;
      d.carryingPacket = false;
      this.post(
        `d${s.day}-packet`,
        'Jules',
        'The paper packet is here. Thank you for closing the loop instead of just saying “sent”.',
        '#operations',
      );
      return this.finish(
        this.change(
          {
            minutes: 0,
            confidence: 1,
            budget: 8,
            relation: { npc: 'jules', amount: 3, trust: 2 },
            energy: -2,
          },
          'Handover delivered',
          'Jules has the packet. +3 relationship, +2 trust, +$8 team budget. Physical evidence is now available for any delivery case.',
        ),
        8,
      );
    }
    return fail('Action unavailable', 'Choose an available computer or office action.');
  }
  private chat(npcId: string, topic: 'help' | 'credit' | 'coffee' | 'boundary'): ActionResult {
    const s = this.sim.state,
      d = this.data,
      npc = COWORKERS.find((n) => n.id === npcId);
    if (!npc)
      return fail(
        'Choose a colleague',
        'Maya, Theo, Jules and Leon are available during office hours.',
      );
    if (!['help', 'credit', 'coffee', 'boundary'].includes(topic))
      return fail('Choose a topic', 'Select one of the conversation options.');
    if (d.chatsToday.includes(npcId))
      return fail(
        'Give the conversation room',
        'You have already had a personal check-in with this colleague today. Their usual daily conversation is still available.',
      );
    const minutes = topic === 'help' ? 18 : topic === 'coffee' ? 12 : 10,
      blocked = this.roomFor(minutes);
    if (blocked) return blocked;
    if (topic === 'coffee' && s.money < 3)
      return fail('Coffee for two needs $3', 'Choose a different way to connect today.');
    d.chatsToday.push(npcId);
    const c = d.colleagues[npcId];
    const impact: CaseImpact = {
      minutes: 0,
      relation: {
        npc: npcId,
        amount: topic === 'help' ? 7 : topic === 'credit' ? 6 : 4,
        trust: topic === 'help' ? 8 : topic === 'boundary' ? 5 : 4,
        rivalry: topic === 'credit' ? -8 : -2,
      },
      energy: topic === 'help' ? -4 : topic === 'coffee' ? 8 : -1,
      stress: topic === 'boundary' ? -5 : -2,
      morale: topic === 'credit' ? 3 : 1,
      money: topic === 'coffee' ? -3 : 0,
    };
    c.workload = clamp(c.workload - (topic === 'help' ? 16 : topic === 'boundary' ? 8 : 0));
    const support = topic === 'help' && c.trust + (impact.relation?.trust ?? 0) >= 35;
    if (support) impact.support = 0.08;
    const reply = {
      help: `${npc.name}: “Thanks for taking a real piece of the work.” Workload eased, and your help will be remembered.${support ? ' They offer a useful review: +8% support for your next self-completed task.' : ''}`,
      credit: `${npc.name}: “It matters that you said that in front of everyone.” Shared credit lowered rivalry and lifted team morale.`,
      coffee: `${npc.name}: “Twelve minutes without a status update? I’m in.” You both return a little more human.`,
      boundary: `${npc.name}: “I can work with a clear no. It’s the silent yes that causes trouble.” You agree on priorities and reduce pressure.`,
    }[topic];
    this.note(`d${s.day}-${npcId}-checkin`, 'A small choice, remembered', reply, npcId);
    const opening = {
      help: 'Can I take a real piece of your workload?',
      credit: 'I want the team to know what you contributed.',
      coffee: 'Want to take a coffee break together?',
      boundary: 'Let’s agree on what I can take on today.',
    }[topic];
    this.post(`d${s.day}-${npcId}-checkin-player`, s.name, opening, npcId);
    this.post(
      `d${s.day}-${npcId}-checkin`,
      npc.name,
      reply.split(': “')[1]?.replace('”', '') ?? reply,
      npcId,
    );
    if (topic === 'credit')
      this.post(
        `d${s.day}-${npcId}-credit`,
        s.name,
        `${npc.name} deserves credit for the work they have been doing for this team.`,
        '#team',
      );
    return this.finish(
      this.change(
        impact,
        `${{ help: 'Practical help', credit: 'Shared credit', coffee: 'Coffee together', boundary: 'An honest boundary' }[topic]} — ${npc.name}`,
        reply,
      ),
      minutes,
    );
  }
  private delegate(taskId: string, npcId: string): ActionResult {
    const s = this.sim.state,
      d = this.data;
    if (s.xp < 610 && s.politics?.director !== 'player')
      return fail(
        'Become a Team lead',
        'Delegation opens at 610 XP. You can build trust with future teammates now.',
      );
    const task = s.tasks.find((t) => t.id === taskId),
      npc = COWORKERS.find((n) => n.id === npcId);
    if (!task || !npc)
      return fail(
        'Choose work and a colleague',
        'Select an assignment and one of your four colleagues.',
      );
    if (task.done || d.delegated.some((w) => w.taskId === taskId))
      return fail('This work is already assigned', 'A task can only be delegated or paid once.');
    const capacity = s.politics?.director === 'player' ? 5 : s.xp >= 980 ? 4 : 2;
    if (d.delegated.length >= capacity)
      return fail(
        'Keep responsibility distributed',
        `You can delegate ${capacity} assignments per shift. Complete or review the rest yourself.`,
      );
    if (floorReservedNpc(s.floor, npcId))
      return fail(
        `${npc.name} is helping on the floor`,
        'Their capacity is reserved until the live incident handover.',
      );
    if (s.pressure?.jobs.some((w) => w.npcId === npcId && w.status === 'working'))
      return fail(
        `${npc.name} is on a client project`,
        'Their capacity is reserved until the project handover. Check Projects before assigning more work.',
      );
    const c = d.colleagues[npcId];
    if (c.workload > 82 || d.delegated.some((w) => w.npcId === npcId && w.status === 'working'))
      return fail(
        `${npc.name} is at capacity`,
        'Choose another colleague or help reduce their workload first.',
      );
    if (c.trust < 20 || c.rivalry > 75)
      return fail(
        'Repair trust first',
        `${npc.name} needs trust of 20 or more and rivalry below 76 to accept your handover.`,
      );
    const duration = Math.ceil(
        this.sim.getActionCost(task.action) *
          (PROFILES[npcId].fit.includes(task.action) ? 1.1 : 1.65) +
          12 +
          c.workload * 0.2,
      ),
      blocked = this.roomFor(duration + 6);
    if (blocked) return blocked;
    if (d.budget < 12)
      return fail(
        'Delegation needs $12 of team budget',
        'Coordinate a delivery or finish more work to replenish the department budget.',
      );
    const quality = clamp(
      0.57 +
        (PROFILES[npcId].fit.includes(task.action) ? 0.19 : 0) +
        c.trust * 0.0015 -
        c.workload * 0.0015 -
        c.rivalry * 0.001 +
        (d.morale - 50) * 0.001 +
        (d.policy === 'craft' ? 0.05 : 0),
      0.35,
      0.98,
    );
    const due = s.minute + 6 + duration;
    d.delegated.push({
      taskId,
      day: s.day,
      title: task.title,
      npcId,
      due,
      status: 'working',
      quality: Math.round(quality * 100) / 100,
    });
    d.budget -= 12;
    c.workload = clamp(c.workload + 22);
    this.post(
      `${task.id}-assigned`,
      npc.name,
      `I’ve got “${task.title}”. I’ll hand it over by ${time(due)}. ${PROFILES[npcId].fit.includes(task.action) ? 'This matches my strengths.' : 'I can cover it, but it is outside my usual specialty.'}`,
      '#studio',
    );
    return this.finish(
      {
        ok: true,
        title: `Delegated to ${npc.name}`,
        message: `Due ${time(due)}, estimated ${Math.round(quality * 100)}% quality. $12 team budget used; your six-minute handover is complete. Work on something else while they handle it. You earn the task bonus and 45% of its normal XP when it arrives.`,
      },
      6,
    );
  }
}
