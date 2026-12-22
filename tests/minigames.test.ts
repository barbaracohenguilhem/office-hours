import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// Load the pure round generator without the browser-only stylesheet side effect.
const sourcePath = [
  new URL('../src/minigames.ts', import.meta.url),
  new URL('./minigames.ts', import.meta.url),
].find(existsSync)!;
const source = readFileSync(sourcePath, 'utf8').replace(/^import '\.\/minigames\.css';\s*/u, '');
const moduleUrl = `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(source, { mode: 'strip' })).toString('base64')}`;
const { createMinigameRounds } = await import(moduleUrl);
const demanding = { difficulty: 'demanding' };
const best = (round: any) => round.options.find((choice: any) => choice.score === 1);
const value = (label: string) => Number(label.replace(/[^\d.-]/g, ''));
const visibleRows = (round: any): Record<string, number> =>
  Object.fromEntries(
    [...round.body.matchAll(/<th scope="row">([^<]+)<\/th><td>([^<]+)<\/td>/g)].map(
      (match: any) => [match[1], value(match[2])],
    ),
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
        assert.ok(
          qualified <= rows['Unique contacts reached'] && rows['Unique contacts reached'] <= unique,
        );
        answer = Math.round((100 * qualified) / unique);
      } else if (round.tag === 'WEIGHTED PROGRESS') {
        const batches = Object.entries(rows)
          .filter(([key]) => key.endsWith('original batch'))
          .map(([, total]) => total);
        const finished = Object.entries(rows)
          .filter(([key]) => key.endsWith('completed'))
          .map(([, count]) => count);
        assert.ok(batches.every((batch, index) => finished[index] <= batch));
        answer = Math.round(
          (100 * finished.reduce((sum, count) => sum + count, 0)) /
            batches.reduce((sum, total) => sum + total, 0),
        );
      } else if (round.tag === 'CONTRACTED CASH') {
        const signed = rows['Harbor · signed total'] + rows['Juniper · signed, all due this month'];
        answer =
          signed -
          rows['Harbor · portion due next month'] -
          rows['Collected against amounts due this month'];
        assert.ok(answer > 0);
        assert.notEqual(answer, signed + rows['Unsigned pipeline estimate']);
      } else {
        assert.equal(round.tag, 'CAPACITY COMMITMENT');
        const teamHours =
          rows['Available team members'] *
          rows['Workdays remaining'] *
          rows['Hours per person per day'];
        const reserved =
          rows['Team hours reserved for meetings'] +
          rows['Team hours for existing commitments'] +
          rows['Team contingency hours to protect'];
        // Enumerate feasible whole commitments independently of the generator's quotient calculation.
        answer = 0;
        while (reserved + (answer + 1) * rows['Hours needed per new package'] <= teamHours)
          answer++;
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
        assert.equal(
          round.options.filter((choice: any) => choice.score === 1).length,
          1,
          round.title,
        );
        assert.equal(
          new Set(round.options.map((choice: any) => choice.label)).size,
          round.options.length,
        );
        for (const choice of round.options) {
          assert.ok(choice.score >= 0 && choice.score <= 1);
          assert.ok(choice.feedback.length > 65, round.title);
        }
      }
    }
    assert.equal(seen.size, count, `${kind}: every authored case must be reachable`);
    if (kind === 'meeting')
      for (const round of seen.values())
        assert.ok(
          round.options.some((choice: any) => choice.score > 0 && choice.score < 1),
          round.title,
        );
  }
});

test('demanding routing samples cover each owner and filing samples cover each primary purpose', () => {
  for (let seed = 0; seed < 100; seed++) {
    assert.deepEqual(
      [
        ...new Set(
          createMinigameRounds('inbox', seed, demanding).map((round: any) => best(round).label),
        ),
      ].sort(),
      ['Archive', 'Delegate', 'Reply'],
    );
    assert.deepEqual(
      [
        ...new Set(
          createMinigameRounds('archive', seed, demanding).map((round: any) => best(round).label),
        ),
      ].sort(),
      ['Finance', 'People', 'Projects'],
    );
  }
});

test('standard remains the default and relaxed retains the original untimed content', () => {
  for (const kind of ['inbox', 'report', 'meeting', 'archive', 'printer']) {
    for (let seed = 0; seed < 20; seed++) {
      const legacy = createMinigameRounds(kind, seed);
      assert.deepEqual(createMinigameRounds(kind, seed, { difficulty: 'standard' }), legacy);
      assert.deepEqual(createMinigameRounds(kind, seed, { difficulty: 'relaxed' }), legacy);
      if (kind !== 'printer')
        assert.notDeepEqual(createMinigameRounds(kind, seed, demanding), legacy);
    }
  }
});
