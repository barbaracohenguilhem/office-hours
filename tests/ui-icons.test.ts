import test from 'node:test';
import assert from 'node:assert/strict';
import { ICONS, renderIcon } from '../src/ui-icons.ts';

test('renderIcon renders canonical 24x24 accessible SVG markup with default options', () => {
  const svg = renderIcon('arrow');
  assert.equal(
    svg,
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS.arrow}</svg>`,
  );
});

test('renderIcon supports optional CSS className and trims whitespace', () => {
  assert.match(renderIcon('clock', { className: 'mos-icon' }), /^<svg class="mos-icon" viewBox="0 0 24 24"/);
  assert.match(renderIcon('clock', { className: 'icon badge ' }), /^<svg class="icon badge" viewBox="0 0 24 24"/);
  assert.match(renderIcon('clock', { className: '   ' }), /^<svg viewBox="0 0 24 24"/);
  assert.doesNotMatch(renderIcon('clock'), /class="/);
});

test('renderIcon supports custom strokeWidth values used across surfaces', () => {
  for (const strokeWidth of [1.6, 1.65, 1.7]) {
    const svg = renderIcon('sun', { strokeWidth });
    assert.ok(svg.includes(`stroke-width="${strokeWidth}"`));
  }
});

test('renderIcon handles caller-defined fallbacks and unknown names safely', () => {
  assert.ok(renderIcon('missing-glyph', { fallback: 'work' }).includes(ICONS.work));
  assert.ok(renderIcon('missing-glyph', { fallback: 'bag' }).includes(ICONS.bag));
  assert.equal(
    renderIcon('missing-glyph'),
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"></svg>',
  );
  // Prototype property names must never resolve as glyph markup.
  assert.ok(renderIcon('toString', { fallback: 'work' }).includes(ICONS.work));
  assert.ok(renderIcon('constructor').endsWith('></svg>'));
});

test('ICONS registry includes every icon required across all five UI surfaces', () => {
  const required = [
    // computer.ts
    'mail', 'chat', 'calendar', 'work', 'sheets', 'team', 'journal', 'arrow', 'back', 'close', 'check', 'clock', 'lock', 'place', 'sun',
    // main.ts
    'camera', 'bag', 'money', 'tasks', 'people', 'shop', 'pause', 'play', 'chevron', 'coffee', 'energy', 'food', 'heart', 'sound', 'mute',
    'home', 'map', 'report', 'printer', 'archive', 'water', 'star', 'zoom', 'rotate', 'info', 'moon', 'settings', 'computer',
    // politics-ui.ts & pressure-ui.ts
    'note', 'ear', 'person', 'seal', 'leaf',
    // studio-main.ts
    'build', 'market', 'ledger', 'help', 'story',
  ] as const;
  for (const name of required) {
    assert.ok(Object.hasOwn(ICONS, name), `missing icon: ${name}`);
    assert.ok(ICONS[name].length > 0, `empty icon markup: ${name}`);
  }
});
