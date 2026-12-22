import { featureKnown } from './discovery.ts';
import { floorReservedNpc } from './floor-state.ts';
import type { OfficeChoice, OfficePolicy } from './office-contract';
import type {
  CandidateId,
  EncounterStation,
  EndorserId,
  PoliticsAction,
  PoliticsBridge,
  PoliticsCandidate,
  PoliticsEncounter,
  PoliticsNearby,
  PoliticsPosition,
  PoliticsSnapshot,
  PoliticsVerdict,
} from './politics-contract';
import {
  freshPoliticsCycle,
  type HeardClue,
  type PoliticsData,
  sanitizePolitics,
} from './politics-state.ts';
import type { ActionResult, GameState, Simulation } from './simulation';

const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const time = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const fail = (title: string, message: string): ActionResult => ({ ok: false, title, message });
const NAMES: Record<string, string> = {
  maya: 'Maya',
  theo: 'Theo',
  jules: 'Jules',
  leon: 'Leon',
  boss: 'Morgan',
};
const ANCHORS: Record<EncounterStation, PoliticsPosition> = {
  coffee: { x: -8.25, z: 5.55 },
  water: { x: -10.1, z: 2.8 },
  meeting: { x: 6.1, z: -1.45 },
  lounge: { x: 5.7, z: 4.2 },
  archive: { x: 0.6, z: -6.35 },
};
const LOCATIONS: Record<EncounterStation, string> = {
  coffee: 'Coffee bar',
  water: 'Water cooler',
  meeting: 'Meeting room',
  lounge: 'Lounge',
  archive: 'Archive',
};
const PLATFORMS: Record<OfficePolicy, string> = {
  craft: 'Protect time for thoughtful work and honest reviews.',
  balanced: 'Make the workload fair, fund operations and leave on time.',
  growth: 'Win sustainable accounts with clear promises and measurable results.',
};
const ENDORSERS: EndorserId[] = ['jules', 'leon', 'boss'];

