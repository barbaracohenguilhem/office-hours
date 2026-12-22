import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PREFERENCES_KEY,
  formatShortcutKbd,
  formatShortcutKey,
  loadPreferences,
  loadShortcutMode,
  matchesShortcut,
  nextShortcutMode,
  officeKeyboardGuideHtml,
  officeMovementHint,
  releaseMovementKeys,
  resolveShortcutKey,
  savePreferences,
  saveShortcutMode,
  shortcutModeLabel,
  type StorageLike,
} from '../src/shortcuts.ts';
import {
  dispatchShortcut,
  renderKeyboardGuide,
  type ShortcutEventLike,
  type ShortcutHandlers,
} from '../src/keyboard-shortcuts.ts';

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

test('preference loading falls back safely to single when storage is missing, throws, or is corrupted', () => {
  assert.equal(loadShortcutMode(null), 'single');
  assert.deepEqual(loadPreferences(null), { sound: true, shadows: true, shortcutMode: 'single' });

  const throwingStorage: StorageLike = {
    getItem() {
      throw new Error('storage blocked');
    },
    setItem() {
      throw new Error('storage blocked');
    },
  };
  assert.equal(loadShortcutMode(throwingStorage), 'single');
  assert.equal(saveShortcutMode('off', throwingStorage), 'off');

  const corrupted = memoryStorage({ [PREFERENCES_KEY]: '{not valid json' });
  assert.equal(loadShortcutMode(corrupted), 'single');

  const invalidType = memoryStorage({ [PREFERENCES_KEY]: JSON.stringify(['unexpected']) });
  assert.equal(loadShortcutMode(invalidType), 'single');

  const unknownValue = memoryStorage({
    [PREFERENCES_KEY]: JSON.stringify({ sound: false, shadows: false, shortcutMode: 'ctrl' }),
  });
  assert.deepEqual(loadPreferences(unknownValue), {
    sound: false,
    shadows: false,
    shortcutMode: 'single',
  });
});

test('preference persistence preserves existing keys across Office and Studio updates', () => {
  const store = memoryStorage({
    [PREFERENCES_KEY]: JSON.stringify({ sound: false, shadows: true, extra: 'keep-me' }),
  });

  assert.equal(saveShortcutMode('alt', store), 'alt');
  assert.equal(loadShortcutMode(store), 'alt');
  assert.deepEqual(loadPreferences(store), {
    sound: false,
    shadows: true,
    shortcutMode: 'alt',
  });
  assert.equal(JSON.parse(store.data.get(PREFERENCES_KEY)!).extra, 'keep-me');

  const updated = savePreferences({ shadows: false }, store);
  assert.deepEqual(updated, { sound: false, shadows: false, shortcutMode: 'alt' });
  assert.equal(loadShortcutMode(store), 'alt');

  assert.equal(saveShortcutMode('off', store), 'off');
  assert.equal(loadShortcutMode(store), 'off');
});

test('shortcut mode cycles through single -> alt -> off -> single with clear labels', () => {
  assert.equal(nextShortcutMode('single'), 'alt');
  assert.equal(nextShortcutMode('alt'), 'off');
  assert.equal(nextShortcutMode('off'), 'single');

  assert.equal(shortcutModeLabel('single'), 'Single keys');
  assert.equal(shortcutModeLabel('alt'), 'Require Alt');
  assert.equal(shortcutModeLabel('off'), 'Off');
});

test('single mode matches bare letters and ignores Ctrl, Meta, and Alt chords', () => {
  assert.equal(resolveShortcutKey({ key: 'e', code: 'KeyE' }, 'single'), 'e');
  assert.equal(resolveShortcutKey({ key: 'E', code: 'KeyE' }, 'single'), 'e');
  assert.equal(matchesShortcut({ key: 'b', code: 'KeyB' }, 'b', 'single'), true);

  assert.equal(resolveShortcutKey({ key: 'e', code: 'KeyE', ctrlKey: true }, 'single'), null);
  assert.equal(resolveShortcutKey({ key: 'e', code: 'KeyE', metaKey: true }, 'single'), null);
  assert.equal(resolveShortcutKey({ key: 'e', code: 'KeyE', altKey: true }, 'single'), null);
  assert.equal(resolveShortcutKey({ key: 'Escape', code: 'Escape' }, 'single'), null);
  assert.equal(resolveShortcutKey({ key: 'ArrowUp', code: 'ArrowUp' }, 'single'), null);
});

