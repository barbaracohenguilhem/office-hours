/** Original, synthesized soundtrack. No network assets or audio permissions required. */
export class OfficeAudio {
  enabled = true;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private volume = 0.28;
  start() {
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      this.timer = setInterval(() => this.beat(), 400);
    }
    if (this.enabled) void this.ctx.resume().catch(() => {});
  }
  setEnabled(value: boolean) {
    this.enabled = value;
    this.start();
    if (this.master && this.ctx)
      this.master.gain.setTargetAtTime(value ? this.volume : 0, this.ctx.currentTime, 0.08);
  }
  private note(
    hz: number,
    duration: number,
    amp: number,
    type: OscillatorType = 'sine',
    delay = 0,
  ) {
    if (!this.ctx || !this.master || !this.enabled || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime + delay,
      osc = this.ctx.createOscillator(),
      gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(amp, t + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
  private beat() {
    if (document.hidden || !this.enabled) return;
    const progressions = [
      [130.81, 164.81, 196, 246.94],
      [110, 130.81, 164.81, 196],
      [87.31, 110, 130.81, 164.81],
      [98, 123.47, 146.83, 196],
    ];
    const chord = progressions[Math.floor(this.step / 16) % 4];
    if (this.step % 8 === 0)
      chord.forEach((f, i) => {
        this.note(f, 2.2, 0.038, 'sine', i * 0.035);
      });
    if (this.step % 4 === 0) this.note(chord[0] / 2, 0.65, 0.09, 'sine');
    if (this.step % 4 === 2) this.note(chord[2] * 2, 0.21, 0.02, 'triangle');
    if (this.step % 8 === 5) this.note(chord[1] * 2, 0.65, 0.025, 'sine');
    this.step++;
  }
  click() {
    this.note(420, 0.08, 0.12, 'sine');
  }
  success() {
    [523.25, 659.25, 783.99].forEach((f, i) => {
      this.note(f, 0.45, 0.14, 'sine', i * 0.09);
    });
  }
  warn() {
    this.note(220, 0.3, 0.15, 'triangle');
    this.note(185, 0.3, 0.1, 'sine', 0.15);
  }
  stepSound() {
    this.note(95 + Math.random() * 25, 0.035, 0.04, 'triangle');
  }
  dispose() {
    if (this.timer) clearInterval(this.timer);
    void this.ctx?.close();
  }
}
