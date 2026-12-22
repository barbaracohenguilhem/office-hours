import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// Load the pure round generator without the browser-only stylesheet side effect.
const sourcePath = [new URL('../src/minigames.ts', import.meta.url), new URL('./minigames.ts', import.meta.url)].find(existsSync)!;
const source = readFileSync(sourcePath, 'utf8').replace(/^import '\.\/minigames\.css';\s*/u, '');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')}`;
const {
  createMinigameRounds,
  PRINTER_COPY,
  getPrinterBandWidth,
  createPrinterRoundConfig,
  scorePrinterAlignment,
  getPrinterZone,
  formatPrinterValueText,
  createPrinterCalibrationController,
} = await import(moduleUrl);
const demanding = { difficulty: 'demanding' };
const best = (round: any) => round.options.find((choice: any) => choice.score === 1);
const value = (label: string) => Number(label.replace(/[^\d.-]/g, ''));
const visibleRows = (round: any): Record<string, number> => Object.fromEntries(
  [...round.body.matchAll(/<th scope="row">([^<]+)<\/th><td>([^<]+)<\/td>/g)].map((match: any) => [match[1], value(match[2])]),
);

test('demanding report answers are derivable from displayed records across 600 seeds', () => {
  for (let seed = 0; seed < 600; seed++) {
    const rounds = createMinigameRounds('report', seed, demanding);
    assert.equal(rounds.length, 4);
    for (const round of rounds) {
      const rows = visibleRows(round);
      let answer: number;
      if (round.tag === 'DENOMINATOR CHECK') {
        const unique = rows['Assigned contact rows'] - rows['Duplicate rows to remove'];
        const qualified = rows['Qualified leads'];
        assert.ok(qualified <= rows['Unique contacts reached'] && rows['Unique contacts reached'] <= unique);
        answer = Math.round(100 * qualified / unique);
      } else if (round.tag === 'WEIGHTED PROGRESS') {
        const batches = Object.entries(rows).filter(([key]) => key.endsWith('original batch')).map(([, total]) => total);
        const finished = Object.entries(rows).filter(([key]) => key.endsWith('completed')).map(([, count]) => count);
        assert.ok(batches.every((batch, index) => finished[index] <= batch));
        answer = Math.round(100 * finished.reduce((sum, count) => sum + count, 0) / batches.reduce((sum, total) => sum + total, 0));
      } else if (round.tag === 'CONTRACTED CASH') {
        const signed = rows['Harbor · signed total'] + rows['Juniper · signed, all due this month'];
        answer = signed - rows['Harbor · portion due next month'] - rows['Collected against amounts due this month'];
        assert.ok(answer > 0);
        assert.notEqual(answer, signed + rows['Unsigned pipeline estimate']);
      } else {
        assert.equal(round.tag, 'CAPACITY COMMITMENT');
        const teamHours = rows['Available team members'] * rows['Workdays remaining'] * rows['Hours per person per day'];
        const reserved = rows['Team hours reserved for meetings'] + rows['Team hours for existing commitments'] + rows['Team contingency hours to protect'];
        // Enumerate feasible whole commitments independently of the generator's quotient calculation.
        answer = 0;
        while (reserved + (answer + 1) * rows['Hours needed per new package'] <= teamHours) answer++;
        assert.ok(reserved + answer * rows['Hours needed per new package'] <= teamHours);
        assert.ok(reserved + (answer + 1) * rows['Hours needed per new package'] > teamHours);
      }
      assert.equal(value(best(round).label), answer, `${seed}: ${round.tag}`);
      assert.equal(new Set(round.options.map((choice: any) => choice.label)).size, 4);
      assert.equal(round.options.filter((choice: any) => choice.score === 1).length, 1);
    }
  }
});

