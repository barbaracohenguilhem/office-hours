/** Only new studios opt in. Missing state means an existing studio, not a restart. */
export type StudioOnboardingStep = 'layout' | 'bid' | 'staff' | 'finances' | 'complete' | 'skipped';
export type StudioOnboardingActiveStep = 'layout' | 'bid' | 'staff' | 'finances';
export interface StudioOnboarding { step: StudioOnboardingStep }
export type StudioOnboardingEvent = 'layout' | 'bid' | 'staff' | 'finances' | 'skip';

const STEPS: readonly StudioOnboardingStep[] = ['layout', 'bid', 'staff', 'finances', 'complete', 'skipped'];

export function restoreStudioOnboarding(value: unknown): StudioOnboarding | undefined {
  if (!value || typeof value !== 'object' || !('step' in value)) return;
  return STEPS.includes(value.step as StudioOnboardingStep)
    ? { step: value.step as StudioOnboardingStep }
    : undefined;
}

export function studioOnboardingActive(value: StudioOnboarding | undefined): boolean {
  return !!value && value.step !== 'complete' && value.step !== 'skipped';
}

export function advanceStudioOnboarding(value: StudioOnboarding | undefined, event: StudioOnboardingEvent): boolean {
  if (!studioOnboardingActive(value) || !value) return false;
  if (event === 'skip') {
    value.step = 'skipped';
    return true;
  }
  const next: Record<StudioOnboardingActiveStep, [StudioOnboardingEvent, StudioOnboardingStep]> = {
    layout: ['layout', 'bid'],
    bid: ['bid', 'staff'],
    staff: ['staff', 'finances'],
    finances: ['finances', 'complete'],
  };
  const transition = next[value.step as StudioOnboardingActiveStep];
  if (transition[0] !== event) return false;
  value.step = transition[1];
  return true;
}

export const STUDIO_ONBOARDING_STEPS: readonly { id: StudioOnboardingActiveStep; label: string }[] = [
  { id: 'layout', label: 'Check the studio floor' },
  { id: 'bid', label: 'Win a client brief' },
  { id: 'staff', label: 'Hire or assign staff' },
  { id: 'finances', label: 'Review finances & goals' },
];

export const STUDIO_ONBOARDING_COPY: Record<
  StudioOnboardingActiveStep,
  { number: 1 | 2 | 3 | 4; title: string; detail: string; action: string; panel: 'build' | 'market' | 'team' | 'ledger' }
> = {
  layout: {
    number: 1,
    title: 'Shape the floor first.',
    detail: 'Open Build (B) or click furniture on the floor to inspect, move, or place equipment before the clock starts.',
    action: 'Open Build',
    panel: 'build',
  },
  bid: {
    number: 2,
    title: 'Win your next client brief.',
    detail: 'Open Clients (M), inspect a brief preview and rival comparison, then submit a winning bid.',
    action: 'Open Clients',
    panel: 'market',
  },
  staff: {
    number: 3,
    title: 'Put someone on the work.',
    detail: 'Open People (T) to hire a specialist for your spare desk or assign a worker to an active project.',
    action: 'Open People',
    panel: 'team',
  },
  finances: {
    number: 4,
    title: 'Know your runway before opening.',
    detail: 'Open Finances to inspect daily burn, cash runway, and your 20-day launch goals. Day 1 starts once you finish.',
    action: 'Open Finances',
    panel: 'ledger',
  },
};
