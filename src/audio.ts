import type { VehicleId } from './config';
import { ENGINE_PROFILES, engineParams, type EngineProfile } from './engine-sound';

interface Voice {
  type: OscillatorType;
  freq: number;
  dur: number;
  delay?: number;
  vol?: number;
  slideTo?: number;
  attack?: number;
  /** How long the fade-out at the end takes. Short release = plucked, long = held note. */
  release?: number;
  cutoff?: number;
  /** Share sent to the room reverb, 0..1. */
  wet?: number;
}

const MASTER_ON = 0.55;
const SMOOTH = 0.08;
const REVERB_SECONDS = 1.4;
const REVERB_DECAY = 3.2;
const SILENT = 0.0001;
const DETUNE_RATIO = 1.007;
const REVERSE_BEEP_GAP = 0.55;
const REVERSE_BEEP_HZ = 1040;

/** All sound is synthesised, so there are no audio files to load. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private send: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private motor: {
    oscs: OscillatorNode[];
    sub: OscillatorNode;
    lfo: OscillatorNode;
    lfoDepth: GainNode;
    pulse: GainNode;
    tone: GainNode;
    filter: BiquadFilterNode;
    noiseBand: BiquadFilterNode;
    noiseGain: GainNode;
    out: GainNode;
  } | null = null;
  private profile: EngineProfile = ENGINE_PROFILES.fire;
  private enabled = true;
  private nextReverseBeep = 0;

  /** Browsers only allow audio after a tap or key press. Call this from one. */
  unlock(): void {
    try {
      if (!this.ctx) this.build();
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    } catch (err) {
      console.warn('Audio unavailable', err);
      this.ctx = null;
    }
  }

  private build(): void {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? MASTER_ON : 0;
    this.master.connect(comp);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(ctx);
    this.send = ctx.createGain();
    this.send.gain.value = 0.35;
    this.send.connect(reverb).connect(this.master);

    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.buildEngine(ctx);
  }

  /** A small-room reverb made from decaying noise, so horns and sirens sound like they're outdoors in town. */
  private impulse(ctx: AudioContext): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * REVERB_SECONDS);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, REVERB_DECAY);
    }
    return buf;
  }

  private buildEngine(ctx: AudioContext): void {
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(this.master!);
    const pulse = ctx.createGain();
    pulse.connect(out);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2;
    filter.connect(pulse);
    const tone = ctx.createGain();
    tone.connect(filter);
    const oscs = [0, 1].map(() => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.connect(tone);
      o.start();
      return o;
    });
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.connect(tone);
    sub.start();

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    noise.loop = true;
    const noiseBand = ctx.createBiquadFilter();
    noiseBand.type = 'bandpass';
    noiseBand.Q.value = 0.9;
    const noiseGain = ctx.createGain();
    noise.connect(noiseBand).connect(noiseGain).connect(pulse);
    noise.start();

    // The LFO opens and closes the pulse gain once per cylinder thump (or rotor blade).
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    const lfoDepth = ctx.createGain();
    lfo.connect(lfoDepth).connect(pulse.gain);
    lfo.start();
    this.motor = { oscs, sub, lfo, lfoDepth, pulse, tone, filter, noiseBand, noiseGain, out };
    this.applyProfile();
  }

  private applyProfile(): void {
    const e = this.motor;
    if (!e || !this.ctx) return;
    const p = this.profile;
    const t = this.ctx.currentTime;
    e.lfoDepth.gain.setTargetAtTime(p.chug / 2, t, SMOOTH);
    e.pulse.gain.setTargetAtTime(1 - p.chug / 2, t, SMOOTH);
    e.tone.gain.setTargetAtTime(1 - Math.min(1, p.noise) * 0.6, t, SMOOTH);
    e.noiseBand.frequency.setTargetAtTime(p.noiseHz, t, SMOOTH);
    e.noiseGain.gain.setTargetAtTime(p.noise, t, SMOOTH);
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? MASTER_ON : 0, this.ctx.currentTime, 0.05);
  }

  setVehicle(id: VehicleId): void {
    this.profile = ENGINE_PROFILES[id];
    this.applyProfile();
  }

  /** speed is 0..1. Pass -1 to switch the engine off. */
  engine(speed: number, reversing = false): void {
    const e = this.motor;
    if (!this.ctx || !e) return;
    const t = this.ctx.currentTime;
    if (speed < 0) {
      e.out.gain.setTargetAtTime(0, t, 0.2);
      return;
    }
    const p = engineParams(this.profile, speed);
    e.oscs[0]!.frequency.setTargetAtTime(p.hz, t, SMOOTH);
    e.oscs[1]!.frequency.setTargetAtTime(p.hz * DETUNE_RATIO, t, SMOOTH);
    e.sub.frequency.setTargetAtTime(p.hz / 2, t, SMOOTH);
    e.lfo.frequency.setTargetAtTime(p.rate, t, SMOOTH);
    e.filter.frequency.setTargetAtTime(p.cutoff, t, SMOOTH);
    e.out.gain.setTargetAtTime(p.gain, t, SMOOTH);
    if (reversing && this.profile.reverseBeep && speed > 0.02) {
      if (t >= this.nextReverseBeep) {
        this.voice({ type: 'square', freq: REVERSE_BEEP_HZ, dur: 0.22, vol: 0.06, release: 0.03, cutoff: 3000 });
        this.nextReverseBeep = t + REVERSE_BEEP_GAP;
      }
    } else this.nextReverseBeep = t;
  }

  private voice(v: Voice): void {
    if (!this.ctx || !this.master || !this.send) return;
    const t = this.ctx.currentTime + (v.delay ?? 0);
    const attack = v.attack ?? 0.015;
    const release = Math.min(v.release ?? v.dur * 0.8, v.dur - attack);
    const vol = v.vol ?? 0.2;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = v.type;
    o.frequency.setValueAtTime(v.freq, t);
    if (v.slideTo) o.frequency.exponentialRampToValueAtTime(v.slideTo, t + v.dur);
    g.gain.setValueAtTime(SILENT, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + v.dur - release);
    g.gain.exponentialRampToValueAtTime(SILENT, t + v.dur);
    let head: AudioNode = o;
    if (v.cutoff) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = v.cutoff;
      head = head.connect(f);
    }
    head.connect(g).connect(this.master);
    if (v.wet) {
      const w = this.ctx.createGain();
      w.gain.value = v.wet;
      g.connect(w).connect(this.send);
    }
    o.start(t);
    o.stop(t + v.dur + 0.05);
  }

  private noiseHit(dur: number, vol: number, cutoff: number, delay = 0): void {
    if (!this.ctx || !this.master || !this.noiseBuffer) return;
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(SILENT, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  }

  horn(): void {
    switch (this.profile.horn) {
      case 'air':
        // Two reedy notes a minor third apart, the classic big-truck chord.
        for (const f of [185, 220]) this.voice({ type: 'sawtooth', freq: f, dur: 0.55, vol: 0.09, attack: 0.04, release: 0.12, cutoff: 1300, wet: 0.5, slideTo: f * 0.97 });
        break;
      case 'beep':
        for (const d of [0, 0.2]) for (const f of [440, 554]) this.voice({ type: 'square', freq: f, dur: 0.14, delay: d, vol: 0.06, release: 0.03, cutoff: 2400, wet: 0.4 });
        break;
      case 'honk':
        for (const f of [262, 330]) this.voice({ type: 'square', freq: f, dur: 0.34, vol: 0.08, attack: 0.02, release: 0.08, cutoff: 900, wet: 0.4, slideTo: f * 1.06 });
        break;
    }
  }

  siren(): void {
    switch (this.profile.siren) {
      case 'wail':
        this.voice({ type: 'triangle', freq: 560, dur: 0.9, vol: 0.16, attack: 0.08, release: 0.1, slideTo: 1150, wet: 0.6 });
        this.voice({ type: 'triangle', freq: 1150, dur: 0.9, delay: 0.9, vol: 0.16, release: 0.3, slideTo: 560, wet: 0.6 });
        break;
      case 'hilo':
        [960, 770, 960, 770].forEach((f, i) => this.voice({ type: 'square', freq: f, dur: 0.32, delay: i * 0.32, vol: 0.06, attack: 0.01, release: 0.04, cutoff: 2200, wet: 0.5 }));
        break;
      case 'yelp':
        for (let i = 0; i < 5; i++) this.voice({ type: 'sine', freq: 700, dur: 0.2, delay: i * 0.2, vol: 0.15, attack: 0.01, release: 0.05, slideTo: 1500, wet: 0.5 });
        break;
      default:
        this.horn();
    }
  }

  /** strength is 0..1: a soft boop for a nudge, a rubbery thud and boing for a proper crash. */
  bump(strength: number): void {
    const s = Math.min(1, Math.max(0, strength));
    this.voice({ type: 'sine', freq: 150, dur: 0.22, vol: 0.18 + s * 0.2, attack: 0.004, release: 0.2, slideTo: 55 });
    this.noiseHit(0.08 + s * 0.08, 0.08 + s * 0.18, 500 + s * 900);
    this.voice({ type: 'triangle', freq: 280, dur: 0.32, delay: 0.03, vol: 0.06 + s * 0.08, attack: 0.01, release: 0.25, slideTo: 520 + s * 200, wet: 0.3 });
  }

  star(): void {
    [523, 659, 784, 1047].forEach((f, i) => {
      this.voice({ type: 'triangle', freq: f, dur: 0.4, delay: i * 0.09, vol: 0.2, release: 0.36, wet: 0.5 });
      this.voice({ type: 'sine', freq: f * 2, dur: 0.3, delay: i * 0.09, vol: 0.05, release: 0.28, wet: 0.6 });
    });
  }
  step(): void {
    this.voice({ type: 'triangle', freq: 660, dur: 0.2, vol: 0.18, release: 0.18, wet: 0.4 });
    this.voice({ type: 'triangle', freq: 880, dur: 0.26, delay: 0.1, vol: 0.18, release: 0.24, wet: 0.4 });
  }
  tap(): void {
    this.voice({ type: 'sine', freq: 900, dur: 0.07, vol: 0.12, attack: 0.003, release: 0.06, slideTo: 520 });
  }
  work(): void {
    this.voice({ type: 'square', freq: 180, dur: 0.09, vol: 0.05, release: 0.07, cutoff: 900 });
  }
  drowsy(): void {
    this.voice({ type: 'sine', freq: 784, dur: 0.6, vol: 0.16, release: 0.5, wet: 0.6 });
    this.voice({ type: 'sine', freq: 659, dur: 0.8, delay: 0.35, vol: 0.16, release: 0.7, wet: 0.6 });
  }
  lullaby(): void {
    [784, 659, 698, 587, 659, 523, 587, 392].forEach((f, i) => this.voice({ type: 'sine', freq: f, dur: 0.9, delay: i * 0.55, vol: 0.16, release: 0.8, wet: 0.7 }));
  }
}
