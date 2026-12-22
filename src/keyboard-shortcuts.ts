import {
  formatShortcutKey,
  normalizeShortcutMode,
  resolveShortcutKey,
  type ShortcutMode as UserShortcutMode,
} from './shortcuts.ts';

export type ShortcutMode = 'office' | 'studio';
export type ShortcutScope = 'gameplay' | 'build';

export type ShortcutActionId =
  | 'projects'
  | 'journal'
  | 'rotate-left'
  | 'rotate-right'
  | 'pause'
  | 'escape'
  | 'tasks'
  | 'computer'
  | 'places'
  | 'floor-board'
  | 'personal-life'
  | 'photo-mode'
  | 'director-selection'
  | 'interact'
  | 'listen'
  | 'camera'
  | 'build'
  | 'people'
  | 'clients'
  | 'build-move-up'
  | 'build-move-down'
  | 'build-move-left'
  | 'build-move-right'
  | 'build-rotate'
  | 'build-confirm'
  | 'build-cancel';

export interface ShortcutBinding {
  /** Unique action identifier shared across modes when the action is shared. */
  readonly id: ShortcutActionId;
  /** Lowercased KeyboardEvent.key value (e.g. 'p', ' ', 'escape', 'arrowup'). */
  readonly key: string;
  /** Human-readable key cap(s) rendered in Help guides. */
  readonly keyLabel: string;
  /** Human-readable action description rendered in Help guides. */
  readonly label: string;
  /** Game modes in which this binding is active. */
  readonly modes: readonly ShortcutMode[];
  /** Gameplay vs build-mode scope. */
  readonly scope: ShortcutScope;
  /** Whether holding the key (event.repeat) should re-trigger the action. */
  readonly allowRepeat?: boolean;
  /** Whether dispatching this shortcut should call event.preventDefault(). */
  readonly preventDefault?: boolean;
  /** Optional Help guide grouping key (e.g. combining the four build Arrow keys into one Help item). */
  readonly guideGroup?: {
    readonly keyLabels: readonly string[];
    readonly label: string;
  };
  /** If true, this binding is shown in Help but handled specially (e.g. Escape) rather than via dispatchShortcut. */
  readonly guideOnly?: boolean;
}

export interface GuideOnlyHint {
  readonly keyLabels: readonly string[];
  readonly label: string;
  readonly modes: readonly ShortcutMode[];
  readonly scope: ShortcutScope;
}

/**
 * Single source of truth for keyboard shortcuts across Office life and Independent.
 * Shared keys (`P`, `J`, `Q`, `R`, `Space`, `Esc`) have identical semantics in both modes,
 * and mode-specific single-letter keys are strictly disjoint.
 */
