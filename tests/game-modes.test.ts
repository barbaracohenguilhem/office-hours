import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  GAME_MODES,
  modeProgress,
  nextGameSpeed,
  sharedTerms,
  switchGameMode,
} from '../src/game-modes.ts';
import { parseGame, SaveVault } from '../src/save-vault.ts';
import { Simulation } from '../src/simulation.ts';
import { StudioEngine } from '../src/studio-engine.ts';

test('both modes cycle the same supported speeds and recover an unknown speed', () => {
  let speed: number = 1;
  const observed: number[] = [];
  for (let i = 0; i < 6; i++) {
    speed = nextGameSpeed(speed);
    observed.push(speed);
  }
  assert.deepEqual(observed, [2, 4, 1, 2, 4, 1]);
  assert.equal(nextGameSpeed(3), 1);
});

test('switching is save-before-navigation, never a reset or a cross-mode import', () => {
  const data = new Map<string, string>(),
    store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
      removeItem: (k: string) => {
        data.delete(k);
      },
    };
  const office = new SaveVault('office', () => store),
    studio = new SaveVault('studio', () => store),
    sim = new Simulation();
  sim.state.name = 'Avery';
  sim.act('inbox', 1);
  const engine = new StudioEngine(undefined, 'Window Studio');
  studio.write(engine.save());
  const originalStudio = studio.read();
  const order: string[] = [];
  assert.equal(
    switchGameMode(
      'office',
      'studio',
      () => {
        order.push('save');
        return office.write(sim.serialize()).ok;
      },
      (path) => {
        order.push(path);
        assert.ok(office.read());
      },
    ),
    true,
  );
  assert.deepEqual(order, ['save', GAME_MODES.studio.path]);
  assert.equal(studio.read(), originalStudio);
  const officeBefore = office.read();
  engine.state.cash = 1250;
  assert.equal(
    switchGameMode(
      'studio',
      'office',
      () => studio.write(engine.save()).ok,
      (path) => assert.equal(path, '/'),
    ),
    true,
  );
  assert.equal(office.read(), officeBefore);
  assert.equal(parseGame(office.read()!, 'office').name, 'Avery');
  assert.equal(parseGame(studio.read()!, 'studio').cash, 1250);
});

test('blocked saving prevents navigation, keeping both stories in place', () => {
  let navigated = false,
    attempts = 0;
  assert.equal(
    switchGameMode(
      'office',
      'studio',
      () => {
        attempts++;
        return false;
      },
      () => {
        navigated = true;
      },
    ),
    false,
  );
  assert.equal(navigated, false);
  assert.equal(attempts, 1);
  assert.equal(
    switchGameMode(
      'studio',
      'office',
      () => false,
      () => {
        navigated = true;
      },
    ),
    false,
  );
  assert.equal(navigated, false);
});

test('returning to the current mode does not save, navigate or overwrite progress', () => {
  for (const mode of ['office', 'studio'] as const)
    assert.equal(
      switchGameMode(
        mode,
        mode,
        () => {
          throw new Error('must not save');
        },
        () => {
          throw new Error('must not navigate');
        },
      ),
      true,
    );
});

test('mode summaries use each own saved identity without changing either simulation', () => {
  const sim = new Simulation(),
    engine = new StudioEngine();
  const before = sim.serialize(),
    studioBefore = engine.save();
  assert.match(modeProgress('office', before), /Office life · Day 1 · Alex/);
  assert.match(modeProgress('studio', studioBefore), /Independent · Day 1/);
  assert.match(modeProgress('office', null), /new story/);
  assert.match(modeProgress('studio', '{bad'), /recovery/);
  assert.deepEqual(
    sharedTerms('office').map((t) => t.term),
    sharedTerms('studio').map((t) => t.term),
  );
  assert.equal(sim.serialize(), before);
  assert.equal(engine.save(), studioBefore);
});
