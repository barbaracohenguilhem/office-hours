import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  asRecord,
  asRecordOrNull,
  clamp,
  clampFinite,
  finiteNumber,
  flooredInt,
  isRecord,
  oneOf,
  sanitizeText,
  sanitizeTrimmedText,
  sliceText,
  tailSlice,
  uniqueById,
} from '../src/sanitize.ts';

test('clamp applies default 0..100 bounds and custom/negative bounds', () => {
  assert.equal(clamp(50), 50);
  assert.equal(clamp(-10), 0);
  assert.equal(clamp(150), 100);
  assert.equal(clamp(0.5, 0, 1), 0.5);
  assert.equal(clamp(1.5, 0, 1), 1);
  assert.equal(clamp(-0.2, 0, 1), 0);
  assert.equal(clamp(-25, -20, 20), -20);
  assert.equal(clamp(25, -20, 20), 20);
  assert.equal(clamp(-5, -10, -2), -5);
  assert.ok(Number.isNaN(clamp(Number.NaN)));
});

test('clampFinite falls back to min for non-finite values', () => {
  assert.equal(clampFinite(42), 42);
  assert.equal(clampFinite(Number.NaN), 0);
  assert.equal(clampFinite(Number.POSITIVE_INFINITY), 0);
  assert.equal(clampFinite(Number.NEGATIVE_INFINITY), 0);
  assert.equal(clampFinite(Number.NaN, 0.88, 1.1), 0.88);
  assert.equal(clampFinite(Number.POSITIVE_INFINITY, -8, 8), -8);
  assert.equal(clampFinite(12, -8, 8), 8);
});

test('isRecord, asRecord, and asRecordOrNull distinguish plain objects from null, arrays, and primitives', () => {
  const obj = { a: 1 };
  assert.equal(isRecord(obj), true);
  assert.equal(isRecord({}), true);
  assert.equal(isRecord(null), false);
  assert.equal(isRecord(undefined), false);
  assert.equal(isRecord([]), false);
  assert.equal(isRecord('text'), false);
  assert.equal(isRecord(42), false);

  assert.equal(asRecord(obj), obj);
  assert.deepEqual(asRecord(null), {});
  assert.deepEqual(asRecord(undefined), {});
  assert.deepEqual(asRecord([1, 2]), {});
  assert.deepEqual(asRecord('nope'), {});

  assert.equal(asRecordOrNull(obj), obj);
  assert.equal(asRecordOrNull(null), null);
  assert.equal(asRecordOrNull(undefined), null);
  assert.equal(asRecordOrNull([1, 2]), null);
  assert.equal(asRecordOrNull(123), null);
});

test('finiteNumber clamps finite numbers and returns fallback for non-finite or non-number inputs', () => {
  assert.equal(finiteNumber(12.5, 0, 0, 100), 12.5);
  assert.equal(finiteNumber(-5, 10, 0, 100), 0);
  assert.equal(finiteNumber(200, 10, 0, 100), 100);
  assert.equal(finiteNumber(-30, 0, -20, 20), -20);
  assert.equal(finiteNumber(Number.NaN, 42, 0, 100), 42);
  assert.equal(finiteNumber(Number.POSITIVE_INFINITY, 42, 0, 100), 42);
  assert.equal(finiteNumber(Number.NEGATIVE_INFINITY, 42, 0, 100), 42);
  assert.equal(finiteNumber('50', 42, 0, 100), 42);
  assert.equal(finiteNumber(null, 42, 0, 100), 42);
  assert.equal(finiteNumber(undefined, -5, -10, 10), -5);
});

test('flooredInt clamps and floors valid numbers and floors fallbacks', () => {
  assert.equal(flooredInt(3.9, 0, 0, 10), 3);
  assert.equal(flooredInt(-1.2, 0, -5, 5), -2);
  assert.equal(flooredInt(99.9, 0, 0, 10), 10);
  assert.equal(flooredInt(-10, 0, 1, 10), 1);
  assert.equal(flooredInt(Number.NaN, 4.7, 0, 10), 4);
  assert.equal(flooredInt(Number.POSITIVE_INFINITY, 2, 0, 10), 2);
  assert.equal(flooredInt('3', 7, 0, 10), 7);
});

test('sanitizeText strips angle brackets and control characters without trimming', () => {
  assert.equal(sanitizeText('  <b>Hello\u0000\u0007\n\tWorld</b>  ', '', 50), '  bHelloWorld/b  ');
  assert.equal(sanitizeText('abcdef', '', 3), 'abc');
  assert.equal(sanitizeText('', 'fallback', 10), '');
  assert.equal(sanitizeText('   ', 'fallback', 10), '   ');
  assert.equal(sanitizeText(null, 'fallback', 10), 'fallback');
  assert.equal(sanitizeText(123, 'fallback', 10), 'fallback');
  assert.equal(sanitizeText(undefined), '');
});

test('sanitizeTrimmedText strips control chars, trims whitespace, and falls back when empty', () => {
  assert.equal(sanitizeTrimmedText('  <Alex>\u0001\n  ', 'Default', 28), 'Alex');
  assert.equal(sanitizeTrimmedText('   ', 'Default', 28), 'Default');
  assert.equal(sanitizeTrimmedText('<>\u0000\u001f', 'Default', 28), 'Default');
  assert.equal(sanitizeTrimmedText('', 'Default', 28), 'Default');
  assert.equal(sanitizeTrimmedText(null, 'Default', 28), 'Default');
  assert.equal(sanitizeTrimmedText('  abcdefgh  ', 'Default', 4), 'abcd');
});

test('sliceText slices strings without stripping control characters or angle brackets', () => {
  assert.equal(sliceText('<note>\nline', 'fallback', 20), '<note>\nline');
  assert.equal(sliceText('abcdef', 'fallback', 4), 'abcd');
  assert.equal(sliceText('', 'fallback', 10), '');
  assert.equal(sliceText(null, 'fallback', 10), 'fallback');
  assert.equal(sliceText(42, 'fallback', 10), 'fallback');
});

test('oneOf returns allowed string values and falls back otherwise', () => {
  const allowed = ['craft', 'balanced', 'growth'] as const;
  assert.equal(oneOf('craft', allowed, 'balanced'), 'craft');
  assert.equal(oneOf('unknown', allowed, 'balanced'), 'balanced');
  assert.equal(oneOf(null, allowed, 'balanced'), 'balanced');
  assert.equal(oneOf(1, allowed, 'balanced'), 'balanced');
});

test('tailSlice returns trailing elements up to max and handles non-arrays and non-positive max', () => {
  assert.deepEqual(tailSlice([1, 2, 3, 4, 5], 3), [3, 4, 5]);
  assert.deepEqual(tailSlice([1, 2], 5), [1, 2]);
  assert.deepEqual(tailSlice([1, 2, 3], 0), []);
  assert.deepEqual(tailSlice([1, 2, 3], -2), []);
  assert.deepEqual(tailSlice(null, 5), []);
  assert.deepEqual(tailSlice('abc', 2), []);
});

test('uniqueById keeps first occurrence of each non-empty id and drops empty ids', () => {
  const items = [
    { id: '', label: 'empty' },
    { id: 'a', label: 'first-a' },
    { id: 'b', label: 'first-b' },
    { id: 'a', label: 'second-a' },
    { id: '', label: 'empty-2' },
    { id: 'c', label: 'first-c' },
  ];
  assert.deepEqual(uniqueById(items), [
    { id: 'a', label: 'first-a' },
    { id: 'b', label: 'first-b' },
    { id: 'c', label: 'first-c' },
  ]);
  assert.deepEqual(uniqueById([]), []);
});
