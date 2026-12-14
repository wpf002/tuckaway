import * as THREE from 'three';
import { PAL, type VehicleId } from './config';
import type { Spray } from './fx';
import { bin, drift, duck, flames, flicker, kitten, puppy, rocks, smoke, snowPile, teddy } from './props';
import { pick } from './rng';
import type { StickerId } from './stickers';
import type { Building, RoadSpot, Town } from './town';
import { makeToyCar, type VehicleModel } from './vehicles';

export interface Spot {
  pos: THREE.Vector3;
  mesh: THREE.Object3D;
  done: boolean;
}

export interface Step {
  /** hold: get close and hold the action button. sweep: drive over every spot. */
  kind: 'hold' | 'sweep';
  pos: THREE.Vector3;
  radius: number;
  title: string;
  hint: string;
  /** Label for the action button, in Title Case. */
  action: string;
  seconds: number;
  /** Height of the bouncing marker above the ground. */
  markerHeight?: number;
  spots?: Spot[];
  onTick?(progress: number, active: boolean, dt: number, t: number): void;
  onDone?(): void;
}

export interface Job {
  steps: Step[];
  /** The sticker a kid earns for finishing this job. */
  sticker: StickerId;
  update(dt: number, t: number): void;
  dispose(): void;
}

export interface JobCtx {
  scene: THREE.Object3D;
  town: Town;
  rng: () => number;
  vehicle: VehicleId;
  player: { pos: THREE.Vector3; model: VehicleModel };
  spray: Spray;
}

const FOLLOW = 'Follow The Yellow Arrows';
const v3 = (x: number, z: number, y = 0): THREE.Vector3 => new THREE.Vector3(x, y, z);
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