export const KEYBOARD_SHORTCUTS: readonly ShortcutBinding[] = [
  // Shared across both modes
  { id: 'projects', key: 'p', keyLabel: 'P', label: 'Projects', modes: ['office', 'studio'], scope: 'gameplay' },
  { id: 'journal', key: 'j', keyLabel: 'J', label: 'Journal', modes: ['office', 'studio'], scope: 'gameplay' },
  { id: 'rotate-left', key: 'q', keyLabel: 'Q', label: 'Rotate left', modes: ['office', 'studio'], scope: 'gameplay' },
  { id: 'rotate-right', key: 'r', keyLabel: 'R', label: 'Rotate right', modes: ['office', 'studio'], scope: 'gameplay' },
  { id: 'pause', key: ' ', keyLabel: 'Space', label: 'Pause', modes: ['office', 'studio'], scope: 'gameplay', preventDefault: true },
  { id: 'escape', key: 'escape', keyLabel: 'Esc', label: 'Close or pause', modes: ['office', 'studio'], scope: 'gameplay', guideOnly: true },

  // Office life specific
  { id: 'interact', key: 'e', keyLabel: 'E', label: 'Interact', modes: ['office'], scope: 'gameplay' },
  { id: 'listen', key: 'f', keyLabel: 'F', label: 'Listen nearby', modes: ['office'], scope: 'gameplay' },
  { id: 'tasks', key: 't', keyLabel: 'T', label: 'Tasks', modes: ['office'], scope: 'gameplay' },
  { id: 'computer', key: 'k', keyLabel: 'K', label: 'Computer', modes: ['office'], scope: 'gameplay' },
  { id: 'places', key: 'm', keyLabel: 'M', label: 'Places', modes: ['office'], scope: 'gameplay' },
  { id: 'floor-board', key: 'o', keyLabel: 'O', label: 'Floor board', modes: ['office'], scope: 'gameplay' },
  { id: 'personal-life', key: 'l', keyLabel: 'L', label: 'Your life', modes: ['office'], scope: 'gameplay' },
  { id: 'photo-mode', key: 'h', keyLabel: 'H', label: 'Photo mode', modes: ['office'], scope: 'gameplay' },
  { id: 'director-selection', key: 'v', keyLabel: 'V', label: 'Director selection', modes: ['office'], scope: 'gameplay' },
  { id: 'camera', key: 'c', keyLabel: 'C', label: 'Camera mode', modes: ['office'], scope: 'gameplay' },

  // Independent specific
  { id: 'build', key: 'b', keyLabel: 'B', label: 'Build', modes: ['studio'], scope: 'gameplay' },
  { id: 'people', key: 'g', keyLabel: 'G', label: 'People', modes: ['studio'], scope: 'gameplay' },
  { id: 'clients', key: 'n', keyLabel: 'N', label: 'Clients', modes: ['studio'], scope: 'gameplay' },

  // Independent build-mode specific
  {
    id: 'build-move-up',
    key: 'arrowup',
    keyLabel: '↑',
    label: 'Move placement back',
    modes: ['studio'],
    scope: 'build',
    allowRepeat: true,
    preventDefault: true,
    guideGroup: { keyLabels: ['Arrows'], label: 'Move placement' },
  },
  {
    id: 'build-move-down',
    key: 'arrowdown',
    keyLabel: '↓',
    label: 'Move placement forward',
    modes: ['studio'],
    scope: 'build',
    allowRepeat: true,
    preventDefault: true,
    guideGroup: { keyLabels: ['Arrows'], label: 'Move placement' },
  },
  {
    id: 'build-move-left',
    key: 'arrowleft',
    keyLabel: '←',
    label: 'Move placement left',
    modes: ['studio'],
    scope: 'build',
    allowRepeat: true,
    preventDefault: true,
    guideGroup: { keyLabels: ['Arrows'], label: 'Move placement' },
  },
  {
    id: 'build-move-right',
    key: 'arrowright',
    keyLabel: '→',
    label: 'Move placement right',
    modes: ['studio'],
    scope: 'build',
    allowRepeat: true,
    preventDefault: true,
    guideGroup: { keyLabels: ['Arrows'], label: 'Move placement' },
  },
  {
    id: 'build-rotate',
    key: 'r',
    keyLabel: 'R',
    label: 'Rotate placement',
    modes: ['studio'],
    scope: 'build',
    preventDefault: true,
  },
  {
    id: 'build-confirm',
    key: 'enter',
    keyLabel: 'Enter',
    label: 'Confirm placement',
    modes: ['studio'],
    scope: 'build',
    preventDefault: true,
  },
  {
    id: 'build-cancel',
    key: 'escape',
    keyLabel: 'Esc',
    label: 'Cancel placement',
    modes: ['studio'],
    scope: 'build',
    guideOnly: true,
  },
];

const GUIDE_ONLY_HINTS: readonly GuideOnlyHint[] = [
  { keyLabels: ['WASD', 'Arrows'], label: 'Move', modes: ['office'], scope: 'gameplay' },
  { keyLabels: ['Scroll'], label: 'Zoom', modes: ['office', 'studio'], scope: 'gameplay' },
];

export interface ShortcutEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  target: EventTarget | null;
  preventDefault(): void;
}

