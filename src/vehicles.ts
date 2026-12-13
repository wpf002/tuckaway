import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PAL, type VehicleId } from './config';

export interface VehicleModel {
  /** Root. The vehicle faces +z. */
  group: THREE.Group;
  /** Everything that bobs on the suspension. */
  body: THREE.Group;
  wheels: THREE.Object3D[];
  eyes: THREE.Object3D[];
  /** Tow point at the back. */
  hitch: THREE.Object3D;
  beacon?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  rotor?: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  arm?: THREE.Object3D;
  length: number;
}

const mats = new Map<number, THREE.MeshStandardMaterial>();
export function mat(color: number): THREE.MeshStandardMaterial {
  let m = mats.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.02 });
    mats.set(color, m);
  }
  return m;
}

export function rbox(w: number, h: number, d: number, color: number, r = 0.18): THREE.Mesh {
  const radius = Math.max(0.01, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01));
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), mat(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number): T {
  o.position.set(x, y, z);
  return o;
}

function wheel(r: number): THREE.Group {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.46, 18), mat(PAL.tire));
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.5, 12), mat(PAL.cream));
  hub.rotation.z = Math.PI / 2;
  g.add(tire, hub);
  return g;
}

/** Headlight eyes and a smile. Every vehicle in town has a face. */
function face(parent: THREE.Object3D, eyes: THREE.Object3D[], y: number, z: number, spread = 0.58, size = 1): void {
  for (const sx of [-1, 1]) {
    const eye = new THREE.Group();
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.3 * size, 16, 12), mat(0xffffff));
    white.scale.z = 0.45;
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.13 * size, 12, 10), mat(PAL.ink));
    pupil.position.set(0, 0, 0.13 * size);
    pupil.scale.z = 0.5;
    eye.add(white, pupil);
    eye.position.set(sx * spread, y, z);
    parent.add(eye);
    eyes.push(eye);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.3 * size, 0.05 * size, 6, 14, Math.PI), mat(PAL.ink));
  smile.rotation.z = Math.PI;
  smile.position.set(0, y - 0.32 * size, z + 0.02);
  parent.add(smile);
}

function beaconLight(color: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.24, 0.3, 12),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.4, roughness: 0.3 }),
  );
  return m;
}

