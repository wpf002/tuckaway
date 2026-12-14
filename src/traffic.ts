import * as THREE from 'three';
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
}

const COLORS = [PAL.lilac, PAL.butter, PAL.raspberry, PAL.teal, PAL.tangerine, PAL.periwinkle];
const LANE = 1.55;
const MIN_SPEED = 5;
const SPEED_SPREAD = 2.5;
/** A car stuck this long behind something turns back, so it can't box the player in for good. */
export const TURN_AROUND_SECONDS = 2.5;

/** A few toy cars that potter around the road grid and wait politely behind obstacles. */
export class Traffic {
  readonly cars: Car[] = [];
  asleep = false;
  private shut = 0;

  constructor(parent: THREE.Object3D, private readonly rng: () => number, count = 6) {
    for (let i = 0; i < count; i++) {
      const a: [number, number] = [Math.floor(rng() * NODES), Math.floor(rng() * NODES)];
      const car: Car = { model: makeToyCar(COLORS[i % COLORS.length]!), a, b: a, t: 1, heading: 0, pos: new THREE.Vector3(), speed: MIN_SPEED + rng() * SPEED_SPREAD, waited: 0 };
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
    car.model.group.position.copy(car.pos);
    car.model.group.rotation.y = car.heading;
  }

  update(dt: number, obstacles: THREE.Vector3[]): void {
    this.shut += ((this.asleep ? 1 : 0) - this.shut) * Math.min(1, dt * 1.5);
    for (const car of this.cars) {
      setEyes(car.model.eyes, this.shut);
      if (this.asleep) continue;
      const fx = Math.sin(car.heading);
      const fz = Math.cos(car.heading);
      let blocked = false;
      for (const o of obstacles) {
        const ox = o.x - car.pos.x;
        const oz = o.z - car.pos.z;
        const dist = Math.hypot(ox, oz);
        if (dist < 8.5 && dist > 0.01 && (ox * fx + oz * fz) / dist > 0.55) blocked = true;
      }
      for (const other of this.cars) {
        if (other === car) continue;
        const ox = other.pos.x - car.pos.x;
        const oz = other.pos.z - car.pos.z;
        const dist = Math.hypot(ox, oz);
        if (dist < 5.5 && dist > 0.01 && (ox * fx + oz * fz) / dist > 0.75) blocked = true;
      }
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
    }
  }
}
