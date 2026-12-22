/**
 * Shared keyboard focus-management utilities for Office and Studio modes.
 * Supports WCAG 2.2 SC 2.4.3 (Focus Order) across modals and innerHTML redraws.
 */

export const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'a[href]',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

const STABLE_DATA_ATTRS = [
  'data-ev-tab',
  'data-tab',
  'data-layout',
  'data-palette',
  'data-desk',
  'data-meet',
  'data-profile',
  'data-topic',
  'data-department',
] as const;

const escapeAttrValue = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const normalizeLabel = (el: HTMLElement): string =>
  (el.textContent ?? '').trim().replace(/\s+/g, ' ');

/**
 * Returns true if an element is visible, enabled, and not inside a [hidden] or [inert] container.
 */
export function isElementVisible(el: HTMLElement): boolean {
  if (!el || el.hidden) return false;
  if (typeof el.closest === 'function' && el.closest('[hidden], [inert], fieldset[disabled]')) {
    return false;
  }
  if ('disabled' in el && Boolean((el as HTMLButtonElement).disabled)) {
    return false;
  }
  if (typeof globalThis.getComputedStyle === 'function') {
    const style = globalThis.getComputedStyle(el);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      style.visibility === 'collapse'
    ) {
      return false;
    }
    if (style.position === 'fixed') {
      return typeof el.getClientRects === 'function' ? el.getClientRects().length > 0 : true;
    }
  }
  if (typeof el.getClientRects === 'function') {
    return el.getClientRects().length > 0;
  }
  return el.offsetParent !== null;
}

/**
 * Returns all visible, enabled focusable elements within a container in DOM order.
 */
export function getFocusableElements(container: ParentNode): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isElementVisible,
  );
}

/**
 * Focuses the first visible focusable element inside a container.
 */
export function focusFirstFocusable(
  container: ParentNode,
  options?: FocusOptions,
): HTMLElement | null {
  const first = getFocusableElements(container)[0] ?? null;
  first?.focus(options);
  return first;
}

/**
 * Finds the first visible, focusable element matching one of the candidate selectors.
 */
export function findVisibleFallback(
  selectors: readonly string[],
  root: ParentNode = document,
): HTMLElement | null {
  for (const selector of selectors) {
    const el = root.querySelector<HTMLElement>(selector);
    if (el && el.isConnected && isElementVisible(el)) {
      return el;
    }
  }
  return getFocusableElements(root)[0] ?? null;
}

/**
 * Traps Tab and Shift+Tab keyboard navigation inside an active modal container.
 * Wraps from last to first, first to last, and pulls stray focus back into the modal.
 * Returns true if the event was handled.
 */
export function trapModalFocus(event: KeyboardEvent, container: HTMLElement): boolean {
  if (event.key !== 'Tab') return false;

  const focusables = getFocusableElements(container);
  if (!focusables.length) {
    event.preventDefault();
    return true;
  }

  const active = document.activeElement as HTMLElement | null;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];

  if (!active || !container.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return true;
  }

  if (event.shiftKey && active === first) {
    event.preventDefault();
    last.focus();
    return true;
  }

  if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
    return true;
  }

  return false;
}

export interface ModalFocusTracker {
  /** Captures document.activeElement only when no modal is currently open. */
  capture(isModalAlreadyOpen: boolean): void;
  /** Restores focus to the captured trigger if connected and visible, else to a fallback control. */
  restore(fallback?: HTMLElement | null): HTMLElement | null;
  /** Clears the stored origin without moving focus. */
  reset(): void;
  /** Returns the currently stored origin element, if any. */
  getOrigin(): HTMLElement | null;
}

/**
 * Tracks modal focus origin across chained dialogs so closing the final dialog
 * returns focus to the root trigger or a connected fallback control in the HUD.
 */
