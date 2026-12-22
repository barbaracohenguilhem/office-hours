import test from 'node:test';
import assert from 'node:assert/strict';
import { formatParagraphs, formatSigned, nextTabOnKeydown, roundTenth } from '../src/panel-helpers.ts';

test('roundTenth rounds finite numbers to one decimal place and guards non-finite inputs', () => {
  assert.equal(roundTenth(12.34), 12.3);
  assert.equal(roundTenth(12.35), 12.4);
  assert.equal(roundTenth(-4.66), -4.7);
  assert.equal(roundTenth(0), 0);
  assert.equal(Object.is(roundTenth(-0.01), 0), true);
  assert.equal(roundTenth(Number.NaN), 0);
  assert.equal(roundTenth(Number.POSITIVE_INFINITY), 0);
  assert.equal(roundTenth(Number.NEGATIVE_INFINITY), 0);
});

test('formatSigned formats positive, negative (Unicode minus), zero, and non-finite values', () => {
  assert.equal(formatSigned(3.44), '+3.4');
  assert.equal(formatSigned(3.46), '+3.5');
  assert.equal(formatSigned(-2.34), '−2.3');
  assert.equal(formatSigned(-10), '−10');
  assert.equal(formatSigned(0), '0');
  assert.equal(formatSigned(-0.01), '0');
  assert.equal(formatSigned(Number.NaN), '0');
});

test('formatParagraphs splits blank lines, converts single newlines to <br>, and escapes HTML', () => {
  assert.equal(formatParagraphs(''), '');
  assert.equal(formatParagraphs('One line'), '<p>One line</p>');
  assert.equal(
    formatParagraphs('Line 1\nLine 2\n\nSecond paragraph'),
    '<p>Line 1<br>Line 2</p><p>Second paragraph</p>',
  );
  assert.equal(
    formatParagraphs('First\n   \nThird'),
    '<p>First</p><p>Third</p>',
  );
  assert.equal(
    formatParagraphs(`<script>alert("x" & 'y')</script>`),
    '<p>&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;</p>',
  );
});

function tabEvent(key: string, role: string | null = 'tab') {
  let prevented = false;
  let stopped = false;
  return {
    event: {
      key,
      target: role === null ? null : { getAttribute: (name: string) => (name === 'role' ? role : null) },
      preventDefault() { prevented = true; },
      stopPropagation() { stopped = true; },
    },
    wasPrevented: () => prevented,
    wasStopped: () => stopped,
  };
}

test('nextTabOnKeydown navigates ArrowRight, ArrowLeft, Home, and End with wrap-around', () => {
  const tabs = ['promotion', 'notes', 'results'] as const;

  const right = tabEvent('ArrowRight');
  assert.equal(nextTabOnKeydown(right.event, tabs, 'promotion'), 'notes');
  assert.equal(right.wasPrevented(), true);
  assert.equal(right.wasStopped(), true);

  const rightWrap = tabEvent('ArrowRight');
  assert.equal(nextTabOnKeydown(rightWrap.event, tabs, 'results'), 'promotion');

  const left = tabEvent('ArrowLeft');
  assert.equal(nextTabOnKeydown(left.event, tabs, 'notes'), 'promotion');

  const leftWrap = tabEvent('ArrowLeft');
  assert.equal(nextTabOnKeydown(leftWrap.event, tabs, 'promotion'), 'results');

  const home = tabEvent('Home');
  assert.equal(nextTabOnKeydown(home.event, tabs, 'results'), 'promotion');

  const end = tabEvent('End');
  assert.equal(nextTabOnKeydown(end.event, tabs, 'promotion'), 'results');
});

test('nextTabOnKeydown ignores non-tab targets, unrelated keys, and empty tab lists', () => {
  const tabs = ['work', 'pace', 'record'] as const;

  const wrongRole = tabEvent('ArrowRight', 'button');
  assert.equal(nextTabOnKeydown(wrongRole.event, tabs, 'work'), null);
  assert.equal(wrongRole.wasPrevented(), false);

  const nullTarget = tabEvent('ArrowRight', null);
  assert.equal(nextTabOnKeydown(nullTarget.event, tabs, 'work'), null);

  const wrongKey = tabEvent('Enter', 'tab');
  assert.equal(nextTabOnKeydown(wrongKey.event, tabs, 'work'), null);
  assert.equal(wrongKey.wasPrevented(), false);

  const emptyTabs = tabEvent('ArrowRight', 'tab');
  assert.equal(nextTabOnKeydown(emptyTabs.event, [] as const, 'work' as never), null);
  assert.equal(emptyTabs.wasPrevented(), false);
});
