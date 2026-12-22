import { featureKnown } from './discovery.ts';
import { firstDayActive } from './first-day.ts';
import {
  type FloorData,
  type FloorEvent,
  type FloorPerson,
  type FloorPuzzle,
  type FloorScenario,
  type FloorStation,
  type FloorUpgrade,
  floorWorkPenalty,
  sanitizeFloor,
} from './floor-state.ts';
import type { ActionResult, GameState, Simulation } from './simulation.ts';
import { captureOffice, rememberOffice } from './world-reactions.ts';
export const FLOOR_STATIONS: Record<FloorStation, { x: number; z: number; name: string }> = {
  desk: { x: -4.8, z: 1.55, name: 'Your desk' },
  printer: { x: 8.6, z: 1.05, name: 'Print station' },
  archive: { x: 0.6, z: -6.35, name: 'The archive' },
  meeting: { x: 6.1, z: -1.45, name: 'Meeting room' },
  water: { x: -10.1, z: 2.8, name: 'Water cooler' },
  coffee: { x: -8.25, z: 5.55, name: 'Coffee bar' },
};
export interface FloorDefinition {
  id: FloorScenario;
  title: string;
  body: string;
  npcId: FloorPerson;
  source: FloorStation;
  target: FloorStation;
  item: string;
  steps: [string, string, string];
  puzzle: FloorPuzzle;
  window: number;
  upgrade: FloorUpgrade;
  success: string;
  miss: string;
}
export const FLOOR_DEFINITIONS: FloorDefinition[] = [
  {
    id: 'projector',
    title: 'The screen goes dark',
    body: 'Maya has a client presentation coming up. The projector has lost its signal, and the spare adapter is in the archive.',
    npcId: 'maya',
    source: 'archive',
    target: 'meeting',
    item: 'spare display adapter',
    steps: [
      'Pick up the spare display adapter',
      'Carry the adapter to the meeting room',
      'Restore the projector circuit',
    ],
    puzzle: 'circuit',
    window: 130,
    upgrade: 'utility-kit',
    success:
      'Maya can rehearse on a working screen. You made the meeting easier before anyone entered it.',
    miss: 'Maya shares from a laptop. The meeting continues, but the client notices the difficult start.',
  },
  {
    id: 'printer',
    title: 'The print queue is piling up',
    body: 'Jules found a torn roller feeding the same page twice. A maintenance cartridge is waiting in the archive.',
    npcId: 'jules',
    source: 'archive',
    target: 'printer',
    item: 'maintenance cartridge',
    steps: [
      'Collect the maintenance cartridge',
      'Install the cartridge at the printer',
      'Calibrate the feed sequence',
    ],
    puzzle: 'sequence',
    window: 120,
    upgrade: 'print-care',
    success: 'Clean pages slide into the tray. Jules clears the backlog and remembers who helped.',
    miss: 'Jules reroutes the urgent copies. Work still goes ahead; the extra coordination tires the team.',
  },
  {
    id: 'client-pack',
    title: 'The wrong deck is on the agenda',
    body: 'Leon spotted an outdated presentation in the meeting queue. Your desk has the approved brief, but someone must carry it over and verify the transfer.',
    npcId: 'leon',
    source: 'desk',
    target: 'meeting',
    item: 'approved presentation drive',
    steps: [
      'Collect the approved presentation drive',
      'Bring the current deck to the meeting room',
      'Lock onto the correct presentation signal',
    ],
    puzzle: 'signal',
    window: 110,
    upgrade: 'safe-backup',
    success:
      'The client sees the approved story. Leon credits your careful handover instead of improvising around stale numbers.',
    miss: 'Leon corrects the slides live. The honest recovery works, but client confidence takes a small hit.',
  },
  {
    id: 'archive',
    title: 'A delivery has lost its labels',
    body: 'Theo needs the signed research records before the review. The replacement index is at your desk; the archive trays need to be matched again.',
    npcId: 'theo',
    source: 'desk',
    target: 'archive',
    item: 'replacement archive index',
    steps: [
      'Collect the replacement index',
      'Carry the index to the archive',
      'Rebuild the record sequence',
    ],
    puzzle: 'sequence',
    window: 150,
    upgrade: 'safe-backup',
    success:
      'Every record has a home again. Theo can trace the numbers instead of trusting a guess.',
    miss: 'Theo reconstructs a minimal audit trail. It takes extra effort, and the office feels less reliable.',
  },
  {
    id: 'water',
    title: 'A puddle beside the cooler',
    body: 'Jules taped off the drip. There is a replacement valve in the archive. The cooler can return to service after its pressure circuit is checked.',
    npcId: 'jules',
    source: 'archive',
    target: 'water',
    item: 'replacement cooler valve',
    steps: [
      'Collect the replacement valve',
      'Fit the valve at the water cooler',
      'Balance the cooler circuit',
    ],
    puzzle: 'circuit',
    window: 140,
    upgrade: 'utility-kit',
    success: 'The drip stops and the cooler hums quietly. Jules removes the warning sign.',
    miss: 'Facilities isolates the cooler and leaves bottled water. Nobody is blocked, but the temporary setup adds friction.',
  },
  {
    id: 'coffee',
    title: 'The coffee machine keeps cutting out',
    body: 'Theo has located a spare controller in the archive. Replace it at the coffee bar, then tune the sensor until the machine holds a steady signal.',
    npcId: 'theo',
    source: 'archive',
    target: 'coffee',
    item: 'coffee sensor controller',
    steps: [
      'Collect the spare sensor controller',
      'Fit the controller at the coffee bar',
      'Tune a steady sensor signal',
    ],
    puzzle: 'signal',
    window: 125,
    upgrade: 'print-care',
    success: 'A steady green light. The next person in line gets a quiet, uncomplicated break.',
    miss: 'The team uses the kettle. The day carries on, although the small inconvenience leaves everyone a little more tired.',
  },
];
export const FLOOR_UPGRADES = [
  {
    id: 'print-care' as FloorUpgrade,
    title: 'A proper maintenance kit',
    description:
      'Labeled spare parts for the printer and coffee machine. Their incidents allow 30 extra minutes and use easier calibration.',
    stations: ['printer', 'coffee'],
  },
  {
    id: 'safe-backup' as FloorUpgrade,
    title: 'A dependable backup station',
    description:
      'Versioned files and a clear archive index. Data incidents allow 30 extra minutes and use easier verification.',
    stations: ['desk', 'archive'],
  },
  {
    id: 'utility-kit' as FloorUpgrade,
    title: 'Tools where people need them',
    description:
      'A visible repair cart for the projector and cooler. Utility incidents allow 30 extra minutes and use easier calibration.',
    stations: ['meeting', 'water'],
  },
];
const NAMES: Record<FloorPerson, string> = {
  maya: 'Maya',
  theo: 'Theo',
  jules: 'Jules',
  leon: 'Leon',
};
const TIERS = [
  { tier: 1, successes: 2, xp: 135, title: 'Trusted fixer' },
  { tier: 2, successes: 5, xp: 610, title: 'Floor lead' },
  { tier: 3, successes: 9, xp: 980, title: 'A floor worth leading' },
];
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const fail = (title: string, message: string): ActionResult => ({ ok: false, title, message });
type Point = { x: number; z: number };
export type FloorAction =
  | { type: 'step'; eventId: string; position: Point; department: string }
  | { type: 'repair'; eventId: string; quality: number; position: Point; department: string }
  | {
      type: 'help';
      eventId: string;
      npcId: FloorPerson;
      mode: 'carry' | 'extend';
      payment: 'budget' | 'favor';
    }
  | { type: 'upgrade'; id: FloorUpgrade };
