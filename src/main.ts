import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import '@fontsource/baloo-2/latin-600.css';
import '@fontsource/baloo-2/latin-700.css';
import '@fontsource/baloo-2/latin-800.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import './style.css';
import { Sfx } from './audio';
import { BOUND, PAL, VEHICLES, type VehicleDef, type VehicleId } from './config';
import { Input } from './controls';
import { Beacon, makeZzz, RouteArrows, Spray, StarBurst, TiltShiftShader, Weather, type WeatherKind } from './fx';
import { clamp, lineAt, onRoad, pointAlong, routePath, type P2 } from './grid';
import { createJob, type Job, type Step } from './jobs';
import { mulberry32 } from './rng';
import { load, persist } from './settings';
import { napEnd, phaseFor, wakeLabel } from './sleep';
import { buildTown } from './town';
import { Traffic } from './traffic';
import { Ui, type ToolName } from './ui';
import { makeVehicle, setEyes, type VehicleModel } from './vehicles';

interface Player {
  def: VehicleDef;
  model: VehicleModel;
  pos: THREE.Vector3;
  heading: number;
  speed: number;
  shut: number;
  zzz: ReturnType<typeof makeZzz> | null;
}

type Mode = 'title' | 'play' | 'asleep';

const save = load();
const sfx = new Sfx();
sfx.setEnabled(save.settings.sound);
const input = new Input();
input.onFirstGesture = () => sfx.unlock();

// ---- renderer, scene, lights ---------------------------------------------
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
const sky = new THREE.Color(PAL.skyDay);
scene.background = sky;
scene.fog = new THREE.Fog(sky, 110, 360);
const camera = new THREE.PerspectiveCamera(36, 1, 0.5, 700);
camera.position.set(0, 60, 110);

const hemi = new THREE.HemisphereLight(0xffffff, 0xeadfc2, 1.75);
const sun = new THREE.DirectionalLight(0xfff0d2, 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -62;
sun.shadow.camera.right = 62;
sun.shadow.camera.top = 62;
sun.shadow.camera.bottom = -62;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.05;
const headlamp = new THREE.SpotLight(0xffe9b0, 0, 46, 0.62, 0.7, 1);
scene.add(hemi, sun, sun.target, headlamp, headlamp.target);

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { samples: 4, type: THREE.HalfFloatType }));
composer.addPass(new RenderPass(scene, camera));
const tilts = [new ShaderPass(TiltShiftShader), new ShaderPass(TiltShiftShader)];
tilts[0]!.uniforms.uPhase!.value = 0;
tilts[1]!.uniforms.uPhase!.value = 1.3;
tilts[1]!.uniforms.uSaturation!.value = 1.16;
for (const t of tilts) composer.addPass(t);
composer.addPass(new OutputPass());

