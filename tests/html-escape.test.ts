import assert from 'node:assert/strict';
import test from 'node:test';
import { escapeHtml } from '../src/html-escape.ts';

test('escapeHtml escapes all five HTML special characters', () => {
  assert.equal(escapeHtml('&'), '&amp;');
  assert.equal(escapeHtml('<'), '&lt;');
  assert.equal(escapeHtml('>'), '&gt;');
  assert.equal(escapeHtml('"'), '&quot;');
  assert.equal(escapeHtml("'"), '&#39;');
  assert.equal(escapeHtml(`& < > " '`), '&amp; &lt; &gt; &quot; &#39;');
  assert.equal(
    escapeHtml(`<script>alert("xss" & 'test')</script>`),
    '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;test&#39;)&lt;/script&gt;',
  );
  assert.equal(escapeHtml(`&&<<>>""''`), '&amp;&amp;&lt;&lt;&gt;&gt;&quot;&quot;&#39;&#39;');
});

test('escapeHtml normalizes null and undefined to empty string', () => {
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
});

test('escapeHtml converts numbers and other non-string primitives', () => {
  assert.equal(escapeHtml(0), '0');
  assert.equal(escapeHtml(42), '42');
  assert.equal(escapeHtml(-3.14), '-3.14');
  assert.equal(escapeHtml(Number.NaN), 'NaN');
  assert.equal(escapeHtml(true), 'true');
  assert.equal(escapeHtml(false), 'false');
});

test('escapeHtml preserves empty strings and plain text', () => {
  assert.equal(escapeHtml(''), '');
  assert.equal(escapeHtml('Office Hours — Day 1'), 'Office Hours — Day 1');
});
