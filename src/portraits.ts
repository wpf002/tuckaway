import * as THREE from 'three';
import { PAL, VEHICLES, type VehicleId } from './config';
import { bin, duck, flames, kitten, puppy, rocks, snowPile, teddy } from './props';
import { mulberry32 } from './rng';
import { STICKER_IDS, type StickerId } from './stickers';
import { at, makeToyCar, makeVehicle } from './vehicles';

const STICKER_PX = 320;
const CARD_WIDTH = 400;
const CARD_HEIGHT = 300;
const CARD_FOV = 26;
const CARD_CAMERA_RISE = 0.34;
const OUTLINE_PX = 9;
const OUTLINE_SAMPLES = 24;
const STICKER_FOV = 24;
const DISC_RADIUS = 0.36;
/** Below 1 the model fills a little more than the frame's height, so it pokes out of its disc. */
const STICKER_FILL = 0.92;
const BIN_SPACING = 1.25;
const BIN_STAGGER = 0.5;

const DISC_COLOURS: Record<StickerId, string> = {
  'car-fire': '#ffd9c2',
  'bin-fire': '#ffe7a8',
  'car-fixed': '#cfdcff',
  teddy: '#ffd3de',
  bins: '#c9efe6',
  rocks: '#e8dcf6',
  snow: '#a9d8ee',
  kitten: '#d8f0c4',
  ducks: '#bfe6f6',
  puppy: '#ffe1b8',
};

function studio(width: number, height: number): { renderer: THREE.WebGLRenderer; scene: THREE.Scene } {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8c8a8, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(5, 9, 7);
  scene.add(key);
  return { renderer, scene };
}

function closeStudio(renderer: THREE.WebGLRenderer): void {
  renderer.dispose();
  renderer.forceContextLoss();
}

/** Vehicle portraits for the garage cards. */
export function renderVehicleThumbs(): Record<VehicleId, string> {
  const out = {} as Record<VehicleId, string>;
  const { renderer, scene } = studio(CARD_WIDTH, CARD_HEIGHT);
  const cam = new THREE.PerspectiveCamera(CARD_FOV, CARD_WIDTH / CARD_HEIGHT, 0.1, 100);
  for (const v of VEHICLES) {
    const m = makeVehicle(v.id);
    m.group.rotation.y = 0.75;
    scene.add(m.group);
    const reach = v.id === 'heli' ? 15.5 : 13.2;
    cam.position.set(0, reach * CARD_CAMERA_RISE, reach);
    cam.lookAt(0, v.id === 'heli' ? 1.7 : 1.35, 0);
    renderer.render(scene, cam);
    out[v.id] = renderer.domElement.toDataURL('image/png');
    scene.remove(m.group);
  }
  closeStudio(renderer);
  return out;
}

function onFire(burning: THREE.Object3D, flameY: number, flameScale: number): THREE.Group {
  const g = new THREE.Group();
  const fire = at(flames(), 0, flameY, 0);
  fire.scale.setScalar(flameScale);
  g.add(burning, fire);
  return g;
}

function stickerModel(id: StickerId): THREE.Object3D {
  switch (id) {
    case 'car-fire':
      return onFire(makeToyCar(PAL.lilac).group, 1.5, 1);
    case 'bin-fire':
      return onFire(bin(PAL.teal), 1.3, 0.7);
    case 'car-fixed':
      return makeToyCar(PAL.butter).group;
    case 'teddy':
      return teddy();
    case 'bins': {
      const g = new THREE.Group();
      [PAL.teal, PAL.tangerine, PAL.periwinkle].forEach((c, i) => g.add(at(bin(c), (i - 1) * BIN_SPACING, 0, i === 1 ? BIN_STAGGER : 0)));
      return g;
    }
    case 'rocks':
      return rocks(mulberry32(3));
    case 'snow':
      return snowPile(mulberry32(5));
    case 'kitten':
      return kitten();
    case 'ducks': {
      const g = new THREE.Group();
      g.add(at(duck(), 0, 0, 0), at(duck(true), 0.75, 0, -0.35), at(duck(true), 1.35, 0, -0.7));
      return g;
    }
    case 'puppy':
      return puppy();
  }
}

/** Points a camera so the whole object fills the frame from a three-quarter view. */
function frame(cam: THREE.PerspectiveCamera, obj: THREE.Object3D): void {
  const sphere = new THREE.Box3().setFromObject(obj).getBoundingSphere(new THREE.Sphere());
  const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(STICKER_FOV / 2))) * STICKER_FILL;
  const dir = new THREE.Vector3(0, 0.5, 1).normalize();
  cam.position.copy(sphere.center).addScaledVector(dir, distance);
  cam.lookAt(sphere.center);
}

/** Adds a white die-cut border and a soft shadow, so the render reads as a real sticker. */
function dieCut(source: HTMLCanvasElement): string {
  const size = source.width;
  const white = document.createElement('canvas');
  white.width = white.height = size;
  const w = white.getContext('2d')!;
  w.drawImage(source, 0, 0);
  w.globalCompositeOperation = 'source-in';
  w.fillStyle = '#ffffff';
  w.fillRect(0, 0, size, size);

  const out = document.createElement('canvas');
  out.width = out.height = size;
  const g = out.getContext('2d')!;
  g.shadowColor = 'rgba(58, 42, 77, 0.28)';
  g.shadowBlur = 10;
  g.shadowOffsetY = 5;
  for (let i = 0; i < OUTLINE_SAMPLES; i++) {
    const a = (i / OUTLINE_SAMPLES) * Math.PI * 2;
    g.drawImage(white, Math.cos(a) * OUTLINE_PX, Math.sin(a) * OUTLINE_PX);
  }
  g.shadowColor = 'transparent';
  g.drawImage(source, 0, 0);
  return out.toDataURL('image/png');
}

/** Sticker art for the sticker book and the reward pop-up. */
export function renderStickerArt(): Record<StickerId, string> {
  const out = {} as Record<StickerId, string>;
  const inner = STICKER_PX - OUTLINE_PX * 4;
  const { renderer, scene } = studio(inner, inner);
  const cam = new THREE.PerspectiveCamera(STICKER_FOV, 1, 0.1, 200);
  const padded = document.createElement('canvas');
  padded.width = padded.height = STICKER_PX;
  const pg = padded.getContext('2d')!;
  for (const id of STICKER_IDS) {
    const model = stickerModel(id);
    model.rotation.y = 0.6;
    scene.add(model);
    frame(cam, model);
    renderer.render(scene, cam);
    pg.clearRect(0, 0, STICKER_PX, STICKER_PX);
    pg.fillStyle = DISC_COLOURS[id];
    pg.beginPath();
    pg.arc(STICKER_PX / 2, STICKER_PX * 0.56, STICKER_PX * DISC_RADIUS, 0, Math.PI * 2);
    pg.fill();
    pg.drawImage(renderer.domElement, OUTLINE_PX * 2, OUTLINE_PX * 2);
    out[id] = dieCut(padded);
    scene.remove(model);
  }
  closeStudio(renderer);
  return out;
}
