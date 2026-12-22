import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  REDUCED_MOTION_QUERY,
  isAmbientMotionHalted,
  nextWorldTime,
  shouldFreezeWorldMotion,
  subscribeReducedMotion,
  titleMotionControlState,
} from '../src/motion.ts';

test('isAmbientMotionHalted gates title-screen pause and gameplay pause independently', () => {
  // Title screen: respects titleMotionPaused
  assert.equal(isAmbientMotionHalted({ started: false, paused: false, titleMotionPaused: false }), false);
  assert.equal(isAmbientMotionHalted({ started: false, paused: false, titleMotionPaused: true }), true);
  // Active gameplay: ignores titleMotionPaused and respects paused
  assert.equal(isAmbientMotionHalted({ started: true, paused: false, titleMotionPaused: false }), false);
  assert.equal(isAmbientMotionHalted({ started: true, paused: false, titleMotionPaused: true }), false);
  assert.equal(isAmbientMotionHalted({ started: true, paused: true, titleMotionPaused: false }), true);
  assert.equal(isAmbientMotionHalted({ started: true, paused: true, titleMotionPaused: true }), true);
});

test('shouldFreezeWorldMotion freezes when either reduced motion or pause is active', () => {
  assert.equal(shouldFreezeWorldMotion({ reducedMotion: false, motionPaused: false }), false);
  assert.equal(shouldFreezeWorldMotion({ reducedMotion: true, motionPaused: false }), true);
  assert.equal(shouldFreezeWorldMotion({ reducedMotion: false, motionPaused: true }), true);
  assert.equal(shouldFreezeWorldMotion({ reducedMotion: true, motionPaused: true }), true);
});

test('nextWorldTime halts time progression when ambient motion is halted', () => {
  assert.equal(nextWorldTime(12.5, 0.016, false), 12.516);
  assert.equal(nextWorldTime(12.5, 0.016, true), 12.5);
});

test('titleMotionControlState exposes accessible labels, aria-pressed, and reduced-motion override', () => {
  assert.deepEqual(titleMotionControlState({ titleMotionPaused: false, reducedMotion: false }), {
    paused: false,
    disabled: false,
    icon: 'pause',
    ariaPressed: 'false',
    ariaLabel: 'Pause background animation',
  });
  assert.deepEqual(titleMotionControlState({ titleMotionPaused: true, reducedMotion: false }), {
    paused: true,
    disabled: false,
    icon: 'play',
    ariaPressed: 'true',
    ariaLabel: 'Resume background animation',
  });
  assert.deepEqual(titleMotionControlState({ titleMotionPaused: false, reducedMotion: true }), {
    paused: true,
    disabled: true,
    icon: 'play',
    ariaPressed: 'true',
    ariaLabel: 'Background animation paused (reduced motion active)',
  });
});

test('subscribeReducedMotion handles missing matchMedia, live change events, and dispose cleanup', () => {
  // Environment without matchMedia
  let called = false;
  const fallback = subscribeReducedMotion(undefined, () => { called = true; });
  assert.equal(fallback.matches, false);
  fallback.dispose();
  assert.equal(called, false);

  const noMatchMedia = subscribeReducedMotion({}, () => { called = true; });
  assert.equal(noMatchMedia.matches, false);
  noMatchMedia.dispose();
  assert.equal(called, false);

  // Environment with matchMedia and live change events
  let requestedQuery = '';
  const listeners = new Set<(event: { matches: boolean }) => void>();
  const mockTarget = {
    matchMedia(query: string) {
      requestedQuery = query;
      return {
        matches: false,
        addEventListener(_type: 'change', listener: (event: { matches: boolean }) => void) {
          listeners.add(listener);
        },
        removeEventListener(_type: 'change', listener: (event: { matches: boolean }) => void) {
          listeners.delete(listener);
        },
      };
    },
  };
  const observed: boolean[] = [];
  const sub = subscribeReducedMotion(mockTarget, matches => observed.push(matches));
  assert.equal(requestedQuery, REDUCED_MOTION_QUERY);
  assert.equal(sub.matches, false);
  assert.equal(listeners.size, 1);

  for (const listener of listeners) listener({ matches: true });
  assert.equal(sub.matches, true);
  assert.deepEqual(observed, [true]);

  for (const listener of listeners) listener({ matches: false });
  assert.equal(sub.matches, false);
  assert.deepEqual(observed, [true, false]);

  sub.dispose();
  assert.equal(listeners.size, 0);
});
