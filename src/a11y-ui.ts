const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char]!,
  );

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));

const SR_ONLY_STYLE =
  'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);clip-path:inset(50%);white-space:nowrap;border:0;';

export interface LiveRegionOptions {
  /** Use 'polite' (default, role="status") for routine notices; reserve 'assertive' (role="alert") for critical errors only. */
  politeness?: 'polite' | 'assertive';
  atomic?: boolean;
  visuallyHidden?: boolean;
  className?: string;
}

export interface LiveRegion {
  readonly element: HTMLElement;
  announce(message: string): void;
  clear(): void;
  destroy(): void;
}

/**
 * Creates a persistent live-region node mounted outside innerHTML-replaced panels
 * so screen readers (NVDA, JAWS, VoiceOver) reliably announce dynamic status updates.
 */
export function createLiveRegion(host: HTMLElement, options: LiveRegionOptions = {}): LiveRegion {
  const politeness = options.politeness ?? 'polite';
  const atomic = options.atomic ?? true;
  const visuallyHidden = options.visuallyHidden ?? true;
  const element = host.ownerDocument.createElement('div');
  element.setAttribute('role', politeness === 'assertive' ? 'alert' : 'status');
  element.setAttribute('aria-live', politeness);
  element.setAttribute('aria-atomic', String(atomic));
  const classes = ['a11y-live-region'];
  if (visuallyHidden) {
    classes.push('sr-only');
    element.setAttribute('style', SR_ONLY_STYLE);
  }
  if (options.className) classes.push(options.className);
  element.className = classes.join(' ');
  host.appendChild(element);

  let lastMessage = '';
  let pendingTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  const cancelPending = () => {
    if (pendingTimer !== null) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
  };

  return {
    element,
    announce(message: string) {
      if (destroyed) return;
      cancelPending();
      const text = message.trim();
      if (!text) {
        element.textContent = '';
        lastMessage = '';
        return;
      }
      if (text === lastMessage && element.textContent === text) {
        element.textContent = '';
        pendingTimer = setTimeout(() => {
          pendingTimer = null;
          if (!destroyed) {
            element.textContent = text;
          }
        }, 16);
        return;
      }
      lastMessage = text;
      element.textContent = text;
    },
    clear() {
      cancelPending();
      lastMessage = '';
      element.textContent = '';
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelPending();
      lastMessage = '';
      element.remove();
    },
  };
}

export interface ProgressBarOptions {
  label: string;
  value: number;
  min?: number;
  max?: number;
  className?: string;
  id?: string;
  fillId?: string;
  valueText?: string;
}

export interface ProgressBarUpdateOptions {
  min?: number;
  max?: number;
  fill?: HTMLElement | null;
  valueText?: string;
}

/** Renders a semantic progressbar track with an inner fill element matching existing meter CSS. */
export function renderProgressBar(options: ProgressBarOptions): string {
  const min = options.min ?? 0;
  const max = options.max ?? 100;
  const clamped = Math.round(clamp(options.value, min, max));
  const span = Math.max(1, max - min);
  const percent = clamp(((clamped - min) / span) * 100, 0, 100);
  const classAttr = options.className ? ` class="${esc(options.className)}"` : '';
  const idAttr = options.id ? ` id="${esc(options.id)}"` : '';
  const fillIdAttr = options.fillId ? ` id="${esc(options.fillId)}"` : '';
  const valueTextAttr = options.valueText ? ` aria-valuetext="${esc(options.valueText)}"` : '';
  return `<div${classAttr}${idAttr} role="progressbar" aria-label="${esc(options.label)}" aria-valuemin="${min}" aria-valuemax="${max}" aria-valuenow="${clamped}"${valueTextAttr}><i${fillIdAttr} style="width:${percent}%"></i></div>`;
}

/** Updates an existing semantic progressbar track's ARIA value and visual fill width. */
export function updateProgressBar(
  track: HTMLElement | null | undefined,
  value: number,
  options: ProgressBarUpdateOptions = {},
): void {
  if (!track) return;
  const min = options.min ?? Number(track.getAttribute('aria-valuemin') ?? 0);
  const max = options.max ?? Number(track.getAttribute('aria-valuemax') ?? 100);
  const clamped = Math.round(clamp(value, min, max));
  const span = Math.max(1, max - min);
  const percent = clamp(((clamped - min) / span) * 100, 0, 100);
  track.setAttribute('aria-valuenow', String(clamped));
  if (options.valueText !== undefined) {
    track.setAttribute('aria-valuetext', options.valueText);
  }
  const fill = options.fill ?? (track.firstElementChild as HTMLElement | null);
  if (fill) {
    fill.style.width = `${percent}%`;
  }
}

/** Returns a visually-hidden span carrying screen-reader-only text. */
export function srOnly(text: string): string {
  return `<span class="sr-only">${esc(text)}</span>`;
}

export interface StatusIndicatorOptions {
  label: string;
  className: string;
}

/**
 * Renders a visual status indicator (e.g. a colored dot) whose meaning is exposed
 * via visually-hidden semantic text rather than a prohibited aria-label on a roleless span.
 */
export function renderStatusIndicator(options: StatusIndicatorOptions): string {
  return `<span class="${esc(options.className)}">${srOnly(options.label)}</span>`;
}

export interface ToggleStateOptions {
  label?: string;
  onLabel?: string;
  offLabel?: string;
}

/** Synchronizes aria-pressed (and optional aria-label) on toggle buttons. */
export function syncToggleState(
  button: Element | null | undefined,
  pressed: boolean,
  options?: ToggleStateOptions,
): void {
  if (!button) return;
  button.setAttribute('aria-pressed', String(pressed));
  const nextLabel = options?.label ?? (pressed ? options?.onLabel : options?.offLabel);
  if (nextLabel !== undefined) {
    button.setAttribute('aria-label', nextLabel);
  }
}