test('off mode rejects all single-character and Alt+character shortcuts', () => {
  const allMappedLetters = ['w', 'a', 's', 'd', 'e', 'f', 'h', 'o', 'l', 'b', 'v', 'c', 'p', 'j', 'm', 'q', 'r', 't'];
  for (const letter of allMappedLetters) {
    const code = `Key${letter.toUpperCase()}`;
    assert.equal(resolveShortcutKey({ key: letter, code }, 'off'), null);
    assert.equal(resolveShortcutKey({ key: letter, code, altKey: true }, 'off'), null);
    assert.equal(matchesShortcut({ key: letter, code, altKey: true }, letter, 'off'), false);
  }
});

test('alt mode rejects bare keys, ignores Ctrl/Meta, and supports Windows/Linux Alt and macOS Option dead keys/symbols', () => {
  // Bare keys rejected
  assert.equal(resolveShortcutKey({ key: 'b', code: 'KeyB' }, 'alt'), null);
  assert.equal(resolveShortcutKey({ key: 'p', code: 'KeyP' }, 'alt'), null);
  assert.equal(resolveShortcutKey({ key: 'e', code: 'KeyE' }, 'alt'), null);

  // Ctrl or Meta ignored even with Alt
  assert.equal(resolveShortcutKey({ key: 'e', code: 'KeyE', altKey: true, ctrlKey: true }, 'alt'), null);
  assert.equal(resolveShortcutKey({ key: 'e', code: 'KeyE', altKey: true, metaKey: true }, 'alt'), null);

  // Windows / Linux Alt+key
  assert.equal(resolveShortcutKey({ key: 'b', code: 'KeyB', altKey: true }, 'alt'), 'b');
  assert.equal(resolveShortcutKey({ key: 'P', code: 'KeyP', altKey: true }, 'alt'), 'p');
  assert.equal(matchesShortcut({ key: 'r', code: 'KeyR', altKey: true }, 'r', 'alt'), true);

  // macOS Option dead keys and special characters fall back to KeyboardEvent.code
  assert.equal(resolveShortcutKey({ key: 'Dead', code: 'KeyE', altKey: true }, 'alt'), 'e');
  assert.equal(resolveShortcutKey({ key: '∫', code: 'KeyB', altKey: true }, 'alt'), 'b');
  assert.equal(resolveShortcutKey({ key: 'π', code: 'KeyP', altKey: true }, 'alt'), 'p');
  assert.equal(resolveShortcutKey({ key: '∑', code: 'KeyW', altKey: true }, 'alt'), 'w');
  assert.equal(resolveShortcutKey({ key: '®', code: 'KeyR', altKey: true }, 'alt'), 'r');
  assert.equal(resolveShortcutKey({ key: '∆', code: 'KeyJ', altKey: true }, 'alt'), 'j');
  assert.equal(matchesShortcut({ key: 'Dead', code: 'KeyE', altKey: true }, 'e', 'alt'), true);
});

test('releaseMovementKeys clears macOS Option keyup symbols and releases WASD when Alt is released in alt mode', () => {
  const keys = new Set(['w', 'arrowright']);
  releaseMovementKeys(keys, { key: '∑', code: 'KeyW', altKey: true }, 'alt');
  assert.equal(keys.has('w'), false);
  assert.equal(keys.has('arrowright'), true);

  keys.add('a');
  keys.add('d');
  releaseMovementKeys(keys, { key: 'Alt', code: 'AltLeft', altKey: false }, 'alt');
  assert.equal(keys.has('a'), false);
  assert.equal(keys.has('d'), false);
  assert.equal(keys.has('arrowright'), true);

  releaseMovementKeys(keys, { key: 'ArrowRight', code: 'ArrowRight' }, 'alt');
  assert.equal(keys.size, 0);
});

test('shortcut label formatting matches single, alt, and off modes with zero stale single-key prompts in off mode', () => {
  assert.equal(formatShortcutKey('e', 'single'), 'E');
  assert.equal(formatShortcutKey('e', 'alt'), 'Alt+E');
  assert.equal(formatShortcutKey('e', 'off'), null);

  assert.equal(formatShortcutKbd('r', 'single'), '<kbd>R</kbd>');
  assert.equal(formatShortcutKbd('r', 'alt'), '<kbd>Alt+R</kbd>');
  assert.equal(formatShortcutKbd('r', 'off'), '');

  assert.match(officeMovementHint('single'), /WASD.*E to interact/);
  assert.match(officeMovementHint('alt'), /Alt\+WASD.*Alt\+E to interact/);
  assert.equal(officeMovementHint('off'), 'Click to walk · Arrow keys to move');
  assert.doesNotMatch(officeMovementHint('off'), /WASD|\bE\b/);

  const singleGuide = officeKeyboardGuideHtml('single');
  assert.match(singleGuide, /<kbd>E<\/kbd> Interact/);
  assert.match(singleGuide, /<kbd>Q<\/kbd><kbd>R<\/kbd> Rotate/);

  const altGuide = officeKeyboardGuideHtml('alt');
  assert.match(altGuide, /<kbd>Alt\+E<\/kbd> Interact/);
  assert.match(altGuide, /<kbd>Alt\+Q<\/kbd><kbd>Alt\+R<\/kbd> Rotate/);

  const offGuide = officeKeyboardGuideHtml('off');
  assert.match(offGuide, /<kbd>Arrows<\/kbd> Move/);
  assert.match(offGuide, /<kbd>Esc<\/kbd> Close/);
  assert.doesNotMatch(offGuide, /<kbd>[A-Z]<\/kbd>/);
  assert.doesNotMatch(offGuide, /Alt\+/);
});

