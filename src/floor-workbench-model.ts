export type WorkbenchKind = 'circuit' | 'sequence' | 'signal';
export type WorkbenchDifficulty = 'relaxed' | 'standard' | 'demanding';
export type CircuitPlug = { id: string; name: string; channel: string; frequency: number };
export type CircuitPort = { id: string; label: string; channel: string; min: number; max: number };
export type SequenceCard = { id: string; title: string; detail: string; art: number };
export type SignalReadings = [number, number, number];

export function workbenchRandom(seed: number) {
  let value = (Number.isFinite(seed) ? Math.trunc(seed) : 1) >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function makeCircuit(seed: number, difficulty: WorkbenchDifficulty) {
  const random = workbenchRandom(seed);
  const count = difficulty === 'relaxed' ? 3 : difficulty === 'demanding' ? 5 : 4;
  const channels = ['VIDEO', 'AUDIO', 'DATA'];
  const names = [
    'Main projector',
    'Room microphone',
    'Presenter laptop',
    'Lobby display',
    'Backup microphone',
  ];
  const plugs: CircuitPlug[] = Array.from({ length: count }, (_, i) => ({
    id: `plug-${i}`,
    name: names[i],
    channel: channels[i % 3],
    frequency: 24 + i * 19 + Math.floor(random() * 8),
  }));
  const ports: CircuitPort[] = plugs.map((plug, i) => ({
    id: `port-${i}`,
    label: '',
    channel: plug.channel,
    min: plug.frequency - 3,
    max: plug.frequency + 3,
  }));
  // Unused ports appear plausible, but use the wrong protocol for the nearby frequency.
  ports.push(
    ...plugs.slice(0, 2).map((plug, i) => ({
      id: `spare-${i}`,
      label: '',
      channel: channels[(i + 1) % 3],
      min: plug.frequency - 3,
      max: plug.frequency + 3,
    })),
  );
  const ordered = shuffled(ports, random).map((port, i) => ({ ...port, label: `P${i + 1}` }));
  return { plugs: shuffled(plugs, random), ports: ordered };
}
export function circuitFits(plug: CircuitPlug, port: CircuitPort): boolean {
  return plug.channel === port.channel && plug.frequency >= port.min && plug.frequency <= port.max;
}
export function circuitErrors(
  plugs: CircuitPlug[],
  ports: CircuitPort[],
  connections: Record<string, string>,
): string[] {
  const assigned = new Set<string>();
  return plugs.flatMap((plug) => {
    const port = ports.find((item) => item.id === connections[plug.id]);
    if (!port) return [`${plug.name} is not connected.`];
    if (assigned.has(port.id)) return [`${port.label} already carries another feed.`];
    assigned.add(port.id);
    if (!circuitFits(plug, port))
      return [`${plug.name}: ${port.label} needs ${port.channel}, ${port.min}–${port.max} kHz.`];
    return [];
  });
}

const DECKS = [
  [
    ['The question', 'Why do clients leave after onboarding?'],
    ['What we measured', '120 client journeys · 4 weeks'],
    ['The evidence', '68% stop before the first shared workspace.'],
    ['The turning point', 'Teams with a guide activate twice as often.'],
    ['Our proposal', 'Offer a guided first workspace.'],
    ['The trade-off', 'One specialist · two-week pilot'],
    ['The next step', 'Approve the pilot and name an owner.'],
  ],
  [
    ['The promise', 'Make the client handoff feel effortless.'],
    ['The baseline', 'Average transfer: 3 days · 4 contacts'],
    ['The friction', 'Most delays happen before ownership is clear.'],
    ['The insight', 'One visible owner removes a full day.'],
    ['The new route', 'Assign a named owner before kickoff.'],
    ['The safeguard', 'Keep a backup contact for every handoff.'],
    ['The launch', 'Try the route with the next five clients.'],
  ],
  [
    ['What happened', 'The shared presentation went offline.'],
    ['The timeline', '09:10 upload · 09:24 first error'],
    ['The evidence', 'The source file survived; the link expired.'],
    ['The cause', 'A temporary link reached the final deck.'],
    ['The repair', 'Publish one permanent source of truth.'],
    ['The prevention', 'Check permissions before every handoff.'],
    ['The commitment', 'Assign a reviewer and verify tomorrow.'],
  ],
] as const;
export function makeSequence(seed: number, difficulty: WorkbenchDifficulty) {
  const random = workbenchRandom(seed);
  const deck = DECKS[Math.floor(random() * DECKS.length)];
  const count = difficulty === 'relaxed' ? 5 : difficulty === 'demanding' ? 7 : 6;
  const chosen =
    count === 5 ? [0, 2, 3, 4, 6] : count === 6 ? [0, 1, 2, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6];
  const letters = shuffled(['A', 'B', 'C', 'D', 'E', 'F', 'G'], random);
  const ordered: SequenceCard[] = chosen.map((index, i) => ({
    id: letters[i],
    title: deck[index][0],
    detail: deck[index][1],
    art: index,
  }));
  let cards = shuffled(ordered, random);
  if (cards.every((card, i) => card.id === ordered[i].id)) cards = [...cards.slice(1), cards[0]];
  const clues = [`Open with “${ordered[0].title}”; close with “${ordered.at(-1)!.title}”.`];
  for (let i = 1; i < ordered.length - 1; i++)
    clues.push(`“${ordered[i].title}” goes directly before “${ordered[i + 1].title}”.`);
  return { cards, correct: ordered.map((card) => card.id), clues: shuffled(clues, random) };
}
export function sequenceErrors(order: string[], correct: string[]): number {
  if (order.length !== correct.length || new Set(order).size !== correct.length)
    return correct.length;
  return order.reduce((sum, id, index) => sum + Number(id !== correct[index]), 0);
}

export function readSignal(values: readonly number[]): SignalReadings {
  return [values[0] + values[2] / 4, values[1] - values[0] / 5, values[2] + values[1] / 5];
}
export function makeSignal(seed: number, difficulty: WorkbenchDifficulty) {
  const random = workbenchRandom(seed);
  const solution = Array.from({ length: 3 }, () => 24 + Math.floor(random() * 49));
  const targets = readSignal(solution);
  const tolerance = difficulty === 'relaxed' ? 6 : difficulty === 'demanding' ? 2.5 : 4;
  const initial = solution.map((value, i) => Math.max(5, Math.min(95, value + (i % 2 ? 24 : -22))));
  return { solution, targets, tolerance, initial };
}
export function signalAligned(
  readings: readonly number[],
  targets: readonly number[],
  tolerance: number,
): boolean {
  return readings.every(
    (value, i) => Number.isFinite(value) && Math.abs(value - targets[i]) <= tolerance + 0.000001,
  );
}
export function signalPrecision(
  readings: readonly number[],
  targets: readonly number[],
  tolerance: number,
): number {
  return Math.max(
    0,
    1 -
      readings.reduce((sum, value, i) => sum + Math.abs(value - targets[i]) / tolerance, 0) /
        readings.length,
  );
}
export function workbenchQuality(mistakes: number, precision = 1): number {
  return (
    Math.round(
      Math.max(
        0.65,
        Math.min(
          1,
          0.86 + 0.14 * Math.max(0, Math.min(1, precision)) - Math.max(0, mistakes) * 0.055,
        ),
      ) * 100,
    ) / 100
  );
}