interface SocialImpact {
  id: string;
  trust?: number;
  relation?: number;
  rivalry?: number;
  workload?: number;
}
interface ClueChoice {
  id: string;
  label: string;
  detail: string;
  minutes: number;
  consequence: string;
  evidence?: number;
  morale?: number;
  confidence?: number;
  budget?: number;
  reputation?: number;
  energy?: number;
  social?: SocialImpact[];
  influence?: Partial<Record<'maya' | 'theo', number>>;
}
interface Conversation {
  title: string;
  station: EncounterStation;
  people: string[];
  body: string;
  choices: ClueChoice[];
}
const DISCRETION: ClueChoice = {
  id: 'discretion',
  label: 'Keep this to yourself',
  detail: 'Respect the conversation and record what you heard. No campaign evidence.',
  minutes: 0,
  consequence:
    'You kept the conversation private. Nobody owes you a favor, and you can still remember what you learned.',
};
/** Authored local conversations. Hidden text is only copied into a snapshot after validated listening. */
const CONVERSATIONS: Conversation[] = [
  {
    title: 'The work nobody counts',
    station: 'coffee',
    people: ['maya', 'jules'],
    body: 'Maya: “The presentation is done. The handover isn’t. If I do both again, I miss dinner again.” Jules: “Morgan sees the deck, not the person who stays to package it. A director should notice both.”',
    choices: [
      {
        id: 'cover-handover',
        label: 'Take a real piece of the handover',
        detail: 'Do the uncredited work and give Maya a quiet evening.',
        minutes: 25,
        evidence: 3,
        morale: 4,
        energy: -8,
        social: [
          { id: 'maya', trust: 10, relation: 7, workload: -15 },
          { id: 'jules', trust: 6, relation: 3 },
        ],
        consequence:
          'You packaged the handover and left Maya’s name on the deck. Maya trusts you more, Jules saw useful leadership, and Maya’s workload fell.',
      },
      {
        id: 'campaign-on-overtime',
        label: 'Use the overtime in your campaign',
        detail: 'Show why the studio needs change, naming Maya without asking.',
        minutes: 12,
        evidence: 5,
        reputation: -2,
        influence: { maya: -3 },
        social: [
          { id: 'maya', trust: -12, relation: -7, rivalry: 9 },
          { id: 'jules', trust: -5 },
        ],
        consequence:
          'Your campaign gained a striking example, but Maya was embarrassed to become your evidence. Her standing slipped; her trust in you fell much further.',
      },
      DISCRETION,
    ],
  },
  {
    title: 'A forecast with an asterisk',
    station: 'archive',
    people: ['theo', 'leon'],
    body: 'Theo: “The proposal calls all twelve accounts committed. Four only asked for a quote.” Leon: “I inherited that slide. Give me a corrected version before the client repeats it upstairs.”',
    choices: [
      {
        id: 'audit-forecast',
        label: 'Check the source and fix the shared forecast',
        detail: 'Separate signed work from hopeful leads; credit both colleagues.',
        minutes: 25,
        evidence: 4,
        confidence: 6,
        social: [
          { id: 'theo', trust: 8, relation: 5 },
          { id: 'leon', trust: 6, relation: 3 },
        ],
        consequence:
          'The shared forecast now distinguishes eight commitments from four leads. The client has usable numbers, and both colleagues remember your careful review.',
      },
      {
        id: 'selective-leak',
        label: 'Circulate the bad slide as Theo’s mistake',
        detail: 'Weaken a rival with an incomplete account of what happened.',
        minutes: 10,
        evidence: 6,
        reputation: -4,
        confidence: -4,
        influence: { theo: -5 },
        social: [
          { id: 'theo', trust: -16, relation: -9, rivalry: 14 },
          { id: 'leon', trust: -9 },
        ],
        consequence:
          'Theo lost standing because his name was on the slide. Leon knows you omitted the correction they were already making. Both now trust you less.',
      },
      DISCRETION,
    ],
  },
  {
    title: 'The unfunded promise',
    station: 'lounge',
    people: ['jules', 'leon'],
    body: 'Jules: “Every candidate promises a calmer office. None puts the delivery rota in the budget.” Leon: “So ask for a number.” Jules: “Twenty-five dollars buys the first organized week. Apparently invisible work is still too expensive.”',
    choices: [
      {
        id: 'fund-rota',
        label: 'Fund the rota and name its owner',
        detail: 'Spend $25 of the team budget on Jules’s concrete plan.',
        minutes: 20,
        evidence: 4,
        budget: -25,
        morale: 7,
        social: [{ id: 'jules', trust: 10, relation: 6, workload: -9 }],
        consequence:
          'The team funded Jules’s rota, with an owner and a real budget. Invisible work has a place in the plan. Jules is much more inclined to endorse you.',
      },
      {
        id: 'unfunded-pledge',
        label: 'Announce the rota without funding it',
        detail: 'Add the popular promise to your pitch while keeping the budget.',
        minutes: 8,
        evidence: 5,
        morale: -3,
        social: [
          { id: 'jules', trust: -10, relation: -6 },
          { id: 'leon', trust: -4 },
        ],
        consequence:
          'The promise made your pitch sound concrete. Jules checked the ledger immediately: there was no money or owner. Your campaign grew, and her trust fell.',
      },
      DISCRETION,
    ],
  },
  {
    title: 'An exit tab left open',
    station: 'water',
    people: ['maya', 'theo'],
    body: 'Maya: “There is an offer in my inbox. I don’t want to leave the work; I want to stop carrying all of it.” Theo: “Ask for protected review time before you answer. If nobody listens, at least you know.”',
    choices: [
      {
        id: 'protect-review',
        label: 'Protect her review time',
        detail: 'Take coordination off Maya’s plate and keep the offer private.',
        minutes: 25,
        evidence: 3,
        morale: 5,
        energy: -6,
        social: [
          { id: 'maya', trust: 11, relation: 7, workload: -18 },
          { id: 'theo', trust: 5 },
        ],
        consequence:
          'You handled coordination so Maya could finish quietly. She postponed answering the offer. This does not bind her to the company, but she knows you listened.',
      },
      {
        id: 'vacancy-rumor',
        label: 'Tell Morgan Maya may leave',
        detail: 'Frame the private offer as a reason she should not become director.',
        minutes: 10,
        evidence: 4,
        reputation: -3,
        influence: { maya: -6 },
        social: [
          { id: 'maya', trust: -16, relation: -9, rivalry: 12 },
          { id: 'theo', trust: -8 },
        ],
        consequence:
          'The board questioned Maya’s commitment and her standing fell. Maya and Theo recognized where the story came from; both withdrew some of their trust.',
      },
      DISCRETION,
    ],
  },
  {
    title: 'The missing project credit',
    station: 'meeting',
    people: ['maya', 'leon'],
    body: 'Leon: “They copied your slide into the renewal deck and dropped the credits.” Maya: “The work can travel. My name should travel with it.” Leon: “The version Morgan sees goes out this afternoon.”',
    choices: [
      {
        id: 'restore-credit',
        label: 'Restore the credits before the deck leaves',
        detail: 'Correct the source deck and name Maya’s contribution in the handover.',
        minutes: 18,
        evidence: 3,
        morale: 4,
        social: [
          { id: 'maya', trust: 10, relation: 6 },
          { id: 'leon', trust: 5, rivalry: -4 },
        ],
        consequence:
          'The corrected deck went upstairs with Maya’s credit intact. She knows you could have stayed quiet. Leon saw you make collaboration easier.',
      },
      {
        id: 'claim-slide',
        label: 'Present the slide as your initiative',
        detail: 'Take a polished achievement into your campaign.',
        minutes: 12,
        evidence: 6,
        reputation: -4,
        influence: { maya: -3 },
        social: [
          { id: 'maya', trust: -17, relation: -10, rivalry: 16 },
          { id: 'leon', trust: -10 },
        ],
        consequence:
          'The deck helped your campaign, but the source file still records Maya’s authorship. Both colleagues know what happened and will judge your next request accordingly.',
      },
      DISCRETION,
    ],
  },
  {
    title: 'The client’s actual boundary',
    station: 'coffee',
    people: ['leon', 'boss'],
    body: 'Morgan: “The client will accept a smaller first release if we stop promising everything at once.” Leon: “The candidates keep saying growth. I would like one who can tell a client what we can actually finish.”',
    choices: [
      {
        id: 'scope-release',
        label: 'Write a smaller, credible first release',
        detail: 'Translate the client’s boundary into a deliverable plan.',
        minutes: 25,
        evidence: 4,
        confidence: 8,
        reputation: 2,
        social: [
          { id: 'leon', trust: 9, relation: 5 },
          { id: 'boss', relation: 5 },
        ],
        consequence:
          'Morgan approved a release the team can finish. Client confidence rose, Leon trusted the promise, and you gained evidence of sustainable leadership.',
      },
      {
        id: 'sell-everything',
        label: 'Promise the full release in your pitch',
        detail: 'Sound more ambitious than either rival despite the known constraint.',
        minutes: 10,
        evidence: 6,
        confidence: -5,
        morale: -4,
        social: [
          { id: 'leon', trust: -10 },
          { id: 'boss', relation: -5 },
        ],
        consequence:
          'Your pitch looked expansive, but Morgan had just heard the client’s boundary. The team inherited pressure and Leon questioned your judgment.',
      },
      DISCRETION,
    ],
  },
  {
    title: 'How the room will decide',
    station: 'archive',
    people: ['jules', 'boss'],
    body: 'Jules: “If the criteria live in your head, people will call the appointment politics.” Morgan: “Delivery, preparation, judgment and endorsements. Publish that. Ties favor the person with the stronger working relationships.”',
    choices: [
      {
        id: 'publish-rubric',
        label: 'Ask for the same rubric for everyone',
        detail: 'Turn the private criteria into an open team briefing.',
        minutes: 15,
        evidence: 4,
        reputation: 3,
        morale: 3,
        social: [
          { id: 'jules', trust: 7, relation: 4 },
          { id: 'boss', relation: 4 },
        ],
        consequence:
          'Morgan shared the assessment criteria with every candidate. You gained evidence of fair leadership, and the decision will be easier to explain.',
      },
      {
        id: 'private-advantage',
        label: 'Quietly tailor your pitch to the private criteria',
        detail: 'Keep the information advantage and imply you discovered the framework.',
        minutes: 12,
        evidence: 6,
        reputation: -2,
        social: [
          { id: 'jules', trust: -6 },
          { id: 'boss', relation: -5 },
        ],
        consequence:
          'The framework sharpened your pitch. Jules noticed that it never reached the others, and Morgan recognized his own words without attribution.',
      },
      DISCRETION,
    ],
  },
  {
    title: 'The name on the nomination',
    station: 'lounge',
    people: ['maya', 'theo'],
    body: '',
    choices: [
      {
        id: 'ask-why',
        label: 'Ask Maya what would earn her confidence',
        detail: 'Acknowledge what you heard and discuss the work, without demanding a favor.',
        minutes: 20,
        evidence: 3,
        social: [{ id: 'maya', trust: 9, relation: 5, rivalry: -5 }],
        consequence:
          'Maya separated gratitude from an obligation to support your campaign. You listened to what she needed from a director; her trust rose and the rivalry eased.',
      },
      {
        id: 'call-out',
        label: 'Confront the nomination in company chat',
        detail: 'Make the private conversation a public test of loyalty.',
        minutes: 10,
        evidence: 4,
        reputation: -3,
        influence: { maya: -5 },
        social: [
          { id: 'maya', trust: -15, relation: -8, rivalry: 15 },
          { id: 'theo', trust: -6 },
        ],
        consequence:
          'Your challenge unsettled Maya’s campaign. It also told both colleagues that helping someone might later become a debt you intend to collect.',
      },
      DISCRETION,
    ],
  },
];

