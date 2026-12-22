import assert from 'node:assert/strict';
import test from 'node:test';
import {
  circuitErrors,
  circuitFits,
  makeCircuit,
  makeSequence,
  makeSignal,
  readSignal,
  sequenceErrors,
  signalAligned,
  signalPrecision,
  workbenchQuality,
} from '../src/floor-workbench-model.ts';

test('every seeded circuit has exactly one compatible port per feed and is solvable', () => {
  for (const difficulty of ['relaxed', 'standard', 'demanding'] as const) {
    for (let seed = 0; seed < 120; seed++) {
      const { plugs, ports } = makeCircuit(seed, difficulty);
      const connections: Record<string, string> = {};
      for (const plug of plugs) {
        const compatible = ports.filter((port) => circuitFits(plug, port));
        assert.equal(compatible.length, 1, `${difficulty}, seed ${seed}, ${plug.name}`);
        connections[plug.id] = compatible[0].id;
      }
      assert.equal(new Set(Object.values(connections)).size, plugs.length);
      assert.equal(ports.length - plugs.length, 2);
      assert.deepEqual(circuitErrors(plugs, ports, connections), []);
      assert.equal(circuitErrors(plugs, ports, {}).length, plugs.length);
      connections[plugs[1].id] = connections[plugs[0].id];
      assert.ok(circuitErrors(plugs, ports, connections).length > 0);
    }
  }
});
test('each shuffled deck has a unique target permutation and never starts solved', () => {
  for (let seed = 0; seed < 120; seed++)
    for (const difficulty of ['relaxed', 'standard', 'demanding'] as const) {
      const deck = makeSequence(seed, difficulty);
      assert.ok(
        sequenceErrors(
          deck.cards.map((card) => card.id),
          deck.correct,
        ) > 0,
      );
      assert.equal(sequenceErrors(deck.correct, deck.correct), 0);
      assert.equal(new Set(deck.correct).size, deck.correct.length);
      assert.equal(deck.clues.length, deck.correct.length - 1);
      // The first/last anchors and direct-predecessor clues cover every adjacent pair after the first.
      assert.ok(deck.clues.some((clue) => clue.includes('Open with')));
      assert.equal(
        sequenceErrors(Array(deck.correct.length).fill(deck.correct[0]), deck.correct),
        deck.correct.length,
      );
    }
});
test('coupled signal controls admit an exact integer solution in every mode', () => {
  for (let seed = 0; seed < 120; seed++)
    for (const difficulty of ['relaxed', 'standard', 'demanding'] as const) {
      const calibration = makeSignal(seed, difficulty);
      const readings = readSignal(calibration.solution);
      assert.ok(signalAligned(readings, calibration.targets, calibration.tolerance));
      assert.equal(signalPrecision(readings, calibration.targets, calibration.tolerance), 1);
      assert.ok(
        !signalAligned(readSignal(calibration.initial), calibration.targets, calibration.tolerance),
      );
      assert.ok(calibration.solution.every((value) => value >= 0 && value <= 100));
    }
});
test('generation is deterministic and quality rewards precision without unrecoverable failure', () => {
  assert.deepEqual(makeCircuit(973, 'standard'), makeCircuit(973, 'standard'));
  assert.deepEqual(makeSequence(973, 'standard'), makeSequence(973, 'standard'));
  assert.deepEqual(makeSignal(973, 'standard'), makeSignal(973, 'standard'));
  assert.notDeepEqual(makeSignal(973, 'standard'), makeSignal(974, 'standard'));
  assert.equal(workbenchQuality(0, 1), 1);
  assert.equal(workbenchQuality(100, 0), 0.65);
  assert.ok(workbenchQuality(1, 1) < workbenchQuality(0, 1));
  assert.ok(workbenchQuality(0, 0.4) < workbenchQuality(0, 1));
});
