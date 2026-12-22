/** Shared formatting and keyboard tablist helpers for modal notebook panels. */

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]!));

export function roundTenth(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * 10) / 10;
  return rounded === 0 ? 0 : rounded;
}

export function formatSigned(value: number): string {
  const rounded = roundTenth(value);
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded)}`;
}

export function formatParagraphs(body: string): string {
  return body
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

export interface TabKeydownEvent {
  key: string;
  target: EventTarget | { getAttribute?: (name: string) => string | null } | null;
  preventDefault(): void;
  stopPropagation(): void;
}

const TAB_NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);

export function nextTabOnKeydown<T extends string>(
  event: TabKeydownEvent,
  tabs: readonly T[],
  active: T,
): T | null {
  const target = event.target as { getAttribute?: (name: string) => string | null } | null;
  if (target?.getAttribute?.('role') !== 'tab' || !TAB_NAV_KEYS.has(event.key) || !tabs.length) {
    return null;
  }
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Home') return tabs[0];
  if (event.key === 'End') return tabs[tabs.length - 1];
  const current = tabs.indexOf(active);
  if (event.key === 'ArrowRight') {
    return tabs[(current + 1) % tabs.length];
  }
  return tabs[current <= 0 ? tabs.length - 1 : current - 1];
}
