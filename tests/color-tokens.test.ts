import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const TOKENS_CSS_PATH = new URL('../src/color-tokens.css', import.meta.url);

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  assert.match(clean, /^[0-9a-fA-F]{6}$/, `Expected 6-digit hex color, got "${hex}"`);
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 0xff, (num >> 8) & 0xff, num & 0xff];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexColor(hex).map((channel) => {
    const srgb = channel / 255;
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseColorTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>();
  const re = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g;
  for (const match of css.matchAll(re)) {
    tokens.set(match[1], match[2].toLowerCase());
  }
  return tokens;
}

const tokensCss = readFileSync(TOKENS_CSS_PATH, 'utf8');
const tokens = parseColorTokens(tokensCss);

const LIGHT_SURFACES = [
  '--surface-office-cream',
  '--surface-office-paper',
  '--surface-office-sage',
  '--surface-office-footer',
  '--surface-studio-paper',
  '--surface-studio-warm',
  '--surface-studio-panel',
] as const;

const NORMAL_TEXT_FOREGROUNDS = [
  '--color-text-primary',
  '--color-text-primary-studio',
  '--color-text-muted',
  '--color-text-subtle',
  '--color-text-muted-studio',
  '--color-text-accent-green',
  '--color-text-accent-warm',
  '--color-text-accent-danger',
] as const;

const LARGE_DISPLAY_FOREGROUNDS = [
  '--color-display-accent',
  '--color-display-sage',
] as const;

const BADGE_SURFACES = [
  '--surface-badge-accent',
  '--surface-badge-green',
] as const;

test('all shared normal-text tokens meet WCAG 2.2 AA 4.5:1 contrast (Technique G18) on all Office and Studio light surfaces', () => {
  for (const fgToken of NORMAL_TEXT_FOREGROUNDS) {
    const fg = tokens.get(fgToken);
    assert.ok(fg, `Missing foreground token ${fgToken} in src/color-tokens.css`);
    for (const bgToken of LIGHT_SURFACES) {
      const bg = tokens.get(bgToken);
      assert.ok(bg, `Missing surface token ${bgToken} in src/color-tokens.css`);
      const ratio = contrastRatio(fg, bg);
      assert.ok(
        ratio >= 4.5,
        `${fgToken} (${fg}) on ${bgToken} (${bg}) has contrast ${ratio.toFixed(2)}:1, below WCAG 2.2 AA normal-text minimum 4.5:1`,
      );
    }
  }
});

test('all shared large-display accent tokens meet WCAG 2.2 AA 3:1 contrast (Technique G145) on all Office and Studio light surfaces', () => {
  for (const fgToken of LARGE_DISPLAY_FOREGROUNDS) {
    const fg = tokens.get(fgToken);
    assert.ok(fg, `Missing display token ${fgToken} in src/color-tokens.css`);
    for (const bgToken of LIGHT_SURFACES) {
      const bg = tokens.get(bgToken);
      assert.ok(bg, `Missing surface token ${bgToken} in src/color-tokens.css`);
      const ratio = contrastRatio(fg, bg);
      assert.ok(
        ratio >= 3.0,
        `${fgToken} (${fg}) on ${bgToken} (${bg}) has contrast ${ratio.toFixed(2)}:1, below WCAG 2.2 AA large-text minimum 3.0:1`,
      );
    }
  }
});

test('badge foreground token meets WCAG 2.2 AA 4.5:1 contrast on badge surfaces', () => {
  const fg = tokens.get('--color-badge-text');
  assert.ok(fg, 'Missing --color-badge-text in src/color-tokens.css');
  for (const bgToken of BADGE_SURFACES) {
    const bg = tokens.get(bgToken);
    assert.ok(bg, `Missing badge surface token ${bgToken} in src/color-tokens.css`);
    const ratio = contrastRatio(fg, bg);
    assert.ok(
      ratio >= 4.5,
      `--color-badge-text (${fg}) on ${bgToken} (${bg}) has contrast ${ratio.toFixed(2)}:1, below WCAG 2.2 AA 4.5:1 minimum`,
    );
  }
});

test('both Office and Studio entry points import the shared color-tokens.css stylesheet', () => {
  const mainTs = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const studioMainTs = readFileSync(new URL('../src/studio-main.ts', import.meta.url), 'utf8');
  assert.match(mainTs, /import\s+['"]\.\/color-tokens\.css['"]/, 'src/main.ts must import ./color-tokens.css');
  assert.match(studioMainTs, /import\s+['"]\.\/color-tokens\.css['"]/, 'src/studio-main.ts must import ./color-tokens.css');
});

test('subsystem muted custom properties map to verified shared tokens', () => {
  const expectedMappings: Array<[string, string]> = [
    ['../src/style.css', '--ink-light'],
    ['../src/computer.css', '--mos-muted'],
    ['../src/pressure-ui.css', '--pr-muted'],
    ['../src/politics-ui.css', '--po-muted'],
    ['../src/studio-stories-ui.css', '--sts-muted'],
    ['../src/floor-workbench.css', '--fw-muted'],
    ['../src/after-hours.css', '--ev-muted'],
    ['../src/minigames.css', '--mg-muted'],
  ];

  for (const [relPath, prop] of expectedMappings) {
    const css = readFileSync(new URL(relPath, import.meta.url), 'utf8');
    const match = css.match(new RegExp(`${prop}\\s*:\\s*var\\((--color-[a-z0-9-]+)\\)`));
    assert.ok(match, `${relPath} must map ${prop} to a shared var(--color-...) token`);
    assert.ok(tokens.has(match[1]), `${relPath} maps ${prop} to undefined token ${match[1]}`);
  }
});
