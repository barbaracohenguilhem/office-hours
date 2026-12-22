import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createModalFocusManager,
  type DocumentLike,
  type FocusableElementLike,
  type FocusScheduler,
  getFocusableElements,
  type ModalContainerLike,
} from '../src/modal-focus.ts';

class FakeNode implements FocusableElementLike {
  tagName: string;
  id: string;
  attributes = new Map<string, string>();
  children: FakeNode[] = [];
  parentElement: FakeNode | null = null;
  isConnected = true;
  hidden = false;
  disabled = false;
  open = false;
  offsetParent: FakeNode | null;
  focusCount = 0;
  private doc: FakeDocument;

  constructor(
    tagName: string,
    doc: FakeDocument,
    options: {
      id?: string;
      hidden?: boolean;
      disabled?: boolean;
      open?: boolean;
      offsetParent?: FakeNode | null;
      attributes?: Record<string, string>;
    } = {},
  ) {
    this.tagName = tagName.toUpperCase();
    this.doc = doc;
    this.id = options.id ?? '';
    this.hidden = options.hidden ?? false;
    this.disabled = options.disabled ?? false;
    this.open = options.open ?? false;
    this.offsetParent = options.offsetParent !== undefined ? options.offsetParent : this;
    for (const [key, value] of Object.entries(options.attributes ?? {})) {
      this.attributes.set(key, value);
    }
  }

  appendChild(child: FakeNode): FakeNode {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  removeChildren(): void {
    for (const child of this.children) {
      child.isConnected = false;
      child.parentElement = null;
      child.removeChildren();
    }
    this.children = [];
  }

  focus(): void {
    this.focusCount += 1;
    this.doc.activeElement = this;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    if (name === 'hidden' && this.hidden) return true;
    if (name === 'disabled' && this.disabled) return true;
    if (name === 'open' && this.open) return true;
    return this.attributes.has(name);
  }

  contains(node: unknown): boolean {
    if (node === this) return true;
    return this.children.some((child) => child.contains(node));
  }

  closest(selector: string): FakeNode | null {
    const selectors = selector.split(',').map((s) => s.trim());
    let cur: FakeNode | null = this;
    while (cur) {
      for (const sel of selectors) {
        if (sel === '[hidden]' && cur.hasAttribute('hidden')) return cur;
        if (sel === '[inert]' && cur.hasAttribute('inert')) return cur;
        if (
          sel === 'fieldset[disabled]' &&
          cur.tagName === 'FIELDSET' &&
          cur.hasAttribute('disabled')
        ) {
          return cur;
        }
      }
      cur = cur.parentElement;
    }
    return null;
  }

  private matchesSimpleSelector(selector: string): boolean {
    const tag = this.tagName.toLowerCase();
    if (selector === 'button:not([disabled])')
      return tag === 'button' && !this.hasAttribute('disabled');
    if (selector === 'input:not([disabled]):not([type="hidden"])') {
      return (
        tag === 'input' && !this.hasAttribute('disabled') && this.getAttribute('type') !== 'hidden'
      );
    }
    if (selector === 'select:not([disabled])')
      return tag === 'select' && !this.hasAttribute('disabled');
    if (selector === 'textarea:not([disabled])')
      return tag === 'textarea' && !this.hasAttribute('disabled');
    if (selector === 'a[href]') return tag === 'a' && this.hasAttribute('href');
    if (selector === 'summary') return tag === 'summary';
    if (selector === '[tabindex]:not([tabindex="-1"])') {
      return this.hasAttribute('tabindex') && this.getAttribute('tabindex') !== '-1';
    }
    return false;
  }

  querySelectorAll(selector: string): FakeNode[] {
    const parts = selector.split(',').map((s) => s.trim());
    const results: FakeNode[] = [];
    const walk = (node: FakeNode) => {
      for (const child of node.children) {
        if (parts.some((part) => child.matchesSimpleSelector(part))) {
          results.push(child);
        }
        walk(child);
      }
    };
    walk(this);
    return results;
  }
}

class FakeDocument implements DocumentLike {
  activeElement: unknown = null;
}

class ManualScheduler implements FocusScheduler {
  private nextId = 1;
  private tasks = new Map<number, () => void>();
  cancelledIds: number[] = [];

