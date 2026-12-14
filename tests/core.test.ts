import { describe, expect, it } from 'vitest';
import { VEHICLE_IDS } from '../src/config';
import { lineAt, onRoad, pathLength, pointAlong, ROAD_MAX, ROAD_MIN, routePath, snapToRoad } from '../src/grid';
import { cleanName, defaults, sanitize } from '../src/settings';
import { napEnd, phaseFor, UNTIL_MORNING } from '../src/sleep';

/** Every segment of a route must lie on a road line, apart from the last hop to an off-road target. */
function staysOnRoads(path: { x: number; z: number }[]): boolean {
  for (let i = 1; i < path.length - 1; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const straight = a.x === b.x || a.z === b.z;
    if (!straight) return false;
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    if (!onRoad(mid, 0.01)) return false;
  }
  return true;
}

describe('road grid', () => {
  it('snaps to the nearest road line and stays inside the town', () => {
    const s = snapToRoad({ x: 5, z: 1 });
    expect(s).toMatchObject({ x: 5, z: lineAt(3), horizontal: true });
    const far = snapToRoad({ x: 500, z: 2 });
    expect(far.x).toBe(ROAD_MAX);
    expect(snapToRoad({ x: -47, z: 13 })).toMatchObject({ x: lineAt(1), horizontal: false });
  });

  it('routes along roads only, for many random pairs', () => {
    let seed = 1;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * (ROAD_MAX - ROAD_MIN) + ROAD_MIN;
    for (let i = 0; i < 500; i++) {
      const from = { x: rnd(), z: rnd() };
      const to = { x: rnd(), z: rnd() };
      const path = routePath(from, to);
      expect(path.length).toBeGreaterThanOrEqual(1);
      expect(staysOnRoads(path)).toBe(true);
      expect(path[path.length - 1]).toEqual(to);
    }
  });

  it('never takes a longer way than an L-shaped drive needs', () => {
    const from = { x: lineAt(0) + 8, z: lineAt(0) };
    const to = { x: lineAt(4), z: lineAt(5) + 8 };
    const direct = Math.abs(from.x - to.x) + Math.abs(from.z - to.z);
    expect(pathLength(routePath(from, to))).toBeCloseTo(direct, 5);
  });

  it('goes straight when both points are on the same road', () => {
    const path = routePath({ x: -30, z: lineAt(2) }, { x: 40, z: lineAt(2) });
    expect(path).toHaveLength(2);
  });

  it('walks a point along a path', () => {
    const p = pointAlong([{ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 10, z: 10 }], 14);
    expect(p).toMatchObject({ x: 10, z: 4, dx: 0, dz: 1 });
    expect(pointAlong([{ x: 0, z: 0 }, { x: 10, z: 0 }], 99)).toMatchObject({ x: 10, z: 0 });
  });
});

describe('sleep timer', () => {
  const MIN = 60_000;
  it('moves from awake to drowsy to asleep', () => {
    expect(phaseFor(0, 10, 0, 1000)).toBe('awake');
    expect(phaseFor(8.9 * MIN, 10, 0, 1000)).toBe('awake');
    expect(phaseFor(9.2 * MIN, 10, 0, 1000)).toBe('drowsy');
    expect(phaseFor(10 * MIN, 10, 0, 1000)).toBe('asleep');
  });
  it('never sleeps when the limit is off, unless a nap is already running', () => {
    expect(phaseFor(999 * MIN, 0, 0, 1000)).toBe('awake');
    expect(phaseFor(0, 0, 5000, 1000)).toBe('asleep');
    expect(phaseFor(0, 0, 5000, 6000)).toBe('awake');
  });
  it('works out when the nap ends', () => {
    expect(napEnd(1000, 30)).toBe(1000 + 30 * MIN);
    const evening = new Date(2026, 11, 9, 20, 52).getTime();
    const wake = new Date(napEnd(evening, UNTIL_MORNING));
    expect([wake.getDate(), wake.getHours()]).toEqual([10, 6]);
    const early = new Date(2026, 11, 9, 4, 0).getTime();
    expect(new Date(napEnd(early, UNTIL_MORNING)).getDate()).toBe(9);
  });
});

describe('saved settings', () => {
  it('falls back to defaults for junk', () => {
    expect(sanitize(null)).toEqual(defaults());
    expect(sanitize('nope')).toEqual(defaults());
    expect(sanitize({ settings: { playMinutes: 9999, controls: 'warp', napMinutes: 7 }, stars: -4 })).toEqual(defaults());
  });
  it('keeps good values', () => {
    const s = sanitize({ settings: { playMinutes: 20, controls: 'tap', zippy: true, kidName: ' Rosie ' }, stars: 12, usedMs: 5000 });
    expect(s.settings).toMatchObject({ playMinutes: 20, controls: 'tap', zippy: true, kidName: 'Rosie' });
    expect(s.stars).toBe(12);
    expect(s.usedMs).toBe(5000);
  });
  it('keeps sticker counts from older saves and rejects bad ones', () => {
    expect(sanitize({ stars: 3 }).stickers.kitten).toBe(0);
    const s = sanitize({ stickers: { kitten: 4, puppy: -2, teddy: 'lots', dragon: 9 } });
    expect(s.stickers).toMatchObject({ kitten: 4, puppy: 0, teddy: 0 });
    expect('dragon' in s.stickers).toBe(false);
  });
  it('keeps the battery saver choice and the last reset time', () => {
    const s = sanitize({ settings: { lowPower: true }, resetAt: 1_700_000_000_000 });
    expect(s.settings.lowPower).toBe(true);
    expect(s.resetAt).toBe(1_700_000_000_000);
    expect(sanitize({ settings: { lowPower: 'yes' }, resetAt: -1 })).toMatchObject({ settings: { lowPower: false }, resetAt: 0 });
  });
  it('strips markup from names and caps the length', () => {
    expect(cleanName('<img src=x onerror=alert(1)>')).toBe('img srcx onerror');
    expect(cleanName("Mary-Jane O'Neil The Third")).toBe("Mary-Jane O'Neil");
    expect(cleanName(42)).toBe('');
  });
  it('never leaves the garage empty', () => {
    const garage = Object.fromEntries(VEHICLE_IDS.map((id) => [id, false]));
    const s = sanitize({ settings: { garage } });
    expect(VEHICLE_IDS.some((id) => s.settings.garage[id])).toBe(true);
  });
});
