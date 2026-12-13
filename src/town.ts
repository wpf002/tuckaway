import * as THREE from 'three';
import { BLOCKS, NODES, NODE_GAP, PAL, type SiteId } from './config';
import { lineAt, ROAD_MAX, ROAD_MIN, type P2 } from './grid';
import { mulberry32, pick } from './rng';
import { at, mat, rbox } from './vehicles';

export interface Box2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
export interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  /** Height of the walls. */
  h: number;
  /** Height of the roof above the walls. */
  roof: number;
  /** +1 when the front door faces south (+z), -1 when it faces north. */
  face: number;
  kind: 'house' | 'tower' | 'site';
}
export interface Site {
  center: P2;
  /** Point on the road outside the front door. */
  front: P2;
}
export interface RoadSpot extends P2 {
  horizontal: boolean;
}
export interface Town {
  group: THREE.Group;
  boxes: Box2[];
  circles: { x: number; z: number; r: number }[];
  buildings: Building[];
  sites: Record<SiteId, Site>;
  roadSpots: RoadSpot[];
  edges: { a: P2; b: P2; horizontal: boolean }[];
  setNight(n: number): void;
}

/** One draw call for many copies of the same shape. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly d = new THREE.Object3D();
  private readonly c = new THREE.Color();
  constructor(geo: THREE.BufferGeometry, material: THREE.Material, private readonly max: number, parent: THREE.Object3D, shadow = false) {
    this.mesh = new THREE.InstancedMesh(geo, material, max);
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    parent.add(this.mesh);
  }
  add(x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, ry = 0, color?: number): void {
    if (this.n >= this.max) return;
    this.d.position.set(x, y, z);
    this.d.rotation.set(0, ry, 0);
    this.d.scale.set(sx, sy, sz);
    this.d.updateMatrix();
    this.mesh.setMatrixAt(this.n, this.d.matrix);
    if (color !== undefined) this.mesh.setColorAt(this.n, this.c.set(color));
    this.n++;
  }
  done(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** A flat slab with rounded corners when seen from above. */
function plate(w: number, d: number, r: number, h: number, color: number): THREE.Mesh {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -d / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + d - r);
  s.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  s.lineTo(x + r, y + d);
  s.quadraticCurveTo(x, y + d, x, y + d - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 });
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, mat(color));
  m.receiveShadow = true;
  return m;
}

function sign(text: string, bg: string, fg: string, width = 5.4): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(4, 4, 632, 120, 36);
  g.fill();
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = 76;
  do {
    g.font = `700 ${size}px "Baloo 2", "Nunito", system-ui, sans-serif`;
    size -= 4;
  } while (g.measureText(text).width > 580 && size > 24);
  g.fillText(text, 320, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, (width * 128) / 640),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.9 }),
  );
  return m;
}

const LAYOUT = ['hhhhhh', 'hFhPGh', 'hhttSh', 'hhKthh', 'hDhhCh', 'Hhhhhh'];
const SITE_KEYS: Record<string, SiteId> = { F: 'fire', P: 'patrol', G: 'garage', S: 'school', K: 'park', D: 'depot', C: 'clinic', H: 'helipad' };
const LOT = 0.16; // height of a block's lawn above the road
const INK = new THREE.Color(PAL.ink);
/** A darker tone of a colour, for roofs. */
const shade = (color: number, k: number): number => new THREE.Color(color).lerp(INK, k).getHex();