test('every demanding authored case has one best answer and an explanation, with full coverage', () => {
  const expected = { inbox: 9, archive: 9, meeting: 6 };
  for (const [kind, count] of Object.entries(expected)) {
    const seen = new Map();
    for (let seed = 0; seed < 100; seed++) {
      const rounds = createMinigameRounds(kind, seed, demanding);
      assert.equal(rounds.length, kind === 'meeting' ? 3 : 5);
      assert.equal(new Set(rounds.map((round: any) => round.title)).size, rounds.length);
      for (const round of rounds) {
        seen.set(round.title, round);
        assert.equal(round.options.filter((choice: any) => choice.score === 1).length, 1, round.title);
        assert.equal(new Set(round.options.map((choice: any) => choice.label)).size, round.options.length);
        for (const choice of round.options) {
          assert.ok(choice.score >= 0 && choice.score <= 1);
          assert.ok(choice.feedback.length > 65, round.title);
        }
      }
    }
    assert.equal(seen.size, count, `${kind}: every authored case must be reachable`);
    if (kind === 'meeting') for (const round of seen.values()) assert.ok(round.options.some((choice: any) => choice.score > 0 && choice.score < 1), round.title);
  }
});

test('demanding routing samples cover each owner and filing samples cover each primary purpose', () => {
  for (let seed = 0; seed < 100; seed++) {
    assert.deepEqual([...new Set(createMinigameRounds('inbox', seed, demanding).map((round: any) => best(round).label))].sort(), ['Archive', 'Delegate', 'Reply']);
    assert.deepEqual([...new Set(createMinigameRounds('archive', seed, demanding).map((round: any) => best(round).label))].sort(), ['Finance', 'People', 'Projects']);
  }
});

test('standard remains the default and relaxed retains the original untimed content', () => {
  for (const kind of ['inbox', 'report', 'meeting', 'archive', 'printer']) {
    for (let seed = 0; seed < 20; seed++) {
      const legacy = createMinigameRounds(kind, seed);
      assert.deepEqual(createMinigameRounds(kind, seed, { difficulty: 'standard' }), legacy);
      assert.deepEqual(createMinigameRounds(kind, seed, { difficulty: 'relaxed' }), legacy);
      if (kind !== 'printer') assert.notDeepEqual(createMinigameRounds(kind, seed, demanding), legacy);
    }
  }
});

test('printer untimed slider alignment uses the shared scoring formula and step controls', () => {
  const controller = createPrinterCalibrationController({
    center: 50,
    bandWidth: 22,
    phase: 15,
    speed: 0.041,
    initialMode: 'untimed',
  });
  assert.equal(controller.getState().mode, 'untimed');
  assert.equal(controller.getState().position, 15);

  // Move to center via slider + step adjustments
  controller.setPosition(49);
  assert.equal(controller.step(1), 50);
  assert.match(formatPrinterValueText(50, 50, 39, 61), /Position 50 of 100.*39 to 61.*50.*Inside hatched target zone/);

  const exact = controller.lock(1000);
  assert.ok(exact);
  assert.equal(exact.position, 50);
  assert.equal(exact.distance, 0);
  assert.equal(exact.score, 1);
  assert.equal(exact.inBand, true);

  // Locking freezes further slider/step changes
  assert.equal(controller.setPosition(10), 50);
  assert.equal(controller.step(-1), 50);
  assert.equal(controller.lock(1200), null);

  // Verify partial and clamped scores match clamp(1 - distance / (bandWidth * 1.65))
  const partial = scorePrinterAlignment(61, 50, 22);
  assert.equal(partial.distance, 11);
  assert.equal(partial.inBand, true);
  assert.ok(Math.abs(partial.score - (1 - 11 / (22 * 1.65))) < 1e-12);

  const outside = scorePrinterAlignment(95, 50, 22);
  assert.equal(outside.inBand, false);
  assert.equal(outside.score, 0);

  // Step clamping at boundaries 0 and 100
  const boundary = createPrinterCalibrationController({ center: 50, bandWidth: 22, phase: 0, speed: 0.041, initialMode: 'untimed' });
  assert.equal(boundary.step(-1), 0);
  boundary.setPosition(100);
  assert.equal(boundary.step(1), 100);
});

