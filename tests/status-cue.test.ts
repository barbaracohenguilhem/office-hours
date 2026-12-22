import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderStatusCue } from '../src/status-cue.ts';

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  assert.equal(clean.length, 6, `Expected 6-digit hex color, got ${hex}`);
  const channels = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function parseRootTokens(css: string): Record<string, string> {
  const match = css.match(/:root\s*\{([^}]+)\}/);
  assert.ok(match, 'Expected :root block in src/game-chrome.css');
  const tokens: Record<string, string> = {};
  for (const decl of match[1].split(';')) {
    const [key, val] = decl.split(':').map((s) => s?.trim());
    if (key?.startsWith('--') && val) tokens[key] = val;
  }
  return tokens;
}

test('renderStatusCue outputs visible text and aria-hidden SVG without title or duplicate aria-label', () => {
  const html = renderStatusCue({
    label: 'Available',
    tone: 'good',
    icon: 'available',
    className: 'mos-presence is-available',
    compact: true,
  });

  assert.match(html, /class="game-status-cue is-good is-compact mos-presence is-available"/);
  assert.match(html, /<svg[^>]+aria-hidden="true"/);
  assert.match(html, /<span class="game-status-label">Available<\/span>/);
  assert.doesNotMatch(html, /\btitle=/);
  assert.doesNotMatch(html, /\baria-label=/);
});

test('renderStatusCue escapes text and supports id, hidden, and inverted options', () => {
  const html = renderStatusCue({
    label: 'Low <cash> & "risk"',
    tone: 'danger',
    icon: 'danger',
    id: 'studio-cash-status',
    hidden: true,
    inverted: true,
  });

  assert.match(html, /id="studio-cash-status"/);
  assert.match(html, /\shidden>/);
  assert.match(html, /is-inverted/);
  assert.match(html, /Low &lt;cash&gt; &amp; &quot;risk&quot;/);
});

test('renderStatusCue renders distinct icon geometry across paired states for grayscale clarity', () => {
  const available = renderStatusCue({ label: 'Available', tone: 'good', icon: 'available' });
  const busy = renderStatusCue({ label: 'Busy', tone: 'neutral', icon: 'busy' });
  const progress = renderStatusCue({ label: 'Progress', tone: 'good', icon: 'progress' });
  const setback = renderStatusCue({ label: 'Setback', tone: 'danger', icon: 'setback' });
  const info = renderStatusCue({ label: 'Info', tone: 'neutral', icon: 'info' });

  const svgBody = (markup: string) => markup.match(/<svg[^>]*>(.*?)<\/svg>/)?.[1] ?? '';
  assert.notEqual(svgBody(available), svgBody(busy));
  assert.notEqual(svgBody(progress), svgBody(setback));
  assert.notEqual(svgBody(progress), svgBody(info));
  assert.notEqual(svgBody(setback), svgBody(info));
});

test('shared non-text contrast tokens in src/game-chrome.css exceed 3.2:1 against Office and Studio paper surfaces', () => {
  const css = readFileSync(new URL('../src/game-chrome.css', import.meta.url), 'utf8');
  const tokens = parseRootTokens(css);
  const papers = ['#fbf8f0', '#fafaf5', '#f8f8f1', '#f5f5ed'];

  const nonTextTokens = [
    '--game-border-control',
    '--game-border-control-hover',
    '--game-border-active',
    '--game-focus-ring',
    '--game-meter-track-border',
    '--game-meter-fill',
    '--game-meter-fill-neutral',
    '--game-meter-warn',
    '--game-meter-danger',
    '--game-status-good-border',
    '--game-status-warn-border',
    '--game-status-danger-border',
    '--game-status-neutral-border',
  ];

  for (const name of nonTextTokens) {
    const value = tokens[name];
    assert.ok(value, `Missing token ${name} in src/game-chrome.css`);
    for (const paper of papers) {
      const ratio = contrastRatio(value, paper);
      assert.ok(
        ratio >= 3.2,
        `Token ${name} (${value}) contrast against ${paper} is ${ratio.toFixed(2)}:1 (expected >= 3.2:1)`,
      );
    }
  }

  // Meter fills must also reach >= 3.2:1 against the shared meter track background.
  const track = tokens['--game-meter-track'];
  assert.ok(track, 'Missing --game-meter-track token');
  for (const fillName of ['--game-meter-fill', '--game-meter-fill-neutral', '--game-meter-warn', '--game-meter-danger']) {
    const ratio = contrastRatio(tokens[fillName], track);
    assert.ok(
      ratio >= 3.2,
      `Meter fill ${fillName} (${tokens[fillName]}) contrast against track ${track} is ${ratio.toFixed(2)}:1 (expected >= 3.2:1)`,
    );
  }

  // Status badge text must reach >= 4.5:1 (AA normal text) against its badge surface.
  const statusPairs: [string, string][] = [
    ['--game-status-good-fg', '--game-status-good-bg'],
    ['--game-status-warn-fg', '--game-status-warn-bg'],
    ['--game-status-danger-fg', '--game-status-danger-bg'],
    ['--game-status-neutral-fg', '--game-status-neutral-bg'],
    ['--game-status-danger-dark-fg', '--game-status-danger-dark-bg'],
  ];
  for (const [fg, bg] of statusPairs) {
    const ratio = contrastRatio(tokens[fg], tokens[bg]);
    assert.ok(
      ratio >= 4.5,
      `Status pair ${fg} (${tokens[fg]}) on ${bg} (${tokens[bg]}) is ${ratio.toFixed(2)}:1 (expected >= 4.5:1)`,
    );
  }
});

test('all six stylesheets consume shared contrast tokens from src/game-chrome.css', () => {
  const expectedRefs: Record<string, string[]> = {
    'src/computer.css': [
      'var(--game-border-control)',
      'var(--game-meter-track)',
      'var(--game-meter-fill)',
      'var(--game-meter-warn)',
      'var(--game-status-good-border)',
      'var(--game-focus-ring)',
    ],
    'src/style.css': [
      'var(--game-border-control)',
      'var(--game-meter-track)',
      'var(--game-meter-fill)',
      'var(--game-meter-danger)',
      'var(--game-focus-ring)',
    ],
    'src/studio.css': [
      'var(--game-border-control)',
      'var(--game-focus-ring)',
      'var(--game-status-danger-dark-border)',
    ],
    'src/studio-panels.css': [
      'var(--game-border-control)',
      'var(--game-status-good-border)',
      'var(--game-status-danger-border)',
      'var(--game-status-neutral-border)',
    ],
    'src/politics-ui.css': [
      'var(--game-border-control)',
      'var(--game-border-active)',
      'var(--game-meter-track)',
      'var(--game-meter-fill-neutral)',
      'var(--game-meter-fill)',
      'var(--game-focus-ring)',
    ],
    'src/pressure-ui.css': [
      'var(--game-meter-track)',
      'var(--game-meter-fill)',
      'var(--game-meter-warn)',
      'var(--game-meter-danger)',
      'var(--game-focus-ring)',
    ],
  };

  for (const [file, refs] of Object.entries(expectedRefs)) {
    const css = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const ref of refs) {
      assert.ok(css.includes(ref), `Expected ${file} to reference ${ref}`);
    }
  }
});
