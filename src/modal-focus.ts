export const FOCUSABLE_SELECTOR = [
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'a[href]',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export interface FocusableElementLike {
  focus(): void;
  readonly isConnected?: boolean;
  readonly hidden?: boolean;
  readonly disabled?: boolean;
  readonly tagName?: string;
  readonly parentElement?: FocusableElementLike | null;
  readonly offsetParent?: unknown;
  readonly open?: boolean;
  getAttribute?(name: string): string | null;
  hasAttribute?(name: string): boolean;
  closest?(selector: string): unknown;
}

export interface ModalContainerLike {
  querySelectorAll(selector: string): Iterable<FocusableElementLike>;
  contains(node: unknown): boolean;
  readonly ownerDocument?: DocumentLike | null;
}

export interface DocumentLike {
  readonly activeElement: unknown;
}

export interface TabKeyEventLike {
  key: string;
  shiftKey?: boolean;
  preventDefault(): void;
}

export interface FocusScheduler {
  schedule(callback: () => void): unknown;
  cancel(handle: unknown): void;
}

export interface ModalFocusManagerOptions {
  /** Optional document override (primarily for unit tests). */
  doc?: DocumentLike;
  /** Optional async focus scheduler override (defaults to requestAnimationFrame / setTimeout). */
  scheduler?: FocusScheduler;
}

export interface ModalOpenFocusOptions {
  /** Optional explicit element to focus when the modal opens. */
  initialFocus?: FocusableElementLike | null;
}

export interface ModalFocusManager {
  isOpen(): boolean;
  getPreviousFocus(): FocusableElementLike | null;
  onOpen(options?: ModalOpenFocusOptions): void;
  onClose(): void;
  cancelPendingFocus(): void;
  getFocusableElements(): FocusableElementLike[];
  handleKeydown(event: TabKeyEventLike): boolean;
}

function defaultScheduler(): FocusScheduler {
  if (typeof requestAnimationFrame === 'function' && typeof cancelAnimationFrame === 'function') {
    return {
      schedule: (cb) => requestAnimationFrame(cb),
      cancel: (handle) => cancelAnimationFrame(handle as number),
    };
  }
  return {
    schedule: (cb) => setTimeout(cb, 0),
    cancel: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
}

function isFocusableCandidate(node: unknown): node is FocusableElementLike {
  return Boolean(
    node && typeof node === 'object' && typeof (node as FocusableElementLike).focus === 'function',
  );
}

function isInsideClosedDetails(
  element: FocusableElementLike,
  container: ModalContainerLike,
): boolean {
  let current: FocusableElementLike | null | undefined = element;
  while (current && current !== (container as unknown)) {
    const parent: FocusableElementLike | null | undefined = current.parentElement;
    if (!parent) break;
    const parentTag = typeof parent.tagName === 'string' ? parent.tagName.toUpperCase() : '';
    if (parentTag === 'DETAILS') {
      const isOpen = parent.open === true || Boolean(parent.hasAttribute?.('open'));
      if (!isOpen) {
        const currentTag = typeof current.tagName === 'string' ? current.tagName.toUpperCase() : '';
        if (currentTag !== 'SUMMARY') {
          return true;
        }
      }
    }
    current = parent;
  }
  return false;
}

/**
 * Returns true when an element inside a modal is enabled, visible, and reachable via Tab
 * (excluding disabled controls, hidden/inert subtrees, tabindex="-1", and closed <details> bodies).
 */
export function isElementVisibleAndEnabled(
  element: FocusableElementLike,
  container: ModalContainerLike,
): boolean {
  if (element.disabled === true || element.hasAttribute?.('disabled')) return false;
  if (element.hidden === true || element.hasAttribute?.('hidden')) return false;

  const tabIndexAttr = element.getAttribute?.('tabindex');
  if (tabIndexAttr !== null && tabIndexAttr !== undefined && Number(tabIndexAttr) < 0) {
    return false;
  }

  const tag = typeof element.tagName === 'string' ? element.tagName.toUpperCase() : '';
  if (tag === 'INPUT' && element.getAttribute?.('type')?.toLowerCase() === 'hidden') {
    return false;
  }

  if (typeof element.closest === 'function') {
    if (element.closest('[hidden], [inert], fieldset[disabled]')) return false;
  }

  if (isInsideClosedDetails(element, container)) return false;

  // Check ancestor hidden/inert attributes even on lightweight test nodes without closest().
  let ancestor = element.parentElement;
  while (ancestor && ancestor !== (container as unknown)) {
    if (
      ancestor.hidden === true ||
      ancestor.hasAttribute?.('hidden') ||
      ancestor.hasAttribute?.('inert')
    ) {
      return false;
    }
    ancestor = ancestor.parentElement;
  }

  if (
    typeof getComputedStyle === 'function' &&
    typeof Element !== 'undefined' &&
    element instanceof Element
  ) {
    const style = getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    if (style.position !== 'fixed' && 'offsetParent' in element && element.offsetParent === null) {
      return false;
    }
  } else if ('offsetParent' in element && element.offsetParent === null) {
    return false;
  }

  return true;
}

/** Returns all visible, enabled, Tab-reachable focusable elements inside a modal container. */
export function getFocusableElements(container: ModalContainerLike): FocusableElementLike[] {
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter((element) =>
    isElementVisibleAndEnabled(element, container),
  );
}

/**
 * Manages modal focus lifecycle (preserving previousFocus across modal-to-modal transitions,
 * cancelling pending initial-focus callbacks on close/re-open, and trapping Tab / Shift+Tab).
 */
export function createModalFocusManager(
  container: ModalContainerLike,
  options: ModalFocusManagerOptions = {},
): ModalFocusManager {
  const scheduler = options.scheduler ?? defaultScheduler();
  const getDoc = (): DocumentLike | null =>
    options.doc ?? container.ownerDocument ?? (typeof document !== 'undefined' ? document : null);

  let open = false;
  let previousFocus: FocusableElementLike | null = null;
  let pendingHandle: unknown = null;
  let focusEpoch = 0;

  const cancelPendingFocus = (): void => {
    focusEpoch += 1;
    if (pendingHandle !== null) {
      scheduler.cancel(pendingHandle);
      pendingHandle = null;
    }
  };

  return {
    isOpen(): boolean {
      return open;
    },

    getPreviousFocus(): FocusableElementLike | null {
      return previousFocus;
    },

    cancelPendingFocus,

    onOpen(openOptions: ModalOpenFocusOptions = {}): void {
      if (!open) {
        const active = getDoc()?.activeElement ?? null;
        previousFocus = isFocusableCandidate(active) && !container.contains(active) ? active : null;
        open = true;
      }

      cancelPendingFocus();
      const epoch = focusEpoch;
      pendingHandle = scheduler.schedule(() => {
        pendingHandle = null;
        if (!open || epoch !== focusEpoch) return;

        const active = getDoc()?.activeElement ?? null;
        if (active && container.contains(active) && active !== (container as unknown)) {
          return;
        }

        const explicit = openOptions.initialFocus;
        if (
          explicit &&
          explicit.isConnected !== false &&
          container.contains(explicit) &&
          isElementVisibleAndEnabled(explicit, container)
        ) {
          explicit.focus();
          return;
        }

        getFocusableElements(container)[0]?.focus();
      });
    },

    onClose(): void {
      cancelPendingFocus();
      open = false;
      const restoreTarget = previousFocus;
      previousFocus = null;
      if (restoreTarget && restoreTarget.isConnected !== false) {
        restoreTarget.focus();
      }
    },

    getFocusableElements(): FocusableElementLike[] {
      return getFocusableElements(container);
    },

    handleKeydown(event: TabKeyEventLike): boolean {
      if (!open || event.key !== 'Tab') return false;

      const focusables = getFocusableElements(container);
      if (!focusables.length) {
        event.preventDefault();
        return true;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = getDoc()?.activeElement ?? null;
      const inside = Boolean(active && container.contains(active));

      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (!inside || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
      return true;
    },
  };
}
