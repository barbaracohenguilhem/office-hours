/** Only new stories opt in. Missing state means an existing player, not a restart. */
export type FirstDayStep = 'walk' | 'work' | 'coffee' | 'ready' | 'complete' | 'skipped';
export interface FirstDay {
  step: FirstDayStep;
}
export type FirstDayEvent = 'arrived' | 'worked' | 'shared' | 'finish' | 'skip';
const STEPS: readonly FirstDayStep[] = ['walk', 'work', 'coffee', 'ready', 'complete', 'skipped'];
export function restoreFirstDay(value: unknown): FirstDay | undefined {
  if (!value || typeof value !== 'object' || !('step' in value)) return;
  return STEPS.includes(value.step as FirstDayStep)
    ? { step: value.step as FirstDayStep }
    : undefined;
}
export function firstDayActive(value: FirstDay | undefined): boolean {
  return !!value && value.step !== 'complete' && value.step !== 'skipped';
}
export function advanceFirstDay(value: FirstDay | undefined, event: FirstDayEvent): boolean {
  if (!firstDayActive(value) || !value) return false;
  const next: Partial<Record<FirstDayStep, [FirstDayEvent, FirstDayStep]>> = {
    walk: ['arrived', 'work'],
    work: ['worked', 'coffee'],
    coffee: ['shared', 'ready'],
    ready: ['finish', 'complete'],
  };
  const transition = next[value.step];
  if (event !== 'skip' && transition?.[0] !== event) return false;
  value.step = event === 'skip' ? 'skipped' : transition![1];
  return true;
}
export const FIRST_DAY_COPY = {
  walk: {
    number: 1,
    title: 'A desk with your name on it.',
    detail:
      'Click the floor or use WASD / arrow keys to explore. When you’re ready, walk to your desk.',
    action: 'Walk to my desk',
  },
  work: {
    number: 2,
    title: 'One small thing, done well.',
    detail:
      'Five messages. Decide what needs your reply, belongs to someone else, or can be put away. No timer, and mistakes are okay.',
    action: 'Sort my first inbox',
  },
  coffee: {
    number: 3,
    title: 'Someone saved you a cup.',
    detail:
      '“I poured two by accident. Coffee?” Maya is waiting. Your work can wait eight minutes.',
    action: 'Join Maya for coffee',
  },
  ready: {
    number: 3,
    title: 'Already a little less new.',
    detail:
      'One task finished. One person who knows you. Maya’s drawing will be on your windowsill tonight. The rest of Monday is yours.',
    action: 'Make this place my own',
  },
} as const;
