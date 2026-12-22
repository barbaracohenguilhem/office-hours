export type TextSize = 'normal' | 'large';

export interface AudioVolumes {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
}

export interface GamePreferences extends AudioVolumes {
  sound: boolean;
  shadows: boolean;
  reducedMotion: boolean;
  textSize: TextSize;
}

export const PREFERENCES_KEY = 'office-hours-preferences';

export const DEFAULT_PREFERENCES: Readonly<GamePreferences> = Object.freeze({
  sound: true,
  shadows: true,
  masterVolume: 100,
  musicVolume: 100,
  sfxVolume: 100,
  reducedMotion: false,
  textSize: 'normal',
});

type ReadableStore = Pick<Storage, 'getItem'>;
type WritableStore = Pick<Storage, 'setItem'>;

function clampVolume(value: unknown, fallback = 100): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.round(Math.min(100, Math.max(0, value)));
}

function normalizePreferences(raw: unknown): GamePreferences {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
  return {
    sound: typeof input.sound === 'boolean' ? input.sound : DEFAULT_PREFERENCES.sound,
    shadows: typeof input.shadows === 'boolean' ? input.shadows : DEFAULT_PREFERENCES.shadows,
    masterVolume: clampVolume(input.masterVolume, DEFAULT_PREFERENCES.masterVolume),
    musicVolume: clampVolume(input.musicVolume, DEFAULT_PREFERENCES.musicVolume),
    sfxVolume: clampVolume(input.sfxVolume, DEFAULT_PREFERENCES.sfxVolume),
    reducedMotion: typeof input.reducedMotion === 'boolean' ? input.reducedMotion : DEFAULT_PREFERENCES.reducedMotion,
    textSize: input.textSize === 'large' ? 'large' : 'normal',
  };
}

function defaultStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadPreferences(storage?: ReadableStore | null): GamePreferences {
  const store = storage === undefined ? defaultStorage() : storage;
  if (!store) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = store.getItem(PREFERENCES_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return normalizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(
  prefs: Partial<GamePreferences>,
  storage?: WritableStore | null,
): GamePreferences {
  const normalized = normalizePreferences(prefs);
  const store = storage === undefined ? defaultStorage() : storage;
  if (store) {
    try {
      store.setItem(PREFERENCES_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota or private-browsing errors.
    }
  }
  return normalized;
}

export function applyDisplayPreferences(
  prefs: Pick<GamePreferences, 'reducedMotion' | 'textSize'>,
  root?: HTMLElement | null,
): void {
  const target = root === undefined
    ? (typeof document !== 'undefined' ? document.documentElement : null)
    : root;
  if (!target) return;
  target.dataset.reducedMotion = prefs.reducedMotion ? 'true' : 'false';
  target.dataset.textSize = prefs.textSize === 'large' ? 'large' : 'normal';
}

export function isReducedMotionPreferred(): boolean {
  if (typeof document !== 'undefined' && document.documentElement?.dataset.reducedMotion === 'true') {
    return true;
  }
  if (typeof window !== 'undefined') {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  }
  return false;
}
