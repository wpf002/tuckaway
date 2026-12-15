import * as THREE from 'three';
import { bounce, capsuleFor, contact, decayJolt, joltWobble, type Capsule } from './collide';
import { NODES, PAL } from './config';
import { lineAt } from './grid';
import { makeToyCar, setEyes, type ToyCar } from './vehicles';

interface Car {
  model: ToyCar;
  a: [number, number];
  b: [number, number];
  t: number;
  heading: number;
  pos: THREE.Vector3;
  speed: number;
  waited: number;
  /** Wobble left over from a bump, 1 right after the hit, easing to 0. */
  jolt: number;
  joltX: number;
  joltZ: number;
}

const COLORS = [PAL.lilac, PAL.butter, PAL.raspberry, PAL.teal, PAL.tangerine, PAL.periwinkle];
const LANE = 1.55;
const MIN_SPEED = 5;
const SPEED_SPREAD = 2.5;
/** A car stuck this long behind something turns back, so it can't box the player in for good. */
export const TURN_AROUND_SECONDS = 2.5;
export const TOY_CAR_LENGTH = 3.6;
export const TOY_CAR_WIDTH = 1.9;
/** How far ahead of its bumper a car keeps clear of other cars. */
const LOOK_AHEAD = 2.4;
const JOLT_SQUASH = 0.14;
const JOLT_HOP = 0.35;
const JOLT_SHOVE = 0.45;
/** Slower touches just slide; anything above this is a bump with a sound and a wobble. */
const BUMP_MIN_IMPACT = 1.5;
const BUMP_FULL_IMPACT = 10;
const BUMP_COOLDOWN = 0.3;

/** Anything driven by the player: it only moves along its heading. */
export interface Driver {
  pos: THREE.Vector3;
  heading: number;
  speed: number;
}

/** A few toy cars that potter around the road grid and wait politely behind obstacles. */
export class Traffic {
  readonly cars: Car[] = [];
  asleep = false;
  private shut = 0;
  private bumpCooldown = 0;

  constructor(parent: THREE.Object3D, private readonly rng: () => number, count = 6) {
    for (let i = 0; i < count; i++) {
      const a: [number, number] = [Math.floor(rng() * NODES), Math.floor(rng() * NODES)];
      const car: Car = { model: makeToyCar(COLORS[i % COLORS.length]!), a, b: a, t: 1, heading: 0, pos: new THREE.Vector3(), speed: MIN_SPEED + rng() * SPEED_SPREAD, waited: 0, jolt: 0, joltX: 0, joltZ: 0 };
      car.b = this.next(a, a);
      car.t = rng();
      this.place(car, true);
      parent.add(car.model.group);
      this.cars.push(car);
    }
  }

