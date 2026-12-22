import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SHORTCUTS,
  getModeShortcuts,
  hasModifierKey,
  isTextInputTarget,
  renderShortcutGuide,
  resolveShortcut,
  speedFromKey,
} from '../src/hotkeys.ts';

test('speedFromKey maps 1, 2, and 3 to simulation speeds 1, 2, and 4', () => {
  assert.equal(speedFromKey('1'), 1);
  assert.equal(speedFromKey('2'), 2);
  assert.equal(speedFromKey('3'), 4);
  assert.equal(speedFromKey('4'), null);
  assert.equal(speedFromKey('0'), null);
  assert.equal(speedFromKey(' '), null);
  assert.equal(speedFromKey('p'), null);
});

test('SHORTCUTS has zero key conflicts across modes and within each mode', () => {
  const seenKeys = new Map<string, string>();
  for (const shortcut of SHORTCUTS) {
    assert.equal(
      seenKeys.has(shortcut.key),
      false,
      `Duplicate key "${shortcut.key}" shared by ${seenKeys.get(shortcut.key)} and ${shortcut.id}`,
    );
    seenKeys.set(shortcut.key, shortcut.id);
  }

  for (const mode of ['office', 'studio'] as const) {
    const modeShortcuts = getModeShortcuts(mode);
    const modeKeys = new Set(modeShortcuts.map(s => s.key));
    assert.equal(modeKeys.size, modeShortcuts.length);
  }

  // Cross-mode keys resolve to the exact same action in both modes
  for (const [key, expectedId] of [
    ['1', 'speed-1'],
    ['2', 'speed-2'],
    ['3', 'speed-4'],
    [' ', 'pause'],
    ['escape', 'close'],
    ['q', 'rotate-left'],
    ['r', 'rotate-right'],
    ['p', 'projects'],
    ['j', 'journal'],
    ['t', 'people'],
  ] as const) {
    assert.equal(resolveShortcut('office', key)?.id, expectedId);
    assert.equal(resolveShortcut('studio', key)?.id, expectedId);
  }

  // Mode-specific keys resolve only in their own mode
  assert.equal(resolveShortcut('office', 'i')?.id, 'computer');
  assert.equal(resolveShortcut('studio', 'i'), undefined);
  assert.equal(resolveShortcut('office', 'k')?.id, 'tasks');
  assert.equal(resolveShortcut('studio', 'k'), undefined);
  assert.equal(resolveShortcut('office', 'g')?.id, 'places');
  assert.equal(resolveShortcut('studio', 'g'), undefined);
  assert.equal(resolveShortcut('studio', 'b')?.id, 'build');
  assert.equal(resolveShortcut('office', 'b'), undefined);
  assert.equal(resolveShortcut('studio', 'm')?.id, 'clients');
  assert.equal(resolveShortcut('office', 'm'), undefined);
});

test('isTextInputTarget blocks HTMLTextAreaElement, inputs, selects, and contenteditable nodes', () => {
  class FakeTextArea {}
  const prev = (globalThis as Record<string, unknown>).HTMLTextAreaElement;
  (globalThis as Record<string, unknown>).HTMLTextAreaElement = FakeTextArea;
  try {
    assert.equal(isTextInputTarget(new FakeTextArea() as unknown as EventTarget), true);
  } finally {
    if (prev === undefined) delete (globalThis as Record<string, unknown>).HTMLTextAreaElement;
    else (globalThis as Record<string, unknown>).HTMLTextAreaElement = prev;
  }

  assert.equal(isTextInputTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget), true);
  assert.equal(isTextInputTarget({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isTextInputTarget({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(isTextInputTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget), true);
  assert.equal(isTextInputTarget({ tagName: 'DIV', contentEditable: 'true' } as unknown as EventTarget), true);
  assert.equal(
    isTextInputTarget({ tagName: 'DIV', getAttribute: (n: string) => (n === 'contenteditable' ? '' : null) } as unknown as EventTarget),
    true,
  );
  assert.equal(isTextInputTarget({ tagName: 'DIV', contentEditable: 'false' } as unknown as EventTarget), false);
  assert.equal(isTextInputTarget({ tagName: 'BUTTON' } as unknown as EventTarget), false);
  assert.equal(isTextInputTarget(null), false);
});

test('hasModifierKey detects Ctrl, Alt, and Meta modifiers', () => {
  assert.equal(hasModifierKey({ ctrlKey: true }), true);
  assert.equal(hasModifierKey({ altKey: true }), true);
  assert.equal(hasModifierKey({ metaKey: true }), true);
  assert.equal(hasModifierKey({ ctrlKey: false, altKey: false, metaKey: false }), false);
  assert.equal(hasModifierKey({}), false);
});

test('renderShortcutGuide outputs every active binding for both modes and omits other-mode keys', () => {
  for (const mode of ['office', 'studio'] as const) {
    const html = renderShortcutGuide(mode);
    assert.match(html, /^<div class="keyboard-guide"/);
    for (const shortcut of getModeShortcuts(mode)) {
      assert.ok(
        html.includes(`<kbd>${shortcut.keyLabel}</kbd>`),
        `Expected ${mode} guide to include <kbd>${shortcut.keyLabel}</kbd> for ${shortcut.id}`,
      );
    }
    const otherMode = mode === 'office' ? 'studio' : 'office';
    for (const shortcut of getModeShortcuts(otherMode)) {
      if (!shortcut.modes.includes(mode)) {
        assert.equal(
          html.includes(`<kbd>${shortcut.keyLabel}</kbd>`),
          false,
          `Did not expect ${mode} guide to include ${otherMode}-only key <kbd>${shortcut.keyLabel}</kbd>`,
        );
      }
    }
  }
});
