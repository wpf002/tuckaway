import { GRID, NODES, NODE_GAP, STEP, TILE } from './config';

export interface P2 {
  x: number;
  z: number;
}
export interface Snap extends P2 {
  /** True when the road under this point runs east-west. */
  horizontal: boolean;
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const tileCenter = (i: number): number => (i - (GRID - 1) / 2) * TILE;
/** World coordinate of the k-th road line (same for x and z). */
export const lineAt = (k: number): number => tileCenter(k * STEP);
export const ROAD_MIN = lineAt(0);
export const ROAD_MAX = lineAt(NODES - 1);
export const nodePos = (a: number, b: number): P2 => ({ x: lineAt(a), z: lineAt(b) });

const nearestLine = (v: number): number => lineAt(clamp(Math.round((v - ROAD_MIN) / NODE_GAP), 0, NODES - 1));

/** Closest point on any road centre line. */
export function snapToRoad(p: P2): Snap {
  const lx = nearestLine(p.x);
  const lz = nearestLine(p.z);
  if (Math.abs(p.z - lz) <= Math.abs(p.x - lx)) {
    return { x: clamp(p.x, ROAD_MIN, ROAD_MAX), z: lz, horizontal: true };
  }
  return { x: lx, z: clamp(p.z, ROAD_MIN, ROAD_MAX), horizontal: false };
}

/** The intersections at either end of the road segment a snapped point sits on. */
function segmentEnds(s: Snap): P2[] {
  const v = s.horizontal ? s.x : s.z;
  const f = (v - ROAD_MIN) / NODE_GAP;
  const lo = lineAt(clamp(Math.floor(f + 1e-9), 0, NODES - 1));
  const hi = lineAt(clamp(Math.ceil(f - 1e-9), 0, NODES - 1));
  const mk = (c: number): P2 => (s.horizontal ? { x: c, z: s.z } : { x: s.x, z: c });
  return lo === hi ? [mk(lo)] : [mk(lo), mk(hi)];
}

const manhattan = (a: P2, b: P2): number => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

/**
 * A drive-on-the-roads route between two points, as a polyline.
 * The lattice is complete, so the shortest route is always an L shape.
 */
export function routePath(from: P2, to: P2): P2[] {
  const S = snapToRoad(from);
  const T = snapToRoad(to);
  const pts: P2[] = [];
  const sameLine = S.horizontal === T.horizontal && (S.horizontal ? S.z === T.z : S.x === T.x);
  if (sameLine) {
    pts.push(S, T);
  } else {
    let best: [P2, P2] | null = null;
    let bestCost = Infinity;
    for (const a of segmentEnds(S)) {
      for (const c of segmentEnds(T)) {
        const cost = manhattan(S, a) + manhattan(a, c) + manhattan(c, T);
        if (cost < bestCost) {
          bestCost = cost;
          best = [a, c];
        }
      }
    }
    const [a, c] = best!;
    pts.push(S, a);
    if (a.x !== c.x && a.z !== c.z) pts.push(S.horizontal ? { x: c.x, z: a.z } : { x: a.x, z: c.z });
    pts.push(c, T);
  }
  pts.push({ x: to.x, z: to.z });
  const out: P2[] = [];
  for (const p of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 1e-6) out.push({ x: p.x, z: p.z });
  }
  return out;
}

export function pathLength(path: P2[]): number {
  let len = 0;
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.z - path[i - 1]!.z);
  return len;
}

/** Point and direction at distance d along a polyline (clamped to its ends). */
export function pointAlong(path: P2[], d: number): { x: number; z: number; dx: number; dz: number } {
  let left = Math.max(0, d);
  let dx = 0;
  let dz = 1;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const seg = Math.hypot(b.x - a.x, b.z - a.z);
    if (seg < 1e-6) continue;
    dx = (b.x - a.x) / seg;
    dz = (b.z - a.z) / seg;
    if (left <= seg) return { x: a.x + dx * left, z: a.z + dz * left, dx, dz };
    left -= seg;
  }
  const end = path[path.length - 1] ?? { x: 0, z: 0 };
  return { x: end.x, z: end.z, dx, dz };
}

/** True when a point is on tarmac (within half a road width of a road line). */
export function onRoad(p: P2, halfWidth = 3.4): boolean {
  const s = snapToRoad(p);
  return Math.hypot(p.x - s.x, p.z - s.z) <= halfWidth;
}
