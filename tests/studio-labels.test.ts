import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileStudioLabels, type StudioOverlayLabel } from '../src/studio-labels.ts';

class FakeClassList {
  private readonly classes = new Set<string>();

  setFromString(value: string): void {
    this.classes.clear();
    for (const part of value.trim().split(/\s+/)) {
      if (part) this.classes.add(part);
    }
  }

  toString(): string {
    return Array.from(this.classes).join(' ');
  }

  contains(name: string): boolean {
    return this.classes.has(name);
  }

  toggle(name: string, force?: boolean): boolean {
    const next = force ?? !this.classes.has(name);
    if (next) this.classes.add(name);
    else this.classes.delete(name);
    return next;
  }
}

class FakeElement {
  readonly tagName: string;
  readonly ownerDocument: FakeDocument;
  readonly children: FakeElement[] = [];
  readonly style: { left: string; top: string } = { left: '', top: '' };
  readonly classList = new FakeClassList();
  parentNode: FakeElement | null = null;
  innerHTML = '';
  appendChildCalls = 0;
  setAttributeCalls: Array<{ name: string; value: string }> = [];
  focusCalls = 0;
  private readonly attrs = new Map<string, string>();
  private _textContent = '';

  constructor(tagName: string, ownerDocument: FakeDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
  }

  get className(): string {
    return this.classList.toString();
  }

  set className(value: string) {
    this.classList.setFromString(value);
  }

  get textContent(): string {
    return this._textContent;
  }

  set textContent(value: string) {
    this._textContent = value;
  }