/** The parent registers a shared sync callback with OfficeLife. No runtime cycle to Simulation. */
export class OfficePolitics implements PoliticsBridge {
  private syncing = false;
  private readonly sim: Simulation;
  constructor(sim: Simulation) {
    this.sim = sim;
    const s = this.state;
    s.politics = sanitizePolitics(s.politics, s.day, s.phase, s.minute, s.completed);
    this.sync();
  }
  private get state(): GameState & { politics?: PoliticsData } {
    return this.sim.state as GameState & { politics?: PoliticsData };
  }
  private get data(): PoliticsData {
    const s = this.state;
    if (!s.politics) {
      s.politics = sanitizePolitics(undefined, s.day, s.phase, s.minute, s.completed);
    }
    return s.politics;
  }
  private name(id: CandidateId | string): string {
    return id === 'player' ? this.state.name : (NAMES[id] ?? id);
  }
  private trust(id: string): number {
    return id === 'boss'
      ? (this.state.relations.boss ?? 20)
      : (this.state.officeLife?.colleagues[id]?.trust ?? this.state.relations[id] ?? 20);
  }
  private relation(id: string, impact: SocialImpact): void {
    const s = this.state,
      c = s.officeLife?.colleagues[id];
    s.relations[id] = clamp((s.relations[id] ?? 20) + (impact.relation ?? 0));
    if (c) {
      c.trust = clamp(c.trust + (impact.trust ?? 0));
      c.rivalry = clamp(c.rivalry + (impact.rivalry ?? 0));
      c.workload = clamp(c.workload + (impact.workload ?? 0));
      c.mood = clamp(c.mood + (impact.relation ?? 0) * 0.5);
      c.observedRelation = s.relations[id];
    }
  }
  private note(id: string, title: string, body: string, people: string[] = []): void {
    const s = this.state,
      d = s.officeLife;
    if (!d) return;
    const memory = { id, day: s.day, title, body };
    if (!d.journal.some((n) => n.id === id)) d.journal.push(memory);
    d.journal = d.journal.slice(-40);
    for (const p of people) {
      const c = d.colleagues[p];
      if (c && !c.memories.some((m) => m.id === id)) {
        c.memories.push(memory);
        c.memories = c.memories.slice(-8);
      }
    }
  }
  private post(id: string, body: string): void {
    const d = this.state.officeLife;
    if (!d || d.chats.some((x) => x.id === id)) return;
    d.chats.push({
      id,
      day: this.state.day,
      minute: this.state.minute,
      channel: '#decisions',
      speaker: 'Morgan',
      body,
    });
    d.chats = d.chats.slice(-90);
  }
  private room(minutes = 0): string {
    const s = this.state,
      c = this.data.cycle;
    if (!featureKnown(s, 'elections'))
      return 'Talk with Theo first; the selection window has not started.';
    if (c.status === 'resolved')
      return 'This appointment is complete. The next five-day contest opens next shift.';
    if (s.day < c.startDay) return `Your full five-day opportunity begins on Day ${c.startDay}.`;
    if (s.phase !== 'office') return 'Campaign actions are available during your shift.';
    if (s.minute + minutes > 1020) return `This needs ${minutes} minutes before the office closes.`;
    if (s.day >= c.endDay && s.minute + minutes >= 900)
      return 'The board decides at 15:00. Finish campaign actions before then.';
    return '';
  }
  private finish(
    title: string,
    message: string,
    minutes = 0,
    impact: { energy?: number; reputation?: number } = {},
  ): ActionResult {
    const result = this.sim.applyOfficeImpact(impact, title, message),
      advanced = minutes ? this.sim.tick(minutes) : null;
    this.sync();
    if (advanced?.summary) {
      result.summary = advanced.summary;
      result.message += ' Your shift is now complete.';
    }
    return result;
  }
  sync(): void {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const s = this.state,
        d = this.data,
        c = d.cycle;
      if (!featureKnown(s, 'elections')) return;
      if (
        c.status === 'open' &&
        (s.day > c.endDay || (s.day === c.endDay && (s.minute >= 900 || s.phase !== 'office')))
      )
        this.resolve();
      if (d.cycle.status === 'resolved' && s.day > d.cycle.endDay) {
        // Fast-forwarded imports get a new full opportunity, never free skipped elections.
        d.cycle = freshPoliticsCycle(
          d.cycle.id + 1,
          s.phase === 'office' && s.minute <= 600 ? s.day : s.day + 1,
          s.completed,
        );
      }
      if (s.day >= d.cycle.startDay && d.cycle.status === 'open') {
        const id = `contest-${d.cycle.id}-announced`;
        const body = `Applications are open for Studio director. ${s.name}, Maya and Theo can compete. The board decides on Day ${d.cycle.endDay} at 15:00; an early final-day departure closes your evidence as it stands. Delivery, pitch preparation, judgment and endorsements all count. Apply from the computer’s Promotion app.`;
        this.note(id, 'One position. Three possible futures.', body);
        this.post(id, body);
      }
    } finally {
      this.syncing = false;
    }
  }
  getEncounter(): PoliticsEncounter | null {
    const s = this.state,
      c = this.data.cycle;
    if (!featureKnown(s, 'elections')) return null;
    if (
      s.phase !== 'office' ||
      s.officeLife?.department !== 'studio' ||
      c.status !== 'open' ||
      s.day < c.startDay ||
      s.day > c.endDay ||
      this.data.clues.filter((x) => x.day === s.day).length >= 2
    )
      return null;
    const slot = s.minute >= 585 && s.minute < 715 ? 0 : s.minute >= 765 && s.minute < 895 ? 1 : -1;
    if (slot < 0) return null;
    const id = `contest-${c.id}-d${s.day}-${slot}`;
    if (this.data.clues.some((x) => x.id === id)) return null;
    const def =
      CONVERSATIONS[((s.day - c.startDay) * 2 + slot + (c.id - 1) * 2) % CONVERSATIONS.length];
    if (
      def.people.some(
        (npcId) =>
          floorReservedNpc(s.floor, npcId) ||
          s.pressure?.jobs.some((job) => job.npcId === npcId && job.status === 'working') ||
          s.officeLife?.delegated.some((job) => job.npcId === npcId && job.status === 'working'),
      )
    )
      return null;
    return {
      id,
      station: def.station,
      department: 'studio',
      ...ANCHORS[def.station],
      npcIds: [...def.people],
      activity: 'A quiet conversation',
      start: slot === 0 ? 585 : 765,
      end: slot === 0 ? 715 : 895,
    };
  }
  nearby(position: PoliticsPosition): PoliticsNearby | null {
    const e = this.getEncounter();
    if (
      !e ||
      !Number.isFinite(position?.x) ||
      !Number.isFinite(position?.z) ||
      Math.hypot(position.x - e.x, position.z - e.z) > 2.7
    )
      return null;
    return {
      encounterId: e.id,
      station: e.station,
      prompt: `Listen near the ${LOCATIONS[e.station].toLowerCase()}`,
      speakers: e.npcIds.map((id) => this.name(id)),
    };
  }
  private definitionForEncounter(id: string): number {
    const c = this.data.cycle,
      slot = Number(id.slice(-1));
    return ((this.state.day - c.startDay) * 2 + slot + (c.id - 1) * 2) % CONVERSATIONS.length;
  }
  private transcript(definition: number): string {
    if (definition !== 7) return CONVERSATIONS[definition].body;
    const s = this.state,
      c = s.officeLife?.colleagues.maya;
    const helped =
      s.storyFlags.includes('maya-helped') ||
      this.data.clues.some((x) =>
        ['cover-handover', 'protect-review', 'restore-credit'].includes(x.choice),
      ) ||
      !!c?.memories.some((m) => /help|real piece|workload/i.test(m.body));
    if (this.trust('maya') >= 55)
      return `Maya: “I wrote ${s.name} into my peer feedback. ${helped ? 'They helped me when it cost them time.' : 'They have earned my trust.'} I’m still applying, but the board should know they could lead.” Theo: “You can compete with someone and respect them.”`;
    return `Maya: “${helped ? `${s.name} helped me, and I am grateful. But gratitude is not a director qualification.` : 'I like our new colleague, but I don’t know their judgment under pressure yet.'} I wrote Theo into my peer feedback.” Theo: “Did you tell them?” Maya: “No. I should.”`;
  }
  private endorsement(id: EndorserId): CandidateId {
    const c = this.data.cycle,
      s = this.state;
    if (c.applied && c.endorsements[id].requested) {
      if (id === 'jules' && this.trust(id) >= (c.platform === 'balanced' ? 45 : 60))
        return 'player';
      if (id === 'leon' && this.trust(id) >= (c.platform === 'growth' ? 45 : 60)) return 'player';
      if (id === 'boss' && s.reputation >= 58 && c.preparation >= 1 && this.trust('boss') >= 25)
        return 'player';
    }
    return id === 'jules'
      ? 'maya'
      : id === 'leon'
        ? 'theo'
        : (s.officeLife?.confidence ?? 60) < 55
          ? 'theo'
          : 'maya';
  }
  private breakdown(id: CandidateId): { label: string; points: number }[] {
    const s = this.state,
      c = this.data.cycle,
      d = s.officeLife;
    const endorsers = ENDORSERS.filter((e) => this.endorsement(e) === id);
    if (id === 'player') {
      const tasks = Math.max(0, s.completed - c.baselineCompleted);
      const records = s.history.filter((h) => h.day >= c.startDay && h.day <= c.endDay);
      const todayRecorded = records.some((h) => h.day === s.day);
      const qty =
        records.reduce((n, h) => n + h.completed, 0) +
        (todayRecorded ? 0 : s.dailyStats.qualityCount);
      const quality = qty
        ? (records.reduce((n, h) => n + h.quality * h.completed, 0) +
            (todayRecorded ? 0 : s.dailyStats.qualityTotal)) /
          qty
        : 0;
      return [
        { label: 'Application', points: c.applied ? 12 : 0 },
        { label: 'Work delivered this contest', points: Math.min(18, tasks * 0.75) },
        { label: 'Quality of delivered work', points: Math.round(clamp(quality, 0, 1) * 10) },
        { label: 'Professional reputation', points: Math.round(s.reputation * 0.08) },
        { label: 'Pitch preparation', points: c.preparation * 6 },
        { label: 'Decisions with evidence', points: Math.min(18, c.evidence) },
        { label: 'Team endorsements', points: endorsers.length * 7 },
      ];
    }
    const col = d?.colleagues[id],
      progress = clamp(s.day - c.startDay, 0, 4);
    return [
      {
        label: id === 'maya' ? 'Design leadership' : 'Analytical track record',
        points: id === 'maya' ? 42 : 45,
      },
      { label: 'Independent campaign preparation', points: progress * 2 },
      { label: 'Team confidence', points: Math.round((col?.mood ?? 60) * 0.08) },
      {
        label: 'Capacity under pressure',
        points: -Math.round(Math.max(0, (col?.workload ?? 40) - 65) * 0.1),
      },
      { label: 'Events you influenced', points: c.influence[id] },
      { label: 'Team endorsements', points: endorsers.length * 7 },
    ];
  }
  private candidates(): PoliticsCandidate[] {
    const c = this.data.cycle;
    const candidates = (['player', 'maya', 'theo'] as CandidateId[]).map((id) => {
      const breakdown = this.breakdown(id),
        applied = id !== 'player' || c.applied;
      const score = applied ? Math.round(breakdown.reduce((n, p) => n + p.points, 0) * 10) / 10 : 0;
      const platform = id === 'player' ? c.platform : id === 'maya' ? 'craft' : 'growth';
      return {
        id,
        name: this.name(id),
        platform,
        statement: PLATFORMS[platform],
        score,
        breakdown,
        endorsedBy: ENDORSERS.filter((e) => this.endorsement(e) === id).map((e) => this.name(e)),
        standing: 'Building a case',
        applied,
      } as PoliticsCandidate;
    });
    const max = Math.max(...candidates.map((c) => c.score));
    for (const candidate of candidates)
      candidate.standing = !candidate.applied
        ? 'Not applied'
        : candidate.score === max
          ? 'Current leader'
          : `Trailing by ${Math.round((max - candidate.score) * 10) / 10} points`;
    return candidates;
  }
  private resolve(): void {
    const s = this.state,
      d = this.data,
      c = d.cycle;
    if (c.status === 'resolved' || d.history.some((v) => v.id === `contest-${c.id}`)) return;
    const candidates = this.candidates(),
      ranking = [...candidates]
        .filter((v) => v.applied)
        .sort(
          (a, b) =>
            b.score - a.score ||
            this.tieTrust(b.id) - this.tieTrust(a.id) ||
            a.id.localeCompare(b.id),
        );
    const winner = ranking[0],
      previous = d.director;
    // Seal the result before publishing effects so callbacks cannot issue a second appointment.
    c.status = 'resolved';
    d.director = winner.id;
    d.directorPolicy = winner.platform;
    const changed = ENDORSERS.map((id) => ({
      name: this.name(id),
      candidate: this.endorsement(id),
      changed: c.endorsements[id].requested && c.endorsements[id].pledged !== this.endorsement(id),
    }));
    const bossEffect =
      winner.id === 'player'
        ? 'You now run the studio: director pay, five delegation slots and authority over team policy.'
        : `${winner.name} is now your studio director. ${winner.platform === 'craft' ? 'Protected craft time shapes the workday.' : 'Growth targets shape the workday.'} Your earned XP career and base salary remain yours.`;
    const changedNames = changed.filter((e) => e.changed).map((e) => e.name);
    const verdict: PoliticsVerdict = {
      id: `contest-${c.id}`,
      day: Math.min(s.day, c.endDay),
      winner: winner.id,
      winnerName: winner.name,
      headline:
        winner.id === 'player' ? 'The studio is yours to lead' : `${winner.name} got the position`,
      body: `${winner.name} won with ${winner.score} points. ${bossEffect}${changedNames.length ? ` ${changedNames.join(' and ')} changed their promised endorsement as trust and the evidence changed.` : ''} The next contest begins on Day ${c.endDay + 1}.`,
      scores: candidates.map((v) => ({
        id: v.id,
        name: v.name,
        score: v.score,
        breakdown: v.breakdown,
      })),
      endorsements: changed,
      effects: [
        bossEffect,
        `The studio now follows the ${winner.platform} policy.`,
        previous && previous !== winner.id
          ? `${this.name(previous)} handed over the director role.`
          : 'The appointment is recorded permanently.',
        'A result is earned once; reloading cannot replay its rewards.',
      ],
    };
    d.history.push(verdict);
    d.history = d.history.slice(-12);
    if (s.officeLife) {
      s.officeLife.policy = winner.platform;
      s.officeLife.morale = clamp(s.officeLife.morale + (winner.id === 'player' ? 5 : 2));
    }
    this.note(verdict.id, verdict.headline, verdict.body, ['maya', 'theo']);
    this.post(verdict.id, verdict.body);
  }
  private tieTrust(id: CandidateId): number {
    if (id === 'player') return (this.trust('jules') + this.trust('leon') + this.trust('boss')) / 3;
    const bonds = this.state.officeLife?.bonds ?? {};
    return id === 'maya'
      ? ((bonds['maya-jules'] ?? 55) + (bonds['maya-leon'] ?? 55)) / 2
      : ((bonds['theo-jules'] ?? 55) + (bonds['theo-leon'] ?? 55)) / 2;
  }
  private choice(def: ClueChoice, clue: HeardClue): OfficeChoice {
    const c = this.data.cycle;
    let reason = clue.choice
      ? 'This choice is already recorded.'
      : clue.cycle !== c.id
        ? 'This belongs to a completed contest.'
        : this.room(def.minutes);
    if (!reason && def.id !== 'discretion' && !c.applied)
      reason = 'Apply for the position before making a campaign decision.';
    if (!reason && (this.state.officeLife?.budget ?? 0) + (def.budget ?? 0) < 0)
      reason = `The team needs $${-(def.budget ?? 0)} available.`;
    return {
      id: def.id,
      label: def.label,
      detail: `${def.detail} ${def.minutes} min${def.budget ? ` · team budget −$${-def.budget}` : ''}.`,
      ...(reason ? { disabled: true, reason } : {}),
    };
  }
  getSnapshot(): PoliticsSnapshot {
    this.sync();
    const s = this.state,
      d = this.data,
      c = d.cycle,
      status = c.status === 'resolved' ? 'resolved' : s.day < c.startDay ? 'upcoming' : 'open';
    const action = (
      id: string,
      label: string,
      detail: string,
      minutes: number,
      extra = '',
    ): OfficeChoice => {
      const reason = this.room(minutes) || extra;
      return { id, label, detail, ...(reason ? { disabled: true, reason } : {}) };
    };
    const result = d.history.find((v) => v.id === `contest-${c.id}`) ?? null,
      active = this.getEncounter();
    let candidates = this.candidates();
    if (result)
      candidates = candidates.map((candidate) => {
        const saved = result.scores.find((v) => v.id === candidate.id);
        return {
          ...candidate,
          score: saved?.score ?? candidate.score,
          breakdown: saved?.breakdown ?? candidate.breakdown,
          endorsedBy: result.endorsements
            .filter((e) => e.candidate === candidate.id)
            .map((e) => e.name),
          standing: candidate.id === result.winner ? 'Appointed Studio director' : 'Final result',
        };
      });
    return {
      day: s.day,
      time: time(s.minute),
      title: 'The Studio director appointment',
      status,
      cycle: c.id,
      startDay: c.startDay,
      endDay: c.endDay,
      deadline: `Day ${c.endDay} · 15:00`,
      daysRemaining: Math.max(0, c.endDay - s.day),
      briefing:
        status === 'resolved'
          ? (result?.body ?? 'The board has decided.')
          : status === 'upcoming'
            ? `A full five-day contest starts on Day ${c.startDay}. Your existing career is preserved.`
            : 'One director position, three candidates. Deliver useful work, prepare your pitch on three different days, earn endorsements and decide how to use what you hear. Scores are live; endorsements can change with trust.',
      applied: c.applied,
      platform: c.platform,
      preparation: c.preparation,
      evidence: c.evidence,
      actions: [
        action(
          'apply',
          'Apply for Studio director',
          'Put your name on the shortlist. 10 min.',
          10,
          c.applied ? 'Your application is already on the shortlist.' : '',
        ),
        action(
          'prepare',
          'Prepare your leadership pitch',
          `${c.preparation}/3 sessions completed. One session per day; 25 min and 6 energy.`,
          25,
          !c.applied
            ? 'Apply first.'
            : c.preparation >= 3
              ? 'Your three-part pitch is ready.'
              : c.preparationDays.includes(s.day)
                ? 'You prepared today. Let the work inform your next session.'
                : '',
        ),
        ...(['balanced', 'craft', 'growth'] as OfficePolicy[]).map((p) =>
          action(
            `platform-${p}`,
            p[0].toUpperCase() + p.slice(1),
            PLATFORMS[p],
            0,
            !c.applied ? 'Apply first.' : c.platform === p ? 'This is your current platform.' : '',
          ),
        ),
      ],
      candidates,
      endorsements: ENDORSERS.map((id) => {
        const candidate =
          result?.endorsements.find((e) => e.name === this.name(id))?.candidate ??
          this.endorsement(id);
        return {
          id,
          name: this.name(id),
          preference:
            id === 'jules'
              ? 'Fair workload. Balanced platform needs 45 trust; other platforms need 60.'
              : id === 'leon'
                ? 'Credible growth. Growth platform needs 45 trust; other platforms need 60.'
                : 'Delivery and judgment: 58 reputation, one pitch session and 25 relationship.',
          requested: c.endorsements[id].requested,
          candidate,
          status: result
            ? `${this.name(id)} endorsed ${this.name(candidate)} in the final vote.`
            : c.endorsements[id].requested
              ? `${this.name(candidate)} currently has ${this.name(id)}’s backing. It can change before the vote.`
              : 'You have not asked for an endorsement.',
          action: action(
            `endorsement-${id}`,
            `Ask ${this.name(id)}`,
            'Discuss your case for leadership. 15 min; support depends on earned trust.',
            15,
            !c.applied
              ? 'Apply first.'
              : c.endorsements[id].requested
                ? 'You have asked. Improve the work and trust; their final choice remains live.'
                : '',
          ),
        };
      }),
      clues: d.clues.map((clue) => {
        const def = CONVERSATIONS[clue.definition];
        return {
          id: clue.id,
          title: clue.title,
          body: clue.body,
          heardDay: clue.day,
          location: LOCATIONS[def.station],
          speakers: def.people.map((id) => this.name(id)),
          resolved: !!clue.choice,
          chosen: clue.choice || undefined,
          consequence: clue.consequence || undefined,
          choices: def.choices.map((choice) => this.choice(choice, clue)),
        };
      }),
      overheardToday: d.clues.filter((x) => x.day === s.day).length,
      listeningHint: active
        ? `A quiet conversation is happening near the ${LOCATIONS[active.station].toLowerCase()} until ${time(active.end)}. Walk over and choose Listen.`
        : status !== 'open'
          ? 'The next contest will bring new conversations.'
          : 'Keep an ear out in the studio, 09:45–11:55 and 12:45–14:55. Only conversations you actually hear enter your notebook.',
      activeEncounter: active,
      currentBoss: {
        id: d.director ?? 'boss',
        name: d.director ? this.name(d.director) : 'Morgan',
        policy: d.director ? d.directorPolicy : (s.officeLife?.policy ?? 'balanced'),
        detail:
          d.director === 'player'
            ? 'You lead the studio. Your appointment brings director pay and expanded management authority.'
            : d.director
              ? `${this.name(d.director)} runs the studio. Your earned specialist or management career remains intact.`
              : 'Morgan runs the studio while the board opens the director position.',
      },
      result,
      history: [...d.history].reverse(),
    };
  }
  act(action: PoliticsAction): ActionResult {
    if (!featureKnown(this.state, 'elections'))
      return fail('Talk with Theo first', 'The selection window starts after your conversation.');
    this.sync();
    const s = this.state,
      d = this.data,
      c = d.cycle;
    if (action.type === 'listen') {
      const nearby = this.nearby(action.position),
        e = this.getEncounter();
      if (!nearby || !e || nearby.encounterId !== action.encounterId)
        return fail(
          'Move closer to the conversation',
          'Listen while the colleagues are nearby, in the studio, during the conversation’s time window.',
        );
      const definition = this.definitionForEncounter(e.id),
        def = CONVERSATIONS[definition];
      d.clues.push({
        id: e.id,
        definition,
        cycle: c.id,
        day: s.day,
        title: def.title,
        body: this.transcript(definition),
        choice: '',
        consequence: '',
      });
      d.clues = d.clues.slice(-30);
      return {
        ok: true,
        title: def.title,
        message:
          'You heard the conversation. It is now in your private notebook; decide how to respond.',
      };
    }
    if (action.type === 'clue') {
      const clue = d.clues.find((v) => v.id === action.id);
      if (!clue)
        return fail(
          'You have not heard that',
          'Walk close enough to listen before using information.',
        );
      const choice = CONVERSATIONS[clue.definition].choices.find((v) => v.id === action.choice);
      if (!choice) return fail('Unknown response', 'Choose one of the responses in your notebook.');
      const view = this.choice(choice, clue);
      if (view.disabled) return fail('This response is unavailable', view.reason!);
      clue.choice = choice.id;
      clue.consequence = choice.consequence;
      c.evidence = clamp(c.evidence + (choice.evidence ?? 0), 0, 18);
      for (const [id, value] of Object.entries(choice.influence ?? {}))
        c.influence[id as 'maya' | 'theo'] = clamp(
          c.influence[id as 'maya' | 'theo'] + (value ?? 0),
          -20,
          20,
        );
      if (s.officeLife) {
        s.officeLife.morale = clamp(s.officeLife.morale + (choice.morale ?? 0));
        s.officeLife.confidence = clamp(s.officeLife.confidence + (choice.confidence ?? 0));
        s.officeLife.budget = clamp(s.officeLife.budget + (choice.budget ?? 0), 0, 2000);
      }
      for (const impact of choice.social ?? []) this.relation(impact.id, impact);
      this.note(
        `${clue.id}-choice`,
        clue.title,
        choice.consequence,
        (choice.social ?? []).map((v) => v.id),
      );
      return this.finish('A choice with consequences', choice.consequence, choice.minutes, {
        energy: choice.energy,
        reputation: choice.reputation,
      });
    }
    const minutes =
      action.type === 'apply'
        ? 10
        : action.type === 'prepare'
          ? 25
          : action.type === 'endorsement'
            ? 15
            : 0;
    const reason = this.room(minutes);
    if (reason) return fail('Campaign action unavailable', reason);
    if (action.type === 'apply') {
      if (c.applied) return fail('Already on the shortlist', 'Your application has been recorded.');
      c.applied = true;
      this.note(
        `contest-${c.id}-applied`,
        'Your name is on the shortlist',
        `${s.name} applied for Studio director with a ${c.platform} platform.`,
      );
      return this.finish(
        'Your name is in the running',
        'Build a case over the next five shifts. The board will compare your work, preparation, judgment and endorsements.',
        10,
      );
    }
    if (!c.applied)
      return fail('Apply first', 'Put your name on the shortlist before campaigning.');
    if (action.type === 'platform') {
      if (!['craft', 'balanced', 'growth'].includes(action.platform))
        return fail('Unknown platform', 'Choose craft, balanced or growth.');
      if (c.platform === action.platform)
        return fail('That is your current platform', 'Your pitch already follows this platform.');
      c.platform = action.platform;
      return this.finish(
        'Your platform is clear',
        PLATFORMS[c.platform] +
          ' Endorsers will weigh the platform against your working relationship.',
      );
    }
    if (action.type === 'prepare') {
      if (c.preparation >= 3 || c.preparationDays.includes(s.day))
        return fail(
          'Give the pitch room to develop',
          c.preparation >= 3
            ? 'Your three-part pitch is ready.'
            : 'One preparation session per day. Return tomorrow with more experience.',
        );
      c.preparation++;
      c.preparationDays.push(s.day);
      return this.finish(
        `Pitch session ${c.preparation}/3`,
        `You prepared ${['a concrete leadership problem', 'a plan with owners and tradeoffs', 'a short, defensible final presentation'][c.preparation - 1]}. +6 points of preparation.`,
        25,
        { energy: -6 },
      );
    }
    if (action.type === 'endorsement') {
      if (!ENDORSERS.includes(action.npcId))
        return fail('Unknown endorser', 'Ask Jules, Leon or Morgan.');
      const request = c.endorsements[action.npcId];
      if (request.requested)
        return fail(
          'They heard your case',
          'Their support remains tied to your platform, evidence and trust.',
        );
      request.requested = true;
      request.pledged = this.endorsement(action.npcId);
      return this.finish(
        `${this.name(action.npcId)} gives you an answer`,
        request.pledged === 'player'
          ? `“I am backing you today. Keep showing the judgment you described.” ${this.name(action.npcId)}’s endorsement adds 7 points, but it can change before the vote.`
          : `“I am backing ${this.name(request.pledged)} right now. I need more confidence in your ${action.npcId === 'boss' ? 'work and preparation' : 'platform and our working relationship'}.” Their final decision remains live.`,
        15,
      );
    }
    return fail('Unknown campaign action', 'Choose an action from the promotion app.');
  }
}