export function makeVehicle(id: VehicleId): VehicleModel {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const m: VehicleModel = { group, body, wheels: [], eyes: [], hitch: new THREE.Object3D(), length: 5 };

  const addWheels = (len: number, r = 0.56, half = 1.02): void => {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const w = wheel(r);
        w.position.set(sx * half, r, sz * len * 0.31);
        group.add(w);
        m.wheels.push(w);
      }
    }
  };

  /** Shared truck base: chassis, cab with windscreen, bumper, face, four wheels. */
  const truck = (color: number, len: number, eyeY = 1.36): void => {
    m.length = len;
    body.add(at(rbox(2.2, 0.45, len, PAL.ink, 0.15), 0, 0.82, 0));
    body.add(at(rbox(2.14, 1.55, 1.75, color, 0.32), 0, 1.78, len / 2 - 0.95));
    body.add(at(rbox(1.72, 0.62, 0.14, PAL.glass, 0.06), 0, 2.12, len / 2 - 0.08));
    for (const sx of [-1, 1]) body.add(at(rbox(0.1, 0.55, 0.9, PAL.glass, 0.04), sx * 1.04, 2.12, len / 2 - 0.95));
    body.add(at(rbox(2.26, 0.42, 0.34, PAL.cream, 0.12), 0, 0.92, len / 2 + 0.02));
    face(body, m.eyes, eyeY, len / 2 - 0.02);
    addWheels(len);
    m.hitch.position.set(0, 0.9, -len / 2 - 0.2);
    body.add(m.hitch);
  };

  const addBeacon = (color: number, y: number, z: number): void => {
    m.beacon = at(beaconLight(color), 0, y, z);
    body.add(m.beacon);
  };

  switch (id) {
    case 'fire': {
      truck(PAL.red, 5.2);
      body.add(at(rbox(2.14, 1.45, 3.1, PAL.red, 0.25), 0, 1.72, -0.95));
      body.add(at(rbox(2.2, 0.22, 3.0, PAL.cream, 0.08), 0, 1.5, -0.95));
      const ladder = new THREE.Group();
      for (const sx of [-1, 1]) ladder.add(at(rbox(0.12, 0.12, 3.6, PAL.cream, 0.05), sx * 0.42, 0, 0));
      for (let i = 0; i < 7; i++) ladder.add(at(rbox(0.84, 0.08, 0.1, PAL.cream, 0.03), 0, 0, -1.5 + i * 0.5));
      ladder.position.set(0, 2.62, -0.7);
      ladder.rotation.x = -0.07;
      body.add(ladder);
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16), mat(PAL.butter));
      reel.rotation.z = Math.PI / 2;
      body.add(at(reel, 1.1, 1.75, -1.6));
      addBeacon(PAL.periwinkle, 2.72, 5.2 / 2 - 0.95);
      break;
    }
    case 'tow': {
      truck(PAL.tangerine, 5.0);
      body.add(at(rbox(2.14, 0.4, 2.8, PAL.navy, 0.12), 0, 1.22, -1.0));
      const boom = rbox(0.3, 0.3, 2.7, PAL.butter, 0.08);
      boom.rotation.x = 0.55;
      body.add(at(boom, 0, 2.1, -1.35));
      body.add(at(rbox(0.5, 1.1, 0.5, PAL.butter, 0.1), 0, 1.9, -0.35));
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 6, 12, Math.PI * 1.5), mat(PAL.ink));
      body.add(at(hook, 0, 1.15, -2.62));
      body.add(at(rbox(0.06, 0.5, 0.06, PAL.ink, 0.02), 0, 1.52, -2.55));
      addBeacon(PAL.butter, 2.72, 5.0 / 2 - 0.95);
      break;
    }
    case 'ambulance': {
      truck(PAL.cream, 5.0);
      body.add(at(rbox(2.14, 1.8, 3.0, PAL.cream, 0.28), 0, 1.92, -0.9));
      body.add(at(rbox(2.2, 0.3, 3.0, PAL.tangerine, 0.08), 0, 1.35, -0.9));
      for (const sx of [-1, 1]) {
        body.add(at(rbox(0.08, 0.9, 0.28, PAL.teal, 0.03), sx * 1.08, 2.15, -0.9));
        body.add(at(rbox(0.08, 0.28, 0.9, PAL.teal, 0.03), sx * 1.08, 2.15, -0.9));
      }
      addBeacon(PAL.periwinkle, 2.72, 5.0 / 2 - 0.95);
      break;
    }
    case 'recycle': {
      truck(PAL.green, 5.4);
      body.add(at(rbox(2.14, 2.0, 3.2, 0x7fcf8a, 0.3), 0, 2.02, -1.0));
      body.add(at(rbox(2.2, 0.25, 3.2, PAL.cream, 0.08), 0, 1.55, -1.0));
      body.add(at(rbox(2.0, 1.3, 0.5, PAL.green, 0.15), 0, 1.6, -2.75));
      addBeacon(PAL.butter, 2.72, 5.4 / 2 - 0.95);
      break;
    }
    case 'plow': {
      truck(PAL.periwinkle, 5.0, 1.42);
      body.add(at(rbox(2.14, 1.1, 2.9, PAL.navy, 0.2), 0, 1.6, -0.95));
      body.add(at(rbox(1.9, 0.35, 2.6, PAL.snow, 0.15), 0, 2.2, -0.95));
      const blade = rbox(3.3, 0.95, 0.24, PAL.tangerine, 0.1);
      blade.rotation.set(-0.18, 0.3, 0);
      body.add(at(blade, 0, 0.62, 5.0 / 2 + 0.72));
      body.add(at(rbox(0.2, 0.2, 0.8, PAL.ink, 0.05), 0, 0.75, 5.0 / 2 + 0.3));
      addBeacon(PAL.butter, 2.72, 5.0 / 2 - 0.95);
      break;
    }
    case 'patrol': {
      const len = 4.4;
      m.length = len;
      body.add(at(rbox(2.14, 0.85, len, PAL.navy, 0.3), 0, 0.98, 0));
      body.add(at(rbox(2.18, 0.5, 1.5, PAL.cream, 0.1), 0, 1.0, -0.1));
      body.add(at(rbox(1.86, 0.8, 2.1, PAL.cream, 0.3), 0, 1.72, -0.25));
      body.add(at(rbox(1.6, 0.5, 0.12, PAL.glass, 0.05), 0, 1.78, 0.8));
      for (const sx of [-1, 1]) body.add(at(rbox(0.1, 0.45, 1.4, PAL.glass, 0.04), sx * 0.92, 1.78, -0.25));
      face(body, m.eyes, 1.05, len / 2 + 0.02);
      addWheels(len, 0.5);
      body.add(at(rbox(1.2, 0.14, 0.4, PAL.ink, 0.05), 0, 2.18, -0.25));
      addBeacon(PAL.periwinkle, 2.36, -0.25);
      m.beacon!.position.x = -0.35;
      const amber = at(beaconLight(PAL.tangerine), 0.35, 2.36, -0.25);
      body.add(amber);
      m.hitch.position.set(0, 0.9, -len / 2 - 0.2);
      body.add(m.hitch);
      break;
    }
    case 'digger': {
      const len = 4.0;
      m.length = len;
      for (const sx of [-1, 1]) {
        body.add(at(rbox(0.7, 0.8, len, PAL.tire, 0.35), sx * 0.95, 0.42, 0));
        body.add(at(rbox(0.74, 0.3, len - 0.9, PAL.ink, 0.1), sx * 0.95, 0.42, 0));
      }
      body.add(at(rbox(2.0, 0.5, 3.0, PAL.butter, 0.18), 0, 1.05, 0));
      body.add(at(rbox(1.5, 1.5, 1.6, PAL.butter, 0.3), -0.2, 2.0, -0.5));
      body.add(at(rbox(1.2, 0.7, 0.12, PAL.glass, 0.05), -0.2, 2.2, 0.32));
      body.add(at(rbox(1.4, 0.9, 1.0, PAL.tangerine, 0.2), 0.1, 1.6, -1.4));
      face(body, m.eyes, 1.55, 0.34, 0.42, 0.85);
      m.eyes.forEach((e) => (e.position.x -= 0.2));
      const arm = new THREE.Group();
      arm.position.set(0.55, 1.5, 0.9);
      const boom = at(rbox(0.36, 0.36, 2.3, PAL.butter, 0.1), 0, 0.75, 0.8);
      boom.rotation.x = -0.75;
      const stick = at(rbox(0.3, 0.3, 1.7, PAL.butter, 0.1), 0, 1.0, 2.1);
      stick.rotation.x = 0.85;
      const bucket = at(rbox(0.9, 0.7, 0.75, PAL.ink, 0.15), 0, 0.3, 2.75);
      arm.add(boom, stick, bucket);
      body.add(arm);
      m.arm = arm;
      addBeacon(PAL.butter, 2.9, -0.5);
      m.beacon!.position.x = -0.2;
      m.hitch.position.set(0, 0.9, -len / 2 - 0.2);
      body.add(m.hitch);
      break;
    }
    case 'heli': {
      m.length = 4.6;
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), mat(PAL.teal));
      hull.scale.set(1.25, 1.15, 1.9);
      hull.castShadow = true;
      body.add(at(hull, 0, 1.75, 0.2));
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), mat(PAL.glass));
      glass.rotation.x = Math.PI / 2.6;
      glass.scale.set(1.1, 1.0, 1.0);
      body.add(at(glass, 0, 2.05, 0.95));
      body.add(at(rbox(0.34, 0.34, 2.7, PAL.teal, 0.12), 0, 2.0, -2.6));
      body.add(at(rbox(0.14, 1.0, 0.7, PAL.tangerine, 0.06), 0, 2.45, -3.75));
      body.add(at(rbox(1.5, 0.5, 0.1, PAL.cream, 0.05), 0, 1.15, 1.7));
      for (const sx of [-1, 1]) {
        body.add(at(rbox(0.14, 0.14, 3.0, PAL.ink, 0.05), sx * 0.95, 0.3, 0.2));
        for (const sz of [-0.7, 1.0]) body.add(at(rbox(0.1, 0.6, 0.1, PAL.ink, 0.03), sx * 0.9, 0.6, sz));
      }
      face(body, m.eyes, 1.5, 1.98, 0.5);
      const rotor = new THREE.Group();
      rotor.add(rbox(6.4, 0.06, 0.4, PAL.ink, 0.02));
      const b2 = rbox(6.4, 0.06, 0.4, PAL.ink, 0.02);
      b2.rotation.y = Math.PI / 2;
      rotor.add(b2);
      rotor.add(at(rbox(0.3, 0.4, 0.3, PAL.cream, 0.08), 0, -0.15, 0));
      body.add(at(rotor, 0, 3.15, 0.2));
      m.rotor = rotor;
      const tail = new THREE.Group();
      tail.add(rbox(0.06, 1.3, 0.2, PAL.ink, 0.02));
      body.add(at(tail, 0.2, 2.45, -3.75));
      m.tailRotor = tail;
      addBeacon(PAL.tangerine, 1.02, -0.6);
      m.hitch.position.set(0, 0.6, 0.2);
      body.add(m.hitch);
      break;
    }
  }
  return m;
}

export interface ToyCar {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  eyes: THREE.Object3D[];
}

/** The small cars that drive around town and wait to be rescued. */
export function makeToyCar(color: number): ToyCar {
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const eyes: THREE.Object3D[] = [];
  group.add(at(rbox(1.9, 0.75, 3.6, color, 0.3), 0, 0.85, 0));
  group.add(at(rbox(1.6, 0.7, 1.8, PAL.cream, 0.28), 0, 1.5, -0.2));
  group.add(at(rbox(1.36, 0.42, 0.1, PAL.glass, 0.04), 0, 1.55, 0.7));
  face(group, eyes, 0.95, 1.82, 0.5, 0.85);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const w = wheel(0.42);
      w.position.set(sx * 0.9, 0.42, sz * 1.1);
      group.add(w);
      wheels.push(w);
    }
  }
  return { group, wheels, eyes };
}

/** 0 = wide awake, 1 = eyes shut. */
export function setEyes(eyes: THREE.Object3D[], shut: number): void {
  for (const e of eyes) e.scale.y = Math.max(0.1, 1 - shut * 0.9);
}