let quality = 0; // 0 full, 1 lower resolution, 2 no blur and smaller shadows
let qualityLocked = !!(window as unknown as { __TUCKAWAY_LOCK_QUALITY?: boolean }).__TUCKAWAY_LOCK_QUALITY;
function resize(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = quality === 0 ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  for (const t of tilts) {
    (t.uniforms.uTexel!.value as THREE.Vector2).set(1 / (w * pr), 1 / (h * pr));
    t.uniforms.uStrength!.value = (h * pr) / 82;
  }
  // On slow devices keep one cheap pass for colour and drop the blur.
  tilts[0]!.enabled = quality < 2;
  if (quality >= 2) tilts[1]!.uniforms.uStrength!.value = 0;
  camera.aspect = w / h;
  // Pull back a little on tall, narrow screens so the road ahead stays in view.
  camera.fov = w / h < 1 ? 50 : 36;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ---- sky dressing --------------------------------------------------------
const clouds = new THREE.Group();
{
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 1, fog: false, transparent: true, opacity: 0.95 });
  const rng = mulberry32(42);
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    const n = 3 + Math.floor(rng() * 3);
    for (let k = 0; k < n; k++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(5 + rng() * 4, 12, 9), m);
      s.position.set(k * 6 - n * 3, rng() * 2, rng() * 4);
      s.scale.y = 0.55;
      c.add(s);
    }
    c.position.set((rng() - 0.5) * 520, 62 + rng() * 26, (rng() - 0.5) * 520);
    clouds.add(c);
  }
  scene.add(clouds);
}
const starMat = new THREE.PointsMaterial({ color: 0xfff6d8, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
{
  const rng = mulberry32(7);
  const arr = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    const a = rng() * Math.PI * 2;
    const e = 0.12 + rng() * 1.3;
    arr.set([Math.cos(a) * Math.cos(e) * 520, Math.sin(e) * 520, Math.sin(a) * Math.cos(e) * 520], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  const pts = new THREE.Points(g, starMat);
  pts.frustumCulled = false;
  scene.add(pts);
}
const moonMat = new THREE.MeshBasicMaterial({ color: 0xfff1c2, fog: false, transparent: true, opacity: 0 });
const moon = new THREE.Mesh(new THREE.SphereGeometry(16, 24, 18), moonMat);
scene.add(moon);

// ---- world ---------------------------------------------------------------
const town = buildTown();
scene.add(town.group);
const traffic = new Traffic(scene, mulberry32(99));
const arrows = new RouteArrows(scene);
const beacon = new Beacon(scene);
const burst = new StarBurst(scene);
const spray = new Spray(scene);
const weather = new Weather(scene);
const tapRing = new THREE.Mesh(
  new THREE.RingGeometry(1.0, 1.5, 28),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
);
tapRing.rotation.x = -Math.PI / 2;
tapRing.visible = false;
scene.add(tapRing);

const env = { night: 0, nightTarget: 0, userNight: false };
let mode: Mode = 'title';
let player: Player | null = null;
let job: Job | null = null;
let jobDone = false;
let jobPause = 0;
let stepIndex = 0;
let stepProgress = 0;
let actionUsable = false;
let camMode: 'chase' | 'sky' = 'chase';
let camHeading = 0;
let camSnap = true;
let tapTarget: THREE.Vector3 | null = null;
let path: P2[] | null = null;
let pathAge = 1;
let simTime = 0;
let sleepShowIn = -1;
let drowsyTold = false;
let persistIn = 5;
let blinkIn = 3;
let workTick = 0;
const jobRng = mulberry32((Date.now() & 0xffff) + 17);
const camGoal = new THREE.Vector3();
const camLook = new THREE.Vector3();
const tmp = new THREE.Vector3();

// ---- vehicle portraits for the garage cards ---------------------------------
function renderThumbs(): Record<VehicleId, string> {
  const out = {} as Record<VehicleId, string>;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(400, 300, false);
  r.toneMapping = THREE.NeutralToneMapping;
  const s = new THREE.Scene();
  s.add(new THREE.HemisphereLight(0xffffff, 0xd8c8a8, 1.5));
  const d = new THREE.DirectionalLight(0xffffff, 2.2);
  d.position.set(5, 9, 7);
  s.add(d);
  const cam = new THREE.PerspectiveCamera(26, 4 / 3, 0.1, 100);
  for (const v of VEHICLES) {
    const m = makeVehicle(v.id);
    m.group.rotation.y = 0.75;
    s.add(m.group);
    const reach = v.id === 'heli' ? 15.5 : 13.2;
    cam.position.set(0, reach * 0.34, reach);
    cam.lookAt(0, v.id === 'heli' ? 1.7 : 1.35, 0);
    r.render(s, cam);
    out[v.id] = r.domElement.toDataURL('image/png');
    s.remove(m.group);
  }
  r.dispose();
  r.forceContextLoss();
  return out;
}

// ---- UI wiring -------------------------------------------------------------
let thumbs = {} as Record<VehicleId, string>;
const ui = new Ui(save, {
  onPick: (id) => startPlay(id),
  onTool: (name) => tool(name),
  onSettings: () => {
    persist(save);
    sfx.setEnabled(save.settings.sound);
    ui.applySettings();
    ui.buildGarage(thumbs);
  },
  onWake: () => wake(),
  onResetStars: () => {
    save.stars = 0;
    persist(save);
    ui.setStars(0);
  },
  onGesture: () => sfx.unlock(),
  isAsleep: () => mode === 'asleep',
});
for (const [id, name] of [['btnLeft', 'left'], ['btnRight', 'right'], ['btnGo', 'go'], ['btnBack', 'back'], ['btnAction', 'action']] as const) {
  input.bindHold(document.getElementById(id)!, name);
}
input.onActionDown = () => {
  if (mode !== 'play' || !player || actionUsable) return;
  if (player.def.siren) sfx.siren();
  else sfx.horn();
};

const ray = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function tapAt(e: PointerEvent): void {
  if (mode !== 'play' || save.settings.controls !== 'tap') return;
  sfx.unlock();
  const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.ray.intersectPlane(groundPlane, new THREE.Vector3());
  if (!hit) return;
  hit.x = clamp(hit.x, -BOUND, BOUND);
  hit.z = clamp(hit.z, -BOUND, BOUND);
  tapTarget = hit;
  sfx.tap();
}
let tapping = false;
canvas.addEventListener('pointerdown', (e) => {
  tapping = true;
  tapAt(e);
});
canvas.addEventListener('pointermove', (e) => tapping && tapAt(e));
window.addEventListener('pointerup', () => (tapping = false));

function tool(name: ToolName): void {
  if (name === 'weather') {
    const order: WeatherKind[] = ['sun', 'rain', 'snow'];
    const next = order[(order.indexOf(weather.kind) + 1) % 3]!;
    weather.set(next);
    ui.setToolOn('toolWeather', next !== 'sun');
    ui.toast(next === 'sun' ? 'Sunny' : next === 'rain' ? 'Rainy' : 'Snowy', 1200);
  } else if (name === 'time') {
    env.userNight = !env.userNight;
    ui.setToolOn('toolTime', env.userNight);
    ui.toast(env.userNight ? 'Night Time' : 'Day Time', 1200);
  } else if (name === 'camera') {
    camMode = camMode === 'chase' ? 'sky' : 'chase';
    ui.setToolOn('toolCamera', camMode === 'sky');
  } else if (name === 'sound') {
    save.settings.sound = !save.settings.sound;
    sfx.setEnabled(save.settings.sound);
    persist(save);
    ui.applySettings();
  } else if (name === 'home') {
    goHome();
  }
}

// ---- starting, stopping, sleeping ------------------------------------------
function clearJob(): void {
  job?.dispose();
  job = null;
  jobDone = false;
  path = null;
  spray.set(false);
}
function clearPlayer(): void {
  clearJob();
  if (player) scene.remove(player.model.group);
  player = null;
  tapTarget = null;
  sfx.engine(-1);
}
function goHome(): void {
  clearPlayer();
  mode = 'title';
  ui.show('title');
}
function startPlay(id: VehicleId): void {
  if (mode === 'asleep') return;
  clearPlayer();
  const def = VEHICLES.find((v) => v.id === id)!;
  const model = makeVehicle(id);
  scene.add(model.group);
  const home = town.sites[def.home].front;
  player = { def, model, pos: new THREE.Vector3(home.x, 0, home.z), heading: Math.PI / 2, speed: 0, shut: 0, zzz: null };
  model.group.position.copy(player.pos);
  mode = 'play';
  camHeading = player.heading;
  camSnap = true;
  input.enabled = true;
  ui.show('hud');
  ui.setAsleep(false);
  ui.applySettings(thumbs[id]);
  ui.setStars(save.stars);
  sfx.engine(0, !!def.flies);
  nextJob();
}
function nextJob(): void {
  if (!player) return;
  clearJob();
  job = createJob({ scene, town, rng: jobRng, vehicle: player.def.id, player, spray });
  stepIndex = 0;
  stepProgress = 0;
  pathAge = 1;
}
function enterSleep(immediate: boolean): void {
  if (mode === 'asleep') return;
  mode = 'asleep';
  const now = Date.now();
  if (save.asleepUntil <= now) save.asleepUntil = napEnd(now, save.settings.napMinutes);
  persist(save);
  clearJob();
  tapTarget = null;
  input.enabled = false;
  input.releaseAll();
  traffic.asleep = true;
  sfx.engine(-1);
  ui.setAsleep(true);
  if (player) {
    player.zzz = makeZzz();
    player.model.group.add(player.zzz.group);
  }
  if (immediate) {
    env.night = 1;
    sleepShowIn = 0;
  } else {
    sfx.lullaby();
    ui.toast('Goodnight, Town', 3600);
    sleepShowIn = 5;
  }
}
function wake(): void {
  save.usedMs = 0;
  save.asleepUntil = 0;
  persist(save);
  drowsyTold = false;
  sleepShowIn = -1;
  traffic.asleep = false;
  input.enabled = true;
  ui.hideSleep();
  ui.setAsleep(false);
  if (mode !== 'asleep') return;
  if (player) {
    if (player.zzz) player.model.group.remove(player.zzz.group);
    player.zzz = null;
    mode = 'play';
    sfx.engine(0, !!player.def.flies);
    nextJob();
  } else {
    mode = 'title';
    ui.show('title');
  }
}

// ---- driving ---------------------------------------------------------------
const wrap = (a: number): number => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
function currentStep(): Step | null {
  return job && !jobDone ? (job.steps[stepIndex] ?? null) : null;
}
function stepTarget(step: Step | null, from: THREE.Vector3): THREE.Vector3 | null {
  if (!step) return null;
  if (step.kind === 'sweep' && step.spots) {
    let best: THREE.Vector3 | null = null;
    let bestD = Infinity;
    for (const s of step.spots) {
      if (s.done) continue;
      const d = Math.hypot(s.pos.x - from.x, s.pos.z - from.z);
      if (d < bestD) {
        bestD = d;
        best = s.pos;
      }
    }
    return best;
  }
  return step.pos;
}

function drive(dt: number, target: THREE.Vector3 | null, step: Step | null): void {
  const p = player!;
  const s = save.settings;
  const flies = !!p.def.flies;
  const dist = target ? Math.hypot(target.x - p.pos.x, target.z - p.pos.z) : Infinity;
  let throttle = (input.go ? 1 : 0) - (input.back ? 1 : 0);
  let steer = 0;
  let cap = Infinity;
  const steerTo = (x: number, z: number): void => {
    const diff = wrap(Math.atan2(x - p.pos.x, z - p.pos.z) - p.heading);
    steer = clamp(diff * 2.4, -1, 1);
    cap = 3.6 + (1 - Math.min(1, Math.abs(diff) / 1.1)) * 30; // slow right down for sharp turns
  };

  if (s.controls === 'full' || input.keySteering) {
    steer = input.steer;
    if (input.keySteering) tapTarget = null;
  } else if (s.controls === 'tap') {
    if (tapTarget) {
      const d = Math.hypot(tapTarget.x - p.pos.x, tapTarget.z - p.pos.z);
      if (d < 2.4) tapTarget = null;
      else {
        steerTo(tapTarget.x, tapTarget.z);
        throttle = Math.max(throttle, 1);
        cap = Math.min(cap, 3 + d * 1.6);
      }
    }
  } else if (target && throttle > 0) {
    // One Button: the vehicle follows the arrows by itself while Go is held.
    const arrive = step?.kind === 'hold' ? step.radius * 0.72 : 0;
    if (dist <= arrive) throttle = 0;
    else {
      const aim = flies || !path ? target : pointAlong(path, 7);
      steerTo(aim.x, aim.z);
      if (step?.kind === 'hold') cap = Math.min(cap, 3 + (dist - arrive) * 1.5);
    }
  }

  const top = (s.zippy ? 17 : 11.5) * (flies ? 1.25 : onRoad(p.pos, 4.4) ? 1 : 0.62);
  p.speed += throttle * top * 1.9 * dt;
  p.speed -= p.speed * (throttle === 0 ? 3.2 : 1.5) * dt;
  const limit = Math.min(top, cap);
  if (p.speed > limit) p.speed = Math.max(limit, p.speed - 40 * dt);
  p.speed = Math.max(p.speed, -top * 0.45);
  if (Math.abs(p.speed) < 0.06 && throttle === 0) p.speed = 0;
  p.heading = wrap(p.heading + steer * 2.1 * clamp(p.speed / 3, -1, 1) * dt);
  p.pos.x += Math.sin(p.heading) * p.speed * dt;
  p.pos.z += Math.cos(p.heading) * p.speed * dt;

  if (!flies) {
    const r = 1.5;
    for (const b of town.boxes) {
      if (p.pos.x < b.minX - r || p.pos.x > b.maxX + r || p.pos.z < b.minZ - r || p.pos.z > b.maxZ + r) continue;
      const push = [p.pos.x - (b.minX - r), b.maxX + r - p.pos.x, p.pos.z - (b.minZ - r), b.maxZ + r - p.pos.z];
      const k = push.indexOf(Math.min(...push));
      if (k === 0) p.pos.x = b.minX - r;
      else if (k === 1) p.pos.x = b.maxX + r;
      else if (k === 2) p.pos.z = b.minZ - r;
      else p.pos.z = b.maxZ + r;
      p.speed *= 0.86;
    }
    const round = (cx: number, cz: number, cr: number): void => {
      const dx = p.pos.x - cx;
      const dz = p.pos.z - cz;
      const d = Math.hypot(dx, dz);
      if (d < cr && d > 1e-4) {
        p.pos.x = cx + (dx / d) * cr;
        p.pos.z = cz + (dz / d) * cr;
        p.speed *= 0.9;
      }
    };
    for (const c of town.circles) round(c.x, c.z, c.r + 1.2);
    for (const car of traffic.cars) round(car.pos.x, car.pos.z, 2.6);
  }
  p.pos.x = clamp(p.pos.x, -BOUND, BOUND);
  p.pos.z = clamp(p.pos.z, -BOUND, BOUND);
  const alt = flies ? 13 : 0;
  p.pos.y += (alt - p.pos.y) * Math.min(1, dt * 1.6);

  const m = p.model;
  m.group.position.copy(p.pos);
  m.group.rotation.y = p.heading;
  for (const w of m.wheels) w.rotation.x += p.speed * dt * 1.8;
  const k = Math.abs(p.speed) / top;
  m.body.position.y = Math.sin(simTime * 16) * 0.025 * k;
  m.body.rotation.z = -steer * k * 0.05;
  m.body.rotation.x = flies ? k * 0.16 : 0;
  if (m.rotor) m.rotor.rotation.y += dt * 26;
  if (m.tailRotor) m.tailRotor.rotation.x += dt * 30;
  if (m.beacon) m.beacon.material.emissiveIntensity = 0.5 + (Math.sin(simTime * 9) > 0 ? 1.6 : 0) * (k > 0.05 || actionUsable ? 1 : 0.3);
  sfx.engine(k, flies);
}

function updateJob(dt: number): void {
  const p = player!;
  if (!job) return;
  job.update(dt, simTime);
  if (jobDone) {
    jobPause -= dt;
    if (jobPause <= 0) nextJob();
    return;
  }
  const step = job.steps[stepIndex];
  if (!step) return;
  const target = stepTarget(step, p.pos);
  const dist = target ? Math.hypot(target.x - p.pos.x, target.z - p.pos.z) : Infinity;
  const one = save.settings.controls === 'one';
  let inRange = false;
  let overall = stepIndex / job.steps.length;
  if (step.kind === 'sweep' && step.spots) {
    let cleared = 0;
    for (const s of step.spots) {
      if (!s.done && Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z) < step.radius) {
        s.done = true;
        sfx.step();
      }
      if (s.done) cleared++;
    }
    stepProgress = cleared / step.spots.length;
  } else {
    inRange = dist < step.radius;
    const active = inRange && (input.action || (one && input.go));
    if (active) {
      stepProgress += dt / Math.max(0.1, step.seconds);
      workTick -= dt;
      if (workTick <= 0) {
        sfx.work();
        workTick = 0.16;
      }
    }
    step.onTick?.(Math.min(1, stepProgress), active, dt, simTime);
  }
  overall += Math.min(1, stepProgress) / job.steps.length;
  actionUsable = inRange && !!step.action;
  ui.setJob(step.title, inRange ? (one ? `Hold The Big Button To ${step.action}` : `Hold ${step.action}`) : step.hint);
  ui.setProgress(overall);
  ui.setAction(actionUsable ? step.action : p.def.siren ? 'Siren' : 'Horn', actionUsable);

  if (stepProgress >= 1) {
    step.onDone?.();
    stepIndex++;
    stepProgress = 0;
    pathAge = 1;
    if (stepIndex < job.steps.length) {
      sfx.step();
    } else {
      jobDone = true;
      jobPause = 2.6;
      actionUsable = false;
      save.stars++;
      persist(save);
      ui.setStars(save.stars, true);
      ui.setProgress(1);
      const name = save.settings.kidName;
      const cheers = ['Well Done', 'Great Driving', 'Nice Work', 'Job Done'];
      const cheer = cheers[save.stars % cheers.length]!;
      ui.toast(name ? `${cheer}, ${name}!` : `${cheer}!`);
      ui.setJob(`${cheer}!`, 'Next Job Coming Up');
      ui.setAction(p.def.siren ? 'Siren' : 'Horn', false);
      burst.fire(p.pos);
      sfx.star();
      path = null;
    }
  }
}

// ---- per-frame update ---------------------------------------------------------
function update(dt: number): void {
  simTime += dt;
  const now = Date.now();

  if (mode === 'play' && player) {
    const step = currentStep();
    const target = stepTarget(step, player.pos);
    pathAge += dt;
    if (pathAge > 0.2) {
      pathAge = 0;
      path = target ? (player.def.flies ? [player.pos, target] : routePath(player.pos, target)) : null;
    }
    drive(dt, target, step);
    updateJob(dt);
    const far = target && step && Math.hypot(target.x - player.pos.x, target.z - player.pos.z) > step.radius * 0.8;
    arrows.update(far ? path : null, simTime);
    beacon.update(target && !jobDone ? target : null, step?.markerHeight ?? 2.4, simTime);

    save.usedMs += dt * 1000;
    persistIn -= dt;
    if (persistIn <= 0) {
      persistIn = 5;
      persist(save);
    }
    const phase = phaseFor(save.usedMs, save.settings.playMinutes, save.asleepUntil, now);
    if (phase === 'drowsy' && !drowsyTold) {
      drowsyTold = true;
      sfx.drowsy();
      ui.toast('Bedtime Soon. One More Job!', 4000);
    }
    if (phase === 'awake') drowsyTold = false;
    if (phase === 'asleep') enterSleep(false);
    env.nightTarget = phase === 'drowsy' ? 0.5 : env.userNight ? 1 : 0;
    blinkIn -= dt;
    if (blinkIn < -0.13) blinkIn = 2 + Math.random() * 3;
    setEyes(player.model.eyes, blinkIn < 0 ? 1 : 0);
  } else {
    arrows.update(null, simTime);
    beacon.update(null, 0, simTime);
    actionUsable = false;
  }

  if (mode === 'title') {
    env.nightTarget = env.userNight ? 1 : 0;
    if (phaseFor(save.usedMs, save.settings.playMinutes, save.asleepUntil, now) === 'asleep') {
      ui.show('none');
      enterSleep(true);
    }
  }

  if (mode === 'asleep') {
    env.nightTarget = 1;
    if (player) {
      player.shut = Math.min(1, player.shut + dt * 0.5);
      setEyes(player.model.eyes, player.shut);
      player.zzz?.update(simTime);
      player.speed = 0;
      if (player.model.rotor) player.model.rotor.rotation.y += dt * 26 * (1 - player.shut);
      player.pos.y += (0 - player.pos.y) * Math.min(1, dt * 0.8);
      player.model.group.position.copy(player.pos);
    }
    if (sleepShowIn >= 0) {
      sleepShowIn -= dt;
      if (sleepShowIn < 0) ui.showSleep(`Every Car Is Tucked In. ${wakeLabel(save.settings.napMinutes)}.`);
    }
    if (now >= save.asleepUntil) {
      clearPlayer();
      wake();
    }
  }

  // Tap marker
  tapRing.visible = !!tapTarget && mode === 'play';
  if (tapTarget) {
    tapRing.position.set(tapTarget.x, 0.25, tapTarget.z);
    tapRing.scale.setScalar(1 + 0.2 * Math.sin(simTime * 8));
  }

  const obstacles: THREE.Vector3[] = [];
  if (player && !player.def.flies) obstacles.push(player.pos);
  const st = currentStep();
  if (st && st.kind === 'hold') obstacles.push(st.pos);
  traffic.update(dt, obstacles);
  burst.update(dt);
  spray.update(simTime);
  updateEnv(dt);
  updateCamera(dt);
  weather.update(dt, camLook, simTime);
}

const DAY = new THREE.Color(PAL.skyDay);
const DUSK = new THREE.Color(PAL.skyDusk);
const NIGHT = new THREE.Color(PAL.skyNight);
const SUN_DAY = new THREE.Color(0xfff0d2);
const SUN_DUSK = new THREE.Color(0xffb26b);
const SUN_NIGHT = new THREE.Color(0x9fb4ff);
const HEMI_DAY = new THREE.Color(0xffffff);
const HEMI_NIGHT = new THREE.Color(0x8f9eff);
function updateEnv(dt: number): void {
  env.night += (env.nightTarget - env.night) * (1 - Math.exp(-dt * 0.9));
  const n = env.night;
  if (n < 0.5) {
    sky.lerpColors(DAY, DUSK, n * 2);
    sun.color.lerpColors(SUN_DAY, SUN_DUSK, n * 2);
  } else {
    sky.lerpColors(DUSK, NIGHT, (n - 0.5) * 2);
    sun.color.lerpColors(SUN_DUSK, SUN_NIGHT, (n - 0.5) * 2);
  }
  const wet = weather.kind === 'sun' ? 0 : 0.14;
  if (wet) sky.lerp(new THREE.Color(0xa9b7c6), wet * 2.2 * (1 - n));
  scene.fog!.color.copy(sky);
  sun.intensity = 2.3 - n * 1.55 - wet * 3;
  hemi.intensity = 1.75 - n * 0.8;
  hemi.color.lerpColors(HEMI_DAY, HEMI_NIGHT, n);
  const glow = THREE.MathUtils.smoothstep(n, 0.3, 0.85);
  town.setNight(glow);
  starMat.opacity = THREE.MathUtils.smoothstep(n, 0.55, 1) * 0.95;
  moonMat.opacity = THREE.MathUtils.smoothstep(n, 0.5, 0.95);
  headlamp.intensity = player ? glow * 26 : 0;
  for (const c of clouds.children) {
    c.position.x += dt * 1.6;
    if (c.position.x > 280) c.position.x = -280;
  }
  moon.position.set(camLook.x - 190, 150, camLook.z - 320);
}

function updateCamera(dt: number): void {
  const p = player;
  if (!p) {
    const a = simTime * 0.045 + 0.6;
    camGoal.set(Math.sin(a) * 118, 62, Math.cos(a) * 118);
    camLook.set(0, 0, 6);
  } else if (mode === 'asleep') {
    const a = simTime * 0.12;
    camGoal.set(p.pos.x + Math.sin(a) * 17, p.pos.y + 11, p.pos.z + Math.cos(a) * 17);
    camLook.set(p.pos.x, p.pos.y - 0.5, p.pos.z);
  } else if (camMode === 'sky') {
    camGoal.set(p.pos.x, p.pos.y + 62, p.pos.z + 40);
    camLook.set(p.pos.x, p.pos.y, p.pos.z - 2);
  } else {
    camHeading += wrap(p.heading - camHeading) * (1 - Math.exp(-dt * 2.2));
    const back = 25;
    camGoal.set(p.pos.x - Math.sin(camHeading) * back, p.pos.y + 30, p.pos.z - Math.cos(camHeading) * back);
    camLook.set(p.pos.x + Math.sin(camHeading) * 4, p.pos.y + 1, p.pos.z + Math.cos(camHeading) * 4);
  }
  if (camSnap) {
    camera.position.copy(camGoal);
    camSnap = false;
  } else camera.position.lerp(camGoal, 1 - Math.exp(-dt * (p ? 4.5 : 2)));
  camera.lookAt(camLook);

  const focus = p ? tmp.copy(p.pos).project(camera).y * 0.5 + 0.5 : 0.42;
  for (const t of tilts) {
    t.uniforms.uFocus!.value = clamp(focus, 0.25, 0.7);
    t.uniforms.uBand!.value = p ? 0.17 : 0.14;
  }

  const anchor = p ? p.pos : camLook;
  sun.position.set(anchor.x + 46, 84, anchor.z + 34);
  sun.target.position.set(anchor.x, 0, anchor.z);
  if (p) {
    headlamp.position.set(p.pos.x, p.pos.y + 2.2, p.pos.z);
    headlamp.target.position.set(p.pos.x + Math.sin(p.heading) * 12, 0, p.pos.z + Math.cos(p.heading) * 12);
  }
}

// ---- minimap ---------------------------------------------------------------------
const mapCanvas = document.getElementById('minimap') as HTMLCanvasElement;
const map2d = mapCanvas.getContext('2d')!;
const hex = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
function drawMap(): void {
  const p = player;
  if (!p || mode !== 'play') return;
  const g = map2d;
  const S = 240;
  const k = S / 2 / 92;
  const mx = (x: number): number => S / 2 + x * k;
  g.fillStyle = hex(PAL.grass);
  g.fillRect(0, 0, S, S);
  g.strokeStyle = hex(PAL.road);
  g.lineWidth = 7.5;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const c = mx(lineAt(i));
    g.moveTo(c, mx(lineAt(0)));
    g.lineTo(c, mx(lineAt(6)));
    g.moveTo(mx(lineAt(0)), c);
    g.lineTo(mx(lineAt(6)), c);
  }
  g.stroke();
  const st = currentStep();
  const target = stepTarget(st, p.pos);
  if (target) {
    const pulse = 15 + Math.sin(simTime * 6) * 4;
    g.fillStyle = '#ffdf3a';
    g.strokeStyle = hex(PAL.ink);
    g.lineWidth = 5;
    g.beginPath();
    g.arc(mx(target.x), mx(target.z), pulse, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }
  g.save();
  g.translate(mx(p.pos.x), mx(p.pos.z));
  g.rotate(-p.heading);
  g.fillStyle = hex(PAL.tangerine);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 6;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(0, 22);
  g.lineTo(15, -15);
  g.lineTo(0, -7);
  g.lineTo(-15, -15);
  g.closePath();
  g.stroke();
  g.fill();
  g.restore();
}

// ---- main loop ---------------------------------------------------------------------
let last = performance.now();
let slowFor = 0;
let renderOn = true;
let frame = 0;
function loop(nowMs: number): void {
  requestAnimationFrame(loop);
  const real = (nowMs - last) / 1000;
  last = nowMs;
  if (document.hidden || real <= 0) return;
  update(Math.min(real, 0.1));
  if (++frame % 3 === 0) drawMap();
  if (!renderOn) return;
  composer.render();
  // Step quality down on devices that cannot keep up.
  if (!qualityLocked && quality < 2) {
    slowFor = real > 0.036 ? slowFor + real : Math.max(0, slowFor - real * 2);
    if (slowFor > 2.5) {
      quality++;
      slowFor = 0;
      if (quality === 2) {
        sun.shadow.mapSize.set(1024, 1024);
        sun.shadow.map?.dispose();
        sun.shadow.map = null;
      }
      resize();
    }
  }
}

async function boot(): Promise<void> {
  try {
    await Promise.race([
      Promise.all([document.fonts.load('700 64px "Baloo 2"'), document.fonts.load('700 16px "Nunito"')]),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch {
    // Fonts are a nicety. System fonts take over if they do not load.
  }
  thumbs = renderThumbs();
  resize();
  ui.buildGarage(thumbs);
  ui.applySettings();
  ui.setStars(save.stars);
  ui.show('title');
  ui.loaded();
  window.addEventListener('pagehide', () => persist(save));
  requestAnimationFrame(loop);
}

// Small hook so the automated browser test can drive the game faster than real time.
(window as unknown as { __tuckaway: unknown }).__tuckaway = {
  state: () => ({
    mode,
    vehicle: player?.def.id ?? null,
    stars: save.stars,
    step: stepIndex,
    steps: job?.steps.length ?? 0,
    jobDone,
    usedMs: save.usedMs,
    night: env.night,
    quality,
    gate: ui.gateSolution,
    pos: player ? [player.pos.x, player.pos.y, player.pos.z] : null,
  }),
  advance: (seconds: number, held: { go?: boolean; action?: boolean; back?: boolean } = {}) => {
    input.forced = held;
    for (let t = 0; t < seconds; t += 1 / 30) update(1 / 30);
    input.forced = {};
  },
  patchSave: (patch: { usedMs?: number; settings?: Partial<typeof save.settings> }) => {
    if (typeof patch.usedMs === 'number') save.usedMs = patch.usedMs;
    Object.assign(save.settings, patch.settings ?? {});
    persist(save);
    ui.applySettings();
  },
  setRender: (on: boolean) => {
    renderOn = on;
  },
  lockQuality: () => {
    qualityLocked = true;
  },
  setCamera: (m: 'chase' | 'sky') => {
    camMode = m;
  },
};

void boot();
