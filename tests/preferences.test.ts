import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_PREFERENCES,
  PREFERENCES_KEY,
  applyDisplayPreferences,
  loadPreferences,
  savePreferences,
} from '../src/preferences.ts';
import { OfficeAudio } from '../src/audio.ts';
import { StudioSound } from '../src/studio-sound.ts';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

class FakeAudioParam {
  value = 0;
  targets: Array<{ target: number; startTime: number; timeConstant: number }> = [];
  setValueAtTime(value: number) { this.value = value; }
  linearRampToValueAtTime(value: number) { this.value = value; }
  exponentialRampToValueAtTime(value: number) { this.value = value; }
  cancelScheduledValues() {}
  setTargetAtTime(target: number, startTime: number, timeConstant: number) {
    this.value = target;
    this.targets.push({ target, startTime, timeConstant });
  }
}

class FakeAudioNode {
  connections: unknown[] = [];
  connect(dest: unknown) { this.connections.push(dest); return dest; }
  disconnect() {}
}

class FakeGainNode extends FakeAudioNode {
  gain = new FakeAudioParam();
}

class FakeBiquadFilterNode extends FakeAudioNode {
  type = 'lowpass';
  frequency = new FakeAudioParam();
  Q = new FakeAudioParam();
}

class FakeSourceNode extends FakeAudioNode {
  type = 'sine';
  frequency = new FakeAudioParam();
  playbackRate = new FakeAudioParam();
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  start() {}
  stop() {}
}

class FakeAudioContext {
  state: AudioContextState = 'suspended';
  currentTime = 1;
  sampleRate = 44100;
  destination = new FakeAudioNode();
  gains: FakeGainNode[] = [];
  oscillators: FakeSourceNode[] = [];
  resumeCount = 0;
  suspendCount = 0;
  closed = false;

  createGain() {
    const node = new FakeGainNode();
    this.gains.push(node);
    return node;
  }
  createOscillator() {
    const osc = new FakeSourceNode();
    this.oscillators.push(osc);
    return osc;
  }
  createBufferSource() {
    return new FakeSourceNode();
  }
  createBiquadFilter() {
    return new FakeBiquadFilterNode();
  }
  createBuffer(_channels: number, length: number) {
    const channel = new Float32Array(length);
    return { getChannelData: () => channel };
  }
  async resume() {
    this.resumeCount++;
    this.state = 'running';
  }
  async suspend() {
    this.suspendCount++;
    this.state = 'suspended';
  }
  async close() {
    this.closed = true;
    this.state = 'closed';
  }
}

function withFakeAudio(fn: (contexts: FakeAudioContext[]) => Promise<void> | void) {
  const contexts: FakeAudioContext[] = [];
  const prevWindow = (globalThis as Record<string, unknown>).window;
  class TrackedAudioContext extends FakeAudioContext {
    constructor() {
      super();
      contexts.push(this);
    }
  }
  (globalThis as Record<string, unknown>).window = { AudioContext: TrackedAudioContext };
  const restore = () => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;
  };
  try {
    const result = fn(contexts);
    if (result && typeof (result as Promise<void>).finally === 'function') {
      return (result as Promise<void>).finally(restore);
    }
    restore();
  } catch (error) {
    restore();
    throw error;
  }
}

test('migrates legacy {sound, shadows} preferences with new defaults', () => {
  const store = memoryStorage({
    [PREFERENCES_KEY]: JSON.stringify({ sound: false, shadows: false }),
  });
  const prefs = loadPreferences(store);
  assert.deepEqual(prefs, {
    sound: false,
    shadows: false,
    masterVolume: 100,
    musicVolume: 100,
    sfxVolume: 100,
    reducedMotion: false,
    textSize: 'normal',
  });
});

test('falls back to defaults on malformed JSON, non-object JSON, or storage errors', () => {
  for (const bad of ['{broken', 'null', '[]', '"text"', '42', '']) {
    const store = memoryStorage({ [PREFERENCES_KEY]: bad });
    assert.deepEqual(loadPreferences(store), DEFAULT_PREFERENCES);
  }
  const throwingStore = {
    getItem: () => { throw new Error('Storage denied'); },
    setItem: () => { throw new Error('Quota exceeded'); },
  };
  assert.deepEqual(loadPreferences(throwingStore), DEFAULT_PREFERENCES);
  const saved = savePreferences({ sound: false, masterVolume: 75 }, throwingStore);
  assert.equal(saved.sound, false);
  assert.equal(saved.masterVolume, 75);
});

