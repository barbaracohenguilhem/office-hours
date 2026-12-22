import type { AudioVolumes } from './preferences';

/**
 * An original, deliberately quiet procedural soundscape for Independent.
 * Construction and update never unlock audio: call toggle, setEnabled, or
 * unlock directly from a user gesture. The controller owns preferences and
 * passes actual simulation activity.
 */
export interface StudioSoundState {
  minute: number;
  day: number;
  weather: 'clear' | 'rain';
  working: number;
  inConversation: boolean;
  paused: boolean;
}

type Cue = 'choice' | 'turning-point' | 'success';
interface Voice {
  source: AudioScheduledSourceNode;
  nodes: AudioNode[];
}

const finite = (value: number, fallback: number) => Number.isFinite(value) ? value : fallback;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export class StudioSound {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private activity: GainNode | null = null;
  private room: GainNode | null = null;
  private rain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private clickNoise: AudioBuffer | null = null;
  private ambient: Voice[] = [];
  private voices = new Set<Voice>();
  private targets = new WeakMap<AudioParam, number>();
  private requested = false;
  private disposed = false;
  private transition = 0;
  private masterVolume = 100;
  private musicVolume = 100;
  private sfxVolume = 100;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private nextWork = 0;
  private nextNote = 0;
  private nextCue = 0;
  private noteIndex = 0;
  private state: StudioSoundState = {
    minute: 540, day: 1, weather: 'clear', working: 0,
    inConversation: false, paused: true,
  };

  constructor(initialEnabled = false) {
    this.requested = Boolean(initialEnabled);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisibility);
  }

  get enabled(): boolean { return this.requested && !this.disposed; }

  setVolumes(volumes: Partial<AudioVolumes>): void {
    if (volumes.masterVolume !== undefined) {
      this.masterVolume = clamp(finite(volumes.masterVolume, this.masterVolume), 0, 100);
    }
    if (volumes.musicVolume !== undefined) {
      this.musicVolume = clamp(finite(volumes.musicVolume, this.musicVolume), 0, 100);
    }
    if (volumes.sfxVolume !== undefined) {
      this.sfxVolume = clamp(finite(volumes.sfxVolume, this.sfxVolume), 0, 100);
    }
    this.mix();
  }

  /** Must be called in a user gesture handler to resume a persisted enabled state. */
  async unlock(): Promise<boolean> {
    if (this.disposed || !this.requested) return false;
    if (this.context?.state === 'running') {
      this.mix();
      return true;
    }
    const version = ++this.transition;
    try {
      this.createContext();
      const context = this.context;
      if (!context) return false;
      await context.resume();
      if (version !== this.transition || this.disposed || !this.requested) return this.enabled;
      if (context.state !== 'running') return false;
      this.nextWork = context.currentTime + .7;
      this.nextNote = context.currentTime + 4;
      this.mix();
      return true;
    } catch {
      return false;
    }
  }

  /** Must be called in a user gesture handler, not on page load. */
  async setEnabled(value: boolean): Promise<boolean> {
    if (this.disposed) return false;
    const version = ++this.transition;
    this.requested = Boolean(value);
    if (this.suspendTimer !== null) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (!this.requested) {
      this.mix();
      const context = this.context;
      // Let the short mute fade finish before stopping the audio clock.
      this.suspendTimer = setTimeout(() => {
        this.suspendTimer = null;
        if (!this.requested && !this.disposed && context?.state === 'running') {
          void context.suspend().catch(() => {});
        }
      }, 240);
      return false;
    }
    try {
      this.createContext();
      const context = this.context;
      if (!context) throw new Error('Web Audio is unavailable');
      // Call resume before yielding: iOS needs the original user gesture here.
      const resume = context.resume();
      await resume;
      if (version !== this.transition || this.disposed) return this.enabled;
      if (context.state !== 'running') throw new Error('Audio could not start');
      this.nextWork = context.currentTime + .7;
      this.nextNote = context.currentTime + 4;
      this.mix();
      return true;
    } catch {
      if (version === this.transition) this.requested = false;
      this.mix();
      return this.enabled;
    }
  }

  /** Must be called in the sound button's click/tap handler, not on page load. */
  async toggle(): Promise<boolean> {
    return this.setEnabled(!this.requested);
  }

  update(state: StudioSoundState): void {
    if (this.disposed) return;
    this.state = {
      minute: clamp(finite(state.minute, 540), 0, 1440),
      day: Math.max(1, Math.floor(finite(state.day, 1))),
      weather: state.weather === 'rain' ? 'rain' : 'clear',
      working: clamp(Math.floor(finite(state.working, 0)), 0, 16),
      inConversation: Boolean(state.inConversation), paused: Boolean(state.paused),
    };
    this.mix();
    const context = this.context;
    if (!context || !this.audible() || this.state.paused) return;
    const now = context.currentTime;
    if (this.state.working > 0 && now >= this.nextWork) {
      // No catch-up bursts after a hidden tab, pause, or a large simulation jump.
      this.nextWork = now + 1.35 + Math.random() * 1.6 - Math.min(5, this.state.working) * .12;
      if (!this.state.inConversation || Math.random() < .22) this.workSound();
    }
    if (now >= this.nextNote) {
      this.nextNote = now + 13 + Math.random() * 8;
      if (!this.state.inConversation) this.musicNote();
    }
  }

  cue(kind: Cue): void {
    const context = this.context;
    if (!context || !this.audible() || context.currentTime < this.nextCue) return;
    this.nextCue = context.currentTime + (kind === 'choice' ? .15 : .75);
    // Cues can acknowledge a choice while the simulation is paused. They bypass
    // only the activity gate, never the explicit mute or hidden-tab gate.
    if (kind === 'choice') this.tone(440, .2, .018, 0, true);
    else if (kind === 'success') {
      this.tone(329.63, 1.2, .031, 0, true);
      this.tone(493.88, 1.6, .024, .13, true);
      this.tone(659.25, 1.9, .018, .28, true);
    } else {
      this.tone(196, 2.8, .026, 0, true);
      this.tone(293.66, 2.7, .019, .17, true);
      this.tone(440, 2.5, .016, .36, true);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.requested = false;
    ++this.transition;
    if (this.suspendTimer !== null) clearTimeout(this.suspendTimer);
    this.suspendTimer = null;
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisibility);
    for (const voice of [...this.voices, ...this.ambient]) {
      voice.source.onended = null;
      try { voice.source.stop(); } catch { /* Already stopped. */ }
      this.release(voice);
    }
    this.ambient = [];
    this.voices.clear();
    this.master?.disconnect();
    this.activity?.disconnect();
    this.room?.disconnect();
    this.rain?.disconnect();
    const context = this.context;
    this.context = null;
    this.master = this.activity = this.room = this.rain = null;
    this.noise = this.clickNoise = null;
    if (context && context.state !== 'closed') void context.close().catch(() => {});
  }

  private onVisibility = (): void => {
    this.mix();
    if (this.context) {
      this.nextWork = this.context.currentTime + .7;
      this.nextNote = this.context.currentTime + 5;
    }
  };

  private visible(): boolean { return typeof document === 'undefined' || !document.hidden; }
  private audible(): boolean {
    return this.requested && !this.disposed && this.visible() && this.context?.state === 'running';
  }

  private createContext(): void {
    if (this.context) return;
    if (typeof window === 'undefined') return;
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const context = new AudioCtor();
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = 0;
    this.master.connect(context.destination);
    this.activity = context.createGain();
    this.activity.gain.value = 0;
    this.activity.connect(this.master);
    this.room = context.createGain();
    this.room.gain.value = 0;
    this.room.connect(this.master);
    this.rain = context.createGain();
    this.rain.gain.value = 0;
    this.rain.connect(this.master);
    this.noise = this.makeNoise(4);
    this.clickNoise = this.makeNoise(.18);
    this.ambient.push(this.noiseLoop(this.room, 90, 720));
    this.ambient.push(this.noiseLoop(this.rain, 700, 5400));
  }

  private makeNoise(seconds: number): AudioBuffer {
    const context = this.context!;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * seconds), context.sampleRate);
    const samples = buffer.getChannelData(0);
    // Generated once per context; a gentle edge crossfade hides the loop seam.
    const edge = Math.min(128, Math.floor(samples.length / 8));
    for (let i = 0; i < samples.length; i++) {
      const fade = Math.min(1, i / edge, (samples.length - 1 - i) / edge);
      samples[i] = (Math.random() * 2 - 1) * fade;
    }
    return buffer;
  }

  private noiseLoop(destination: AudioNode, low: number, high: number): Voice {
    const context = this.context!;
    const source = context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const highpass = context.createBiquadFilter();
    highpass.type = 'highpass'; highpass.frequency.value = low; highpass.Q.value = .4;
    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass'; lowpass.frequency.value = high; lowpass.Q.value = .45;
    source.connect(highpass); highpass.connect(lowpass); lowpass.connect(destination);
    source.start(0, Math.random() * 3);
    return { source, nodes: [source, highpass, lowpass] };
  }

  private mix(): void {
    if (!this.context || !this.master || !this.activity || !this.room || !this.rain) return;
    const masterScale = this.masterVolume / 100;
    const ambientScale = this.musicVolume / 100;
    const sfxScale = this.sfxVolume / 100;
    this.smooth(this.master.gain, this.requested && this.visible() && !this.disposed ? .23 * masterScale : 0, .045);
    const quiet = this.state.paused ? .16 : this.state.inConversation ? .65 : 1;
    this.smooth(this.activity.gain, (this.state.paused ? 0 : this.state.inConversation ? .55 : 1) * sfxScale, .09);
    this.smooth(this.room.gain, .014 * quiet * ambientScale, .7);
    this.smooth(this.rain.gain, this.state.weather === 'rain' ? .07 * quiet * ambientScale : 0, 1.7);
  }

  private smooth(parameter: AudioParam, target: number, fade: number): void {
    if (!this.context || this.context.state === 'closed' || this.targets.get(parameter) === target) return;
    this.targets.set(parameter, target);
    const now = this.context.currentTime;
    parameter.cancelScheduledValues(now);
    parameter.setTargetAtTime(target, now, fade);
  }

  private workSound(): void {
    const context = this.context;
    if (!context || !this.activity || !this.clickNoise || this.voices.size >= 20) return;
    const paper = Math.random() < .13;
    const source = context.createBufferSource();
    source.buffer = this.clickNoise;
    source.playbackRate.value = paper ? .78 : 1.3 + Math.random() * .5;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = paper ? 2400 : 900 + Math.random() * 800;
    filter.Q.value = paper ? .45 : 1.8;
    const gain = context.createGain();
    const now = context.currentTime;
    const duration = paper ? .16 : .035;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(paper ? .027 : .065, now + .004);
    gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    source.connect(filter); filter.connect(gain); gain.connect(this.activity);
    const voice = { source, nodes: [source, filter, gain] };
    this.voices.add(voice);
    source.onended = () => this.release(voice);
    source.start(now);
    source.stop(now + duration + .01);
  }

  private musicNote(): void {
    // Open, unresolved voicings: one breath every 13–21 seconds, not a beat loop.
    const chords = [[164.81, 246.94, 369.99], [146.83, 220, 329.63], [174.61, 261.63, 392], [130.81, 196, 293.66]];
    const section = Math.floor(this.state.minute / 180);
    const chord = chords[(this.state.day + section) % chords.length];
    const index = this.noteIndex++ % chord.length;
    this.tone(chord[index], 3.6, .023);
    if (index === 0) this.tone(chord[2] * 2, 2.8, .009, .18);
  }

  private tone(frequency: number, duration: number, amplitude: number, delay = 0, cue = false): void {
    const context = this.context;
    const destination = cue ? this.master : this.activity;
    const scaledAmplitude = cue ? amplitude * (this.sfxVolume / 100) : amplitude;
    if (!context || !destination || !this.audible() || scaledAmplitude <= 0 || this.voices.size >= 20) return;
    const source = context.createOscillator();
    source.type = 'sine';
    source.frequency.value = frequency;
    const gain = context.createGain();
    const start = context.currentTime + delay;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(scaledAmplitude, start + Math.min(.09, duration * .2));
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    source.connect(gain); gain.connect(destination);
    const voice = { source, nodes: [source, gain] };
    this.voices.add(voice);
    source.onended = () => this.release(voice);
    source.start(start);
    source.stop(start + duration + .02);
  }

  private release(voice: Voice): void {
    this.voices.delete(voice);
    for (const node of voice.nodes) {
      try { node.disconnect(); } catch { /* Disposal and onended can overlap. */ }
    }
  }
}
