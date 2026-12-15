import type { VehicleId } from './config';

export type HornKind = 'air' | 'beep' | 'honk';
export type SirenKind = 'wail' | 'hilo' | 'yelp';

/** How one vehicle's motor sounds. Frequencies in Hz, levels are gains before the master. */
export interface EngineProfile {
  /** Pitch of the motor's buzz at idle and at top speed. */
  idleHz: number;
  topHz: number;
  /** Cylinder thumps (or rotor blade passes) per second. */
  idleRate: number;
  topRate: number;
  /** 0 = smooth hum, 1 = each thump drops to silence. */
  chug: number;
  /** Lowpass cutoff: closed and muffled at idle, brighter when pushed. */
  idleCutoff: number;
  topCutoff: number;
  /** Rumble (or rotor wash) noise level and its band centre. */
  noise: number;
  noiseHz: number;
  /** Overall level at idle and at top speed. */
  idleGain: number;
  topGain: number;
  horn: HornKind;
  siren?: SirenKind;
  /** Beep-beep when backing up. */
  reverseBeep: boolean;
}

export interface EngineParams {
  hz: number;
  rate: number;
  cutoff: number;
  gain: number;
}

const HEAVY: EngineProfile = {
  idleHz: 38, topHz: 92, idleRate: 9, topRate: 30, chug: 0.7,
  idleCutoff: 260, topCutoff: 900, noise: 0.35, noiseHz: 140,
  idleGain: 0.07, topGain: 0.15, horn: 'air', reverseBeep: true,
};

const CAR: EngineProfile = {
  idleHz: 62, topHz: 170, idleRate: 16, topRate: 55, chug: 0.35,
  idleCutoff: 380, topCutoff: 1500, noise: 0.15, noiseHz: 220,
  idleGain: 0.05, topGain: 0.12, horn: 'beep', reverseBeep: false,
};

export const ENGINE_PROFILES: Record<VehicleId, EngineProfile> = {
  fire: { ...HEAVY, siren: 'wail' },
  tow: { ...HEAVY, idleHz: 44, topHz: 104 },
  ambulance: { ...CAR, idleHz: 54, topHz: 150, siren: 'hilo' },
  recycle: { ...HEAVY, idleHz: 34, topHz: 84, noise: 0.45 },
  // Tracks clatter: a slow lumpy chug with lots of rumble.
  digger: { ...HEAVY, idleHz: 32, topHz: 70, idleRate: 7, topRate: 18, chug: 0.85, noise: 0.55, horn: 'honk' },
  plow: { ...HEAVY, idleHz: 36, topHz: 80, noise: 0.5, horn: 'honk' },
  // The motor part is a soft turbine whine; the blade "whup" comes from chopping the rotor-wash noise.
  heli: {
    idleHz: 520, topHz: 760, idleRate: 8, topRate: 13, chug: 0.8,
    idleCutoff: 1100, topCutoff: 1800, noise: 1, noiseHz: 320,
    idleGain: 0.08, topGain: 0.14, horn: 'beep', reverseBeep: false,
  },
  patrol: { ...CAR, siren: 'yelp' },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** speed is 0..1 of the vehicle's top speed. Pitch and thump rate rise together like a real motor. */
export function engineParams(p: EngineProfile, speed: number): EngineParams {
  const t = Math.min(1, Math.max(0, speed));
  // A little curve so the first bit of throttle is clearly audible.
  const rev = Math.sqrt(t);
  return {
    hz: lerp(p.idleHz, p.topHz, rev),
    rate: lerp(p.idleRate, p.topRate, rev),
    cutoff: lerp(p.idleCutoff, p.topCutoff, rev),
    gain: lerp(p.idleGain, p.topGain, t),
  };
}
