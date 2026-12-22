import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  FOCUSABLE_SELECTOR,
  createModalFocusTracker,
  getFocusableElements,
  isElementVisible,
  preserveFocusAcrossRender,
  trapModalFocus,
} from '../src/focus-manager.ts';

interface MockNodeInit {
  tagName?: string;
  id?: string;
  attrs?: Record<string, string>;
  textContent?: string;
  disabled?: boolean;
  hidden?: boolean;
  visible?: boolean;
  connected?: boolean;
  inertAncestor?: boolean;
  hiddenAncestor?: boolean;
  children?: MockEl[];
}

class MockEl {
  tagName: string;
  id: string;
  attrs: Map<string, string>;
  textContent: string;
  disabled: boolean;
  hidden: boolean;
  visible: boolean;
  isConnected: boolean;
  inertAncestor: boolean;
  hiddenAncestor: boolean;
  children: MockEl[];
  parent: MockEl | null = null;
  focused = false;
  focusOptions: FocusOptions | undefined;
  tabIndex = -1;

  constructor(init: MockNodeInit = {}) {
    this.tagName = (init.tagName ?? 'BUTTON').toUpperCase();
    this.id = init.id ?? '';
    this.attrs = new Map(Object.entries(init.attrs ?? {}));
    if (this.id) this.attrs.set('id', this.id);
    this.textContent = init.textContent ?? '';
    this.disabled = init.disabled ?? false;
    this.hidden = init.hidden ?? false;
    this.visible = init.visible ?? true;
    this.isConnected = init.connected ?? true;
    this.inertAncestor = init.inertAncestor ?? false;
    this.hiddenAncestor = init.hiddenAncestor ?? false;
    this.children = init.children ?? [];
    for (const c of this.children) c.parent = this;
  }

  get offsetParent() {
    return this.visible && !this.hidden ? {} : null;
  }

  getClientRects() {
    return this.visible && !this.hidden ? [{ width: 40, height: 40 }] : [];
  }

  getAttribute(name: string) {
    if (name === 'id' && this.id) return this.id;
    return this.attrs.get(name) ?? null;
  }

  hasAttribute(name: string) {
    return this.getAttribute(name) !== null;
  }

  closest(selector: string) {
    if (selector.includes('[hidden]') && (this.hidden || this.hiddenAncestor)) return this;
    if (selector.includes('[inert]') && (this.hasAttribute('inert') || this.inertAncestor)) return this;
    if (selector.includes('fieldset[disabled]') && this.hasAttribute('data-disabled-fieldset')) return this;
    return null;
  }

  contains(other: unknown): boolean {
    if (other === this) return true;
    return this.children.some((c) => c.contains(other));
  }

  focus(options?: FocusOptions) {
    this.focused = true;
    this.focusOptions = options;
    (globalThis as unknown as { document: { activeElement: unknown } }).document.activeElement = this;
  }

  private allDescendants(): MockEl[] {
    const out: MockEl[] = [];
    for (const child of this.children) {
      out.push(child, ...child.allDescendants());
    }
    return out;
  }

  private matchesSimple(selector: string): boolean {
    const trimmed = selector.trim();
    if (trimmed === FOCUSABLE_SELECTOR) {
      if (this.tagName === 'BUTTON') return !this.disabled;
      if (this.tagName === 'A') return this.hasAttribute('href');
      if (this.tagName === 'INPUT') return !this.disabled && this.getAttribute('type') !== 'hidden';
      if (this.tagName === 'SELECT' || this.tagName === 'TEXTAREA') return !this.disabled;
      if (this.tagName === 'SUMMARY') return true;
      const ti = this.getAttribute('tabindex');
      return ti !== null && ti !== '-1';
    }
    const idMatch = trimmed.match(/^\[id="(.+)"\]$/);
    if (idMatch) return this.id === idMatch[1];
    if (trimmed.startsWith('#')) return this.id === trimmed.slice(1);
    const attrMatch = trimmed.match(/^\[([^=\]]+)="([^"]+)"\]$/);
    if (attrMatch) return this.getAttribute(attrMatch[1]) === attrMatch[2];
    return false;
  }

  querySelectorAll<T = MockEl>(selector: string): T[] {
    return this.allDescendants().filter((el) => el.matchesSimple(selector)) as unknown as T[];
  }

  querySelector<T = MockEl>(selector: string): T | null {
    return this.querySelectorAll<T>(selector)[0] ?? null;
  }
}

function withMockDocument<T>(fn: (doc: { activeElement: unknown; body: MockEl; documentElement: MockEl }) => T): T {
  const prevDoc = (globalThis as unknown as { document?: unknown }).document;
  const body = new MockEl({ tagName: 'BODY' });
  const documentElement = new MockEl({ tagName: 'HTML', children: [body] });
  const doc = { activeElement: body as unknown, body, documentElement };
  (globalThis as unknown as { document: unknown }).document = doc;
  try {
    return fn(doc);
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as unknown as { document?: unknown }).document;
    } else {
      (globalThis as unknown as { document: unknown }).document = prevDoc;
    }
  }
}