export function createModalFocusTracker(
  getFallback?: () => HTMLElement | null,
): ModalFocusTracker {
  let origin: HTMLElement | null = null;

  return {
    capture(isModalAlreadyOpen: boolean) {
      if (isModalAlreadyOpen) return;
      const active = document.activeElement;
      origin =
        active &&
        typeof (active as HTMLElement).focus === 'function' &&
        active !== document.body &&
        active !== document.documentElement
          ? (active as HTMLElement)
          : null;
    },

    restore(fallback?: HTMLElement | null): HTMLElement | null {
      const target = origin;
      origin = null;
      if (target && target.isConnected && isElementVisible(target)) {
        target.focus();
        return target;
      }
      const next = fallback ?? getFallback?.() ?? null;
      if (next && next.isConnected && isElementVisible(next)) {
        next.focus();
        return next;
      }
      return null;
    },

    reset() {
      origin = null;
    },

    getOrigin() {
      return origin;
    },
  };
}

export interface PreserveFocusOptions {
  /** Optional selector to focus when the previously focused control no longer exists after redraw. */
  fallbackSelector?: string;
}

interface FocusSnapshot {
  id: string | null;
  dataAttrs: [string, string][];
  tagName: string;
  ariaLabel: string | null;
  label: string;
  sameLabelIndex: number;
}

function captureFocusSnapshot(container: HTMLElement, active: HTMLElement): FocusSnapshot {
  const dataAttrs: [string, string][] = [];
  for (const attr of STABLE_DATA_ATTRS) {
    const value = active.getAttribute(attr);
    if (value !== null) {
      dataAttrs.push([attr, value]);
    }
  }

  const label = normalizeLabel(active);
  const ariaLabel = active.getAttribute('aria-label');
  const focusables = getFocusableElements(container);
  let sameLabelIndex = 0;
  for (const el of focusables) {
    if (el === active) break;
    if (
      el.tagName === active.tagName &&
      el.getAttribute('aria-label') === ariaLabel &&
      normalizeLabel(el) === label
    ) {
      sameLabelIndex++;
    }
  }

  return {
    id: active.id || null,
    dataAttrs,
    tagName: active.tagName,
    ariaLabel,
    label,
    sameLabelIndex,
  };
}

function isFocusableMatch(el: HTMLElement | null): el is HTMLElement {
  return Boolean(el && el.isConnected && isElementVisible(el));
}

function findRestoredElement(
  container: HTMLElement,
  snapshot: FocusSnapshot,
  options?: PreserveFocusOptions,
): HTMLElement | null {
  if (snapshot.id) {
    const byId = container.querySelector<HTMLElement>(`[id="${escapeAttrValue(snapshot.id)}"]`);
    if (isFocusableMatch(byId)) return byId;
  }

  for (const [attr, value] of snapshot.dataAttrs) {
    const byAttr = container.querySelector<HTMLElement>(
      `[${attr}="${escapeAttrValue(value)}"]`,
    );
    if (isFocusableMatch(byAttr)) return byAttr;
  }

  const focusables = getFocusableElements(container);

  if (snapshot.ariaLabel || snapshot.label) {
    const matching = focusables.filter(
      (el) =>
        el.tagName === snapshot.tagName &&
        el.getAttribute('aria-label') === snapshot.ariaLabel &&
        normalizeLabel(el) === snapshot.label,
    );
    if (matching.length > 0) {
      return matching[Math.min(snapshot.sameLabelIndex, matching.length - 1)];
    }
  }

  if (options?.fallbackSelector) {
    const byFallback = container.querySelector<HTMLElement>(options.fallbackSelector);
    if (isFocusableMatch(byFallback)) return byFallback;
  }

  const tabpanel = container.querySelector<HTMLElement>('[role="tabpanel"]');
  if (isFocusableMatch(tabpanel)) return tabpanel;

  if (focusables.length > 0) return focusables[0];

  return null;
}

/**
 * Wraps an innerHTML redraw so keyboard focus inside `container` is preserved
 * rather than dropped to document.body.
 */
export function preserveFocusAcrossRender(
  container: HTMLElement,
  renderFn: () => void,
  options?: PreserveFocusOptions,
): void {
  const active = document.activeElement as HTMLElement | null;
  const hadFocus = Boolean(active && container.contains(active));
  const snapshot = hadFocus && active ? captureFocusSnapshot(container, active) : null;

  renderFn();

  if (!snapshot || !container.isConnected) return;

  const target = findRestoredElement(container, snapshot, options);
  if (target) {
    target.focus({ preventScroll: true });
    return;
  }

  if (!container.hasAttribute('tabindex')) {
    container.tabIndex = -1;
  }
  container.focus({ preventScroll: true });
}
