import type { VehicleId } from './config';

export const STICKERS = [
  { id: 'car-fire', name: 'Car Fire Out', vehicle: 'fire' },
  { id: 'bin-fire', name: 'Bin Fire Out', vehicle: 'fire' },
  { id: 'car-fixed', name: 'Car Fixed', vehicle: 'tow' },
  { id: 'teddy', name: 'Teddy Feels Better', vehicle: 'ambulance' },
  { id: 'bins', name: 'Bins Emptied', vehicle: 'recycle' },
  { id: 'rocks', name: 'Rocks Cleared', vehicle: 'digger' },
  { id: 'snow', name: 'Snow Gone', vehicle: 'plow' },
  { id: 'kitten', name: 'Kitten Saved', vehicle: 'heli' },
  { id: 'ducks', name: 'Ducks Crossed', vehicle: 'patrol' },
  { id: 'puppy', name: 'Puppy Home', vehicle: 'patrol' },
] as const satisfies readonly { id: string; name: string; vehicle: VehicleId }[];

export type StickerId = (typeof STICKERS)[number]['id'];
export type StickerCounts = Record<StickerId, number>;

export const STICKER_IDS: StickerId[] = STICKERS.map((s) => s.id);
const MAX_COUNT = 99_999;

export function emptyCounts(): StickerCounts {
  const out = {} as StickerCounts;
  for (const id of STICKER_IDS) out[id] = 0;
  return out;
}

/** Storage is untrusted: keep only known ids with whole, non-negative counts. */
export function sanitizeCounts(raw: unknown): StickerCounts {
  const out = emptyCounts();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  for (const id of STICKER_IDS) {
    const v = r[id];
    if (typeof v === 'number' && Number.isFinite(v)) out[id] = Math.floor(Math.min(MAX_COUNT, Math.max(0, v)));
  }
  return out;
}

/** Adds one sticker. isNew is true the first time a kid earns that sticker. */
export function awardSticker(counts: StickerCounts, id: StickerId): { counts: StickerCounts; isNew: boolean } {
  const isNew = counts[id] === 0;
  return { counts: { ...counts, [id]: Math.min(MAX_COUNT, counts[id] + 1) }, isNew };
}

export function collectedCount(counts: StickerCounts): number {
  return STICKER_IDS.filter((id) => counts[id] > 0).length;
}

/** Jobs finished with one vehicle, shown as a badge on its garage card. */
export function jobsForVehicle(counts: StickerCounts, vehicle: VehicleId): number {
  return STICKERS.filter((s) => s.vehicle === vehicle).reduce((sum, s) => sum + counts[s.id], 0);
}

export function stickerName(id: StickerId): string {
  return STICKERS.find((s) => s.id === id)!.name;
}
