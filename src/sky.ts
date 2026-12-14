import * as THREE from 'three';
import { mulberry32 } from './rng';

const CLOUD_SPEED = 1.6;
const CLOUD_WRAP = 280;
const CLOUD_COUNT = 12;
const CLOUD_MIN_PUFFS = 3;
const CLOUD_EXTRA_PUFFS = 3;
const PUFF_MIN_RADIUS = 5;
const PUFF_RADIUS_SPREAD = 4;
const PUFF_SPACING = 6;
const PUFF_JITTER_Y = 2;
const PUFF_JITTER_Z = 4;
const CLOUD_FIELD = 520;
const CLOUD_MIN_HEIGHT = 62;
const CLOUD_HEIGHT_SPREAD = 26;
const STAR_COUNT = 420;
const STAR_DOME_RADIUS = 520;
const STAR_MIN_ELEVATION = 0.12;
const STAR_ELEVATION_SPREAD = 1.3;
const STAR_MAX_OPACITY = 0.95;
const XYZ = 3;

/** Clouds by day, stars and a moon by night. */
export class Sky {
  private readonly clouds = new THREE.Group();
  private readonly starMat: THREE.PointsMaterial;
  private readonly moonMat: THREE.MeshBasicMaterial;
  private readonly moon: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    {
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 1, fog: false, transparent: true, opacity: 0.95 });
      const rng = mulberry32(42);
      for (let i = 0; i < CLOUD_COUNT; i++) {
        const c = new THREE.Group();
        const n = CLOUD_MIN_PUFFS + Math.floor(rng() * CLOUD_EXTRA_PUFFS);
        for (let k = 0; k < n; k++) {
          const s = new THREE.Mesh(new THREE.SphereGeometry(PUFF_MIN_RADIUS + rng() * PUFF_RADIUS_SPREAD, 12, 9), m);
          s.position.set(k * PUFF_SPACING - (n * PUFF_SPACING) / 2, rng() * PUFF_JITTER_Y, rng() * PUFF_JITTER_Z);
          s.scale.y = 0.55;
          c.add(s);
        }
        c.position.set((rng() - 0.5) * CLOUD_FIELD, CLOUD_MIN_HEIGHT + rng() * CLOUD_HEIGHT_SPREAD, (rng() - 0.5) * CLOUD_FIELD);
        this.clouds.add(c);
      }
      scene.add(this.clouds);
    }
    this.starMat = new THREE.PointsMaterial({ color: 0xfff6d8, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    {
      const rng = mulberry32(7);
      const arr = new Float32Array(STAR_COUNT * XYZ);
      for (let i = 0; i < STAR_COUNT; i++) {
        const a = rng() * Math.PI * 2;
        const e = STAR_MIN_ELEVATION + rng() * STAR_ELEVATION_SPREAD;
        arr.set([Math.cos(a) * Math.cos(e) * STAR_DOME_RADIUS, Math.sin(e) * STAR_DOME_RADIUS, Math.sin(a) * Math.cos(e) * STAR_DOME_RADIUS], i * XYZ);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(arr, XYZ));
      const pts = new THREE.Points(g, this.starMat);
      pts.frustumCulled = false;
      scene.add(pts);
    }
    this.moonMat = new THREE.MeshBasicMaterial({ color: 0xfff1c2, fog: false, transparent: true, opacity: 0 });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(16, 24, 18), this.moonMat);
    scene.add(this.moon);
  }

  /** night runs from 0 (day) to 1 (full night); look is where the camera is pointed. */
  update(dt: number, night: number, look: THREE.Vector3): void {
    this.starMat.opacity = THREE.MathUtils.smoothstep(night, 0.55, 1) * STAR_MAX_OPACITY;
    this.moonMat.opacity = THREE.MathUtils.smoothstep(night, 0.5, 0.95);
    for (const c of this.clouds.children) {
      c.position.x += dt * CLOUD_SPEED;
      if (c.position.x > CLOUD_WRAP) c.position.x = -CLOUD_WRAP;
    }
    this.moon.position.set(look.x - 190, 150, look.z - 320);
  }
}
