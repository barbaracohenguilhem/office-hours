import type { AudioVolumes } from './preferences';

const clampVolume = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : fallback;

/** Original, synthesized soundtrack. No network assets or audio permissions required. */
export class OfficeAudio {
  enabled = true;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private music: GainNode | null = null;
  private sfx: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private volume = .28;
  private masterVolume = 100;
  private musicVolume = 100;
  private sfxVolume = 100;

  start() {
    if (!this.ctx) {
      if (typeof window === 'undefined') return;
      const AudioCtor = window.AudioContext || (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.music = this.ctx.createGain();
      this.sfx = this.ctx.createGain();
      this.master.gain.value = this.targetMasterGain();
      this.music.gain.value = this.musicVolume / 100;
      this.sfx.gain.value = this.sfxVolume / 100;
      this.music.connect(this.master);
      this.sfx.connect(this.master);
      this.master.connect(this.ctx.destination);
      this.timer = setInterval(() => this.beat(), 400);
    }
    if (this.enabled) void this.ctx.resume().catch(() => {});
  }

  setEnabled(value: boolean) {
    this.enabled = value;
    if (value) this.start();
    this.applyGains();
  }

  setVolumes(volumes: Partial<AudioVolumes>) {
    if (volumes.masterVolume !== undefined) this.masterVolume = clampVolume(volumes.masterVolume, this.masterVolume);
    if (volumes.musicVolume !== undefined) this.musicVolume = clampVolume(volumes.musicVolume, this.musicVolume);
    if (volumes.sfxVolume !== undefined) this.sfxVolume = clampVolume(volumes.sfxVolume, this.sfxVolume);
    this.applyGains();
  }

  private targetMasterGain(): number {
    return this.enabled ? this.volume * (this.masterVolume / 100) : 0;
  }

  private applyGains() {
    if (!this.ctx || !this.master || !this.music || !this.sfx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.targetMasterGain(), now, .08);
    this.music.gain.setTargetAtTime(this.musicVolume / 100, now, .08);
    this.sfx.gain.setTargetAtTime(this.sfxVolume / 100, now, .08);
  }

  private note(hz: number, duration: number, amp: number, type: OscillatorType = 'sine', delay = 0, bus: 'music' | 'sfx' = 'sfx') {
    const destination = bus === 'music' ? this.music : this.sfx;
    if (!this.ctx || !destination || !this.enabled || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay, osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.type = type; osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(amp, t + .025);
    gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
    osc.connect(gain); gain.connect(destination);
    osc.start(t); osc.stop(t + duration + .02);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }

  private beat() {
    if ((typeof document !== 'undefined' && document.hidden) || !this.enabled) return;
    const progressions = [[130.81, 164.81, 196, 246.94], [110, 130.81, 164.81, 196], [87.31, 110, 130.81, 164.81], [98, 123.47, 146.83, 196]];
    const chord = progressions[Math.floor(this.step / 16) % 4];
    if (this.step % 8 === 0) chord.forEach((f, i) => this.note(f, 2.2, .038, 'sine', i * .035, 'music'));
    if (this.step % 4 === 0) this.note(chord[0] / 2, .65, .09, 'sine', 0, 'music');
    if (this.step % 4 === 2) this.note(chord[2] * 2, .21, .02, 'triangle', 0, 'music');
    if (this.step % 8 === 5) this.note(chord[1] * 2, .65, .025, 'sine', 0, 'music');
    this.step++;
  }

  click() { this.note(420, .08, .12, 'sine', 0, 'sfx'); }
  success() { [523.25, 659.25, 783.99].forEach((f, i) => this.note(f, .45, .14, 'sine', i * .09, 'sfx')); }
  warn() { this.note(220, .3, .15, 'triangle', 0, 'sfx'); this.note(185, .3, .1, 'sine', .15, 'sfx'); }
  stepSound() { this.note(95 + Math.random() * 25, .035, .04, 'triangle', 0, 'sfx'); }
  dispose() { if (this.timer) clearInterval(this.timer); void this.ctx?.close(); }
}
