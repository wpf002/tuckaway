import * as THREE from 'three';
import { PAL } from './config';
import { pathLength, pointAlong, type P2 } from './grid';

const dummy = new THREE.Object3D();

/** Yellow chevrons on the road that flow toward the next job. */
export class RouteArrows {
  readonly mesh: THREE.InstancedMesh;
  private static readonly MAX = 48;
  private static readonly GAP = 3.4;
  constructor(parent: THREE.Object3D) {
    const s = new THREE.Shape();
    s.moveTo(0, 0.75);
    s.lineTo(1.25, -0.35);
    s.lineTo(1.25, -0.95);
    s.lineTo(0, 0.1);
    s.lineTo(-1.25, -0.95);
    s.lineTo(-1.25, -0.35);
    s.closePath();
    const geo = new THREE.ShapeGeometry(s);
    geo.rotateX(Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({ color: 0xffdf3a, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
    this.mesh = new THREE.InstancedMesh(geo, material, RouteArrows.MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    parent.add(this.mesh);
  }
  update(path: P2[] | null, t: number): void {
    if (!path || path.length < 2) {
      this.mesh.count = 0;
      return;
    }
    const len = pathLength(path);
    const flow = (t * 5) % RouteArrows.GAP;
    let n = 0;
    for (let d = 4.5 + flow; d < len - 2.5 && n < RouteArrows.MAX; d += RouteArrows.GAP) {
      const p = pointAlong(path, d);
      dummy.position.set(p.x, 0.2, p.z);
      dummy.rotation.set(0, Math.atan2(p.dx, p.dz), 0);
      const fade = Math.min(1, (d - 4) / 3, (len - 2 - d) / 3);
      dummy.scale.setScalar(0.55 + 0.45 * Math.max(0, fade));
      dummy.updateMatrix();
      this.mesh.setMatrixAt(n++, dummy.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Bouncing marker over the place to drive to. */
export class Beacon {
  readonly group = new THREE.Group();
  private readonly cone: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  constructor(parent: THREE.Object3D) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffdf3a, emissive: 0xffc400, emissiveIntensity: 0.7, roughness: 0.4 });
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 4), m);
    this.cone.rotation.x = Math.PI;
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 40),
      new THREE.MeshBasicMaterial({ color: 0xffdf3a, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.group.add(this.cone, this.ring);
    this.group.visible = false;
    parent.add(this.group);
  }
  update(target: THREE.Vector3 | null, height: number, t: number): void {
    this.group.visible = !!target;
    if (!target) return;
    this.group.position.set(target.x, 0, target.z);
    this.cone.position.y = height + 2.4 + Math.sin(t * 4) * 0.45;
    this.cone.rotation.y = t * 2;
    const pulse = 1 + 0.12 * Math.sin(t * 4);
    this.ring.position.y = 0.22;
    this.ring.scale.setScalar(pulse);
  }
}

/** A puff of gold stars when a job is done. */
export class StarBurst {
  private readonly mesh: THREE.InstancedMesh;
  private readonly vel: THREE.Vector3[] = [];
  private readonly pos: THREE.Vector3[] = [];
  private age = 99;
  private static readonly N = 26;
  constructor(parent: THREE.Object3D) {
    const m = new THREE.MeshStandardMaterial({ color: PAL.butter, emissive: 0xffb400, emissiveIntensity: 0.9 });
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.34), m, StarBurst.N);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    parent.add(this.mesh);
    for (let i = 0; i < StarBurst.N; i++) {
      this.vel.push(new THREE.Vector3());
      this.pos.push(new THREE.Vector3());
    }
  }
  fire(at: THREE.Vector3): void {
    this.age = 0;
    for (let i = 0; i < StarBurst.N; i++) {
      const a = (i / StarBurst.N) * Math.PI * 2;
      const up = 6 + (i % 5) * 1.4;
      this.vel[i]!.set(Math.cos(a) * (2 + (i % 3)), up, Math.sin(a) * (2 + (i % 3)));
      this.pos[i]!.copy(at).setY(at.y + 2);
    }
  }
  update(dt: number): void {
    if (this.age > 1.6) {
      this.mesh.count = 0;
      return;
    }
    this.age += dt;
    const k = Math.max(0, 1 - this.age / 1.6);
    for (let i = 0; i < StarBurst.N; i++) {
      this.vel[i]!.y -= 12 * dt;
      this.pos[i]!.addScaledVector(this.vel[i]!, dt);
      dummy.position.copy(this.pos[i]!);
      dummy.rotation.set(this.age * 5, this.age * 7 + i, 0);
      dummy.scale.setScalar(0.4 + k);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.count = StarBurst.N;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** An arc of water drops from the fire engine to whatever is burning. */
export class Spray {
  private readonly mesh: THREE.InstancedMesh;
  private active = false;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private static readonly N = 28;
  constructor(parent: THREE.Object3D) {
    const m = new THREE.MeshStandardMaterial({ color: 0x8fd8ff, emissive: 0x3aa0e0, emissiveIntensity: 0.4, roughness: 0.2 });
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), m, Spray.N);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    parent.add(this.mesh);
  }
  set(active: boolean, from?: THREE.Vector3, to?: THREE.Vector3): void {
    this.active = active;
    if (from) this.from.copy(from);
    if (to) this.to.copy(to);
  }
  update(t: number): void {
    if (!this.active) {
      this.mesh.count = 0;
      return;
    }
    for (let i = 0; i < Spray.N; i++) {
      const k = (t * 1.6 + i / Spray.N) % 1;
      dummy.position.lerpVectors(this.from, this.to, k);
      dummy.position.y += Math.sin(k * Math.PI) * 2.6;
      dummy.position.x += Math.sin(i * 12.9) * 0.25 * k;
      dummy.position.z += Math.cos(i * 7.3) * 0.25 * k;
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.7 + 0.6 * Math.sin(i * 3.1) ** 2);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }
    this.mesh.count = Spray.N;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

export type WeatherKind = 'sun' | 'rain' | 'snow';

/** Rain or snow in a box that follows the camera. */
export class Weather {
  kind: WeatherKind = 'sun';
  private readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly material: THREE.PointsMaterial;
  private static readonly N = 900;
  private static readonly BOX = 70;
  constructor(parent: THREE.Object3D) {
    const arr = new Float32Array(Weather.N * 3);
    for (let i = 0; i < Weather.N; i++) {
      arr[i * 3] = (Math.random() - 0.5) * Weather.BOX;
      arr[i * 3 + 1] = Math.random() * 40;
      arr[i * 3 + 2] = (Math.random() - 0.5) * Weather.BOX;
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const g = dot.getContext('2d')!;
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(16, 16, 14, 0, Math.PI * 2);
    g.fill();
    this.material = new THREE.PointsMaterial({ color: 0xffffff, size: 0.5, map: new THREE.CanvasTexture(dot), alphaTest: 0.3, transparent: true, opacity: 0.9, depthWrite: false });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.visible = false;
    parent.add(this.points);
  }
  set(kind: WeatherKind): void {
    this.kind = kind;
    this.points.visible = kind !== 'sun';
    this.material.size = kind === 'snow' ? 0.6 : 0.26;
    this.material.color.set(kind === 'snow' ? 0xffffff : 0xa9d6f5);
  }
  update(dt: number, center: THREE.Vector3, t: number): void {
    if (this.kind === 'sun') return;
    const pos = this.geo.getAttribute('position') as THREE.BufferAttribute;
    const fall = this.kind === 'snow' ? 4 : 34;
    for (let i = 0; i < Weather.N; i++) {
      let y = pos.getY(i) - fall * dt;
      if (y < 0) y += 40;
      pos.setY(i, y);
      if (this.kind === 'snow') pos.setX(i, pos.getX(i) + Math.sin(t + i) * dt * 0.8);
    }
    pos.needsUpdate = true;
    this.points.position.set(center.x, 0, center.z);
  }
}

/** Three little z's that float up from a sleeping vehicle. */
export function makeZzz(): { group: THREE.Group; update(t: number): void } {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = '700 110px "Baloo 2", "Nunito", system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 12;
  g.strokeStyle = '#3a2a4d';
  g.strokeText('z', 64, 60);
  g.fillStyle = '#fff6e4';
  g.fillText('z', 64, 60);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const sprites: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    group.add(s);
    sprites.push(s);
  }
  return {
    group,
    update(t: number): void {
      sprites.forEach((s, i) => {
        const k = (t * 0.35 + i / 3) % 1;
        s.position.set(0.8 + k * 1.6 + Math.sin(k * 6) * 0.2, 3 + k * 3.2, 0);
        s.scale.setScalar(0.7 + k * 1.3);
        s.material.opacity = Math.sin(k * Math.PI);
      });
    },
  };
}

/** Miniature-model look: sharp in a band across the middle of the screen, soft above and below. */
export const TiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uFocus: { value: 0.46 },
    uBand: { value: 0.2 },
    uStrength: { value: 5.0 },
    uPhase: { value: 0.0 },
    uSaturation: { value: 1.0 },
    uTexel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uFocus, uBand, uStrength, uPhase, uSaturation;
    uniform vec2 uTexel;
    varying vec2 vUv;
    void main() {
      float away = max(0.0, abs(vUv.y - uFocus) - uBand);
      float r = uStrength * smoothstep(0.0, 0.34, away);
      vec4 sum = vec4(0.0);
      if (r < 0.15) { sum = texture2D(tDiffuse, vUv) * 16.0; } else {
      // 16 taps on a spiral disc. Two passes with different phases give a smooth blur.
      for (int i = 0; i < 16; i++) {
        float f = float(i);
        float a = f * 2.39996 + uPhase;
        float d = sqrt((f + 0.5) / 16.0) * r;
        sum += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * d * uTexel);
      }
      }
      vec3 c = sum.rgb / 16.0;
      // A touch more colour, like a freshly painted toy.
      c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, uSaturation);
      gl_FragColor = vec4(max(c, 0.0), 1.0);
    }
  `,
};
