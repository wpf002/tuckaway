import { describe, expect, it } from 'vitest';
import { VEHICLE_IDS } from '../src/config';
import { awardSticker, collectedCount, emptyCounts, jobsForVehicle, sanitizeCounts, STICKER_IDS, STICKERS } from '../src/stickers';

describe('stickers', () => {
  it('gives every vehicle at least one sticker to earn', () => {
    for (const id of VEHICLE_IDS) expect(STICKERS.some((s) => s.vehicle === id)).toBe(true);
    expect(new Set(STICKER_IDS).size).toBe(STICKER_IDS.length);
  });

  it('marks only the first award of a sticker as new', () => {
    const first = awardSticker(emptyCounts(), 'kitten');
    expect(first.isNew).toBe(true);
    expect(first.counts.kitten).toBe(1);
    const second = awardSticker(first.counts, 'kitten');
    expect(second.isNew).toBe(false);
    expect(second.counts.kitten).toBe(2);
  });

  it('does not change the counts it was given', () => {
    const before = emptyCounts();
    awardSticker(before, 'snow');
    expect(before.snow).toBe(0);
  });

  it('counts distinct stickers collected and jobs per vehicle', () => {
    let counts = emptyCounts();
    for (const id of ['ducks', 'puppy', 'puppy', 'rocks'] as const) counts = awardSticker(counts, id).counts;
    expect(collectedCount(counts)).toBe(3);
    expect(jobsForVehicle(counts, 'patrol')).toBe(3);
    expect(jobsForVehicle(counts, 'digger')).toBe(1);
    expect(jobsForVehicle(counts, 'heli')).toBe(0);
  });

  it('floors and clamps stored counts', () => {
    const counts = sanitizeCounts({ snow: 2.7, rocks: 1e12, kitten: Number.NaN });
    expect(counts).toMatchObject({ snow: 2, rocks: 99_999, kitten: 0 });
    expect(sanitizeCounts(null)).toEqual(emptyCounts());
  });
});