test('clamps volume sliders to 0-100 and persists all preferences across reloads', () => {
  const store = memoryStorage();
  const saved = savePreferences({
    sound: true,
    shadows: false,
    masterVolume: 145,
    musicVolume: -15,
    sfxVolume: 42.6,
    reducedMotion: true,
    textSize: 'large',
  }, store);
  assert.equal(saved.masterVolume, 100);
  assert.equal(saved.musicVolume, 0);
  assert.equal(saved.sfxVolume, 43);
  assert.equal(saved.reducedMotion, true);
  assert.equal(saved.textSize, 'large');

  const reloaded = loadPreferences(store);
  assert.deepEqual(reloaded, saved);

  store.setItem(PREFERENCES_KEY, JSON.stringify({
    masterVolume: Number.NaN,
    musicVolume: 'loud',
    sfxVolume: Infinity,
    textSize: 'huge',
  }));
  const sanitized = loadPreferences(store);
  assert.equal(sanitized.masterVolume, 100);
  assert.equal(sanitized.musicVolume, 100);
  assert.equal(sanitized.sfxVolume, 100);
  assert.equal(sanitized.textSize, 'normal');
});

test('applyDisplayPreferences sets data-reduced-motion and data-text-size attributes', () => {
  const root = { dataset: {} as DOMStringMap } as unknown as HTMLElement;
  applyDisplayPreferences({ reducedMotion: true, textSize: 'large' }, root);
  assert.equal(root.dataset.reducedMotion, 'true');
  assert.equal(root.dataset.textSize, 'large');

  applyDisplayPreferences({ reducedMotion: false, textSize: 'normal' }, root);
  assert.equal(root.dataset.reducedMotion, 'false');
  assert.equal(root.dataset.textSize, 'normal');
});

test('OfficeAudio routes music and sfx through separate GainNode buses and scales volumes smoothly', () => {
  withFakeAudio((contexts) => {
    const audio = new OfficeAudio();
    try {
      audio.setVolumes({ masterVolume: 50, musicVolume: 40, sfxVolume: 80 });
      audio.start();
      assert.equal(contexts.length, 1);
      const ctx = contexts[0];
      const [master, music, sfx] = ctx.gains;
      assert.ok(master && music && sfx);
      assert.deepEqual(music.connections, [master]);
      assert.deepEqual(sfx.connections, [master]);
      assert.deepEqual(master.connections, [ctx.destination]);
      assert.ok(Math.abs(master.gain.value - 0.14) < 1e-6);
      assert.ok(Math.abs(music.gain.value - 0.4) < 1e-6);
      assert.ok(Math.abs(sfx.gain.value - 0.8) < 1e-6);

      // 0% slider mutes only its target bus without toggling enabled
      audio.setVolumes({ musicVolume: 0 });
      assert.equal(audio.enabled, true);
      assert.equal(music.gain.value, 0);
      assert.ok(Math.abs(sfx.gain.value - 0.8) < 1e-6);
      assert.ok(Math.abs(master.gain.value - 0.14) < 1e-6);

      // SFX routes to sfx bus; beat routes to music bus
      ctx.state = 'running';
      const gainsBeforeClick = ctx.gains.length;
      audio.click();
      assert.equal(ctx.gains.length, gainsBeforeClick + 1);
      assert.deepEqual(ctx.gains.at(-1)!.connections, [sfx]);

      const gainsBeforeBeat = ctx.gains.length;
      (audio as unknown as { beat: () => void }).beat();
      assert.ok(ctx.gains.length > gainsBeforeBeat);
      for (const noteGain of ctx.gains.slice(gainsBeforeBeat)) {
        assert.deepEqual(noteGain.connections, [music]);
      }

      audio.setEnabled(false);
      assert.equal(audio.enabled, false);
      assert.equal(master.gain.value, 0);
    } finally {
      audio.dispose();
    }
  });
});

test('StudioSound initializes from persisted flag, unlocks on gesture, and applies volume multipliers in mix', async () => {
  await withFakeAudio(async (contexts) => {
    const sound = new StudioSound(true);
    try {
      // Persisted sound=true does not create AudioContext before a user gesture
      assert.equal(sound.enabled, true);
      assert.equal(contexts.length, 0);

      sound.setVolumes({ masterVolume: 50, musicVolume: 60, sfxVolume: 25 });
      const unlocked = await sound.unlock();
      assert.equal(unlocked, true);
      assert.equal(contexts.length, 1);

      const ctx = contexts[0];
      const [master, activity, room, rain] = ctx.gains;
      sound.update({
        minute: 600,
        day: 1,
        weather: 'rain',
        working: 1,
        inConversation: false,
        paused: false,
      });

      assert.ok(Math.abs(master.gain.value - 0.23 * 0.5) < 1e-6);
      assert.ok(Math.abs(activity.gain.value - 1 * 0.25) < 1e-6);
      assert.ok(Math.abs(room.gain.value - 0.014 * 0.6) < 1e-6);
      assert.ok(Math.abs(rain.gain.value - 0.07 * 0.6) < 1e-6);

      // 0% slider mutes only its target bus without toggling enabled
      sound.setVolumes({ sfxVolume: 0 });
      assert.equal(sound.enabled, true);
      assert.equal(activity.gain.value, 0);
      assert.ok(Math.abs(room.gain.value - 0.014 * 0.6) < 1e-6);
      assert.ok(Math.abs(master.gain.value - 0.23 * 0.5) < 1e-6);

      await sound.setEnabled(false);
      assert.equal(sound.enabled, false);
      assert.equal(master.gain.value, 0);
    } finally {
      sound.dispose();
    }
  });
});
