/** All sound is synthesised, so there are no audio files to load. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private eng: OscillatorNode | null = null;
  private engGain: GainNode | null = null;
  private enabled = true;

  /** Browsers only allow audio after a tap or key press. Call this from one. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? 0.5 : 0;
        this.master.connect(this.ctx.destination);
        this.eng = this.ctx.createOscillator();
        this.eng.type = 'triangle';
        this.eng.frequency.value = 60;
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 420;
        this.engGain = this.ctx.createGain();
        this.engGain.gain.value = 0;
        this.eng.connect(lp).connect(this.engGain).connect(this.master);
        this.eng.start();
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null; // no audio on this device; the game stays silent
    }
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.05);
  }

  /** speed is 0..1. Pass -1 to switch the engine off. */
  engine(speed: number, flying = false): void {
    if (!this.ctx || !this.eng || !this.engGain) return;
    const t = this.ctx.currentTime;
    if (speed < 0) {
      this.engGain.gain.setTargetAtTime(0, t, 0.2);
      return;
    }
    this.eng.frequency.setTargetAtTime((flying ? 95 : 52) + speed * 70, t, 0.1);
    this.engGain.gain.setTargetAtTime(0.05 + speed * 0.07, t, 0.1);
  }

  private tone(freq: number, dur: number, type: OscillatorType = 'sine', delay = 0, vol = 0.22, slideTo?: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.linearRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  star(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.35, 'triangle', i * 0.09, 0.25));
  }
  step(): void {
    this.tone(660, 0.18, 'triangle', 0, 0.2);
    this.tone(880, 0.22, 'triangle', 0.1, 0.2);
  }
  tap(): void {
    this.tone(520, 0.08, 'sine', 0, 0.12);
  }
  horn(): void {
    this.tone(330, 0.32, 'square', 0, 0.1);
    this.tone(415, 0.32, 'square', 0, 0.1);
  }
  siren(): void {
    this.tone(620, 0.3, 'sine', 0, 0.16, 880);
    this.tone(880, 0.3, 'sine', 0.3, 0.16, 620);
  }
  work(): void {
    this.tone(180, 0.09, 'square', 0, 0.06);
  }
  drowsy(): void {
    this.tone(784, 0.6, 'sine', 0, 0.16);
    this.tone(659, 0.8, 'sine', 0.35, 0.16);
  }
  lullaby(): void {
    [784, 659, 698, 587, 659, 523, 587, 392].forEach((f, i) => this.tone(f, 0.9, 'sine', i * 0.55, 0.16));
  }
}