export function createJob(ctx: JobCtx): Job {
  const { town, rng, player } = ctx;
  const root = new THREE.Group();
  ctx.scene.add(root);
  const updaters: ((dt: number, t: number) => void)[] = [];
  const carried: THREE.Object3D[] = [];

  /** A road spot that is a decent drive away, so every job is a little trip. */
  const farSpot = (min = 46): RoadSpot => {
    let best = town.roadSpots[0]!;
    let bestD = -1;
    for (let i = 0; i < 40; i++) {
      const s = pick(rng, town.roadSpots);
      const d = Math.hypot(s.x - player.pos.x, s.z - player.pos.z);
      if (d > min && d < 120) return s;
      if (d > bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  };
  /** A point just off the centre line, so props do not block the whole road. */
  const roadside = (s: RoadSpot, off = 2.1): THREE.Vector3 => (s.horizontal ? v3(s.x, s.z + off) : v3(s.x + off, s.z));
  const farHouse = (min = 34): Building => {
    const houses = town.buildings.filter((b) => b.kind === 'house');
    for (let i = 0; i < 40; i++) {
      const h = pick(rng, houses);
      if (Math.hypot(h.x - player.pos.x, h.z - player.pos.z) > min) return h;
    }
    return pick(rng, houses);
  };
  const doorstep = (h: Building): THREE.Vector3 => v3(h.x, h.z + h.face * (h.d / 2 + 2.3), 0.16);
  const front = (id: keyof Town['sites']): THREE.Vector3 => v3(town.sites[id].front.x, town.sites[id].front.z);

  const carry = (o: THREE.Object3D, x: number, y: number, z: number): void => {
    player.model.hitch.add(o);
    o.position.set(x, y, z);
    carried.push(o);
  };
  const setDown = (o: THREE.Object3D, p: THREE.Vector3): void => {
    root.add(o);
    o.position.copy(p);
    o.rotation.set(0, 0, 0);
    const i = carried.indexOf(o);
    if (i >= 0) carried.splice(i, 1);
  };
  const hop = (o: THREE.Object3D, baseY: number): void => {
    updaters.push((_dt, t) => {
      if (o.parent === root) o.position.y = baseY + Math.abs(Math.sin(t * 5)) * 0.35;
    });
  };

  const steps: Step[] = [];
  let sticker: StickerId;

  switch (ctx.vehicle) {
    case 'fire': {
      const p = roadside(farSpot());
      const isCar = rng() < 0.55;
      sticker = isCar ? 'car-fire' : 'bin-fire';
      const thing = isCar ? makeToyCar(PAL.lilac).group : bin(PAL.teal);
      thing.position.copy(p);
      thing.rotation.y = rng() * 6;
      const fl = flames();
      fl.position.set(p.x, isCar ? 1.5 : 1.35, p.z);
      root.add(thing, fl);
      updaters.push((_dt, t) => flicker(fl, t));
      const nozzle = new THREE.Vector3();
      steps.push({
        kind: 'hold',
        pos: p,
        radius: 9,
        title: isCar ? 'A Car Is Smoking!' : 'A Bin Is On Fire!',
        hint: FOLLOW,
        action: 'Spray',
        seconds: 2.6,
        onTick(pr, active) {
          fl.scale.setScalar(Math.max(0.001, 1 - pr));
          nozzle.copy(player.pos).setY(player.pos.y + 2.7);
          ctx.spray.set(active, nozzle, fl.position);
        },
        onDone() {
          fl.visible = false;
          ctx.spray.set(false);
        },
      });
      break;
    }
    case 'tow': {
      sticker = 'car-fixed';
      const p = roadside(farSpot());
      const car = makeToyCar(pick(rng, [PAL.butter, PAL.raspberry, PAL.lilac])).group;
      car.position.copy(p);
      const puffs = smoke();
      puffs.position.set(0, 1.4, 1.2);
      car.add(puffs);
      root.add(car);
      updaters.push((_dt, t) => drift(puffs, t));
      steps.push({
        kind: 'hold',
        pos: p,
        radius: 8,
        title: 'A Car Broke Down',
        hint: FOLLOW,
        action: 'Hook',
        seconds: 0.9,
        onDone() {
          carry(car, 0, -0.45, -1.9);
          car.rotation.set(-0.22, 0, 0);
        },
      });
      const g = front('garage');
      steps.push({
        kind: 'hold',
        pos: g,
        radius: 8,
        title: 'Tow It To Fix-It Garage',
        hint: FOLLOW,
        action: 'Unhook',
        seconds: 0.9,
        onDone() {
          setDown(car, v3(g.x - 1.6, g.z - 6.4, 0.2));
          puffs.visible = false;
        },
      });
      break;
    }
    case 'ambulance': {
      sticker = 'teddy';
      const h = farHouse();
      const p = doorstep(h);
      const ted = teddy();
      ted.position.copy(p);
      ted.rotation.y = h.face > 0 ? 0 : Math.PI;
      root.add(ted);
      steps.push({
        kind: 'hold',
        pos: p,
        radius: 9,
        title: 'Teddy Has A Tummy Ache',
        hint: FOLLOW,
        action: 'Help',
        seconds: 1,
        markerHeight: 1.5,
        onDone() {
          ted.visible = false;
        },
      });
      const c = front('clinic');
      steps.push({
        kind: 'hold',
        pos: c,
        radius: 8,
        title: 'Drive To Kind Care Clinic',
        hint: FOLLOW,
        action: 'Unload',
        seconds: 1,
        onDone() {
          ted.visible = true;
          ted.position.set(c.x + 2.6, 0.2, c.z - 5.2);
          ted.rotation.y = 0;
          hop(ted, 0.2);
        },
      });
      break;
    }
    case 'recycle': {
      sticker = 'bins';
      const first = farSpot(30);
      const rest = town.roadSpots
        .filter((s) => s !== first)
        .sort((a, b) => Math.hypot(a.x - first.x, a.z - first.z) - Math.hypot(b.x - first.x, b.z - first.z));
      const spots = [first, rest[1]!, rest[4]!];
      const cols = [PAL.periwinkle, PAL.raspberry, PAL.butter];
      spots.forEach((s, i) => {
        const p = roadside(s, 2.6);
        const b = bin(cols[i]!);
        b.position.copy(p);
        root.add(b);
        steps.push({
          kind: 'hold',
          pos: p,
          radius: 7,
          title: `Bin Day! ${i + 1} Of 3`,
          hint: FOLLOW,
          action: 'Lift',
          seconds: 0.8,
          markerHeight: 0.6,
          onTick(pr) {
            b.position.y = pr * 2.2;
            b.rotation.z = pr * 2.4;
          },
          onDone() {
            b.visible = false;
          },
        });
      });
      steps.push({ kind: 'hold', pos: front('depot'), radius: 8, title: 'Tip It Out At The Depot', hint: FOLLOW, action: 'Tip', seconds: 1.2 });
      break;
    }
    case 'digger': {
      sticker = 'rocks';
      const p = roadside(farSpot(), 1.2);
      const pile = rocks(rng);
      pile.position.copy(p);
      root.add(pile);
      const arm = player.model.arm;
      steps.push({
        kind: 'hold',
        pos: p,
        radius: 8,
        title: 'Rocks On The Road',
        hint: FOLLOW,
        action: 'Dig',
        seconds: 3.2,
        onTick(pr, active, _dt, t) {
          const n = pile.children.length;
          pile.children.forEach((c, i) => c.scale.setScalar(Math.max(0.001, Math.min(1, n * (1 - pr) - (n - 1 - i)))));
          if (arm) arm.rotation.x = active ? Math.sin(t * 9) * 0.45 : 0;
        },
        onDone() {
          pile.visible = false;
          if (arm) arm.rotation.x = 0;
        },
      });
      break;
    }
    case 'plow': {
      sticker = 'snow';
      const far = town.edges.filter((e) => Math.hypot((e.a.x + e.b.x) / 2 - player.pos.x, (e.a.z + e.b.z) / 2 - player.pos.z) > 34);
      const e = pick(rng, far.length ? far : town.edges);
      const spots: Spot[] = [];
      for (let i = 0; i < 6; i++) {
        const k = 0.22 + (i / 5) * 0.56;
        const side = (i % 2 ? 1 : -1) * 0.9;
        const pos = e.horizontal ? v3(lerp(e.a.x, e.b.x, k), e.a.z + side) : v3(e.a.x + side, lerp(e.a.z, e.b.z, k));
        const mesh = snowPile(rng);
        mesh.position.copy(pos);
        root.add(mesh);
        spots.push({ pos, mesh, done: false });
      }
      steps.push({
        kind: 'sweep',
        pos: spots[0]!.pos,
        radius: 3.6,
        title: 'Snow On The Road',
        hint: 'Drive Over Every Snow Pile',
        action: '',
        seconds: 0,
        markerHeight: 0.4,
        spots,
      });
      updaters.push((dt) => {
        for (const s of spots) if (s.done && s.mesh.visible) {
          s.mesh.scale.multiplyScalar(Math.max(0, 1 - dt * 7));
          if (s.mesh.scale.x < 0.05) s.mesh.visible = false;
        }
      });
      break;
    }
    case 'heli': {
      sticker = 'kitten';
      const h = farHouse(30);
      const roofY = h.h + h.roof * 0.55;
      const kit = kitten();
      kit.position.set(h.x, roofY, h.z);
      root.add(kit);
      steps.push({
        kind: 'hold',
        pos: v3(h.x, h.z),
        radius: 6,
        title: 'Kitten Stuck On A Roof',
        hint: 'Fly To The Yellow Marker',
        action: 'Winch',
        seconds: 2,
        markerHeight: roofY + 0.5,
        onTick(pr) {
          kit.position.set(lerp(h.x, player.pos.x, pr), lerp(roofY, player.pos.y + 0.2, pr), lerp(h.z, player.pos.z, pr));
        },
        onDone() {
          carry(kit, 0, -0.7, 0);
        },
      });
      const park = town.sites.park.center;
      const land = v3(park.x + 3.5, park.z + 2.5, 0.2);
      let lowering = false;
      steps.push({
        kind: 'hold',
        pos: land,
        radius: 7,
        title: 'Fly Kitten To The Park',
        hint: 'Fly To The Yellow Marker',
        action: 'Lower',
        seconds: 1.8,
        onTick(pr) {
          if (pr > 0 && !lowering) {
            lowering = true;
            setDown(kit, player.pos);
          }
          if (lowering) kit.position.set(lerp(player.pos.x, land.x, pr), lerp(player.pos.y, 0.2, pr), lerp(player.pos.z, land.z, pr));
        },
        onDone() {
          setDown(kit, land);
          hop(kit, 0.2);
        },
      });
      break;
    }
    case 'patrol': {
      if (rng() < 0.5) {
        sticker = 'ducks';
        const f = town.sites.park.front;
        const ducks = [duck(), duck(true), duck(true), duck(true)];
        ducks.forEach((d) => root.add(d));
        const place = (pr: number, t: number): void => {
          ducks.forEach((d, i) => {
            const k = Math.max(0, Math.min(1, pr * 1.5 - i * 0.12));
            d.position.set(f.x - 3 + i * 0.25, 0.1 + Math.abs(Math.sin(t * 9 + i)) * 0.08 * (k > 0 && k < 1 ? 1 : 0), f.z - 4.4 + k * 8.8 - i * 0.2 * (1 - k));
          });
        };
        place(0, 0);
        steps.push({
          kind: 'hold',
          pos: v3(f.x - 3, f.z),
          radius: 11,
          title: 'Ducks Want To Cross',
          hint: FOLLOW,
          action: 'Lights',
          seconds: 4,
          markerHeight: 0.4,
          onTick: (pr, _a, _dt, t) => place(pr, t),
        });
      } else {
        const p = roadside(farSpot(), 3.3);
        sticker = 'puppy';
        const pup = puppy();
        pup.position.copy(p).setY(0.12);
        root.add(pup);
        hop(pup, 0.12);
        steps.push({
          kind: 'hold',
          pos: p,
          radius: 8,
          title: 'A Puppy Is Lost',
          hint: FOLLOW,
          action: 'Pick Up',
          seconds: 0.9,
          markerHeight: 0.6,
          onDone() {
            pup.visible = false;
          },
        });
        const h = farHouse(30);
        const home = doorstep(h);
        steps.push({
          kind: 'hold',
          pos: home,
          radius: 9,
          title: 'Take Puppy Home',
          hint: FOLLOW,
          action: 'Drop Off',
          seconds: 0.9,
          markerHeight: 1.5,
          onDone() {
            pup.visible = true;
            pup.position.copy(home);
            hop(pup, 0.16);
          },
        });
      }
      break;
    }
  }

  return {
    steps,
    sticker,
    update(dt, t) {
      for (const u of updaters) u(dt, t);
    },
    dispose() {
      ctx.spray.set(false);
      for (const o of carried) o.removeFromParent();
      root.removeFromParent();
      if (player.model.arm) player.model.arm.rotation.x = 0;
    },
  };
}
