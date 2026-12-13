import * as THREE from 'three';
import { PAL } from './config';
import { at, mat, rbox } from './vehicles';

const ball = (r: number, color: number): THREE.Mesh => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat(color));
  m.castShadow = true;
  return m;
};

export function flames(): THREE.Group {
  const g = new THREE.Group();
  const cols = [PAL.tangerine, PAL.butter, PAL.red];
  for (let i = 0; i < 5; i++) {
    const c = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 1.3, 8),
      new THREE.MeshStandardMaterial({ color: cols[i % 3], emissive: cols[i % 3], emissiveIntensity: 0.9, roughness: 0.8 }),
    );
    c.position.set(Math.cos(i * 1.26) * 0.45, 0.6, Math.sin(i * 1.26) * 0.45);
    g.add(c);
  }
  return g;
}

export function flicker(g: THREE.Group, t: number): void {
  g.children.forEach((c, i) => {
    const s = 0.8 + 0.35 * Math.sin(t * 11 + i * 1.7);
    c.scale.set(1, s, 1);
    c.position.y = 0.6 * s;
  });
}

/** Grey puffs that drift up from a broken-down car. */
export function smoke(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) g.add(ball(0.3, 0xb9b3c6));
  return g;
}

export function drift(g: THREE.Group, t: number): void {
  g.children.forEach((c, i) => {
    const k = (t * 0.6 + i / 4) % 1;
    c.position.set(Math.sin(i * 2 + t) * 0.25, k * 2.2, 0);
    c.scale.setScalar(0.5 + k * 0.9);
    c.visible = g.visible;
  });
}

export function rocks(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const r = 0.55 + rng() * 0.5;
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat(i % 2 ? 0x9b95a8 : 0x7f7990));
    m.castShadow = true;
    m.position.set((rng() - 0.5) * 3, r * 0.7 + (i > 4 ? 0.7 : 0), (rng() - 0.5) * 3);
    m.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    g.add(m);
  }
  return g;
}

export function bin(color: number): THREE.Group {
  const g = new THREE.Group();
  g.add(at(rbox(0.9, 1.2, 0.9, color, 0.12), 0, 0.7, 0));
  g.add(at(rbox(1.0, 0.16, 1.0, PAL.ink, 0.06), 0, 1.38, 0));
  return g;
}

export function snowPile(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const b = ball(0.9 + rng() * 0.5, PAL.snow);
    b.scale.y = 0.45;
    b.position.set((rng() - 0.5) * 1.6, 0.25, (rng() - 0.5) * 1.6);
    g.add(b);
  }
  return g;
}

/** A four-legged friend. One builder, two animals. */
function pet(bodyColor: number, earShape: 'point' | 'flop'): THREE.Group {
  const g = new THREE.Group();
  const body = ball(0.42, bodyColor);
  body.scale.set(0.9, 0.85, 1.3);
  g.add(at(body, 0, 0.45, 0));
  g.add(at(ball(0.34, bodyColor), 0, 0.85, 0.42));
  for (const sx of [-1, 1]) {
    const ear =
      earShape === 'point'
        ? new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.26, 4), mat(bodyColor))
        : ball(0.13, PAL.trunk);
    if (earShape === 'flop') ear.scale.set(0.7, 1.4, 0.7);
    g.add(at(ear, sx * 0.2, earShape === 'point' ? 1.2 : 0.95, 0.4));
    g.add(at(ball(0.05, PAL.ink), sx * 0.13, 0.9, 0.72));
  }
  const tail = rbox(0.1, 0.5, 0.1, bodyColor, 0.04);
  tail.rotation.x = -0.6;
  g.add(at(tail, 0, 0.75, -0.55));
  return g;
}
export const kitten = (): THREE.Group => pet(PAL.tangerine, 'point');
export const puppy = (): THREE.Group => pet(PAL.cream, 'flop');

export function teddy(): THREE.Group {
  const g = new THREE.Group();
  const fur = 0xc08a5a;
  g.add(at(ball(0.5, fur), 0, 0.6, 0));
  g.add(at(ball(0.4, fur), 0, 1.3, 0));
  for (const sx of [-1, 1]) {
    g.add(at(ball(0.15, fur), sx * 0.3, 1.65, 0));
    g.add(at(ball(0.18, fur), sx * 0.5, 0.75, 0.1));
    g.add(at(ball(0.2, fur), sx * 0.28, 0.18, 0.15));
    g.add(at(ball(0.05, PAL.ink), sx * 0.14, 1.38, 0.36));
  }
  g.add(at(ball(0.14, PAL.cream), 0, 1.24, 0.34));
  g.add(at(rbox(0.5, 0.14, 0.1, PAL.cream, 0.04), 0, 0.62, 0.48)); // a little bandage
  return g;
}

export function duck(small = false): THREE.Group {
  const g = new THREE.Group();
  const s = small ? 0.6 : 1;
  const body = ball(0.34 * s, small ? PAL.butter : 0xffffff);
  body.scale.set(0.85, 0.8, 1.2);
  g.add(at(body, 0, 0.36 * s, 0));
  g.add(at(ball(0.2 * s, small ? PAL.butter : 0xffffff), 0, 0.72 * s, 0.22 * s));
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.08 * s, 0.2 * s, 6), mat(PAL.tangerine));
  beak.rotation.x = Math.PI / 2;
  g.add(at(beak, 0, 0.7 * s, 0.46 * s));
  for (const sx of [-1, 1]) g.add(at(ball(0.035 * s, PAL.ink), sx * 0.09 * s, 0.78 * s, 0.37 * s));
  return g;
}