test('printer pause, resume, and mode switching preserve marker position and announce zone transitions', () => {
  const controller = createPrinterCalibrationController({
    center: 50,
    bandWidth: 20, // band 40..60
    phase: 20,
    speed: 0.05, // 5 units per 100ms
    initialMode: 'timed',
  });
  assert.equal(controller.start(1000), true);

  // Move to 30 (approaching)
  const t1 = controller.tick(1200);
  assert.ok(Math.abs(t1.position - 30) < 1e-9);
  assert.equal(t1.zoneAnnouncement, 'Approaching target zone.');

  // Stay approaching at 35 -> no duplicate announcement
  const t2 = controller.tick(1300);
  assert.ok(Math.abs(t2.position - 35) < 1e-9);
  assert.equal(t2.zoneAnnouncement, null);

  // Enter target zone at 45
  const t3 = controller.tick(1500);
  assert.ok(Math.abs(t3.position - 45) < 1e-9);
  assert.equal(t3.zoneAnnouncement, 'Inside target zone.');

  // Pause at 45 (t=1500)
  const pauseMsg = controller.pause(1500);
  assert.ok(pauseMsg && pauseMsg.includes('Paused at 45'));
  assert.equal(controller.getState().paused, true);

  // Ticking while paused does not move marker
  assert.equal(controller.tick(5000).position, 45);

  // Resume 2 seconds later -> position is preserved at 45 and continues rightward
  const resumeMsg = controller.resume(3500);
  assert.ok(resumeMsg && resumeMsg.includes('Resumed from 45'));
  const t4 = controller.tick(3500);
  assert.ok(Math.abs(t4.position - 45) < 1e-9);
  const t5 = controller.tick(3900); // +20 units -> 65 (passed)
  assert.ok(Math.abs(t5.position - 65) < 1e-9);
  assert.equal(t5.zoneAnnouncement, 'Passed target zone.');

  // Switching to untimed mode mid-round preserves position and cancels timed motion
  assert.equal(controller.setMode('untimed', 3900), true);
  assert.equal(controller.getState().mode, 'untimed');
  assert.equal(controller.getState().position, 65);
  assert.equal(controller.tick(9000).position, 65);

  // Switching back to timed mode keeps the adjusted position paused until resumed
  controller.setPosition(52);
  assert.equal(controller.setMode('timed', 9000), true);
  assert.equal(controller.getState().position, 52);
  assert.equal(controller.getState().paused, true);
  const locked = controller.lock(9500);
  assert.ok(locked);
  assert.equal(locked.position, 52);
  assert.equal(locked.distance, 2);

  // Reverse direction zone classification
  assert.equal(getPrinterZone(70, 40, 60, -1), 'approaching');
  assert.equal(getPrinterZone(50, 40, 60, -1), 'inside');
  assert.equal(getPrinterZone(30, 40, 60, -1), 'passed');
});

test('printer instructions and feedback do not rely on orange or green color cues', () => {
  const strings = [
    PRINTER_COPY.standardInstructions,
    PRINTER_COPY.demandingInstructions,
    PRINTER_COPY.context,
    PRINTER_COPY.scanningStatus,
    PRINTER_COPY.untimedReadyStatus,
    PRINTER_COPY.insideFeedback(2.4, 0.92),
    PRINTER_COPY.outsideFeedback(15.2),
  ];
  for (const text of strings) {
    assert.doesNotMatch(text, /\b(orange|green)\b/i, `Color-only cue found in: ${text}`);
    assert.match(text, /(hatched|notch|target zone|slider)/i, `Missing non-color cue in: ${text}`);
  }
});

test('demanding printer difficulty narrows target band widths across rounds', () => {
  assert.deepEqual([0, 1, 2].map(i => getPrinterBandWidth(i, false)), [22, 20, 18]);
  assert.deepEqual([0, 1, 2].map(i => getPrinterBandWidth(i, true)), [18, 16, 14]);
  let step = 0;
  const fixedRng = () => [0.5, 0.25, 0.5, 0.25, 0.5, 0.25][step++] ?? 0.5;
  const stdRound = createPrinterRoundConfig(0, fixedRng, false);
  step = 0;
  const demRound = createPrinterRoundConfig(0, fixedRng, true);
  assert.equal(stdRound.center, demRound.center);
  assert.equal(stdRound.bandWidth, 22);
  assert.equal(demRound.bandWidth, 18);
  assert.equal(demRound.bandEnd - demRound.bandStart, 18);
});