  private next(from: [number, number], cameFrom: [number, number]): [number, number] {
    const opts: [number, number][] = [];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n: [number, number] = [from[0] + dx, from[1] + dz];
      if (n[0] < 0 || n[1] < 0 || n[0] >= NODES || n[1] >= NODES) continue;
      if (n[0] === cameFrom[0] && n[1] === cameFrom[1]) continue;
      opts.push(n);
    }
    return opts[Math.floor(this.rng() * opts.length)] ?? cameFrom;
  }

  private target(car: Car): { x: number; z: number; heading: number } {
    const ax = lineAt(car.a[0]);
    const az = lineAt(car.a[1]);
    const dx = Math.sign(car.b[0] - car.a[0]);
    const dz = Math.sign(car.b[1] - car.a[1]);
    const len = Math.hypot(lineAt(car.b[0]) - ax, lineAt(car.b[1]) - az);
    // Keep to the right-hand lane of the direction of travel.
    return { x: ax + dx * len * car.t - dz * LANE, z: az + dz * len * car.t + dx * LANE, heading: Math.atan2(dx, dz) };
  }

  capsule(car: Car, ahead = 0): Capsule {
    const x = car.pos.x + Math.sin(car.heading) * ahead / 2;
    const z = car.pos.z + Math.cos(car.heading) * ahead / 2;
    return capsuleFor(x, z, car.heading, TOY_CAR_LENGTH + ahead, TOY_CAR_WIDTH);
  }

  /**
   * Pushes the driver out of any car it overlaps and takes away the speed that drove into it.
   * Cars run on rails, so the driver gives way. Returns the strength of a new bump, 0..1, or 0.
   */
  collide(d: Driver, length: number, width: number, dt: number): number {
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    let strongest = 0;
    for (const car of this.cars) {
      const c = contact(capsuleFor(d.pos.x, d.pos.z, d.heading, length, width), this.capsule(car));
      if (!c) continue;
      d.pos.x += c.nx * c.depth;
      d.pos.z += c.nz * c.depth;
      const hit = bounce(d.speed, d.heading, c);
      d.speed = hit.speed;
      if (hit.impact < BUMP_MIN_IMPACT || this.bumpCooldown > 0) continue;
      const strength = Math.min(1, hit.impact / BUMP_FULL_IMPACT);
      car.jolt = Math.max(car.jolt, strength);
      car.joltX = -c.nx;
      car.joltZ = -c.nz;
      strongest = Math.max(strongest, strength);
    }
    if (strongest > 0) this.bumpCooldown = BUMP_COOLDOWN;
    return strongest;
  }

  /** Two cars whose look-ahead zones touch would both wait; the lower index goes first. */
  private yieldsTo(car: Car, index: number, other: Car, otherIndex: number): boolean {
    const mine = this.capsule(car, LOOK_AHEAD);
    if (!contact(mine, this.capsule(other))) return false;
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const inFront = (other.pos.x - car.pos.x) * fx + (other.pos.z - car.pos.z) * fz > 0;
    if (!inFront) return false;
    const theirs = this.capsule(other, LOOK_AHEAD);
    const mutual = contact(theirs, this.capsule(car)) !== null;
    return !mutual || index > otherIndex;
  }

  private place(car: Car, snap: boolean, dt = 0): void {
    const tg = this.target(car);
    if (snap) {
      car.pos.set(tg.x, 0, tg.z);
      car.heading = tg.heading;
    } else {
      const k = 1 - Math.exp(-6 * dt);
      car.pos.x += (tg.x - car.pos.x) * k;
      car.pos.z += (tg.z - car.pos.z) * k;
      let d = tg.heading - car.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      car.heading += d * k;
    }
    car.jolt = decayJolt(car.jolt, dt);
    const wobble = joltWobble(car.jolt);
    const g = car.model.group;
    g.position.set(car.pos.x + car.joltX * car.jolt * JOLT_SHOVE, Math.abs(wobble) * JOLT_HOP, car.pos.z + car.joltZ * car.jolt * JOLT_SHOVE);
    g.rotation.set(0, car.heading, wobble * JOLT_SQUASH);
    g.scale.set(1 + car.jolt * JOLT_SQUASH, 1 - car.jolt * JOLT_SQUASH, 1);
  }

  update(dt: number, obstacles: THREE.Vector3[]): void {
    this.shut += ((this.asleep ? 1 : 0) - this.shut) * Math.min(1, dt * 1.5);
    this.cars.forEach((car, index) => {
      setEyes(car.model.eyes, this.shut);
      if (this.asleep) return;
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      let blocked = false;
      for (const o of obstacles) {
        const ox = o.x - car.pos.x;
        const oz = o.z - car.pos.z;
        const dist = Math.hypot(ox, oz);
        if (dist < 8.5 && dist > 0.01 && (ox * fx + oz * fz) / dist > 0.55) blocked = true;
      }
      this.cars.forEach((other, otherIndex) => {
        if (other !== car && this.yieldsTo(car, index, other, otherIndex)) blocked = true;
      });
      car.waited = blocked ? car.waited + dt : 0;
      if (car.waited > TURN_AROUND_SECONDS) {
        [car.a, car.b] = [car.b, car.a];
        car.t = 1 - car.t;
        car.waited = 0;
      } else if (!blocked) {
        car.t += (car.speed * dt) / 24;
        for (const w of car.model.wheels) w.rotation.x += car.speed * dt * 2;
        if (car.t >= 1) {
          const from = car.a;
          car.a = car.b;
          car.b = this.next(car.a, from);
          car.t = 0;
        }
      }
      this.place(car, false, dt);
    });
  }
}