test('dispatchShortcut and renderKeyboardGuide honor single, alt, and off shortcutMode settings', () => {
  const makeEvent = (
    key: string,
    opts: { code?: string; altKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; repeat?: boolean } = {},
  ): ShortcutEventLike & { defaultPrevented: boolean } => ({
    key,
    code: opts.code,
    altKey: opts.altKey ?? false,
    ctrlKey: opts.ctrlKey ?? false,
    metaKey: opts.metaKey ?? false,
    repeat: opts.repeat ?? false,
    target: null,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
  });

  const calls: string[] = [];
  const handlers: ShortcutHandlers = {
    projects: () => calls.push('projects'),
    journal: () => calls.push('journal'),
    pause: () => calls.push('pause'),
    'build-rotate': () => calls.push('build-rotate'),
    'build-confirm': () => calls.push('build-confirm'),
  };

  // In 'off' mode, single-character shortcuts are blocked while Space / Enter remain active
  assert.equal(dispatchShortcut('office', makeEvent('p'), handlers, { shortcutMode: 'off' }), null);
  assert.equal(dispatchShortcut('studio', makeEvent('j', { altKey: true }), handlers, { shortcutMode: 'off' }), null);
  assert.equal(
    dispatchShortcut('studio', makeEvent('r'), handlers, { scope: 'build', shortcutMode: 'off' }),
    null,
  );
  assert.equal(dispatchShortcut('office', makeEvent(' '), handlers, { shortcutMode: 'off' }), 'pause');
  assert.equal(
    dispatchShortcut('studio', makeEvent('Enter'), handlers, { scope: 'build', shortcutMode: 'off' }),
    'build-confirm',
  );

  // In 'alt' mode, bare single letters are ignored, Alt+key and macOS Option codes match
  assert.equal(dispatchShortcut('office', makeEvent('p'), handlers, { shortcutMode: 'alt' }), null);
  const optP = makeEvent('π', { code: 'KeyP', altKey: true });
  assert.equal(dispatchShortcut('office', optP, handlers, { shortcutMode: 'alt' }), 'projects');
  assert.equal(optP.defaultPrevented, true);

  const altR = makeEvent('®', { code: 'KeyR', altKey: true });
  assert.equal(
    dispatchShortcut('studio', altR, handlers, { scope: 'build', shortcutMode: 'alt' }),
    'build-rotate',
  );
  assert.equal(altR.defaultPrevented, true);

  assert.deepEqual(calls, ['pause', 'build-confirm', 'projects', 'build-rotate']);

  // renderKeyboardGuide dynamically formats Office and Studio guides for alt and off modes
  const officeAlt = renderKeyboardGuide('office', 'alt');
  assert.match(officeAlt, /<kbd>Alt\+P<\/kbd> Projects/);
  assert.match(officeAlt, /<kbd>Alt\+WASD<\/kbd><kbd>Arrows<\/kbd> Move/);

  const officeOff = renderKeyboardGuide('office', 'off');
  assert.match(officeOff, /<kbd>Arrows<\/kbd> Move/);
  assert.match(officeOff, /<kbd>Space<\/kbd> Pause/);
  assert.match(officeOff, /Character shortcuts off \(change in Pause\)/);
  assert.doesNotMatch(officeOff, /<kbd>[A-Z]<\/kbd>/);
  assert.doesNotMatch(officeOff, /WASD/);

  const studioAlt = renderKeyboardGuide('studio', 'alt');
  assert.match(studioAlt, /<kbd>Alt\+B<\/kbd> Build/);
  assert.match(studioAlt, /<kbd>Alt\+R<\/kbd> Rotate placement/);

  const studioOff = renderKeyboardGuide('studio', 'off');
  assert.match(studioOff, /<kbd>Arrows<\/kbd> Move placement/);
  assert.match(studioOff, /<kbd>Enter<\/kbd> Confirm placement/);
  assert.doesNotMatch(studioOff, /<kbd>[A-Z]<\/kbd>/);
});