export type ShortcutHandlers = Partial<Record<ShortcutActionId, (event: ShortcutEventLike) => void>>;

export interface DispatchShortcutOptions {
  scope?: ShortcutScope;
  shortcutMode?: UserShortcutMode;
}

function isSingleCharKey(key: string): boolean {
  return key.length === 1 && key >= 'a' && key <= 'z';
}

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]!));

/** Returns all shortcut bindings for a mode, optionally filtered by scope. */
export function getShortcutsForMode(
  mode: ShortcutMode,
  scope?: ShortcutScope,
): ShortcutBinding[] {
  return KEYBOARD_SHORTCUTS.filter(
    (binding) => binding.modes.includes(mode) && (scope === undefined || binding.scope === scope),
  );
}

/**
 * Returns true if the event target is an editable form control or contentEditable region
 * where typing should never trigger global keyboard shortcuts.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  if (typeof HTMLInputElement !== 'undefined' && target instanceof HTMLInputElement) return true;
  if (typeof HTMLSelectElement !== 'undefined' && target instanceof HTMLSelectElement) return true;
  if (typeof HTMLTextAreaElement !== 'undefined' && target instanceof HTMLTextAreaElement) return true;

  const candidate = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  if (typeof candidate.tagName === 'string') {
    const tag = candidate.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
  }
  if (candidate.isContentEditable === true) return true;
  if (typeof candidate.getAttribute === 'function') {
    const attr = candidate.getAttribute('contenteditable');
    if (attr === '' || attr === 'true' || attr === 'plaintext-only') return true;
  }
  if (typeof candidate.closest === 'function') {
    if (candidate.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]')) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true if the event target is (or is inside) a native activation control
 * (button, anchor link, or disclosure summary) where Space and Enter should activate
 * the focused element instead of triggering a global shortcut.
 */
export function isInteractiveActivationTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  if (typeof HTMLButtonElement !== 'undefined' && target instanceof HTMLButtonElement) return true;
  if (typeof HTMLAnchorElement !== 'undefined' && target instanceof HTMLAnchorElement) return true;

  const candidate = target as {
    tagName?: unknown;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  if (typeof candidate.tagName === 'string') {
    const tag = candidate.tagName.toUpperCase();
    if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
  }
  if (typeof candidate.getAttribute === 'function' && candidate.getAttribute('role') === 'button') {
    return true;
  }
  if (typeof candidate.closest === 'function') {
    if (candidate.closest('button, a, summary, [role="button"]')) return true;
  }
  return false;
}

/**
 * Returns true when a keydown event should be ignored by global gameplay/build shortcuts.
 */
export function shouldIgnoreShortcutEvent(
  event: ShortcutEventLike,
  options: { allowRepeat?: boolean } = {},
): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  if (event.repeat && !options.allowRepeat) return true;
  if (isEditableTarget(event.target)) return true;

  const key = event.key.toLowerCase();
  if ((key === ' ' || key === 'enter') && isInteractiveActivationTarget(event.target)) {
    return true;
  }
  return false;
}

/**
 * Matches and dispatches a guarded keyboard shortcut for the given mode and scope.
 * Returns the dispatched ShortcutActionId, or null if ignored or unbound.
 */
export function dispatchShortcut(
  mode: ShortcutMode,
  event: ShortcutEventLike,
  handlers: ShortcutHandlers,
  options: DispatchShortcutOptions = {},
): ShortcutActionId | null {
  const scope = options.scope ?? 'gameplay';
  const userMode = normalizeShortcutMode(options.shortcutMode ?? 'single');
  const normalizedKey = event.key.toLowerCase();

  let binding = KEYBOARD_SHORTCUTS.find(
    (entry) =>
      !entry.guideOnly &&
      !isSingleCharKey(entry.key) &&
      entry.modes.includes(mode) &&
      entry.scope === scope &&
      entry.key === normalizedKey,
  );

  if (!binding) {
    const resolvedChar = resolveShortcutKey(event, userMode);
    if (!resolvedChar) return null;
    binding = KEYBOARD_SHORTCUTS.find(
      (entry) =>
        !entry.guideOnly &&
        isSingleCharKey(entry.key) &&
        entry.modes.includes(mode) &&
        entry.scope === scope &&
        entry.key === resolvedChar,
    );
  }
  if (!binding) return null;

  const handler = handlers[binding.id];
  if (!handler) return null;

  if (isSingleCharKey(binding.key)) {
    if (event.repeat && !binding.allowRepeat) return null;
    if (isEditableTarget(event.target)) return null;
    event.preventDefault();
  } else {
    if (shouldIgnoreShortcutEvent(event, { allowRepeat: binding.allowRepeat })) {
      return null;
    }
    if (binding.preventDefault) {
      event.preventDefault();
    }
  }

  handler(event);
  return binding.id;
}

