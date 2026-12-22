export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export type MotionQueryLike = {
  matches: boolean;
  addEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
  removeEventListener?: (type: 'change', listener: (event: { matches: boolean }) => void) => void;
};

export type MatchMediaTarget = {
  matchMedia?: (query: string) => MotionQueryLike | null | undefined;
};

export type MotionSubscription = {
  readonly matches: boolean;
  dispose: () => void;
};

export function subscribeReducedMotion(
  target: MatchMediaTarget | undefined,
  onChange: (matches: boolean) => void,
): MotionSubscription {
  const query = target?.matchMedia?.(REDUCED_MOTION_QUERY) ?? undefined;
  let matches = query?.matches ?? false;
  const listener = (event: { matches: boolean }) => {
    matches = event.matches;
    onChange(matches);
  };
  query?.addEventListener?.('change', listener);
  return {
    get matches() {
      return matches;
    },
    dispose() {
      query?.removeEventListener?.('change', listener);
    },
  };
}

export function isAmbientMotionHalted(state: {
  started: boolean;
  paused: boolean;
  titleMotionPaused: boolean;
}): boolean {
  return state.paused || (!state.started && state.titleMotionPaused);
}

export function shouldFreezeWorldMotion(state: {
  reducedMotion: boolean;
  motionPaused: boolean;
}): boolean {
  return state.reducedMotion || state.motionPaused;
}

export function nextWorldTime(currentTime: number, dt: number, motionHalted: boolean): number {
  return motionHalted ? currentTime : currentTime + dt;
}

export function titleMotionControlState(state: {
  titleMotionPaused: boolean;
  reducedMotion: boolean;
}): {
  paused: boolean;
  disabled: boolean;
  icon: 'play' | 'pause';
  ariaPressed: 'true' | 'false';
  ariaLabel: string;
} {
  if (state.reducedMotion) {
    return {
      paused: true,
      disabled: true,
      icon: 'play',
      ariaPressed: 'true',
      ariaLabel: 'Background animation paused (reduced motion active)',
    };
  }
  const paused = state.titleMotionPaused;
  return {
    paused,
    disabled: false,
    icon: paused ? 'play' : 'pause',
    ariaPressed: paused ? 'true' : 'false',
    ariaLabel: paused ? 'Resume background animation' : 'Pause background animation',
  };
}