export class FloorEngine {
  private syncing = false;
  private sim: Simulation;
  constructor(sim: Simulation) {
    this.sim = sim;
    this.state.floor = sanitizeFloor(
      this.state.floor,
      sim.state.day,
      sim.state.phase,
      sim.state.minute,
    );
    this.sync();
  }
  private get state() {
    return this.sim.state as GameState & { floor?: FloorData };
  }
  get data(): FloorData {
    if (!this.state.floor) {
      this.state.floor = sanitizeFloor(
        undefined,
        this.state.day,
        this.state.phase,
        this.state.minute,
      );
    }
    return this.state.floor;
  }
  private definition(e: FloorEvent) {
    return FLOOR_DEFINITIONS.find((d) => d.id === e.scenario)!;
  }
  private note(id: string, title: string, body: string) {
    const d = this.data,
      s = this.state;
    if (d.notices.some((n) => n.id === id)) return;
    d.notices.push({ id, day: s.day, minute: s.minute, title, body });
    d.notices = d.notices.slice(-36);
  }
  private relation(npcId: FloorPerson, amount: number, trust: number) {
    const s = this.state,
      c = s.officeLife?.colleagues[npcId];
    s.relations[npcId] = clamp((s.relations[npcId] ?? 20) + amount);
    if (c) {
      c.trust = clamp(c.trust + trust);
      c.observedRelation = s.relations[npcId];
      c.mood = clamp(c.mood + amount);
    }
  }
  private release(e: FloorEvent) {
    if (e.assistant) {
      const c = this.state.officeLife?.colleagues[e.assistant.npcId];
      if (c) c.workload = clamp(c.workload - 12);
      e.assistant = null;
    }
  }
  private finishEvent(e: FloorEvent, resolved: boolean, quality = 0): ActionResult {
    const d = this.data,
      s = this.state,
      def = this.definition(e);
    if (d.active?.id !== e.id || d.history.some((h) => h.id === e.id))
      return fail('Already handled', 'This incident has already been settled.');
    const before = captureOffice(s);
    this.release(e);
    d.active = null;
    d.nextSpawn = Math.min(1021, s.minute + (resolved ? 65 : 45));
    d.history.push({
      id: e.id,
      day: e.day,
      scenario: e.scenario,
      outcome: resolved ? 'resolved' : 'missed',
      attempts: e.attempts,
      quality,
    });
    d.history = d.history.slice(-40);
    const body = resolved ? def.success : def.miss;
    if (resolved) {
      d.successes++;
      d.servicePoints++;
      d.serviceHealth = clamp(d.serviceHealth + 13, 25, 100);
      this.relation(def.npcId, 4, 3);
      if (s.officeLife) s.officeLife.confidence = clamp(s.officeLife.confidence + 2);
      if (s.pressure) {
        s.pressure.standing = clamp(s.pressure.standing + 1);
        s.pressure.fatigue = clamp(s.pressure.fatigue + 1);
      }
    } else {
      d.misses++;
      d.serviceHealth = clamp(d.serviceHealth - 9, 25, 100);
      this.relation(def.npcId, -1, -1);
      if (s.officeLife) s.officeLife.confidence = clamp(s.officeLife.confidence - 2);
      if (s.pressure) {
        s.pressure.standing = clamp(s.pressure.standing - 2);
        s.pressure.fatigue = clamp(s.pressure.fatigue + 3);
      }
    }
    this.note(
      `${e.id}-${resolved ? 'resolved' : 'missed'}`,
      resolved ? 'Back in working order' : 'A temporary workaround',
      body,
    );
    const result = this.sim.applyOfficeImpact(
      resolved ? { xp: 20 + Math.round(quality * 10), stress: -4, reputation: 1 } : { stress: 3 },
      resolved ? 'You made the office work' : 'The team found a workaround',
      `${body} ${resolved ? '+1 service point; +4 relationship; +3 trust.' : 'Service health −9. Normal work remains available.'}`,
    );
    rememberOffice(
      s,
      before,
      `${def.title} — ${resolved ? 'repair completed' : 'deadline missed'}`,
      body,
    );
    if (resolved) result.quality = quality;
    return result;
  }
  sync(): void {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const d = this.data,
        s = this.state;
      // Let new players find their feet before introducing a timed repair.
      if (firstDayActive(s.firstDay) || !featureKnown(s, 'equipment')) {
        d.nextSpawn = Math.max(d.nextSpawn, s.minute + 3);
        d.lastMinute = s.minute;
        return;
      }
      if (d.day !== s.day) {
        if (d.active) this.finishEvent(d.active, false);
        d.day = s.day;
        d.phase = s.phase;
        d.spawned = 0;
        d.seenToday = [];
        d.nextSpawn = s.minute <= 880 ? s.minute + 3 : 1021;
        d.serviceHealth = clamp(d.serviceHealth + 5, 25, 100);
      }
      if (s.phase !== 'office') {
        if (d.active) this.finishEvent(d.active, false);
        d.phase = s.phase;
        d.lastMinute = s.minute;
        return;
      }
      d.phase = s.phase;
      const e = d.active;
      if (e?.assistant && e.assistant.due <= s.minute && e.assistant.due < e.deadline) {
        const helper = { ...e.assistant };
        this.release(e);
        if (helper.mode === 'carry' && e.step === helper.step && e.step < 2) {
          e.step = (e.step + 1) as 1 | 2;
          this.note(
            `${e.id}-helper-done`,
            `${NAMES[helper.npcId]} handled the handover`,
            e.step === 1
              ? `The ${this.definition(e).item} is collected and ready for you to carry.`
              : 'The parts are in place. You can do the final calibration.',
          );
        } else {
          e.deadline = Math.min(1015, e.deadline + 35);
          this.note(
            `${e.id}-helper-done`,
            `${NAMES[helper.npcId]} bought you some time`,
            'The team coordinated a workaround. The incident deadline moves 35 minutes later, no later than 16:55.',
          );
        }
      }
      if (d.active && s.minute >= d.active.deadline) this.finishEvent(d.active, false);
      // New incidents start at the observed present, even after a large time jump. No catch-up cascade.
      if (!d.active && s.minute >= d.nextSpawn && s.minute <= 880 && d.spawned < this.dailyLimit) {
        const candidates = FLOOR_DEFINITIONS.filter((def) => !d.seenToday.includes(def.id));
        const hash = Math.abs(Math.imul(s.seed ^ Math.imul(s.day, 937), 31) + d.spawned * 137);
        const def =
            d.serial === 0
              ? FLOOR_DEFINITIONS.find((d) => d.id === 'printer')!
              : candidates[hash % candidates.length],
          improved = d.upgrades.includes(def.upgrade);
        d.spawned++;
        d.serial++;
        d.seenToday.push(def.id);
        d.active = {
          id: `floor-${s.day}-${d.serial}`,
          day: s.day,
          scenario: def.id,
          started: s.minute,
          deadline: Math.min(1015, s.minute + def.window + (improved ? 30 : 0)),
          step: 0,
          attempts: 0,
          helpUsed: false,
          assistant: null,
          seed: hash % 2147483647,
        };
        this.note(
          `${d.active.id}-open`,
          `${NAMES[def.npcId]}: ${def.title}`,
          `${def.body} Start at ${FLOOR_STATIONS[def.source].name}.`,
        );
      }
      const live = d.active;
      if (
        live &&
        !live.helpUsed &&
        live.step > 0 &&
        d.successes > 0 &&
        s.minute + 30 < live.deadline
      ) {
        const colleague = (
          [this.definition(live).npcId, ...Object.keys(NAMES)] as FloorPerson[]
        ).find((id) => (s.officeLife?.colleagues[id]?.trust ?? 0) >= 60 && !this.helperReason(id));
        if (colleague) {
          live.helpUsed = true;
          live.assistant = {
            npcId: colleague,
            mode: 'extend',
            due: s.minute + 30,
            step: live.step,
            station: this.definition(live).target,
            payment: 'initiative',
          };
          s.officeLife!.colleagues[colleague].workload = clamp(
            s.officeLife!.colleagues[colleague].workload + 12,
          );
          this.note(
            `${live.id}-initiative`,
            `${NAMES[colleague]} notices your effort`,
            '“You have helped us before. I will cover the room while you fix this.” They reserve thirty minutes of their own schedule to secure a deadline extension.',
          );
        }
      }
      d.lastMinute = s.minute;
    } finally {
      this.syncing = false;
    }
  }
  private currentStation(e: FloorEvent): FloorStation {
    const def = this.definition(e);
    return e.step === 0 ? def.source : def.target;
  }
  private near(e: FloorEvent, position: Point, department: string) {
    const target = FLOOR_STATIONS[this.currentStation(e)];
    return (
      department === 'studio' &&
      Number.isFinite(position?.x) &&
      Number.isFinite(position?.z) &&
      Math.hypot(position.x - target.x, position.z - target.z) <= 2
    );
  }
  private spend(result: ActionResult, minutes: number) {
    const end = this.sim.tick(minutes);
    this.sync();
    if (end?.summary) {
      result.summary = end.summary;
      result.message += ' Your shift is complete.';
    }
    return result;
  }
  private helperReason(npcId: FloorPerson): string {
    const s = this.state,
      c = s.officeLife?.colleagues[npcId];
    if (!c) return 'Get to know this colleague first.';
    if (c.trust < 40) return 'Needs 40 trust.';
    if (c.workload > 82) return 'Already overloaded.';
    if (
      s.officeLife?.delegated.some((j) => j.npcId === npcId && j.status === 'working') ||
      s.pressure?.jobs.some((j) => j.npcId === npcId && j.status === 'working')
    )
      return 'Already responsible for another delivery.';
    return '';
  }
  act(action: FloorAction): ActionResult {
    if (!featureKnown(this.state, 'equipment'))
      return fail(
        'Talk with Jules first',
        'No repair deadline is running until Jules introduces the equipment.',
      );
    this.sync();
    const d = this.data,
      s = this.state;
    if (s.phase !== 'office')
      return fail(
        'The floor is closed',
        'Take care of your evening. The next shift brings new opportunities.',
      );
    if (action.type === 'upgrade') {
      const upgrade = FLOOR_UPGRADES.find((u) => u.id === action.id);
      if (!upgrade)
        return fail('Unknown improvement', 'Choose one of the three floor improvements.');
      if (d.upgrades.includes(action.id))
        return fail('Already installed', 'This improvement is already helping the floor.');
      if (this.tier < 1)
        return fail(
          'Earn the team’s confidence',
          'Resolve two incidents or reach 135 career XP to unlock improvements.',
        );
      if (d.servicePoints < 2)
        return fail('Two service points needed', 'Each resolved incident earns one service point.');
      if (s.minute + 8 > 1020)
        return fail('Install it next shift', 'An installation needs eight minutes.');
      d.upgrades.push(action.id);
      d.servicePoints -= 2;
      d.serviceHealth = clamp(d.serviceHealth + 8, 25, 100);
      if (d.active && this.definition(d.active).upgrade === action.id)
        d.active.deadline = Math.min(1015, d.active.deadline + 30);
      this.note(`upgrade-${action.id}`, upgrade.title, upgrade.description);
      return this.spend(
        {
          ok: true,
          title: 'An office that learns',
          message: `${upgrade.description} Two service points spent; service health +8.`,
        },
        8,
      );
    }
    const e = d.active;
    if (!e || e.id !== action.eventId)
      return fail('This situation has moved on', 'Check the current incident before acting.');
    const def = this.definition(e);
    if (action.type === 'help') {
      if (e.helpUsed)
        return fail('Help is already arranged', 'Each incident supports one request for help.');
      if (!Object.hasOwn(NAMES, action.npcId))
        return fail('Choose a colleague', 'Ask someone on your floor.');
      const reason = this.helperReason(action.npcId);
      if (reason) return fail(`${NAMES[action.npcId]} cannot help yet`, reason);
      if (action.mode !== 'carry' && action.mode !== 'extend')
        return fail('Choose a clear request', 'Ask for a handover or more time.');
      if (action.mode === 'carry' && e.step === 2)
        return fail(
          'The repair is yours',
          'All materials are in place. Ask for a deadline extension instead.',
        );
      if (s.minute + 12 >= e.deadline)
        return fail(
          'There is not enough time',
          'Your colleague needs twelve minutes to reach the station and help.',
        );
      if (action.payment === 'budget') {
        if ((s.officeLife?.budget ?? 0) < 8)
          return fail(
            'Team budget is short',
            'This request uses $8 of team budget. You can ask for a favor instead.',
          );
        s.officeLife!.budget -= 8;
      } else if (action.payment === 'favor') {
        this.relation(action.npcId, -3, -1);
      } else return fail('Choose how to arrange it', 'Use team budget or ask for a favor.');
      e.helpUsed = true;
      e.assistant = {
        npcId: action.npcId,
        mode: action.mode,
        due: s.minute + 12,
        step: e.step,
        station: this.currentStation(e),
        payment: action.payment,
      };
      s.officeLife!.colleagues[action.npcId].workload = clamp(
        s.officeLife!.colleagues[action.npcId].workload + 12,
      );
      this.note(
        `${e.id}-helper`,
        `${NAMES[action.npcId]} is on the way`,
        `${action.mode === 'carry' ? 'They will complete the next collection or delivery step.' : 'They will coordinate 35 extra minutes.'} Their capacity is reserved until this handover ends.`,
      );
      return {
        ok: true,
        title: 'You have backup',
        message: `${NAMES[action.npcId]} will help in twelve game minutes. ${action.payment === 'budget' ? '$8 of team budget used.' : 'A favor costs 3 relationship and 1 trust.'}`,
      };
    }
    if (!this.near(e, action.position, action.department))
      return fail(
        'Get close to the station',
        `Walk to ${FLOOR_STATIONS[this.currentStation(e)].name} on the studio floor.`,
      );
    if (e.assistant?.mode === 'carry')
      return fail(
        'Your colleague is handling that',
        `${NAMES[e.assistant.npcId]} will finish this step in ${Math.max(0, Math.ceil(e.assistant.due - s.minute))} game minutes. You can work on something else.`,
      );
    if (action.type === 'step') {
      if (e.step === 2)
        return fail('Ready for calibration', 'Complete the repair puzzle to finish this incident.');
      if (s.minute + 4 >= e.deadline)
        return fail(
          'Too late for a careful handover',
          'The four-minute handover would miss the incident deadline.',
        );
      e.step = (e.step + 1) as 1 | 2;
      const result = this.sim.applyOfficeImpact(
        { energy: -1 },
        e.step === 1 ? 'You have the parts' : 'Everything is in place',
        e.step === 1
          ? `Carry the ${def.item} to ${FLOOR_STATIONS[def.target].name}.`
          : 'Complete the calibration here. A score of at least 65% restores service.',
      );
      return this.spend(result, 4);
    }
    if (e.step !== 2)
      return fail(
        'Prepare the repair first',
        'Collect the item and deliver it before opening the calibration.',
      );
    if (!Number.isFinite(action.quality) || action.quality < 0 || action.quality > 1)
      return fail('Invalid calibration', 'Try the puzzle again with a complete result.');
    if (s.minute + 7 >= e.deadline)
      return fail(
        'The window is closing',
        'Calibration needs seven minutes before the incident deadline.',
      );
    e.attempts = Math.min(99, e.attempts + 1);
    if (action.quality < 0.65) {
      d.serviceHealth = clamp(d.serviceHealth - 2, 25, 100);
      if (s.pressure) s.pressure.fatigue = clamp(s.pressure.fatigue + 1);
      this.note(
        `${e.id}-attempt-${e.attempts}`,
        'A calibration that needs another pass',
        'The test did not hold. You can retry at this station; each attempt uses seven minutes and a little energy.',
      );
      return this.spend(
        this.sim.applyOfficeImpact(
          { energy: -2, stress: 2 },
          'Not stable yet',
          'Reach 65% to restore service. Materials remain in place; retry here. Seven minutes spent.',
        ),
        7,
      );
    }
    // Settle first, then advance time: callbacks cannot pay the same incident twice.
    const result = this.finishEvent(e, true, Math.round(action.quality * 100) / 100);
    return this.spend(result, 7);
  }
  private puzzleDifficulty(upgrade: FloorUpgrade): 'relaxed' | 'standard' | 'demanding' {
    const current = this.state.pressure?.difficulty ?? 'standard';
    return this.data.upgrades.includes(upgrade)
      ? current === 'demanding'
        ? 'standard'
        : 'relaxed'
      : current;
  }
  private get tier() {
    return TIERS.filter((t) => this.data.successes >= t.successes || this.state.xp >= t.xp).length;
  }
  private get dailyLimit() {
    return this.tier >= 1 && this.state.day % 3 === 0 ? 3 : 2;
  }
  getSnapshot() {
    this.sync();
    const d = this.data,
      s = this.state,
      e = d.active,
      def = e ? this.definition(e) : null;
    const active =
      e && def
        ? {
            ...e,
            title: def.title,
            body: def.body,
            npcId: def.npcId,
            speaker: NAMES[def.npcId],
            remaining: Math.max(0, Math.ceil(e.deadline - s.minute)),
            station: this.currentStation(e),
            source: def.source,
            target: def.target,
            stationName: FLOOR_STATIONS[this.currentStation(e)].name,
            instruction: def.steps[e.step],
            item: def.item,
            carrying: e.step === 1,
            puzzle: {
              kind: def.puzzle,
              seed: e.seed,
              difficulty: this.puzzleDifficulty(def.upgrade),
              threshold: 0.65,
            },
            assistant: e.assistant
              ? {
                  ...e.assistant,
                  name: NAMES[e.assistant.npcId],
                  remaining: Math.max(0, Math.ceil(e.assistant.due - s.minute)),
                }
              : null,
          }
        : null;
    return {
      active,
      serviceHealth: Math.round(d.serviceHealth),
      servicePoints: d.servicePoints,
      successes: d.successes,
      misses: d.misses,
      tier: this.tier,
      tierTitle: this.tier ? TIERS[this.tier - 1].title : 'Make your mark',
      nextTier: TIERS[this.tier] ?? null,
      workPenalty: floorWorkPenalty(d),
      upgrades: FLOOR_UPGRADES.map((u) => ({
        ...u,
        detail: u.description,
        cost: 2,
        owned: d.upgrades.includes(u.id),
        available: this.tier >= 1 && d.servicePoints >= 2 && !d.upgrades.includes(u.id),
        reason: d.upgrades.includes(u.id)
          ? 'Already installed.'
          : this.tier < 1
            ? 'Resolve two incidents or earn 135 XP.'
            : d.servicePoints < 2
              ? 'Needs two service points.'
              : '',
      })),
      helpers: (Object.keys(NAMES) as FloorPerson[]).map((npcId) => ({
        npcId,
        name: NAMES[npcId],
        trust: Math.round(s.officeLife?.colleagues[npcId]?.trust ?? 0),
        available: !!e && !e.helpUsed && !this.helperReason(npcId) && s.minute + 12 < e.deadline,
        reason: !e
          ? 'No active incident.'
          : e.helpUsed
            ? 'Help already arranged.'
            : s.minute + 12 >= e.deadline
              ? 'Not enough time for a handover.'
              : this.helperReason(npcId),
        budgetAvailable: (s.officeLife?.budget ?? 0) >= 8,
        budgetCost: 8,
        favorCost: { relationship: 3, trust: 1 },
        minutes: 12,
        modes: e?.step === 2 ? (['extend'] as const) : (['carry', 'extend'] as const),
      })),
      notices: d.notices.map((n) => ({ ...n })),
      history: d.history.map((h) => ({ ...h })),
      nextIncidentIn:
        !e && d.spawned < this.dailyLimit && d.nextSpawn <= 880
          ? Math.max(0, Math.ceil(d.nextSpawn - s.minute))
          : null,
    };
  }
  getScene() {
    const snap = this.getSnapshot(),
      a = snap.active,
      def = a ? FLOOR_DEFINITIONS.find((d) => d.id === a.scenario)! : null;
    return {
      active:
        a && def
          ? {
              id: a.id,
              station: a.station,
              source: def.source,
              target: def.target,
              step: a.step,
              severity: a.remaining < 30 ? ('urgent' as const) : ('attention' as const),
              npcId: a.npcId,
              assistant: a.assistant,
              carrying: a.carrying,
            }
          : null,
      serviceHealth: snap.serviceHealth,
      tier: snap.tier,
      upgrades: this.data.upgrades.slice(),
    };
  }
}
