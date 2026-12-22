import test from 'node:test';
import assert from 'node:assert/strict';
import { formatClock, formatCurrency } from '../src/format.ts';
import { failAction } from '../src/simulation.ts';
import { studioResult } from '../src/studio-contract.ts';
import { StudioEngine } from '../src/studio-engine.ts';

test('formatClock formats minutes as zero-padded HH:MM', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(5), '00:05');
  assert.equal(formatClock(540), '09:00');
  assert.equal(formatClock(545.9), '09:05');
  assert.equal(formatClock(815), '13:35');
  assert.equal(formatClock(1380), '23:00');
  assert.equal(formatClock(1440), '24:00');
});

test('formatCurrency formats positive, zero, and negative USD amounts with Unicode minus', () => {
  assert.equal(formatCurrency(0), '$0');
  assert.equal(formatCurrency(42), '$42');
  assert.equal(formatCurrency(1250), '$1,250');
  assert.equal(formatCurrency(12.6), '$13');
  assert.equal(formatCurrency(-120), '−$120');
  assert.equal(formatCurrency(-1450), '−$1,450');
  assert.equal(formatCurrency(-12.6), '−$13');
  assert.equal(formatCurrency(-0.2), '$0');
});

test('failAction builds a failed ActionResult', () => {
  assert.deepEqual(
    failAction('The office is closed', 'Rest at home before starting the next shift.'),
    { ok: false, title: 'The office is closed', message: 'Rest at home before starting the next shift.' },
  );
});

test('studioResult builds ok and failed StudioResult objects', () => {
  assert.deepEqual(
    studioResult(true, 'A permanent raise agreed', 'Payroll updated.'),
    { ok: true, title: 'A permanent raise agreed', message: 'Payroll updated.' },
  );
  assert.deepEqual(
    studioResult(false, 'Already resolved', 'There is no incident waiting.'),
    { ok: false, title: 'Already resolved', message: 'There is no incident waiting.' },
  );
});

test('StudioEngine formats negative closing cash with leading Unicode minus', () => {
  const engine = new StudioEngine();
  engine.state.cash = -35;
  engine.tick(480);
  const closingLog = engine.state.logs.find((log) => log.title === 'Doors closed for the evening');
  assert.ok(closingLog, 'expected closing log entry');
  assert.match(closingLog.text, /Cash −\$\d/);
  assert.doesNotMatch(closingLog.text, /\$-/);
});
