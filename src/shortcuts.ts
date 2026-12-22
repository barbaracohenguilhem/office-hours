export const PREFERENCES_KEY = 'office-hours-preferences';

export type ShortcutMode = 'single' | 'alt' | 'off';

export interface OfficePreferences {
  sound: boolean;
  shadows: boolean;
  shortcutMode: ShortcutMode;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ShortcutKeyEvent {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

const DEFAULT_PREFERENCES: OfficePreferences = {
  sound: true,
  shadows: true,
  shortcutMode: 'single',
};

const SHORTCUT_MODES: readonly ShortcutMode[] = ['single', 'alt', 'off'];

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function normalizeShortcutMode(value: unknown): ShortcutMode {
  return value === 'single' || value === 'alt' || value === 'off' ? value : 'single';
}

export function nextShortcutMode(mode: ShortcutMode): ShortcutMode {
  const index = SHORTCUT_MODES.indexOf(normalizeShortcutMode(mode));
  return SHORTCUT_MODES[(index + 1) % SHORTCUT_MODES.length];
}

export function shortcutModeLabel(mode: ShortcutMode): string {
  switch (normalizeShortcutMode(mode)) {
    case 'alt':
      return 'Require Alt';
    case 'off':
      return 'Off';
    default:
      return 'Single keys';
  }
}

function readRawPreferences(storage: StorageLike | null): Record<string, unknown> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(PREFERENCES_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Ignore storage read or JSON parse failures and fall back to defaults.
  }
  return {};
}

export function loadPreferences(storage: StorageLike | null = defaultStorage()): OfficePreferences {
  const raw = readRawPreferences(storage);
  return {
    sound: typeof raw.sound === 'boolean' ? raw.sound : DEFAULT_PREFERENCES.sound,
    shadows: typeof raw.shadows === 'boolean' ? raw.shadows : DEFAULT_PREFERENCES.shadows,
    shortcutMode: normalizeShortcutMode(raw.shortcutMode),
  };
}

export function savePreferences(
  patch: Partial<OfficePreferences>,
  storage: StorageLike | null = defaultStorage(),
): OfficePreferences {
  const existing = readRawPreferences(storage);
  const current = loadPreferences(storage);
  const next: OfficePreferences = {
    sound: typeof patch.sound === 'boolean' ? patch.sound : current.sound,
    shadows: typeof patch.shadows === 'boolean' ? patch.shadows : current.shadows,
    shortcutMode:
      patch.shortcutMode !== undefined
        ? normalizeShortcutMode(patch.shortcutMode)
        : current.shortcutMode,
  };
  if (storage) {
    try {
      storage.setItem(PREFERENCES_KEY, JSON.stringify({ ...existing, ...next }));
    } catch {
      // Ignore storage write failures (e.g. private mode / quota exceeded).
    }
  }
  return next;
}

export function loadShortcutMode(storage: StorageLike | null = defaultStorage()): ShortcutMode {
  return loadPreferences(storage).shortcutMode;
}

export function saveShortcutMode(
  mode: ShortcutMode,
  storage: StorageLike | null = defaultStorage(),
): ShortcutMode {
  return savePreferences({ shortcutMode: normalizeShortcutMode(mode) }, storage).shortcutMode;
}

function letterFromKey(key: string): string | null {
  if (typeof key !== 'string' || key.length !== 1) return null;
  const lower = key.toLowerCase();
  return lower >= 'a' && lower <= 'z' ? lower : null;
}

function letterFromCode(code?: string): string | null {
  if (typeof code !== 'string' || code.length !== 4 || !code.startsWith('Key')) return null;
  const ch = code.charAt(3);
  return ch >= 'A' && ch <= 'Z' ? ch.toLowerCase() : null;
}

/**
 * Evaluates a keyboard event against the active shortcut mode.
 * Returns the lowercase ASCII letter ('a'-'z') if a character shortcut matched,
 * or null if disabled, blocked by Ctrl/Meta, or missing the required modifier.
 */
export function resolveShortcutKey(event: ShortcutKeyEvent, mode: ShortcutMode): string | null {
  const activeMode = normalizeShortcutMode(mode);
  if (activeMode === 'off') return null;
  if (event.ctrlKey || event.metaKey) return null;

  if (activeMode === 'single') {
    if (event.altKey) return null;
    return letterFromKey(event.key);
  }

  // activeMode === 'alt'
  if (!event.altKey) return null;
  return letterFromKey(event.key) ?? letterFromCode(event.code);
}

export function matchesShortcut(
  event: ShortcutKeyEvent,
  targetKey: string,
  mode: ShortcutMode,
): boolean {
  const resolved = resolveShortcutKey(event, mode);
  return resolved !== null && resolved === targetKey.toLowerCase();
}

const MOVEMENT_LETTERS = new Set(['w', 'a', 's', 'd']);

/**
 * Releases held movement keys on keyup, including macOS Option symbols via KeyboardEvent.code
 * and clearing WASD when Alt is released in 'alt' mode.
 */
export function releaseMovementKeys(
  keys: Set<string>,
  event: ShortcutKeyEvent,
  mode: ShortcutMode,
): void {
  if (typeof event.key === 'string') {
    keys.delete(event.key.toLowerCase());
  }
  const codeLetter = letterFromCode(event.code);
  if (codeLetter && MOVEMENT_LETTERS.has(codeLetter)) {
    keys.delete(codeLetter);
  }
  if (
    normalizeShortcutMode(mode) === 'alt' &&
    (event.key === 'Alt' || event.code === 'AltLeft' || event.code === 'AltRight')
  ) {
    for (const letter of MOVEMENT_LETTERS) {
      keys.delete(letter);
    }
  }
}

export function formatShortcutKey(key: string, mode: ShortcutMode): string | null {
  const activeMode = normalizeShortcutMode(mode);
  if (activeMode === 'off') return null;
  const upper = key.toUpperCase();
  return activeMode === 'alt' ? `Alt+${upper}` : upper;
}

export function formatShortcutKbd(key: string, mode: ShortcutMode): string {
  const label = formatShortcutKey(key, mode);
  return label ? `<kbd>${label}</kbd>` : '';
}

export function officeMovementHint(mode: ShortcutMode): string {
  switch (normalizeShortcutMode(mode)) {
    case 'alt':
      return 'Click to walk · Arrows or Alt+WASD to move · Alt+E to interact';
    case 'off':
      return 'Click to walk · Arrow keys to move';
    default:
      return 'Click to walk · WASD to move · E to interact';
  }
}

export function officeKeyboardGuideHtml(mode: ShortcutMode): string {
  const activeMode = normalizeShortcutMode(mode);
  if (activeMode === 'off') {
    return `<span><kbd>Arrows</kbd> Move</span><span><kbd>Space</kbd> Pause</span><span><kbd>Scroll</kbd> Zoom</span><span><kbd>Esc</kbd> Close</span><span>Character shortcuts off (change in Pause)</span>`;
  }
  const k = (key: string) => formatShortcutKbd(key, activeMode);
  return `${[
    `${k('e')} Interact`,
    `${k('f')} Listen nearby`,
    `${k('l')} Your life`,
    `${k('h')} Photo mode`,
    `${k('b')} Projects`,
    `${k('v')} Director selection`,
    `<kbd>Space</kbd> Pause`,
    `${k('j')} Tasks`,
    `${k('p')} Computer`,
    `${k('c')} Camera mode`,
    `${k('q')}${k('r')} Rotate`,
    `<kbd>Scroll</kbd> Zoom`,
    `<kbd>Esc</kbd> Close`,
  ]
    .map((entry) => `<span>${entry}</span>`)
    .join('')}`;
}
