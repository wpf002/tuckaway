/** A vehicle seen from above: a capsule around its centre line. Heading 0 faces +z. */
export interface Capsule {
  x: number;
  z: number;
  heading: number;
  /** Half the length of the straight middle part. Overall length is 2 * (half + radius). */
  half: number;
  radius: number;
}

export interface Contact {
  /** Unit normal pointing from b towards a. */
  nx: number;
  nz: number;
  depth: number;
}

export interface Bounce {
  /** New signed speed along the vehicle's heading. */
  speed: number;
  /** How hard the vehicle hit, in world units per second along the normal. 0 when moving apart. */
  impact: number;
}

/** Keep side-on bumps sliding, and push back a little on a head-on hit so it feels springy. */
export const RESTITUTION = 0.35;

export function capsuleFor(x: number, z: number, heading: number, length: number, width: number): Capsule {
  const radius = width / 2;
  return { x, z, heading, half: Math.max(0, length / 2 - radius), radius };
}

function ends(c: Capsule): [number, number, number, number] {
  const fx = Math.sin(c.heading) * c.half;
  const fz = Math.cos(c.heading) * c.half;
  return [c.x - fx, c.z - fz, c.x + fx, c.z + fz];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Closest points between segments p1-q1 and p2-q2 (Ericson, Real-Time Collision Detection 5.1.9). */
function closestPoints(
  [p1x, p1z, q1x, q1z]: [number, number, number, number],
  [p2x, p2z, q2x, q2z]: [number, number, number, number],
): [number, number, number, number] {
  const d1x = q1x - p1x;
  const d1z = q1z - p1z;
  const d2x = q2x - p2x;
  const d2z = q2z - p2z;
  const rx = p1x - p2x;
  const rz = p1z - p2z;
  const a = d1x * d1x + d1z * d1z;
  const e = d2x * d2x + d2z * d2z;
  const f = d2x * rx + d2z * rz;
  const tiny = 1e-9;
  let s = 0;
  let t = 0;
  if (a <= tiny && e <= tiny) return [p1x, p1z, p2x, p2z];
  if (a <= tiny) t = clamp01(f / e);
  else {
    const c = d1x * rx + d1z * rz;
    if (e <= tiny) s = clamp01(-c / a);
    else {
      const b = d1x * d2x + d1z * d2z;
      const denom = a * e - b * b;
      s = denom > tiny ? clamp01((b * f - c * e) / denom) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  return [p1x + d1x * s, p1z + d1z * s, p2x + d2x * t, p2z + d2z * t];
}

/** Overlap between two capsules, or null when they are apart. */
export function contact(a: Capsule, b: Capsule): Contact | null {
  const [ax, az, bx, bz] = closestPoints(ends(a), ends(b));
  let nx = ax - bx;
  let nz = az - bz;
  const reach = a.radius + b.radius;
  const dist = Math.hypot(nx, nz);
  if (dist >= reach) return null;
  if (dist > 1e-6) {
    nx /= dist;
    nz /= dist;
  } else {
    // Centre lines cross exactly: push a out along the line between centres, or sideways if they coincide.
    const cx = a.x - b.x;
    const cz = a.z - b.z;
    const cd = Math.hypot(cx, cz);
    nx = cd > 1e-6 ? cx / cd : Math.cos(a.heading);
    nz = cd > 1e-6 ? cz / cd : -Math.sin(a.heading);
  }
  return { nx, nz, depth: reach - dist };
}

/**
 * A vehicle that only moves along its heading hits something fixed.
 * The velocity loses the part that drives into the normal (plus a little bounce),
 * and what is left is projected back onto the heading.
 */
export function bounce(speed: number, heading: number, c: Contact): Bounce {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const vn = speed * (fx * c.nx + fz * c.nz);
  if (vn >= 0) return { speed, impact: 0 };
  const vx = speed * fx - (1 + RESTITUTION) * vn * c.nx;
  const vz = speed * fz - (1 + RESTITUTION) * vn * c.nz;
  return { speed: vx * fx + vz * fz, impact: -vn };
}

const JOLT_DECAY = 4;
const JOLT_FLOOR_RATE = 0.2;
const JOLT_WOBBLE_HZ = 20;

/** Bump wobble eases from 1 to 0 over about half a second. */
export function decayJolt(jolt: number, dt: number): number {
  return Math.max(0, jolt - jolt * JOLT_DECAY * dt - dt * JOLT_FLOOR_RATE);
}

/** A springy -1..1 shake scaled by how much jolt is left. */
export function joltWobble(jolt: number): number {
  return Math.sin(jolt * JOLT_WOBBLE_HZ) * jolt;
}