export function buildTown(): Town {
  const rng = mulberry32(20261209);
  const group = new THREE.Group();
  const boxes: Box2[] = [];
  const circles: Town['circles'] = [];
  const buildings: Building[] = [];
  const sites = {} as Record<SiteId, Site>;

  const windowMat = new THREE.MeshStandardMaterial({ color: 0xe6f5ff, emissive: 0xffd98a, emissiveIntensity: 0.1, roughness: 0.2 });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe08a, emissiveIntensity: 0 });
  const tint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });

  const dashes = new Batch(new THREE.BoxGeometry(0.3, 0.04, 1.6), mat(PAL.dash), 600, group);
  const zebra = new Batch(new THREE.BoxGeometry(0.55, 0.04, 1.7), mat(PAL.zebra), 1200, group);
  const windows = new Batch(new THREE.BoxGeometry(1, 1, 0.12), windowMat, 5000, group);
  const trunks = new Batch(new THREE.CylinderGeometry(0.22, 0.32, 1.5, 7), mat(PAL.trunk), 700, group, true);
  const crowns = new Batch(new THREE.IcosahedronGeometry(1.3, 1), tint, 1100, group, true);
  const pines = new Batch(new THREE.ConeGeometry(1.25, 3.2, 7), tint, 500, group, true);
  const poles = new Batch(new THREE.CylinderGeometry(0.08, 0.11, 3.6, 6), mat(PAL.ink), 100, group, true);
  const bulbs = new Batch(new THREE.SphereGeometry(0.3, 10, 8), lampMat, 100, group);

  // ---- ground, tarmac, hills --------------------------------------------
  const ground = new THREE.Mesh(new THREE.CircleGeometry(420, 48), mat(PAL.grass));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  group.add(ground);
  const span = ROAD_MAX - ROAD_MIN + 6.4;
  const tarmac = at(plate(span, span, 3, 0.04, PAL.road), 0, 0, 0);
  group.add(tarmac);
  const kerb = at(plate(span + 2.4, span + 2.4, 4, 0.03, PAL.walk), 0, -0.02, 0);
  group.add(kerb);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + rng() * 0.3;
    const dist = 150 + rng() * 60;
    const r = 26 + rng() * 26;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mat(i % 3 ? PAL.hill : 0xa6cf8f));
    hill.scale.y = 0.32 + rng() * 0.2;
    hill.position.set(Math.cos(a) * dist, -2, Math.sin(a) * dist);
    group.add(hill);
  }

  // ---- road paint --------------------------------------------------------
  const edges: Town['edges'] = [];
  const roadSpots: RoadSpot[] = [];
  for (let a = 0; a < NODES; a++) {
    for (let b = 0; b < NODES; b++) {
      const x = lineAt(a);
      const z = lineAt(b);
      if (a < NODES - 1) {
        edges.push({ a: { x, z }, b: { x: x + NODE_GAP, z }, horizontal: true });
        for (let s = 5.6; s < NODE_GAP - 5; s += 3.2) dashes.add(x + s, 0.06, z, 1, 1, 1, Math.PI / 2);
        for (const t of [1 / 3, 2 / 3]) roadSpots.push({ x: x + NODE_GAP * t, z, horizontal: true });
      }
      if (b < NODES - 1) {
        edges.push({ a: { x, z }, b: { x, z: z + NODE_GAP }, horizontal: false });
        for (let s = 5.6; s < NODE_GAP - 5; s += 3.2) dashes.add(x, 0.06, z + s);
        for (const t of [1 / 3, 2 / 3]) roadSpots.push({ x, z: z + NODE_GAP * t, horizontal: false });
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const na = a + dx;
        const nb = b + dz;
        if (na < 0 || nb < 0 || na >= NODES || nb >= NODES) continue;
        for (let k = -2; k <= 2; k++) {
          if (dx !== 0) zebra.add(x + dx * 4.4, 0.06, z + k * 1.15, 1, 1, 1, Math.PI / 2);
          else zebra.add(x + k * 1.15, 0.06, z + dz * 4.4);
        }
      }
    }
  }

  // ---- shared builders ---------------------------------------------------
  const tree = (x: number, z: number, scale = 1, collide = true): void => {
    const s = scale * (0.85 + rng() * 0.4);
    if (rng() < 0.3) {
      trunks.add(x, LOT + 0.4 * s, z, s, 0.6 * s, s);
      pines.add(x, LOT + 0.7 * s + 1.6 * s, z, s, s, s, rng() * 3, PAL.pine);
      pines.add(x, LOT + 0.7 * s + 2.9 * s, z, s * 0.72, s * 0.75, s * 0.72, rng() * 3, 0x4c9f70);
    } else {
      trunks.add(x, LOT + 0.75 * s, z, s, s, s);
      crowns.add(x, LOT + 2.3 * s, z, s, s * 0.95, s, rng() * 3, pick(rng, PAL.leaf));
      crowns.add(x + 0.5 * s, LOT + 3.0 * s, z + 0.2 * s, s * 0.6, s * 0.6, s * 0.6, rng() * 3, pick(rng, PAL.leaf));
    }
    if (collide) circles.push({ x, z, r: 0.7 * s });
  };
  const bush = (x: number, z: number, color: number = pick(rng, PAL.leaf), s = 0.42): void => {
    crowns.add(x, LOT + 0.4, z, s, s * 0.8, s, rng() * 3, color);
  };
  const win = (x: number, y: number, z: number, w: number, h: number, sideways = false): void => {
    windows.add(x, y, z, w, h, 1, sideways ? Math.PI / 2 : 0);
  };
  const lamp = (x: number, z: number): void => {
    poles.add(x, 1.9, z);
    bulbs.add(x, 3.8, z);
    circles.push({ x, z, r: 0.25 });
  };

  const house = (x: number, z: number, face: number): void => {
    const w = 5 + rng() * 1.1;
    const d = 4.6 + rng() * 0.9;
    const h = 2.7 + rng() * 0.7;
    const rh = 1.7 + rng() * 0.8;
    const roofColor = pick(rng, PAL.roof);
    group.add(at(rbox(w, h, d, pick(rng, PAL.house), 0.14), x, LOT + h / 2, z));
    const geo = new THREE.ConeGeometry(1, 1, 4, 1);
    geo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(geo, mat(roofColor));
    roof.scale.set(w * 0.8, rh, d * 0.8);
    roof.castShadow = true;
    group.add(at(roof, x, LOT + h + rh / 2 - 0.02, z));
    group.add(at(rbox(0.55, 1.3, 0.55, PAL.cream, 0.08), x + w * 0.24, LOT + h + rh * 0.5, z - face * d * 0.1));
    const fz = z + face * (d / 2 + 0.03);
    group.add(at(rbox(0.95, 1.6, 0.14, roofColor, 0.08), x, LOT + 0.8, fz));
    group.add(at(rbox(1.6, 0.16, 0.7, PAL.cream, 0.06), x, LOT + 0.08, fz + face * 0.3));
    win(x - w * 0.31, LOT + h * 0.58, fz, 0.95, 0.95);
    win(x + w * 0.31, LOT + h * 0.58, fz, 0.95, 0.95);
    win(x, LOT + h * 0.58, z - face * (d / 2 + 0.03), 1.1, 0.95);
    for (const sx of [-1, 1]) win(x + sx * (w / 2 + 0.03), LOT + h * 0.58, z, 0.95, 0.95, true);
    bush(x - w * 0.36, fz + face * 0.5);
    bush(x + w * 0.36, fz + face * 0.5, pick(rng, [PAL.raspberry, PAL.butter, PAL.lilac, PAL.tangerine]), 0.3);
    boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    buildings.push({ x, z, w, d, h: LOT + h, roof: rh, face, kind: 'house' });
  };

  const tower = (x: number, z: number, face: number): void => {
    const w = 5.8 + rng() * 0.9;
    const d = 5.8 + rng() * 0.9;
    const h = 6 + Math.floor(rng() * 4) * 1.7;
    const color = pick(rng, PAL.tower);
    group.add(at(rbox(w, h, d, color, 0.18), x, LOT + h / 2, z));
    group.add(at(rbox(w + 0.35, 0.35, d + 0.35, PAL.cream, 0.1), x, LOT + h + 0.1, z));
    group.add(at(rbox(w - 0.5, 0.2, d - 0.5, shade(color, 0.3), 0.06), x, LOT + h + 0.24, z));
    const rows = Math.floor((h - 3.2) / 1.7) + 1;
    for (let r = 0; r < rows; r++) {
      const y = LOT + 3.4 + r * 1.7;
      for (let c = -1; c <= 1; c++) {
        win(x + c * w * 0.3, y, z + d / 2 + 0.03, 1.0, 1.05);
        win(x + c * w * 0.3, y, z - d / 2 - 0.03, 1.0, 1.05);
        win(x + w / 2 + 0.03, y, z + c * d * 0.3, 1.0, 1.05, true);
        win(x - w / 2 - 0.03, y, z + c * d * 0.3, 1.0, 1.05, true);
      }
    }
    // Shop front with a striped awning on the street side.
    const fz = z + face * (d / 2 + 0.03);
    win(x - w * 0.22, LOT + 1.15, fz, w * 0.4, 1.5);
    group.add(at(rbox(0.95, 1.7, 0.14, PAL.ink, 0.08), x + w * 0.27, LOT + 0.85, fz));
    const awn = pick(rng, [PAL.raspberry, PAL.tangerine, PAL.teal, PAL.periwinkle]);
    for (let i = 0; i < 6; i++) {
      const stripe = rbox(w / 6 + 0.02, 0.16, 1.0, i % 2 ? PAL.cream : awn, 0.05);
      stripe.rotation.x = face * 0.28;
      group.add(at(stripe, x - w / 2 + (i + 0.5) * (w / 6), LOT + 2.25, fz + face * 0.45));
    }
    if (rng() < 0.6) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 12), mat(0xc79a6b));
      tank.castShadow = true;
      group.add(at(tank, x - w * 0.2, LOT + h + 1.0, z - d * 0.15));
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.6, 12), mat(PAL.roof[1]));
      group.add(at(cap, x - w * 0.2, LOT + h + 1.9, z - d * 0.15));
    } else {
      group.add(at(rbox(1.4, 0.7, 1.1, 0xb9c4cf, 0.1), x + w * 0.15, LOT + h + 0.6, z + d * 0.1));
    }
    boxes.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    buildings.push({ x, z, w, d, h: LOT + h, roof: 0.3, face, kind: 'tower' });
  };

  /** The main hall of a named place, with a sign over the door. Returns the front-wall z. */
  const hall = (cx: number, cz: number, w: number, d: number, h: number, color: number, label: string, signBg: string, signFg: string, roofColor: number = shade(color, 0.28)): number => {
    const z = cz - 3;
    group.add(at(rbox(w, h, d, color, 0.2), cx, LOT + h / 2, z));
    group.add(at(rbox(w + 0.4, 0.4, d + 0.4, PAL.cream, 0.12), cx, LOT + h + 0.12, z));
    group.add(at(rbox(w - 0.6, 0.22, d - 0.6, roofColor, 0.06), cx, LOT + h + 0.28, z));
    group.add(at(rbox(2.4, 0.3, 1.5, PAL.glass, 0.08), cx + w * 0.22, LOT + h + 0.45, z + d * 0.18));
    group.add(at(rbox(1.3, 0.7, 1.3, 0xd8d2e0, 0.12), cx - w * 0.28, LOT + h + 0.7, z - d * 0.22));
    const fz = z + d / 2 + 0.03;
    const s = sign(label, signBg, signFg, Math.min(w - 1, 6.2));
    group.add(at(s, cx, LOT + h - 0.75, fz + 0.06));
    for (const sx of [-1, 1]) win(cx + sx * (w / 2 + 0.03), LOT + h * 0.6, z, 1.6, 1.1, true);
    win(cx, LOT + h * 0.6, z - d / 2 - 0.03, w * 0.5, 1.1);
    group.add(at(plate(w + 1, 5.6, 0.8, 0.05, 0xe3d6bf), cx, LOT, cz + 4.6));
    boxes.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    buildings.push({ x: cx, z, w, d, h: LOT + h, roof: 0.4, face: 1, kind: 'site' });
    return fz;
  };

  // ---- blocks ------------------------------------------------------------
  for (let by = 0; by < BLOCKS; by++) {
    for (let bx = 0; bx < BLOCKS; bx++) {
      const cx = lineAt(bx) + NODE_GAP / 2;
      const cz = lineAt(by) + NODE_GAP / 2;
      const kind = LAYOUT[by]![bx]!;
      group.add(at(plate(17.6, 17.6, 1.8, 0.12, PAL.walk), cx, 0, cz));
      group.add(at(plate(15.6, 15.6, 1.4, LOT, pick(rng, PAL.lawn)), cx, 0, cz));
      lamp(cx - 6.2, cz + 8.25);
      lamp(cx + 6.2, cz - 8.25);
      const site = SITE_KEYS[kind];
      if (site) sites[site] = { center: { x: cx, z: cz }, front: { x: cx, z: lineAt(by + 1) } };

      if (kind === 'h') {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) house(cx + sx * 4.05, cz + sz * 4.0, sz);
        tree(cx + (rng() - 0.5), cz + (rng() - 0.5));
        if (rng() < 0.6) tree(cx - 7.1, cz + (rng() - 0.5) * 1.2, 0.8);
        if (rng() < 0.6) tree(cx + 7.1, cz + (rng() - 0.5) * 1.2, 0.8);
      } else if (kind === 't') {
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) tower(cx + sx * 4.1, cz + sz * 4.1, sz);
      } else if (kind === 'F') {
        const fz = hall(cx, cz, 11, 8, 5, PAL.red, 'Fire Station', '#fff6e4', '#c5362f');
        for (const sx of [-1, 1]) {
          group.add(at(rbox(3.3, 3.2, 0.16, PAL.cream, 0.12), cx + sx * 2.7, LOT + 1.6, fz));
          for (let i = 0; i < 3; i++) group.add(at(rbox(3.0, 0.08, 0.2, 0xd9cdb8, 0.03), cx + sx * 2.7, LOT + 0.8 + i * 0.8, fz + 0.02));
        }
        group.add(at(rbox(2.4, 8.5, 2.4, PAL.red, 0.2), cx - 6.6, LOT + 4.25, cz - 5.5));
        group.add(at(rbox(2.8, 0.5, 2.8, PAL.cream, 0.15), cx - 6.6, LOT + 8.6, cz - 5.5));
        win(cx - 6.6, LOT + 7.2, cz - 4.27, 1.1, 1.1);
        boxes.push({ minX: cx - 7.8, maxX: cx - 5.4, minZ: cz - 6.7, maxZ: cz - 4.3 });
      } else if (kind === 'G') {
        const fz = hall(cx, cz, 11, 8, 4.6, PAL.teal, 'Fix-It Garage', '#ffd45e', '#3a2a4d');
        group.add(at(rbox(5.4, 3.0, 0.16, PAL.ink, 0.12), cx - 1.6, LOT + 1.5, fz));
        win(cx + 3.4, LOT + 1.7, fz, 2.2, 1.4);
        for (let i = 0; i < 3; i++) {
          const tire = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.22, 8, 16), mat(PAL.tire));
          tire.rotation.x = Math.PI / 2;
          tire.castShadow = true;
          group.add(at(tire, cx + 6.6, LOT + 0.24 + i * 0.44, cz + 2.4));
        }
      } else if (kind === 'C') {
        const fz = hall(cx, cz, 10.5, 8, 5.6, PAL.cream, 'Kind Care Clinic', '#1fa89a', '#fff6e4', PAL.teal);
        group.add(at(rbox(10.56, 0.5, 8.06, PAL.teal, 0.1), cx, LOT + 2.9, cz - 3));
        win(cx, LOT + 1.3, fz, 2.4, 2.3);
        for (const sx of [-1, 1]) win(cx + sx * 3.6, LOT + 1.6, fz, 1.5, 1.2);
        group.add(at(rbox(0.5, 1.7, 0.5, PAL.teal, 0.1), cx + 6.4, LOT + 3.2, cz + 2.2));
        group.add(at(rbox(1.7, 0.5, 0.5, PAL.teal, 0.1), cx + 6.4, LOT + 3.2, cz + 2.2));
        group.add(at(rbox(0.16, 2.6, 0.16, PAL.ink, 0.05), cx + 6.4, LOT + 1.3, cz + 2.2));
      } else if (kind === 'D') {
        const fz = hall(cx, cz, 9.5, 8, 4.2, PAL.green, 'Recycling Depot', '#fff6e4', '#2f7d3c');
        group.add(at(rbox(4.6, 2.8, 0.16, 0x2f7d3c, 0.12), cx, LOT + 1.4, fz));
        const cols = [PAL.periwinkle, PAL.butter, PAL.raspberry];
        cols.forEach((c, i) => group.add(at(rbox(1.7, 1.3, 2.3, c, 0.15), cx + 6.7, LOT + 0.65, cz - 6 + i * 2.7)));
        boxes.push({ minX: cx + 5.8, maxX: cx + 7.6, minZ: cz - 7.2, maxZ: cz + 0.6 });
      } else if (kind === 'S') {
        const fz = hall(cx, cz, 11.5, 8, 5, PAL.butter, 'Town School', '#e0567a', '#fff6e4', PAL.raspberry);
        group.add(at(rbox(1.3, 2.0, 0.16, PAL.raspberry, 0.1), cx, LOT + 1.0, fz));
        for (const sx of [-1, 1]) for (const k of [1, 2]) win(cx + sx * k * 1.9, LOT + 1.8, fz, 1.2, 1.2);
        const clock = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.3, 24), mat(PAL.cream));
        clock.rotation.x = Math.PI / 2;
        group.add(at(clock, cx, LOT + 6.2, cz - 3));
        group.add(at(rbox(2.6, 2.6, 0.6, PAL.raspberry, 0.25), cx, LOT + 6.2, cz - 3.35));
        group.add(at(rbox(0.1, 0.7, 0.06, PAL.ink, 0.02), cx, LOT + 6.45, cz - 2.82));
        const hand = rbox(0.1, 0.5, 0.06, PAL.ink, 0.02);
        hand.rotation.z = -1.2;
        group.add(at(hand, cx + 0.2, LOT + 6.28, cz - 2.82));
      } else if (kind === 'P') {
        const fz = hall(cx, cz, 9.5, 8, 4.6, PAL.navy, 'Patrol Station', '#fff6e4', '#34437a');
        group.add(at(rbox(1.4, 2.1, 0.16, PAL.cream, 0.1), cx, LOT + 1.05, fz));
        for (const sx of [-1, 1]) win(cx + sx * 3, LOT + 1.8, fz, 1.6, 1.3);
        bulbs.add(cx, LOT + 5.2, cz - 3);
      } else if (kind === 'H') {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.6, 0.14, 40), mat(PAL.tangerine));
        pad.receiveShadow = true;
        group.add(at(pad, cx, LOT + 0.07, cz + 2));
        const inner = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.9, 0.16, 40), mat(0x6f6887));
        inner.receiveShadow = true;
        group.add(at(inner, cx, LOT + 0.09, cz + 2));
        const hMark = sign('H', 'rgba(0,0,0,0)', '#fff6e4', 7);
        hMark.rotation.x = -Math.PI / 2;
        hMark.scale.set(1, 3.2, 1);
        group.add(at(hMark, cx, LOT + 0.19, cz + 2));
        group.add(at(rbox(9, 3.4, 3.6, PAL.teal, 0.2), cx, LOT + 1.7, cz - 6.2));
        group.add(at(rbox(9.4, 0.4, 4, PAL.cream, 0.12), cx, LOT + 3.5, cz - 6.2));
        group.add(at(sign('Heli Pad', '#fff6e4', '#1b8378', 4.2), cx, LOT + 2.5, cz - 4.36));
        boxes.push({ minX: cx - 4.5, maxX: cx + 4.5, minZ: cz - 8, maxZ: cz - 4.4 });
        buildings.push({ x: cx, z: cz - 6.2, w: 9, d: 3.6, h: LOT + 3.4, roof: 0.4, face: 1, kind: 'site' });
      } else if (kind === 'K') {
        const pond = new THREE.Mesh(
          new THREE.CylinderGeometry(4.3, 4.3, 0.1, 36),
          new THREE.MeshStandardMaterial({ color: PAL.water, roughness: 0.15, metalness: 0.1 }),
        );
        group.add(at(pond, cx - 2.2, LOT + 0.06, cz - 2));
        const rim = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.25, 8, 40), mat(PAL.walk));
        rim.rotation.x = Math.PI / 2;
        group.add(at(rim, cx - 2.2, LOT + 0.08, cz - 2));
        for (let i = 0; i < 7; i++) {
          const a = i * 0.9 + 0.3;
          const r = 6.2 + rng() * 0.8;
          const tx = cx + Math.cos(a) * r * 0.95 + 1.2;
          const tz = cz + Math.sin(a) * r * 0.95;
          if (Math.hypot(tx - (cx - 2.2), tz - (cz - 2)) > 5.4 && Math.abs(tx - cx) < 7.3 && Math.abs(tz - cz) < 7.3) tree(tx, tz, 1.05);
        }
        for (let i = 0; i < 2; i++) {
          group.add(at(rbox(2.2, 0.16, 0.6, PAL.trunk, 0.06), cx + 4.6, LOT + 0.55, cz + 3.2 - i * 6));
          group.add(at(rbox(2.2, 0.5, 0.14, PAL.trunk, 0.05), cx + 4.6, LOT + 0.9, cz + 2.95 - i * 6));
          for (const sx of [-1, 1]) group.add(at(rbox(0.14, 0.5, 0.5, PAL.ink, 0.04), cx + 4.6 + sx * 0.9, LOT + 0.25, cz + 3.2 - i * 6));
        }
        for (let i = 0; i < 9; i++) bush(cx - 7 + rng() * 14, cz + 5.4 + rng() * 1.6, pick(rng, [PAL.raspberry, PAL.butter, PAL.lilac]), 0.28);
        const post = sign('Duck Pond Park', '#fff6e4', '#2f7d3c', 4.6);
        group.add(at(post, cx + 3.6, LOT + 1.6, cz + 7.2));
        const back = sign('Duck Pond Park', '#fff6e4', '#2f7d3c', 4.6);
        back.rotation.y = Math.PI;
        group.add(at(back, cx + 3.6, LOT + 1.6, cz + 7.18));
        for (const sx of [-1, 1]) group.add(at(rbox(0.16, 1.3, 0.16, PAL.trunk, 0.05), cx + 3.6 + sx * 1.9, LOT + 0.65, cz + 7.19));
      }
    }
  }

  // ---- countryside -------------------------------------------------------
  for (let i = 0; i < 230; i++) {
    const a = rng() * Math.PI * 2;
    const r = 96 + Math.pow(rng(), 1.6) * 90;
    tree(Math.cos(a) * r, Math.sin(a) * r, 1.2 + rng() * 0.8, false);
  }

  for (const b of [dashes, zebra, windows, trunks, crowns, pines, poles, bulbs]) b.done();

  return {
    group,
    boxes,
    circles,
    buildings,
    sites,
    roadSpots,
    edges,
    setNight(n: number): void {
      windowMat.emissiveIntensity = 0.1 + n * 1.2;
      lampMat.emissiveIntensity = n * 2.4;
    },
  };
}