interface GuideEntry {
  keyLabels: readonly string[];
  label: string;
}

function collectGuideEntries(
  mode: ShortcutMode,
  scope: ShortcutScope,
  userMode: UserShortcutMode,
): GuideEntry[] {
  const entries: GuideEntry[] = [];
  const seenGroups = new Set<string>();

  for (const binding of getShortcutsForMode(mode, scope)) {
    if (isSingleCharKey(binding.key)) {
      if (userMode === 'off') continue;
      const formatted = formatShortcutKey(binding.key, userMode);
      if (!formatted) continue;
      entries.push({
        keyLabels: [formatted],
        label: binding.label,
      });
      continue;
    }
    if (binding.guideGroup) {
      const groupKey = `${binding.guideGroup.keyLabels.join('+')}:${binding.guideGroup.label}`;
      if (seenGroups.has(groupKey)) continue;
      seenGroups.add(groupKey);
      entries.push({
        keyLabels: binding.guideGroup.keyLabels,
        label: binding.guideGroup.label,
      });
    } else {
      entries.push({
        keyLabels: [binding.keyLabel],
        label: binding.label,
      });
    }
  }

  for (const hint of GUIDE_ONLY_HINTS) {
    if (hint.modes.includes(mode) && hint.scope === scope) {
      const keyLabels = hint.keyLabels.flatMap((cap) => {
        if (cap === 'WASD') {
          if (userMode === 'off') return [];
          return [userMode === 'alt' ? 'Alt+WASD' : 'WASD'];
        }
        return [cap];
      });
      if (keyLabels.length) {
        entries.push({ keyLabels, label: hint.label });
      }
    }
  }

  return entries;
}

function renderGuideItems(entries: readonly GuideEntry[]): string {
  return entries
    .map(
      (entry) =>
        `<span>${entry.keyLabels.map((cap) => `<kbd>${esc(cap)}</kbd>`).join('')} ${esc(entry.label)}</span>`,
    )
    .join('');
}

/**
 * Renders the keyboard shortcut Help guide directly from the shared registry
 * so Office life and Independent Help panels stay synchronized with active bindings.
 */
export function renderKeyboardGuide(
  mode: ShortcutMode,
  shortcutMode: UserShortcutMode = 'single',
): string {
  const activeUserMode = normalizeShortcutMode(shortcutMode);
  const gameplayEntries = collectGuideEntries(mode, 'gameplay', activeUserMode);
  const buildEntries = collectGuideEntries(mode, 'build', activeUserMode);
  const offNotice =
    activeUserMode === 'off' ? '<span>Character shortcuts off (change in Pause)</span>' : '';

  if (!buildEntries.length) {
    return `<div class="keyboard-guide" aria-label="Keyboard shortcuts">${renderGuideItems(gameplayEntries)}${offNotice}</div>`;
  }

  return `<div class="keyboard-guide-groups"><div class="keyboard-guide" aria-label="Studio keyboard shortcuts">${renderGuideItems(gameplayEntries)}${offNotice}</div><div class="keyboard-guide-subheading">Build mode</div><div class="keyboard-guide" aria-label="Build mode keyboard shortcuts">${renderGuideItems(buildEntries)}</div></div>`;
}
