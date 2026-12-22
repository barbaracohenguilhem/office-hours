import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  KEYBOARD_SHORTCUTS,
  dispatchShortcut,
  getShortcutsForMode,
  isEditableTarget,
  isInteractiveActivationTarget,
  renderKeyboardGuide,
  shouldIgnoreShortcutEvent,
  speedFromKey,
  type ShortcutEventLike,
  type ShortcutHandlers,
} from '../src/keyboard-shortcuts.ts';

class FakeTarget {
  tagName: string;
  isContentEditable: boolean;
  attributes: Map<string, string>;
  parent: FakeTarget | null = null;

  constructor(
    tagName: string,
    options: { isContentEditable?: boolean; attributes?: Record<string, string>; parent?: FakeTarget } = {},
  ) {
    this.tagName = tagName.toUpperCase();
    this.isContentEditable = options.isContentEditable ?? false;
    this.attributes = new Map(Object.entries(options.attributes ?? {}));
    this.parent = options.parent ?? null;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  closest(selector: string): FakeTarget | null {
    const tokens = selector.split(',').map((s) => s.trim().toLowerCase());
    let cur: FakeTarget | null = this;
    while (cur) {
      const tag = cur.tagName.toLowerCase();
      for (const token of tokens) {
        if (token === tag) return cur;
        if (token.startsWith('[contenteditable=')) {
          const val = cur.getAttribute('contenteditable');
          if (val !== null && token === `[contenteditable="${val}"]`) return cur;
        }
        if (token === '[role="button"]' && cur.getAttribute('role') === 'button') return cur;
      }
      cur = cur.parent;
    }
    return null;
  }
}

function makeEvent(
  key: string,
  options: {
    target?: EventTarget | null;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    repeat?: boolean;
  } = {},
): ShortcutEventLike & { defaultPrevented: boolean } {
  const event = {
    key,
    target: options.target ?? null,
    ctrlKey: options.ctrlKey ?? false,
    metaKey: options.metaKey ?? false,
    altKey: options.altKey ?? false,
    repeat: options.repeat ?? false,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  };
  return event;
}

describe('keyboard-shortcuts registry and dispatcher', () => {
  it('assigns zero conflicting single-letter shortcut keys across Office life and Independent', () => {
    const officeSingleLetters = new Map<string, string>();
    const studioSingleLetters = new Map<string, string>();

    for (const binding of KEYBOARD_SHORTCUTS) {
      if (!/^[a-z]$/.test(binding.key) || binding.scope !== 'gameplay') continue;
      if (binding.modes.includes('office')) {
        assert.ok(
          !officeSingleLetters.has(binding.key),
          `Duplicate office single-letter key: ${binding.key}`,
        );
        officeSingleLetters.set(binding.key, binding.id);
      }
      if (binding.modes.includes('studio')) {
        assert.ok(
          !studioSingleLetters.has(binding.key),
          `Duplicate studio single-letter key: ${binding.key}`,
        );
        studioSingleLetters.set(binding.key, binding.id);
      }
    }

    for (const [key, officeAction] of officeSingleLetters) {
      const studioAction = studioSingleLetters.get(key);
      if (studioAction !== undefined) {
        assert.equal(
          officeAction,
          studioAction,
          `Single-letter key "${key}" maps to "${officeAction}" in Office life but "${studioAction}" in Independent`,
        );
      }
    }

    // Shared keys are identical in both modes
    assert.equal(officeSingleLetters.get('p'), 'projects');
    assert.equal(studioSingleLetters.get('p'), 'projects');
    assert.equal(officeSingleLetters.get('j'), 'journal');
    assert.equal(studioSingleLetters.get('j'), 'journal');
    assert.equal(officeSingleLetters.get('q'), 'rotate-left');
    assert.equal(studioSingleLetters.get('q'), 'rotate-left');
    assert.equal(officeSingleLetters.get('r'), 'rotate-right');
    assert.equal(studioSingleLetters.get('r'), 'rotate-right');

    // Mode-specific keys match the specification
    assert.equal(officeSingleLetters.get('t'), 'tasks');
    assert.equal(officeSingleLetters.get('k'), 'computer');
    assert.equal(officeSingleLetters.get('m'), 'places');
    assert.equal(officeSingleLetters.get('o'), 'floor-board');
    assert.equal(officeSingleLetters.get('l'), 'personal-life');
    assert.equal(officeSingleLetters.get('h'), 'photo-mode');
    assert.equal(officeSingleLetters.get('v'), 'director-selection');
    assert.equal(officeSingleLetters.get('e'), 'interact');
    assert.equal(officeSingleLetters.get('f'), 'listen');
    assert.equal(officeSingleLetters.get('c'), 'camera');

    assert.equal(studioSingleLetters.get('b'), 'build');
    assert.equal(studioSingleLetters.get('g'), 'people');
    assert.equal(studioSingleLetters.get('n'), 'clients');
  });

  it('ignores modifier keys, repeated one-shot events, and editable targets', () => {
    const triggered: string[] = [];
    const handlers: ShortcutHandlers = {
      journal: () => triggered.push('journal'),
      projects: () => triggered.push('projects'),
      'build-move-up': () => triggered.push('build-move-up'),
    };

    assert.equal(dispatchShortcut('studio', makeEvent('j', { ctrlKey: true }), handlers), null);
    assert.equal(dispatchShortcut('studio', makeEvent('j', { metaKey: true }), handlers), null);
    assert.equal(dispatchShortcut('studio', makeEvent('j', { altKey: true }), handlers), null);
    assert.equal(dispatchShortcut('studio', makeEvent('j', { repeat: true }), handlers), null);

    // Editable controls: input, select, textarea, contentEditable
    const input = new FakeTarget('input') as unknown as EventTarget;
    const select = new FakeTarget('select') as unknown as EventTarget;
    const textarea = new FakeTarget('textarea') as unknown as EventTarget;
    const editableDiv = new FakeTarget('div', { isContentEditable: true }) as unknown as EventTarget;
    const nestedInEditable = new FakeTarget('span', {
      parent: new FakeTarget('div', { attributes: { contenteditable: 'true' } }),
    }) as unknown as EventTarget;

    for (const target of [input, select, textarea, editableDiv, nestedInEditable]) {
      assert.equal(isEditableTarget(target), true);
      assert.equal(dispatchShortcut('studio', makeEvent('j', { target }), handlers), null);
      assert.equal(dispatchShortcut('office', makeEvent('p', { target }), handlers), null);
    }

    assert.deepEqual(triggered, []);

    // Repeatable build-mode arrow key still fires on repeat
    const repeatArrow = makeEvent('ArrowUp', { repeat: true });
    assert.equal(
      dispatchShortcut('studio', repeatArrow, handlers, { scope: 'build' }),
      'build-move-up',
    );
    assert.equal(repeatArrow.defaultPrevented, true);
    assert.deepEqual(triggered, ['build-move-up']);
  });

  it('exempts Space and Enter when focus is on a button, anchor link, or summary element', () => {
    const button = new FakeTarget('button') as unknown as EventTarget;
    const spanInsideButton = new FakeTarget('span', {
      parent: new FakeTarget('button'),
    }) as unknown as EventTarget;
    const anchor = new FakeTarget('a') as unknown as EventTarget;
    const summary = new FakeTarget('summary') as unknown as EventTarget;
    const roleButton = new FakeTarget('div', { attributes: { role: 'button' } }) as unknown as EventTarget;
    const nestedInRoleButton = new FakeTarget('span', {
      parent: new FakeTarget('div', { attributes: { role: 'button' } }),
    }) as unknown as EventTarget;
    const body = new FakeTarget('body') as unknown as EventTarget;

    for (const target of [button, spanInsideButton, anchor, summary, roleButton, nestedInRoleButton]) {
      assert.equal(isInteractiveActivationTarget(target), true);
      assert.equal(shouldIgnoreShortcutEvent(makeEvent(' ', { target })), true);
      assert.equal(shouldIgnoreShortcutEvent(makeEvent('Enter', { target })), true);
    }

    const calls: string[] = [];
    const handlers: ShortcutHandlers = {
      pause: () => calls.push('pause'),
      projects: () => calls.push('projects'),
      'build-confirm': () => calls.push('build-confirm'),
    };

    // Space on focused HUD button or anchor does not pause or call preventDefault
    const spaceOnButton = makeEvent(' ', { target: button });
    assert.equal(dispatchShortcut('office', spaceOnButton, handlers), null);
    assert.equal(spaceOnButton.defaultPrevented, false);

    const spaceOnAnchor = makeEvent(' ', { target: anchor });
    assert.equal(dispatchShortcut('studio', spaceOnAnchor, handlers), null);
    assert.equal(spaceOnAnchor.defaultPrevented, false);

    const enterOnSummary = makeEvent('Enter', { target: summary });
    assert.equal(dispatchShortcut('studio', enterOnSummary, handlers, { scope: 'build' }), null);
    assert.equal(enterOnSummary.defaultPrevented, false);

    // Non-Space/Enter shortcuts still work when a HUD button is focused
    assert.equal(dispatchShortcut('office', makeEvent('p', { target: button }), handlers), 'projects');

    // Space on non-interactive gameplay surface pauses and prevents default scroll
    const spaceOnBody = makeEvent(' ', { target: body });
    assert.equal(dispatchShortcut('office', spaceOnBody, handlers), 'pause');
    assert.equal(spaceOnBody.defaultPrevented, true);

    assert.deepEqual(calls, ['projects', 'pause']);
  });

  it('renders complete Help guides directly from the registry for both modes', () => {
    const officeGuide = renderKeyboardGuide('office');
    for (const binding of getShortcutsForMode('office', 'gameplay')) {
      assert.ok(
        officeGuide.includes(`<kbd>${binding.keyLabel}</kbd>`),
        `Office Help guide missing key cap ${binding.keyLabel}`,
      );
      assert.ok(
        officeGuide.includes(binding.label),
        `Office Help guide missing label ${binding.label}`,
      );
    }
    assert.ok(officeGuide.includes('<kbd>O</kbd> Floor board'));
    assert.ok(officeGuide.includes('<kbd>M</kbd> Places'));
    assert.ok(officeGuide.includes('<kbd>P</kbd> Projects'));
    assert.ok(officeGuide.includes('<kbd>J</kbd> Journal'));
    assert.ok(officeGuide.includes('<kbd>T</kbd> Tasks'));
    assert.ok(officeGuide.includes('<kbd>K</kbd> Computer'));

    const studioGuide = renderKeyboardGuide('studio');
    for (const binding of getShortcutsForMode('studio', 'gameplay')) {
      assert.ok(
        studioGuide.includes(`<kbd>${binding.keyLabel}</kbd>`),
        `Studio Help guide missing key cap ${binding.keyLabel}`,
      );
      assert.ok(
        studioGuide.includes(binding.label),
        `Studio Help guide missing label ${binding.label}`,
      );
    }
    assert.ok(studioGuide.includes('<kbd>B</kbd> Build'));
    assert.ok(studioGuide.includes('<kbd>G</kbd> People'));
    assert.ok(studioGuide.includes('<kbd>N</kbd> Clients'));
    assert.ok(studioGuide.includes('<kbd>Arrows</kbd> Move placement'));
    assert.ok(studioGuide.includes('<kbd>R</kbd> Rotate placement'));
    assert.ok(studioGuide.includes('<kbd>Enter</kbd> Confirm placement'));
    assert.ok(studioGuide.includes('<kbd>Esc</kbd> Cancel placement'));
    assert.ok(officeGuide.includes('<kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> Speed'));
    assert.ok(studioGuide.includes('<kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> Speed'));
    assert.ok(officeGuide.includes('<kbd>Space</kbd> Pause / resume'));
    assert.ok(studioGuide.includes('<kbd>Space</kbd> Pause / resume'));
  });

  it('maps 1, 2, and 3 to simulation speeds 1, 2, and 4 and dispatches them in both modes', () => {
    assert.equal(speedFromKey('1'), 1);
    assert.equal(speedFromKey('2'), 2);
    assert.equal(speedFromKey('3'), 4);
    assert.equal(speedFromKey('4'), null);
    assert.equal(speedFromKey('0'), null);
    assert.equal(speedFromKey(' '), null);

    for (const mode of ['office', 'studio'] as const) {
      const speeds: number[] = [];
      const handlers: ShortcutHandlers = {
        'speed-1': () => speeds.push(1),
        'speed-2': () => speeds.push(2),
        'speed-4': () => speeds.push(4),
      };
      assert.equal(dispatchShortcut(mode, makeEvent('1'), handlers), 'speed-1');
      assert.equal(dispatchShortcut(mode, makeEvent('2'), handlers), 'speed-2');
      assert.equal(dispatchShortcut(mode, makeEvent('3'), handlers), 'speed-4');
      assert.deepEqual(speeds, [1, 2, 4]);
    }
  });
});
