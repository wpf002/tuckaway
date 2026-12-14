import { describe, expect, it } from 'vitest';
import { mergeProgress, parseProgress, type Progress } from '../src/cloud';
import { emptyCounts } from '../src/stickers';

const progress = (stars: number, stickers: Partial<Progress['stickers']>, resetAt = 0): Progress => ({
  stars,
  stickers: { ...emptyCounts(), ...stickers },
  resetAt,
});

describe('cloud progress', () => {
  it('keeps the best of both devices when neither was reset', () => {
    const merged = mergeProgress(progress(4, { teddy: 2, kitten: 0 }), progress(7, { teddy: 1, kitten: 3 }));
    expect(merged.stars).toBe(7);
    expect(merged.stickers.teddy).toBe(2);
    expect(merged.stickers.kitten).toBe(3);
  });

  it('lets a newer reset win so old stars do not come back', () => {
    const resetHere = progress(0, {}, 2_000);
    const olderCloud = progress(40, { teddy: 9 }, 1_000);
    expect(mergeProgress(resetHere, olderCloud)).toEqual(resetHere);
    expect(mergeProgress(olderCloud, resetHere)).toEqual(resetHere);
  });

  it('reads a cloud save and clamps bad values', () => {
    const parsed = parseProgress(JSON.stringify({ stars: -5, stickers: { teddy: 2.7, dragon: 4 }, resetAt: 'soon' }));
    expect(parsed).toEqual(progress(0, { teddy: 2 }));
  });

  it('treats an empty or broken cloud save as missing', () => {
    expect(parseProgress('')).toBeNull();
    expect(parseProgress('{not json')).toBeNull();
    expect(parseProgress('42')).toBeNull();
  });
});
