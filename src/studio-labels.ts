export type StudioOverlayLabel =
  | {
      key: string;
      kind: 'person';
      id: string;
      x: number;
      y: number;
      name: string;
      status: string;
      tone: 'default' | 'in-session' | 'tired';
    }
  | {
      key: string;
      kind: 'empty-desk';
      furnitureId: string;
      deskKind: string;
      x: number;
      y: number;
      label: string;
    }
  | {
      key: 'board';
      kind: 'board';
      x: number;
      y: number;
      label: string;
      srLabel?: string;
    }
  | {
      key: string;
      kind: 'story';
      storyId: string;
      x: number;
      y: number;
      title: string;
      iconMarkup: string;
    }
  | {
      key: 'whisper';
      kind: 'whisper';
      x: number;
      y: number;
      text: string;
    };

export interface ReconcileStudioLabelsOptions {
  fallbackFocus?: HTMLElement | null | (() => HTMLElement | null);
  document?: Document;
}

function setStyle(el: HTMLElement, prop: 'left' | 'top', value: string): void {
  if (el.style[prop] !== value) el.style[prop] = value;
}

function setAttr(el: HTMLElement, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

function setText(el: Element | undefined, value: string): void {
  if (el && el.textContent !== value) el.textContent = value;
}

function setClassFlag(el: HTMLElement, className: string, active: boolean): void {
  if (el.classList.contains(className) !== active) {
    el.classList.toggle(className, active);
  }
}

function createLabelNode(doc: Document, item: StudioOverlayLabel): HTMLElement {
  switch (item.kind) {
    case 'person': {
      const el = doc.createElement('button');
      el.className = 'studio-person';
      el.appendChild(doc.createElement('span'));
      el.appendChild(doc.createElement('small'));
      return el;
    }
    case 'empty-desk': {
      const el = doc.createElement('button');
      el.className = 'studio-empty-desk-label';
      el.appendChild(doc.createElement('span'));
      const sub = doc.createElement('small');
      sub.textContent = 'See why';
      el.appendChild(sub);
      return el;
    }
    case 'board': {
      const el = doc.createElement('button');
      el.className = 'studio-board-label';
      el.setAttribute('data-production-board', '');
      const kicker = doc.createElement('span');
      kicker.textContent = 'PRODUCTION';
      el.appendChild(kicker);
      el.appendChild(doc.createElement('strong'));
      const sr = doc.createElement('span');
      sr.className = 'sr-only';
      el.appendChild(sr);
      return el;
    }
    case 'story': {
      const el = doc.createElement('button');
      el.className = 'studio-story-marker';
      el.innerHTML = item.iconMarkup;
      const text = doc.createElement('span');
      text.textContent = 'Listen';
      el.appendChild(text);
      const sr = doc.createElement('span');
      sr.className = 'sr-only';
      el.appendChild(sr);
      return el;
    }
    case 'whisper': {
      const el = doc.createElement('div');
      el.className = 'studio-whisper';
      el.appendChild(doc.createElement('q'));
      return el;
    }
  }
}

function updateLabelNode(el: HTMLElement, item: StudioOverlayLabel): void {
  setStyle(el, 'left', `${Math.round(item.x)}px`);
  setStyle(el, 'top', `${Math.round(item.y)}px`);

  switch (item.kind) {
    case 'person': {
      setAttr(el, 'data-person', item.id);
      setClassFlag(el, 'in-session', item.tone === 'in-session');
      setClassFlag(el, 'tired', item.tone === 'tired');
      setText(el.children[0], item.name);
      setText(el.children[1], item.status);
      break;
    }
    case 'empty-desk': {
      const expectedClass = `studio-empty-desk-label is-${item.deskKind}`;
      if (el.className !== expectedClass) el.className = expectedClass;
      setAttr(el, 'data-empty-desk', item.furnitureId);
      setAttr(el, 'aria-label', `${item.label} · See why it is empty`);
      setText(el.children[0], item.label);
      break;
    }
    case 'board': {
      setText(el.children[1], item.label);
      setText(el.children[2], item.srLabel ?? ' · Open production board');
      break;
    }
    case 'story': {
      setAttr(el, 'data-story', item.storyId);
      setText(el.children[el.children.length - 1], `: ${item.title}`);
      break;
    }
    case 'whisper': {
      setText(el.children[0], item.text);
      break;
    }
  }
}

export function reconcileStudioLabels(
  container: HTMLElement,
  nodes: Map<string, HTMLElement>,
  items: readonly StudioOverlayLabel[],
  options?: ReconcileStudioLabelsOptions
): void {
  const doc = options?.document ?? container.ownerDocument ?? document;
  const activeKeys = new Set<string>();

  for (const item of items) {
    activeKeys.add(item.key);
    let el = nodes.get(item.key);
    if (!el) {
      el = createLabelNode(doc, item);
      nodes.set(item.key, el);
    }
    updateLabelNode(el, item);
    if (el.parentNode !== container) {
      container.appendChild(el);
    }
  }

  const staleKeys: string[] = [];
  const staleNodes = new Set<HTMLElement>();
  for (const [key, el] of nodes) {
    if (!activeKeys.has(key)) {
      staleKeys.push(key);
      staleNodes.add(el);
    }
  }

  if (staleKeys.length === 0) return;

  const activeElement = doc.activeElement;
  let focusedStale: HTMLElement | null = null;
  if (activeElement) {
    for (const el of staleNodes) {
      if (el === activeElement || (typeof el.contains === 'function' && el.contains(activeElement))) {
        focusedStale = el;
        break;
      }
    }
  }

  if (focusedStale) {
    const buttons = Array.from(container.children).filter(
      (child): child is HTMLElement => child.tagName.toUpperCase() === 'BUTTON'
    );
    const staleIndex = buttons.indexOf(focusedStale);
    const nextRemaining =
      buttons.slice(staleIndex + 1).find((button) => !staleNodes.has(button)) ??
      buttons.slice(0, Math.max(0, staleIndex)).find((button) => !staleNodes.has(button)) ??
      null;
    const fallback =
      typeof options?.fallbackFocus === 'function'
        ? options.fallbackFocus()
        : options?.fallbackFocus ?? doc.getElementById?.('studio-objective') ?? null;
    const target = nextRemaining ?? fallback;
    if (target && typeof target.focus === 'function') {
      target.focus();
    }
  }

  for (const key of staleKeys) {
    const el = nodes.get(key);
    nodes.delete(key);
    el?.remove();
  }
}
