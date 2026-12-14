import { Capacitor, registerPlugin } from '@capacitor/core';
import { MAX_STARS, type Save } from './settings';
import { sanitizeCounts, STICKER_IDS, type StickerCounts } from './stickers';

/** The part of a save that follows the family across their iPads and iPhones. Timers and settings stay per device. */
export interface Progress {
  stars: number;
  stickers: StickerCounts;
  /** When a grown-up last reset stars and stickers, in ms since the epoch. 0 means never. */
  resetAt: number;
}

interface CloudSavePlugin {
  read(): Promise<{ value: string }>;
  write(options: { value: string }): Promise<void>;
}

/** Backed by NSUbiquitousKeyValueStore in ios/App/App/CapacitorView.swift. */
const CloudSave = registerPlugin<CloudSavePlugin>('CloudSave');

export const progressOf = (save: Save): Progress => ({ stars: save.stars, stickers: { ...save.stickers }, resetAt: save.resetAt });

/** Cloud data came from another device and another app version, so check every field. */
export function parseProgress(text: string): Progress | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    console.warn('Ignoring unreadable cloud save', err);
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const whole = (v: unknown, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.floor(Math.min(hi, Math.max(0, v))) : 0);
  return { stars: whole(r.stars, MAX_STARS), stickers: sanitizeCounts(r.stickers), resetAt: whole(r.resetAt, Number.MAX_SAFE_INTEGER) };
}

/** The newer reset wins outright. Otherwise nothing a child earned on either device is lost. */
export function mergeProgress(local: Progress, remote: Progress): Progress {
  if (remote.resetAt !== local.resetAt) return remote.resetAt > local.resetAt ? remote : local;
  const stickers = { ...local.stickers };
  for (const id of STICKER_IDS) stickers[id] = Math.max(local.stickers[id], remote.stickers[id]);
  return { stars: Math.max(local.stars, remote.stars), stickers, resetAt: local.resetAt };
}

const sameProgress = (a: Progress, b: Progress): boolean =>
  a.stars === b.stars && a.resetAt === b.resetAt && STICKER_IDS.every((id) => a.stickers[id] === b.stickers[id]);

let queue: Promise<boolean> = Promise.resolve(false);

/** Merges this device's progress with iCloud and writes the result both ways. Resolves true when the save changed. */
export function syncProgress(save: Save): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false);
  queue = queue.then(async () => {
    const { value } = await CloudSave.read();
    const local = progressOf(save);
    const remote = parseProgress(value);
    const merged = remote ? mergeProgress(local, remote) : local;
    save.stars = merged.stars;
    save.stickers = merged.stickers;
    save.resetAt = merged.resetAt;
    await CloudSave.write({ value: JSON.stringify(merged) });
    return !sameProgress(local, merged);
  });
  return queue;
}