  get isConnected(): boolean {
    let cur: FakeElement | null = this;
    while (cur) {
      if (cur === this.ownerDocument.body) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  appendChild(child: FakeElement): FakeElement {
    this.appendChildCalls += 1;
    if (child.parentNode) child.remove();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove(): void {
    if (!this.parentNode) return;
    if (this.ownerDocument.activeElement && (this === this.ownerDocument.activeElement || this.contains(this.ownerDocument.activeElement))) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
  }

  contains(target: FakeElement | null): boolean {
    let cur: FakeElement | null = target;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  getAttribute(name: string): string | null {
    return this.attrs.has(name) ? this.attrs.get(name)! : null;
  }

  setAttribute(name: string, value: string): void {
    this.setAttributeCalls.push({ name, value });
    this.attrs.set(name, value);
  }

  focus(): void {
    this.focusCalls += 1;
    this.ownerDocument.activeElement = this;
  }
}

class FakeDocument {
  readonly body: FakeElement;
  activeElement: FakeElement | null;
  private readonly byId = new Map<string, FakeElement>();

  constructor() {
    this.body = new FakeElement('body', this);
    this.activeElement = this.body;
  }

  createElement(tagName: string): FakeElement {
    return new FakeElement(tagName, this);
  }

  registerId(id: string, el: FakeElement): void {
    this.byId.set(id, el);
  }

  getElementById(id: string): FakeElement | null {
    return this.byId.get(id) ?? null;
  }
}

function createHarness() {
  const doc = new FakeDocument();
  const container = doc.createElement('div');
  const objective = doc.createElement('button');
  doc.body.appendChild(container);
  doc.body.appendChild(objective);
  doc.registerId('studio-objective', objective);
  const nodes = new Map<string, HTMLElement>();
  return {
    doc,
    container: container as unknown as HTMLElement,
    rawContainer: container,
    objective: objective as unknown as HTMLElement,
    rawObjective: objective,
    nodes,
    reconcile(items: readonly StudioOverlayLabel[]) {
      reconcileStudioLabels(container as unknown as HTMLElement, nodes, items, {
        document: doc as unknown as Document,
        fallbackFocus: () => doc.getElementById('studio-objective') as unknown as HTMLElement | null,
      });
    },
  };
}

test('preserves button identity, focus, and avoids re-insertion across coordinate moves', () => {
  const h = createHarness();
  const basePerson: StudioOverlayLabel = {
    key: 'person:founder',
    kind: 'person',
    id: 'founder',
    x: 120.4,
    y: 240.2,
    name: 'You',
    status: '45% · design',
    tone: 'default',
  };

  h.reconcile([basePerson]);
  const firstNode = h.nodes.get('person:founder') as unknown as FakeElement;
  assert.ok(firstNode);
  assert.equal(h.rawContainer.appendChildCalls, 1);
  assert.equal(firstNode.style.left, '120px');
  assert.equal(firstNode.style.top, '240px');
  assert.equal(firstNode.getAttribute('aria-label'), null);
  assert.equal(firstNode.children[0].textContent, 'You');
  assert.equal(firstNode.children[1].textContent, '45% · design');

  firstNode.focus();
  assert.equal(h.doc.activeElement, firstNode);

  // Move worker by 1px with identical status
  h.reconcile([{ ...basePerson, x: 121.3, y: 241.6 }]);
  const secondNode = h.nodes.get('person:founder') as unknown as FakeElement;
  assert.equal(secondNode, firstNode);
  assert.equal(h.doc.activeElement, firstNode);
  assert.equal(h.rawContainer.appendChildCalls, 1);
  assert.equal(firstNode.style.left, '121px');
  assert.equal(firstNode.style.top, '242px');
});

test('skips redundant attribute updates and updates selectively when status or tone changes', () => {
  const h = createHarness();
  const person: StudioOverlayLabel = {
    key: 'person:maya',
    kind: 'person',
    id: 'maya',
    x: 200,
    y: 300,
    name: 'Maya',
    status: 'Working',
    tone: 'default',
  };

  h.reconcile([person]);
  const node = h.nodes.get('person:maya') as unknown as FakeElement;
  const initialDataCalls = node.setAttributeCalls.filter((c) => c.name === 'data-person').length;
  assert.equal(initialDataCalls, 1);
  assert.equal(node.getAttribute('aria-label'), null);

  // Move without changing attributes
  h.reconcile([{ ...person, x: 205, y: 301 }]);
  assert.equal(node.setAttributeCalls.filter((c) => c.name === 'data-person').length, 1);

  // Change status and tone to tired, then in-session
  h.reconcile([{ ...person, status: 'Taking a break', tone: 'tired' }]);
  assert.equal(node.children[1].textContent, 'Taking a break');
  assert.equal(node.classList.contains('tired'), true);
  assert.equal(node.classList.contains('in-session'), false);

  h.reconcile([{ ...person, status: 'Practising design · 15 min', tone: 'in-session' }]);
  assert.equal(node.classList.contains('tired'), false);
  assert.equal(node.classList.contains('in-session'), true);
});

test('reconciles board, story marker, and whisper nodes in place and removes stale entries', () => {
  const h = createHarness();
  h.reconcile([
    { key: 'board', kind: 'board', x: 300, y: 200, label: 'Discovery · 20%', srLabel: ' · Open production board' },
    { key: 'story:s1', kind: 'story', storyId: 's1', x: 350, y: 250, title: 'First draft', iconMarkup: '<svg></svg>' },
    { key: 'whisper', kind: 'whisper', x: 400, y: 260, text: 'Almost ready.' },
  ]);

  const boardNode = h.nodes.get('board') as unknown as FakeElement;
  const storyNode = h.nodes.get('story:s1') as unknown as FakeElement;
  const whisperNode = h.nodes.get('whisper') as unknown as FakeElement;

  assert.equal(boardNode.getAttribute('data-production-board'), '');
  assert.equal(boardNode.getAttribute('aria-label'), null);
  assert.equal(boardNode.children[0].textContent, 'PRODUCTION');
  assert.equal(boardNode.children[1].textContent, 'Discovery · 20%');
  assert.equal(boardNode.children[2].className, 'sr-only');
  assert.equal(boardNode.children[2].textContent, ' · Open production board');
  assert.equal(storyNode.getAttribute('data-story'), 's1');
  assert.equal(storyNode.getAttribute('aria-label'), null);
  assert.equal(storyNode.innerHTML, '<svg></svg>');
  assert.equal(storyNode.children[0].textContent, 'Listen');
  assert.equal(storyNode.children[1].className, 'sr-only');
  assert.equal(storyNode.children[1].textContent, ': First draft');
  assert.equal(whisperNode.tagName, 'DIV');
  assert.equal(whisperNode.children[0].textContent, 'Almost ready.');

  // Update board and whisper in place, remove story
  h.reconcile([
    { key: 'board', kind: 'board', x: 305, y: 202, label: 'Discovery · 40%', srLabel: ' · Open production board' },
    { key: 'whisper', kind: 'whisper', x: 410, y: 265, text: 'Looks sharp.' },
  ]);

  assert.equal(h.nodes.get('board'), boardNode as unknown as HTMLElement);
  assert.equal(boardNode.children[1].textContent, 'Discovery · 40%');
  assert.equal(h.nodes.get('whisper'), whisperNode as unknown as HTMLElement);
  assert.equal(whisperNode.children[0].textContent, 'Looks sharp.');
  assert.equal(h.nodes.has('story:s1'), false);
  assert.equal(storyNode.parentNode, null);
  assert.equal(h.rawContainer.children.length, 2);
});

test('moves focus to the next remaining button when a focused label disappears, or falls back to #studio-objective', () => {
  const h = createHarness();
  const founder: StudioOverlayLabel = {
    key: 'person:founder',
    kind: 'person',
    id: 'founder',
    x: 100,
    y: 200,
    name: 'You',
    status: 'Working',
    tone: 'default',
  };
  const maya: StudioOverlayLabel = {
    key: 'person:maya',
    kind: 'person',
    id: 'maya',
    x: 200,
    y: 200,
    name: 'Maya',
    status: 'Working',
    tone: 'default',
  };
  const board: StudioOverlayLabel = {
    key: 'board',
    kind: 'board',
    x: 300,
    y: 200,
    label: 'Discovery',
    srLabel: ' · Open production board',
  };

  h.reconcile([founder, maya, board]);
  const founderNode = h.nodes.get('person:founder') as unknown as FakeElement;
  const mayaNode = h.nodes.get('person:maya') as unknown as FakeElement;
  const boardNode = h.nodes.get('board') as unknown as FakeElement;

  // Focus middle button (maya) and remove it -> focus moves to next remaining button (board)
  mayaNode.focus();
  h.reconcile([founder, board]);
  assert.equal(h.doc.activeElement, boardNode);
  assert.equal(mayaNode.parentNode, null);

  // Remove last button (board) while focused -> focus wraps to earlier remaining button (founder)
  h.reconcile([founder]);
  assert.equal(h.doc.activeElement, founderNode);

  // Remove final button (founder) while focused (only a non-focusable whisper remains) -> falls back to #studio-objective
  h.reconcile([{ key: 'whisper', kind: 'whisper', x: 150, y: 210, text: 'Quiet room.' }]);
  assert.equal(h.doc.activeElement, h.rawObjective);
  assert.equal(h.rawObjective.focusCalls, 1);
});

test('does not steal focus when an unfocused stale label is removed', () => {
  const h = createHarness();
  const founder: StudioOverlayLabel = {
    key: 'person:founder',
    kind: 'person',
    id: 'founder',
    x: 100,
    y: 200,
    name: 'You',
    status: 'Working',
    tone: 'default',
  };
  const maya: StudioOverlayLabel = {
    key: 'person:maya',
    kind: 'person',
    id: 'maya',
    x: 200,
    y: 200,
    name: 'Maya',
    status: 'Working',
    tone: 'default',
  };

  h.reconcile([founder, maya]);
  const founderNode = h.nodes.get('person:founder') as unknown as FakeElement;
  founderNode.focus();

  h.reconcile([founder]);
  assert.equal(h.doc.activeElement, founderNode);
  assert.equal(h.rawObjective.focusCalls, 0);
});

test('reconciles empty-desk labels in place and updates class, label, and aria-label selectively', () => {
  const h = createHarness();
  const desk: StudioOverlayLabel = {
    key: 'desk:f1',
    kind: 'empty-desk',
    furnitureId: 'f1',
    deskKind: 'vacant',
    x: 240,
    y: 310,
    label: 'Open desk',
  };

  h.reconcile([desk]);
  const node = h.nodes.get('desk:f1') as unknown as FakeElement;
  assert.ok(node);
  assert.equal(node.tagName, 'BUTTON');
  assert.equal(node.className, 'studio-empty-desk-label is-vacant');
  assert.equal(node.getAttribute('data-empty-desk'), 'f1');
  assert.equal(node.getAttribute('aria-label'), 'Open desk · See why it is empty');
  assert.equal(node.children[0].textContent, 'Open desk');
  assert.equal(node.children[1].textContent, 'See why');

  node.focus();
  h.reconcile([{ ...desk, x: 246, y: 315, deskKind: 'departed', label: 'Former desk' }]);
  assert.equal(h.nodes.get('desk:f1'), node as unknown as HTMLElement);
  assert.equal(h.doc.activeElement, node);
  assert.equal(node.className, 'studio-empty-desk-label is-departed');
  assert.equal(node.getAttribute('aria-label'), 'Former desk · See why it is empty');
  assert.equal(node.children[0].textContent, 'Former desk');
  assert.equal(node.style.left, '246px');
  assert.equal(node.style.top, '315px');
});
