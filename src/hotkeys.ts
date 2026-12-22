import type { GameMode } from './game-modes';

export type GameSpeed = 1 | 2 | 4;

export type ShortcutId =
  | 'speed-1'
  | 'speed-2'
  | 'speed-4'
  | 'pause'
  | 'close'
  | 'rotate-left'
  | 'rotate-right'
  | 'projects'
  | 'journal'
  | 'people'
  | 'interact'
  | 'listen'
  | 'computer'
  | 'tasks'
  | 'places'
  | 'floor'
  | 'life'
  | 'politics'
  | 'photo'
  | 'camera'
  | 'build'
  | 'clients';

export interface ShortcutDefinition {
  id: ShortcutId;
  key: string;
  keyLabel: string;
  label: string;
  modes: readonly GameMode[];
  guideGroup?: string;
  guideLabel?: string;
}

export const SHORTCUTS: readonly ShortcutDefinition[] = [
  { id: 'speed-1', key: '1', keyLabel: '1', label: 'Speed 1×', modes: ['office', 'studio'], guideGroup: 'speed', guideLabel: 'Speed' },
  { id: 'speed-2', key: '2', keyLabel: '2', label: 'Speed 2×', modes: ['office', 'studio'], guideGroup: 'speed', guideLabel: 'Speed' },
  { id: 'speed-4', key: '3', keyLabel: '3', label: 'Speed 4×', modes: ['office', 'studio'], guideGroup: 'speed', guideLabel: 'Speed' },
  { id: 'pause', key: ' ', keyLabel: 'Space', label: 'Pause / resume', modes: ['office', 'studio'] },
  { id: 'projects', key: 'p', keyLabel: 'P', label: 'Projects', modes: ['office', 'studio'] },
  { id: 'journal', key: 'j', keyLabel: 'J', label: 'Journal', modes: ['office', 'studio'] },
  { id: 'people', key: 't', keyLabel: 'T', label: 'People', modes: ['office', 'studio'] },
  { id: 'interact', key: 'e', keyLabel: 'E', label: 'Interact', modes: ['office'] },
  { id: 'listen', key: 'f', keyLabel: 'F', label: 'Listen nearby', modes: ['office'] },
  { id: 'computer', key: 'i', keyLabel: 'I', label: 'Computer', modes: ['office'] },
  { id: 'tasks', key: 'k', keyLabel: 'K', label: 'Tasks', modes: ['office'] },
  { id: 'places', key: 'g', keyLabel: 'G', label: 'Places', modes: ['office'] },
  { id: 'floor', key: 'o', keyLabel: 'O', label: 'Office board', modes: ['office'] },
  { id: 'life', key: 'l', keyLabel: 'L', label: 'Your life', modes: ['office'] },
  { id: 'politics', key: 'v', keyLabel: 'V', label: 'Director selection', modes: ['office'] },
  { id: 'photo', key: 'h', keyLabel: 'H', label: 'Photo mode', modes: ['office'] },
  { id: 'camera', key: 'c', keyLabel: 'C', label: 'Camera mode', modes: ['office'] },
  { id: 'build', key: 'b', keyLabel: 'B', label: 'Build', modes: ['studio'] },
  { id: 'clients', key: 'm', keyLabel: 'M', label: 'Clients', modes: ['studio'] },
  { id: 'rotate-left', key: 'q', keyLabel: 'Q', label: 'Rotate left', modes: ['office', 'studio'], guideGroup: 'rotate', guideLabel: 'Rotate' },
  { id: 'rotate-right', key: 'r', keyLabel: 'R', label: 'Rotate right', modes: ['office', 'studio'], guideGroup: 'rotate', guideLabel: 'Rotate' },
  { id: 'close', key: 'escape', keyLabel: 'Esc', label: 'Close', modes: ['office', 'studio'] },
];

export function speedFromKey(key: string): GameSpeed | null {
  if (key === '1') return 1;
  if (key === '2') return 2;
  if (key === '3') return 4;
  return null;
}

export function hasModifierKey(event: { ctrlKey?: boolean; altKey?: boolean; metaKey?: boolean }): boolean {
  return Boolean(event.ctrlKey || event.altKey || event.metaKey);
}

export function isTextInputTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  if (typeof HTMLInputElement !== 'undefined' && target instanceof HTMLInputElement) return true;
  if (typeof HTMLSelectElement !== 'undefined' && target instanceof HTMLSelectElement) return true;
  if (typeof HTMLTextAreaElement !== 'undefined' && target instanceof HTMLTextAreaElement) return true;
  const candidate = target as {
    tagName?: unknown;
    isContentEditable?: unknown;
    contentEditable?: unknown;
    getAttribute?: (name: string) => string | null;
    closest?: (selector: string) => unknown;
  };
  const tag = typeof candidate.tagName === 'string' ? candidate.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
  if (candidate.isContentEditable === true) return true;
  if (typeof candidate.contentEditable === 'string') {
    const mode = candidate.contentEditable.toLowerCase();
    if (mode === '' || mode === 'true' || mode === 'plaintext-only') return true;
  }
  if (typeof candidate.getAttribute === 'function') {
    const attr = candidate.getAttribute('contenteditable');
    if (attr !== null && attr.toLowerCase() !== 'false') return true;
  }
  if (typeof candidate.closest === 'function') {
    if (candidate.closest('[contenteditable]:not([contenteditable="false"])')) return true;
  }
  return false;
}

export function getModeShortcuts(mode: GameMode): ShortcutDefinition[] {
  return SHORTCUTS.filter(shortcut => shortcut.modes.includes(mode));
}

export function resolveShortcut(mode: GameMode, key: string): ShortcutDefinition | undefined {
  const normalized = key.toLowerCase();
  return SHORTCUTS.find(shortcut => shortcut.key === normalized && shortcut.modes.includes(mode));
}

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function renderShortcutGuide(mode: GameMode): string {
  const items: { keys: string[]; label: string }[] = [];
  const groups = new Map<string, { keys: string[]; label: string }>();

  for (const shortcut of getModeShortcuts(mode)) {
    if (shortcut.guideGroup) {
      let group = groups.get(shortcut.guideGroup);
      if (!group) {
        group = { keys: [], label: shortcut.guideLabel ?? shortcut.label };
        groups.set(shortcut.guideGroup, group);
        items.push(group);
      }
      group.keys.push(shortcut.keyLabel);
    } else {
      items.push({ keys: [shortcut.keyLabel], label: shortcut.label });
    }
  }

  items.push({ keys: ['Scroll'], label: 'Zoom' });

  return `<div class="keyboard-guide" aria-label="Keyboard shortcuts">${items
    .map(item => `<span>${item.keys.map(k => `<kbd>${esc(k)}</kbd>`).join('')} ${esc(item.label)}</span>`)
    .join('')}</div>`;
}
