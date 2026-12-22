import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OfficeAudio } from '../src/audio.ts';
import { StudioSound } from '../src/studio-sound.ts';

function createFakeAudioContext() {
  const stats = {
    constructed: 0,
    resumed: 0,
    closed: 0,
    gainNodes: 0,
    bufferSourcesStarted: 0,
  };

  class FakeAudioContext {
    state: AudioContextState = 'suspended';
    currentTime = 0;
    sampleRate = 44100;
    destination = {};

    constructor() {
      stats.constructed++;
    }

    createGain() {
      stats.gainNodes++;
      return {
        gain: {
          value: 0,
          cancelScheduledValues() {},
          setTargetAtTime() {},
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        connect() {},
        disconnect() {},
      };
    }

    createBuffer(_channels: number, length: number, _sampleRate: number) {
      const data = new Float32Array(length);
      return {
        getChannelData() {
          return data;
        },
      };
    }

    createBufferSource() {
      return {
        buffer: null,
        loop: false,
        playbackRate: { value: 1 },
        onended: null,
        connect() {},
        disconnect() {},
        start() {
          stats.bufferSourcesStarted++;
        },
        stop() {},
      };
    }

    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: { value: 0 },
        Q: { value: 0 },
        connect() {},
        disconnect() {},
      };
    }

    async resume() {
      stats.resumed++;
      this.state = 'running';
    }

    async suspend() {
      this.state = 'suspended';
    }

    async close() {
      stats.closed++;
      this.state = 'closed';
    }
  }

  return { FakeAudioContext, stats };
}

function withWindow(value: Record<string, unknown> | undefined, fn: () => void | Promise<void>) {
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
  const previousWindow = (globalThis as Record<string, unknown>).window;
  if (value === undefined) {
    delete (globalThis as Record<string, unknown>).window;
  } else {
    (globalThis as Record<string, unknown>).window = value;
  }
  const restore = () => {
    if (hadWindow) {
      (globalThis as Record<string, unknown>).window = previousWindow;
    } else {
      delete (globalThis as Record<string, unknown>).window;
    }
  };
  try {
    const result = fn();
    if (result && typeof (result as Promise<void>).finally === 'function') {
      return (result as Promise<void>).finally(restore);
    }
    restore();
    return result;
  } catch (err) {
    restore();
    throw err;
  }
}

test('OfficeAudio initializes with window.AudioContext and cleans up on dispose', () => {
  const { FakeAudioContext, stats } = createFakeAudioContext();
  withWindow({ AudioContext: FakeAudioContext }, () => {
    const audio = new OfficeAudio();
    try {
      audio.start();
      assert.equal(stats.constructed, 1);
      assert.equal(stats.gainNodes, 1);
      assert.equal(stats.resumed, 1);
    } finally {
      audio.dispose();
    }
    assert.equal(stats.closed, 1);
  });
});

test('OfficeAudio exits safely when window.AudioContext or window is absent and ignores webkitAudioContext', () => {
  const { FakeAudioContext, stats } = createFakeAudioContext();
  withWindow({ webkitAudioContext: FakeAudioContext }, () => {
    const audio = new OfficeAudio();
    try {
      assert.doesNotThrow(() => audio.start());
      assert.equal(stats.constructed, 0);
    } finally {
      audio.dispose();
    }
  });

  withWindow(undefined, () => {
    const audio = new OfficeAudio();
    try {
      assert.doesNotThrow(() => audio.start());
    } finally {
      audio.dispose();
    }
  });
});

test('StudioSound initializes with window.AudioContext on toggle and cleans up on dispose', async () => {
  const { FakeAudioContext, stats } = createFakeAudioContext();
  await withWindow({ AudioContext: FakeAudioContext }, async () => {
    const sound = new StudioSound();
    try {
      const enabled = await sound.toggle();
      assert.equal(enabled, true);
      assert.equal(sound.enabled, true);
      assert.equal(stats.constructed, 1);
      assert.equal(stats.resumed, 1);
      assert.equal(stats.bufferSourcesStarted, 2);
    } finally {
      sound.dispose();
    }
    assert.equal(stats.closed, 1);
    assert.equal(sound.enabled, false);
  });
});

test('StudioSound exits safely when window.AudioContext or window is absent and ignores webkitAudioContext', async () => {
  const { FakeAudioContext, stats } = createFakeAudioContext();
  await withWindow({ webkitAudioContext: FakeAudioContext }, async () => {
    const sound = new StudioSound();
    try {
      const enabled = await sound.toggle();
      assert.equal(enabled, false);
      assert.equal(sound.enabled, false);
      assert.equal(stats.constructed, 0);
    } finally {
      sound.dispose();
    }
  });

  await withWindow(undefined, async () => {
    const sound = new StudioSound();
    try {
      const enabled = await sound.toggle();
      assert.equal(enabled, false);
      assert.equal(sound.enabled, false);
    } finally {
      sound.dispose();
    }
  });
});
