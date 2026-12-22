export type StatusTone = 'good' | 'warn' | 'danger' | 'neutral';

export type StatusIcon =
  | 'available'
  | 'busy'
  | 'high'
  | 'low'
  | 'danger'
  | 'progress'
  | 'setback'
  | 'info';

export interface StatusCueOptions {
  label: string;
  tone: StatusTone;
  icon: StatusIcon;
  className?: string;
  compact?: boolean;
  inverted?: boolean;
  id?: string;
  hidden?: boolean;
}

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!),
  );

const STATUS_ICONS: Record<StatusIcon, string> = {
  available: '<circle cx="6" cy="6" r="4" fill="currentColor"/>',
  busy: '<circle cx="6" cy="6" r="4.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 6h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  high: '<path d="M6 1.6 10.7 10H1.3Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 4.7v2.3M6 8.5h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  low: '<path d="M6 1.6 10.7 10H1.3Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 4.7v2.3M6 8.5h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  danger: '<path d="M6 1.6 10.7 10H1.3Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M6 4.7v2.3M6 8.5h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
  progress: '<path d="M2.2 6.4 4.8 9 9.8 3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  setback: '<path d="M3 3l6 6M9 3 3 9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  info: '<circle cx="6" cy="6" r="4.3" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M6 5.4v2.8M6 3.7h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>',
};

/** Renders an accessible status pill combining visible text, an explicit decorative icon, and high-contrast color. */
export function renderStatusCue(options: StatusCueOptions): string {
  const classes = [
    'game-status-cue',
    `is-${options.tone}`,
    options.compact ? 'is-compact' : '',
    options.inverted ? 'is-inverted' : '',
    options.className ?? '',
  ]
    .filter(Boolean)
    .join(' ');
  const idAttr = options.id ? ` id="${esc(options.id)}"` : '';
  const hiddenAttr = options.hidden ? ' hidden' : '';
  const svg = `<svg class="game-status-icon" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true" focusable="false">${STATUS_ICONS[options.icon]}</svg>`;
  return `<span${idAttr} class="${esc(classes)}"${hiddenAttr}>${svg}<span class="game-status-label">${esc(options.label)}</span></span>`;
}
