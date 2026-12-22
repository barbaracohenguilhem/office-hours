import type { GameState } from './simulation.ts';

export interface WorldReaction {
  id: string;
  day: number;
  target: string;
  speaker: string;
  cause: string;
  detail: string;
  line: string;
  metric: 'trust' | 'morale' | 'standing';
  delta: number;
  read: boolean;
}
export interface WorldReactions {
  entries: WorldReaction[];
  serial: number;
}
const IDS = ['maya', 'theo', 'jules', 'leon'];
const text = (v: unknown, max = 700) =>
  typeof v === 'string'
    ? Array.from(v, (ch) => (ch.charCodeAt(0) > 0x1f && ch !== '<' && ch !== '>' ? ch : ''))
        .join('')
        .slice(0, max)
    : '';
export function restoreReactions(value: unknown, day: number): WorldReactions | undefined {
  if (!value || typeof value !== 'object' || !('entries' in value) || !Array.isArray(value.entries))
    return;
  const entries: WorldReaction[] = [];
  for (const raw of value.entries.slice(-24)) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    if (
      !['trust', 'morale', 'standing'].includes(String(r.metric)) ||
      typeof r.day !== 'number' ||
      !Number.isInteger(r.day) ||
      r.day < 1 ||
      r.day > day ||
      typeof r.delta !== 'number' ||
      !Number.isFinite(r.delta)
    )
      continue;
    const target = text(r.target, 90),
      id = text(r.id, 150);
    if (
      !id ||
      entries.some((e) => e.id === id) ||
      !([...IDS, 'team'].includes(target) || target.startsWith('client:'))
    )
      continue;
    entries.push({
      id,
      day: r.day,
      target,
      speaker: text(r.speaker, 80),
      cause: text(r.cause, 150),
      detail: text(r.detail),
      line: text(r.line, 400),
      metric: r.metric as WorldReaction['metric'],
      delta: Math.max(-100, Math.min(100, r.delta)),
      read: r.read === true,
    });
  }
  const serial =
    'serial' in value && typeof value.serial === 'number' && Number.isFinite(value.serial)
      ? Math.floor(Math.max(0, Math.min(1e9, value.serial)))
      : 0;
  return {
    entries,
    serial: Math.max(
      serial,
      ...entries.map((e) => (/^reaction-\d+$/.test(e.id) ? Number(e.id.slice(9)) : 0)),
    ),
  };
}
export function rememberReaction(
  s: GameState,
  entry: Omit<WorldReaction, 'id' | 'day' | 'read'>,
  id?: string,
): void {
  if (!s.reactions) {
    s.reactions = { entries: [], serial: 0 };
  }
  const data = s.reactions;
  if (id && data.entries.some((e) => e.id === id)) return;
  data.entries.push({ ...entry, id: id ?? `reaction-${++data.serial}`, day: s.day, read: false });
  data.entries = data.entries.slice(-24);
}
export function latestReaction(s: GameState, target: string): WorldReaction | undefined {
  return s.reactions?.entries
    .slice()
    .reverse()
    .find((e) => e.target === target);
}
export function reactionWhy(r: WorldReaction): string {
  const delta = Math.round(r.delta * 10) / 10;
  return `Day ${r.day} · ${r.cause} · ${r.metric[0].toUpperCase() + r.metric.slice(1)} ${delta > 0 ? '+' : ''}${delta}. ${r.detail}`;
}
export function captureOffice(s: GameState) {
  return {
    morale: s.officeLife?.morale ?? 0,
    trust: Object.fromEntries(IDS.map((id) => [id, s.officeLife?.colleagues[id]?.trust ?? 0])),
  };
}
/** Called at the mutation, never inferred from unrelated changes during rendering. */
export function rememberOffice(
  s: GameState,
  before: ReturnType<typeof captureOffice>,
  cause: string,
  detail: string,
): void {
  const d = s.officeLife;
  if (!d) return;
  for (const id of IDS) {
    const delta = d.colleagues[id].trust - before.trust[id];
    if (!delta) continue;
    rememberReaction(s, {
      target: id,
      speaker: id[0].toUpperCase() + id.slice(1),
      cause,
      detail,
      metric: 'trust',
      delta,
      line: (delta > 0
        ? {
            maya: '“I remember you making room for the work. I can ask you for help without apologising first.”',
            theo: '“That gives me something to go on. I’d rather build trust on what actually happened.”',
            jules: '“You noticed what needed doing. That makes it easier to ask next time.”',
            leon: '“I noticed what you did there. It feels more like we’re on the same side.”',
          }
        : {
            maya: '“I’m keeping a little more of the work close for now. That last decision stayed with me.”',
            theo: '“I need to check the details myself this time. Let’s rebuild from something we can both verify.”',
            jules:
              '“I’ll keep the handover written down for now. I need to know what I can count on.”',
            leon: '“I’m a little more careful about what I promise with you now. We can work on that.”',
          })[id]!,
    });
  }
  const delta = d.morale - before.morale;
  if (delta)
    rememberReaction(s, {
      target: 'team',
      speaker: 'Around the studio',
      cause,
      detail,
      metric: 'morale',
      delta,
      line:
        delta > 0
          ? 'The next conversation comes a little more easily. There is room to ask each other for help.'
          : 'Conversations turn back to individual queues. People are more careful about taking on another promise.',
    });
}
export function rememberClient(
  s: GameState,
  p: { id: string; client: string; title: string },
  outcome: 'delivered' | 'missed' | 'extended',
  delta: number,
): void {
  const prior = s.reactions?.entries
    .slice()
    .reverse()
    .find((e) => e.target === `client:${p.client}`);
  const line =
    outcome === 'delivered'
      ? `“We have the work you promised for ${p.title}. ${prior?.delta && prior.delta < 0 ? 'After the earlier change of plan, that follow-through matters.' : 'Thank you for closing the loop.'}”`
      : outcome === 'extended'
        ? `“We’ve moved ${p.title} to the new date you requested. We can adjust, but we are planning around this agreement now.”`
        : `“We planned around ${p.title}, but the handover wasn’t ready. Before the next promise, we need a plan we can rely on.”`;
  rememberReaction(
    s,
    {
      target: `client:${p.client}`,
      speaker: p.client,
      cause: p.title,
      detail:
        outcome === 'delivered'
          ? 'The agreed work was delivered.'
          : outcome === 'extended'
            ? 'You requested one extra day and agreed to revised terms.'
            : 'The agreed handover deadline passed without a delivery.',
      line,
      metric: 'standing',
      delta,
    },
    `${p.id}-client-${outcome}`,
  );
}
