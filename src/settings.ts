import { VEHICLE_IDS, type VehicleId } from './config';
import { UNTIL_MORNING } from './sleep';
import { emptyCounts, sanitizeCounts, type StickerCounts } from './stickers';

export type ControlMode = 'one' | 'tap' | 'full';

export interface Settings {
  kidName: string;
  /** 0 means no limit. */
  playMinutes: number;
  napMinutes: number;
  controls: ControlMode;
  bigButtons: boolean;
  zippy: boolean;
  sound: boolean;
  /** Pins the cheapest graphics for older iPads and longer battery life. */
  lowPower: boolean;
  garage: Record<VehicleId, boolean>;
}

export interface Save {
  v: 1;
  settings: Settings;
  stars: number;
  stickers: StickerCounts;
  usedMs: number;
  asleepUntil: number;
  /** When stars and stickers were last reset, so an older iCloud copy can't bring them back. */
  resetAt: number;
}

const KEY = 'tuckaway-town.v1';
export const MAX_STARS = 99_999;
export const PLAY_OPTIONS = [0, 5, 10, 15, 20, 30];
export const NAP_OPTIONS = [30, 60, UNTIL_MORNING];

export function defaults(): Save {
  const garage = {} as Record<VehicleId, boolean>;
  for (const id of VEHICLE_IDS) garage[id] = true;
  return {
    v: 1,
    settings: {
      kidName: '',
      playMinutes: 15,
      napMinutes: 60,
      controls: 'one',
      bigButtons: false,
      zippy: false,
      sound: true,
      lowPower: false,
      garage,
    },
    stars: 0,
    stickers: emptyCounts(),
    usedMs: 0,
    asleepUntil: 0,
    resetAt: 0,
  };
}

/** Names are shown on screen, so keep them short and free of markup characters. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[^\p{L}\p{N} '\-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
}

const num = (v: unknown, fallback: number, lo: number, hi: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** Never trust what comes back from storage. Anything odd falls back to a default. */
export function sanitize(raw: unknown): Save {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Record<string, unknown>;
  const s = (r.settings && typeof r.settings === 'object' ? r.settings : {}) as Record<string, unknown>;
  const out = d.settings;
  out.kidName = cleanName(s.kidName);
  if (typeof s.playMinutes === 'number' && PLAY_OPTIONS.includes(s.playMinutes)) out.playMinutes = s.playMinutes;
  if (typeof s.napMinutes === 'number' && NAP_OPTIONS.includes(s.napMinutes)) out.napMinutes = s.napMinutes;
  if (s.controls === 'one' || s.controls === 'tap' || s.controls === 'full') out.controls = s.controls;
  if (typeof s.bigButtons === 'boolean') out.bigButtons = s.bigButtons;
  if (typeof s.zippy === 'boolean') out.zippy = s.zippy;
  if (typeof s.sound === 'boolean') out.sound = s.sound;
  if (typeof s.lowPower === 'boolean') out.lowPower = s.lowPower;
  const g = (s.garage && typeof s.garage === 'object' ? s.garage : {}) as Record<string, unknown>;
  for (const id of VEHICLE_IDS) if (typeof g[id] === 'boolean') out.garage[id] = g[id] as boolean;
  if (!VEHICLE_IDS.some((id) => out.garage[id])) out.garage.fire = true; // never an empty garage
  d.stars = Math.floor(num(r.stars, 0, 0, MAX_STARS));
  d.stickers = sanitizeCounts(r.stickers);
  d.usedMs = num(r.usedMs, 0, 0, 24 * 3_600_000);
  d.asleepUntil = num(r.asleepUntil, 0, 0, Number.MAX_SAFE_INTEGER);
  d.resetAt = num(r.resetAt, 0, 0, Number.MAX_SAFE_INTEGER);
  return d;
}

export function load(): Save {
  try {
    const text = localStorage.getItem(KEY);
    return sanitize(text ? JSON.parse(text) : null);
  } catch {
    return defaults();
  }
}

export function persist(save: Save): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // Storage can be missing or full. The game still runs; settings last for this visit only.
  }
}