  schedule(callback: () => void): number {
    const id = this.nextId++;
    this.tasks.set(id, callback);
    return id;
  }

  cancel(handle: unknown): void {
    const id = handle as number;
    if (this.tasks.delete(id)) {
      this.cancelledIds.push(id);
    }
  }

  flush(): void {
    const entries = Array.from(this.tasks.entries());
    this.tasks.clear();
    for (const [, cb] of entries) {
      cb();
    }
  }

  pendingCount(): number {
    return this.tasks.size;
  }
}

function makeTabEvent(shiftKey = false) {
  return {
    key: 'Tab',
    shiftKey,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
}

describe('modal-focus manager', () => {
  it('preserves original HUD trigger across modal-to-modal transitions and restores focus on close', () => {
    const doc = new FakeDocument();
    const scheduler = new ManualScheduler();
    const hudTrigger = new FakeNode('button', doc, { id: 'pause-button' });
    const modalContainer = new FakeNode('div', doc, { id: 'modal-layer' });

    doc.activeElement = hudTrigger;
    const manager = createModalFocusManager(modalContainer as unknown as ModalContainerLike, {
      doc,
      scheduler,
    });

    // 1. Open Pause modal from HUD trigger
    manager.onOpen();
    const pauseClose = modalContainer.appendChild(
      new FakeNode('button', doc, { id: 'modal-close' }),
    );
    const pauseSaves = modalContainer.appendChild(
      new FakeNode('button', doc, { id: 'pause-saves' }),
    );
    scheduler.flush();
    assert.equal(doc.activeElement, pauseClose);
    assert.equal(manager.getPreviousFocus(), hudTrigger);

    // 2. Navigate from Pause -> Saves & recovery (modal-to-modal transition)
    pauseSaves.focus();
    assert.equal(doc.activeElement, pauseSaves);
    manager.onOpen();
    modalContainer.removeChildren(); // outgoing modal DOM is removed
    const savesClose = modalContainer.appendChild(
      new FakeNode('button', doc, { id: 'saves-close' }),
    );
    scheduler.flush();

    assert.equal(doc.activeElement, savesClose);
    assert.equal(manager.getPreviousFocus(), hudTrigger);
    assert.equal(pauseSaves.isConnected, false);

    // 3. Close Saves & recovery -> restores focus to original HUD trigger
    modalContainer.removeChildren();
    manager.onClose();
    assert.equal(doc.activeElement, hudTrigger);
    assert.equal(manager.isOpen(), false);
  });

  it('cancels pending initial-focus callback when closed immediately after opening or re-opened', () => {
    const doc = new FakeDocument();
    const scheduler = new ManualScheduler();
    const hudTrigger = new FakeNode('button', doc, { id: 'hud-btn' });
    const modalContainer = new FakeNode('div', doc, { id: 'modal-layer' });

    doc.activeElement = hudTrigger;
    const manager = createModalFocusManager(modalContainer as unknown as ModalContainerLike, {
      doc,
      scheduler,
    });

    manager.onOpen();
    const firstBtn = modalContainer.appendChild(new FakeNode('button', doc, { id: 'first-btn' }));
    assert.equal(scheduler.pendingCount(), 1);

    // Close immediately before scheduled focus fires
    manager.onClose();
    assert.equal(scheduler.pendingCount(), 0);
    assert.equal(scheduler.cancelledIds.length, 1);

    // Flushing afterwards must not steal focus
    scheduler.flush();
    assert.equal(firstBtn.focusCount, 0);
    assert.equal(doc.activeElement, hudTrigger);

    // Opening twice cancels the first pending focus callback
    manager.onOpen();
    assert.equal(scheduler.pendingCount(), 1);
    manager.onOpen();
    assert.equal(scheduler.pendingCount(), 1);
    assert.equal(scheduler.cancelledIds.length, 2);
  });

  it('cycles Tab and Shift+Tab through summary, textarea (when expanded), link (when visible), file input, and buttons while skipping disabled/hidden/closed controls', () => {
    const doc = new FakeDocument();
    const scheduler = new ManualScheduler();
    const modalContainer = new FakeNode('div', doc, { id: 'modal-layer' });

    const closeBtn = modalContainer.appendChild(new FakeNode('button', doc, { id: 'close' }));
    const exportBtn = modalContainer.appendChild(
      new FakeNode('button', doc, { id: 'save-export' }),
    );
    const downloadLink = modalContainer.appendChild(
      new FakeNode('a', doc, {
        id: 'save-download',
        hidden: true,
        attributes: { href: 'blob:save' },
      }),
    );
    const details = modalContainer.appendChild(
      new FakeNode('details', doc, { id: 'json-details', open: false }),
    );
    const summary = details.appendChild(new FakeNode('summary', doc, { id: 'json-summary' }));
    const textarea = details.appendChild(new FakeNode('textarea', doc, { id: 'save-transfer' }));

    const fileInput = modalContainer.appendChild(
      new FakeNode('input', doc, { id: 'save-file', attributes: { type: 'file' } }),
    );
    modalContainer.appendChild(
      new FakeNode('input', doc, { id: 'hidden-input', attributes: { type: 'hidden' } }),
    );
    modalContainer.appendChild(
      new FakeNode('input', doc, { id: 'disabled-input', disabled: true }),
    );
    modalContainer.appendChild(
      new FakeNode('select', doc, { id: 'disabled-select', disabled: true }),
    );
    const enabledSelect = modalContainer.appendChild(
      new FakeNode('select', doc, { id: 'enabled-select' }),
    );
    modalContainer.appendChild(
      new FakeNode('div', doc, { id: 'unfocusable-div', attributes: { tabindex: '-1' } }),
    );
    const customFocusable = modalContainer.appendChild(
      new FakeNode('div', doc, { id: 'tabpanel', attributes: { tabindex: '0' } }),
    );

    const manager = createModalFocusManager(modalContainer as unknown as ModalContainerLike, {
      doc,
      scheduler,
    });
    manager.onOpen();
    scheduler.flush();

    // Closed <details> and hidden download link: summary IS focusable, textarea and hidden link are NOT
    assert.deepEqual(
      getFocusableElements(modalContainer as unknown as ModalContainerLike).map(
        (el) => (el as FakeNode).id,
      ),
      ['close', 'save-export', 'json-summary', 'save-file', 'enabled-select', 'tabpanel'],
    );

    // Expand <details> and reveal download link -> both textarea and download link become reachable
    details.open = true;
    downloadLink.hidden = false;
    assert.deepEqual(
      getFocusableElements(modalContainer as unknown as ModalContainerLike).map(
        (el) => (el as FakeNode).id,
      ),
      [
        'close',
        'save-export',
        'save-download',
        'json-summary',
        'save-transfer',
        'save-file',
        'enabled-select',
        'tabpanel',
      ],
    );

    // Shift+Tab from first wraps to last
    closeBtn.focus();
    const shiftTab = makeTabEvent(true);
    assert.equal(manager.handleKeydown(shiftTab), true);
    assert.equal(shiftTab.defaultPrevented, true);
    assert.equal(doc.activeElement, customFocusable);

    // Tab from last wraps to first
    const forwardTab = makeTabEvent(false);
    assert.equal(manager.handleKeydown(forwardTab), true);
    assert.equal(forwardTab.defaultPrevented, true);
    assert.equal(doc.activeElement, closeBtn);

    // Tab from middle element lets browser advance naturally (no preventDefault)
    textarea.focus();
    const midTab = makeTabEvent(false);
    assert.equal(manager.handleKeydown(midTab), true);
    assert.equal(midTab.defaultPrevented, false);

    // Unused references sanity check
    assert.ok(exportBtn && summary && fileInput && enabledSelect);
  });
});