test('FOCUSABLE_SELECTOR covers all required interactive elements and excludes disabled/hidden/tabindex=-1', () => {
  assert.match(FOCUSABLE_SELECTOR, /button:not\(\[disabled\]\)/);
  assert.match(FOCUSABLE_SELECTOR, /a\[href\]/);
  assert.match(FOCUSABLE_SELECTOR, /input:not\(\[disabled\]\):not\(\[type="hidden"\]\)/);
  assert.match(FOCUSABLE_SELECTOR, /select:not\(\[disabled\]\)/);
  assert.match(FOCUSABLE_SELECTOR, /textarea:not\(\[disabled\]\)/);
  assert.match(FOCUSABLE_SELECTOR, /summary/);
  assert.match(FOCUSABLE_SELECTOR, /\[tabindex\]:not\(\[tabindex="-1"\]\)/);

  const visibleBtn = new MockEl({ tagName: 'BUTTON', id: 'btn' });
  const disabledBtn = new MockEl({ tagName: 'BUTTON', id: 'dis', disabled: true });
  const link = new MockEl({ tagName: 'A', id: 'link', attrs: { href: '#top' } });
  const input = new MockEl({ tagName: 'INPUT', id: 'inp' });
  const hiddenInput = new MockEl({ tagName: 'INPUT', id: 'hid-inp', attrs: { type: 'hidden' } });
  const select = new MockEl({ tagName: 'SELECT', id: 'sel' });
  const textarea = new MockEl({ tagName: 'TEXTAREA', id: 'ta' });
  const summary = new MockEl({ tagName: 'SUMMARY', id: 'sum' });
  const tabbable = new MockEl({ tagName: 'DIV', id: 'tab0', attrs: { tabindex: '0' } });
  const negTab = new MockEl({ tagName: 'H2', id: 'h2', attrs: { tabindex: '-1' } });
  const hiddenContainerBtn = new MockEl({ tagName: 'BUTTON', id: 'hid-anc', hiddenAncestor: true });
  const inertContainerBtn = new MockEl({ tagName: 'BUTTON', id: 'inert-anc', inertAncestor: true });

  const container = new MockEl({
    tagName: 'DIV',
    children: [
      visibleBtn,
      disabledBtn,
      link,
      input,
      hiddenInput,
      select,
      textarea,
      summary,
      tabbable,
      negTab,
      hiddenContainerBtn,
      inertContainerBtn,
    ],
  });

  const found = getFocusableElements(container as unknown as ParentNode).map((el) => el.id);
  assert.deepEqual(found, ['btn', 'link', 'inp', 'sel', 'ta', 'sum', 'tab0']);
  assert.equal(isElementVisible(hiddenContainerBtn as unknown as HTMLElement), false);
  assert.equal(isElementVisible(inertContainerBtn as unknown as HTMLElement), false);
});

test('trapModalFocus wraps Tab and Shift+Tab and pulls stray focus back into the modal', () => {
  withMockDocument((doc) => {
    const first = new MockEl({ tagName: 'BUTTON', id: 'first' });
    const middle = new MockEl({ tagName: 'TEXTAREA', id: 'mid' });
    const last = new MockEl({ tagName: 'SUMMARY', id: 'last' });
    const modal = new MockEl({ tagName: 'SECTION', children: [first, middle, last] });
    const outside = new MockEl({ tagName: 'BUTTON', id: 'outside' });

    const makeEvent = (shiftKey = false) => {
      let prevented = false;
      return {
        key: 'Tab',
        shiftKey,
        preventDefault() {
          prevented = true;
        },
        get defaultPrevented() {
          return prevented;
        },
      };
    };

    // Forward Tab from last wraps to first
    doc.activeElement = last;
    const e1 = makeEvent(false);
    assert.equal(trapModalFocus(e1 as unknown as KeyboardEvent, modal as unknown as HTMLElement), true);
    assert.equal(e1.defaultPrevented, true);
    assert.equal(doc.activeElement, first);

    // Backward Shift+Tab from first wraps to last
    const e2 = makeEvent(true);
    assert.equal(trapModalFocus(e2 as unknown as KeyboardEvent, modal as unknown as HTMLElement), true);
    assert.equal(e2.defaultPrevented, true);
    assert.equal(doc.activeElement, last);

    // Stray focus outside modal moves to first on Tab
    doc.activeElement = outside;
    const e3 = makeEvent(false);
    assert.equal(trapModalFocus(e3 as unknown as KeyboardEvent, modal as unknown as HTMLElement), true);
    assert.equal(e3.defaultPrevented, true);
    assert.equal(doc.activeElement, first);

    // Stray focus outside modal moves to last on Shift+Tab
    doc.activeElement = outside;
    const e4 = makeEvent(true);
    assert.equal(trapModalFocus(e4 as unknown as KeyboardEvent, modal as unknown as HTMLElement), true);
    assert.equal(e4.defaultPrevented, true);
    assert.equal(doc.activeElement, last);

    // Middle element lets browser advance naturally
    doc.activeElement = middle;
    const e5 = makeEvent(false);
    assert.equal(trapModalFocus(e5 as unknown as KeyboardEvent, modal as unknown as HTMLElement), false);
    assert.equal(e5.defaultPrevented, false);
  });
});

test('createModalFocusTracker preserves root trigger across chained modals and falls back when disconnected', () => {
  withMockDocument((doc) => {
    const hudTrigger = new MockEl({ tagName: 'BUTTON', id: 'places-button' });
    const chainedButton = new MockEl({ tagName: 'BUTTON', id: 'current-stations' });
    const hudFallback = new MockEl({ tagName: 'BUTTON', id: 'tasks-button' });

    const tracker = createModalFocusTracker(() => hudFallback as unknown as HTMLElement);

    // Open first modal from HUD trigger
    doc.activeElement = hudTrigger;
    tracker.capture(false);
    assert.equal(tracker.getOrigin(), hudTrigger);

    // Open chained modal from inside first modal -> must NOT overwrite origin
    doc.activeElement = chainedButton;
    tracker.capture(true);
    assert.equal(tracker.getOrigin(), hudTrigger);

    // Chained button gets detached on innerHTML replacement; closing restores root trigger
    chainedButton.isConnected = false;
    const restored = tracker.restore();
    assert.equal(restored, hudTrigger);
    assert.equal(doc.activeElement, hudTrigger);

    // When root trigger becomes disconnected before close, restore moves focus to HUD fallback
    doc.activeElement = hudTrigger;
    tracker.capture(false);
    hudTrigger.isConnected = false;
    const restoredFallback = tracker.restore();
    assert.equal(restoredFallback, hudFallback);
    assert.equal(doc.activeElement, hudFallback);

    // When modal opens while document.body is active, close falls back to HUD control
    doc.activeElement = doc.body;
    tracker.capture(false);
    assert.equal(tracker.getOrigin(), null);
    const restoredFromBody = tracker.restore();
    assert.equal(restoredFromBody, hudFallback);
  });
});

test('preserveFocusAcrossRender restores focus by stable data attr, label+index, or fallback panel root', () => {
  withMockDocument((doc) => {
    const container = new MockEl({ tagName: 'SECTION' });
    const layoutBtn1 = new MockEl({
      tagName: 'BUTTON',
      attrs: { 'data-layout': 'window' },
      textContent: 'Chase the light',
    });
    const layoutBtn2 = new MockEl({
      tagName: 'BUTTON',
      attrs: { 'data-layout': 'classic' },
      textContent: 'A familiar rhythm',
    });
    container.children = [layoutBtn1, layoutBtn2];

    // 1. Stable data attribute restoration
    doc.activeElement = layoutBtn1;
    let newLayoutBtn1!: MockEl;
    preserveFocusAcrossRender(container as unknown as HTMLElement, () => {
      layoutBtn1.isConnected = false;
      newLayoutBtn1 = new MockEl({
        tagName: 'BUTTON',
        attrs: { 'data-layout': 'window' },
        textContent: 'Chase the light',
      });
      const newLayoutBtn2 = new MockEl({
        tagName: 'BUTTON',
        attrs: { 'data-layout': 'classic' },
        textContent: 'A familiar rhythm',
      });
      container.children = [newLayoutBtn1, newLayoutBtn2];
    });
    assert.equal(doc.activeElement, newLayoutBtn1);
    assert.deepEqual(newLayoutBtn1.focusOptions, { preventScroll: true });

    // 2. Duplicate button label + index restoration
    const act1 = new MockEl({ tagName: 'BUTTON', textContent: 'Make time' });
    const act2 = new MockEl({ tagName: 'BUTTON', textContent: 'Make time' });
    container.children = [act1, act2];
    doc.activeElement = act2;
    let newAct2!: MockEl;
    preserveFocusAcrossRender(container as unknown as HTMLElement, () => {
      const newAct1 = new MockEl({ tagName: 'BUTTON', textContent: 'Make time' });
      newAct2 = new MockEl({ tagName: 'BUTTON', textContent: 'Make time' });
      container.children = [newAct1, newAct2];
    });
    assert.equal(doc.activeElement, newAct2);

    // 3. Removed/disabled button falls back to [role="tabpanel"]
    const claimBtn = new MockEl({ tagName: 'BUTTON', textContent: 'Keep this moment' });
    container.children = [claimBtn];
    doc.activeElement = claimBtn;
    let tabpanel!: MockEl;
    preserveFocusAcrossRender(container as unknown as HTMLElement, () => {
      tabpanel = new MockEl({ tagName: 'DIV', attrs: { role: 'tabpanel', tabindex: '0' } });
      const earnedBtn = new MockEl({ tagName: 'BUTTON', textContent: 'Part of your story', disabled: true });
      container.children = [tabpanel, earnedBtn];
    });
    assert.equal(doc.activeElement, tabpanel);

    // 4. Focus outside container is not stolen on redraw
    const outside = new MockEl({ tagName: 'BUTTON', id: 'modal-close' });
    doc.activeElement = outside;
    preserveFocusAcrossRender(container as unknown as HTMLElement, () => {
      container.children = [new MockEl({ tagName: 'BUTTON', textContent: 'Inside' })];
    });
    assert.equal(doc.activeElement, outside);
  });
});
