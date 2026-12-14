import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { PAL } from './config';
import { TiltShiftShader } from './fx';

/**
 * Highest pixel ratio at each quality level. Retina screens step 2x, 1.5x, 1x before losing detail,
 * then the last level also drops the blur and halves the shadow map.
 */
const PIXEL_RATIO_BY_LEVEL = [2, 1.5, 1, 1];
export const QUALITY_FULL = 0;
export const QUALITY_LOWEST = PIXEL_RATIO_BY_LEVEL.length - 1;
/** Menus may drop to 1x but keep the blur that makes the town look like a toy model. */
export const QUALITY_MENU_FLOOR = QUALITY_LOWEST - 1;

const EXPOSURE = 1.02;
const FOG_NEAR = 110;
const FOG_FAR = 360;
const CAMERA_FOV = 36;
const CAMERA_FOV_TALL = 50;
const CAMERA_NEAR = 0.5;
const CAMERA_FAR = 700;
const HEMI_GROUND = 0xeadfc2;
const HEMI_INTENSITY = 1.75;
const SUN_COLOUR = 0xfff0d2;
const SUN_INTENSITY = 2.3;
const SHADOW_SIZE = 2048;
const SHADOW_SIZE_LOW = 1024;
const SHADOW_REACH = 62;
const SHADOW_FAR = 260;
const SHADOW_BIAS = -0.0005;
const SHADOW_NORMAL_BIAS = 0.05;
const HEADLAMP_COLOUR = 0xffe9b0;
const HEADLAMP_RANGE = 46;
const HEADLAMP_ANGLE = 0.62;
const HEADLAMP_PENUMBRA = 0.7;
const SECOND_TILT_PHASE = 1.3;
const SECOND_TILT_SATURATION = 1.16;
/** Tilt-shift blur strength scales with screen height in device pixels. */
const BLUR_PER_PIXEL = 1 / 82;
/** A frame slower than this (50 fps) counts as slow. iOS holds a struggling page at a steady 30 fps, so the bar must sit above 33 ms frames. */
const SLOW_FRAME_SECONDS = 0.02;
/** Seconds of sustained slow frames before quality steps down. */
const SLOW_BUDGET_SECONDS = 2.5;
/** Fast frames pay back the slow budget at twice the rate it fills. */
const RECOVERY_RATE = 2;

/** Renderer, scene, camera, lights and post-processing, plus the quality ladder that keeps older iPads smooth. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly skyColour = new THREE.Color(PAL.skyDay);
  readonly camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, CAMERA_NEAR, CAMERA_FAR);
  readonly hemi = new THREE.HemisphereLight(0xffffff, HEMI_GROUND, HEMI_INTENSITY);
  readonly sun = new THREE.DirectionalLight(SUN_COLOUR, SUN_INTENSITY);
  readonly headlamp = new THREE.SpotLight(HEADLAMP_COLOUR, 0, HEADLAMP_RANGE, HEADLAMP_ANGLE, HEADLAMP_PENUMBRA, 1);
  readonly composer: EffectComposer;
  readonly tilts = [new ShaderPass(TiltShiftShader), new ShaderPass(TiltShiftShader)];
  quality = QUALITY_FULL;
  /** Set by the Battery Saver setting or the test hook; stops automatic changes. */
  private locked = false;
  private slowFor = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = EXPOSURE;

    this.scene.background = this.skyColour;
    this.scene.fog = new THREE.Fog(this.skyColour, FOG_NEAR, FOG_FAR);
    this.camera.position.set(0, 60, 110);

    const sun = this.sun;
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    sun.shadow.camera.left = -SHADOW_REACH;
    sun.shadow.camera.right = SHADOW_REACH;
    sun.shadow.camera.top = SHADOW_REACH;
    sun.shadow.camera.bottom = -SHADOW_REACH;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = SHADOW_FAR;
    sun.shadow.bias = SHADOW_BIAS;
    sun.shadow.normalBias = SHADOW_NORMAL_BIAS;
    this.scene.add(this.hemi, sun, sun.target, this.headlamp, this.headlamp.target);

    const samples = 4;
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { samples, type: THREE.HalfFloatType }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const [first, second] = this.tilts as [ShaderPass, ShaderPass];
    first.uniforms.uPhase!.value = 0;
    second.uniforms.uPhase!.value = SECOND_TILT_PHASE;
    second.uniforms.uSaturation!.value = SECOND_TILT_SATURATION;
    for (const t of this.tilts) this.composer.addPass(t);
    this.composer.addPass(new OutputPass());
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, PIXEL_RATIO_BY_LEVEL[this.quality]!);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    for (const t of this.tilts) {
      (t.uniforms.uTexel!.value as THREE.Vector2).set(1 / (w * pr), 1 / (h * pr));
      t.uniforms.uStrength!.value = h * pr * BLUR_PER_PIXEL;
    }
    // On slow devices keep one cheap pass for colour and drop the blur.
    const lowest = this.quality >= QUALITY_LOWEST;
    this.tilts[0]!.enabled = !lowest;
    if (lowest) this.tilts[1]!.uniforms.uStrength!.value = 0;
    this.camera.aspect = w / h;
    // Pull back a little on tall, narrow screens so the road ahead stays in view.
    this.camera.fov = w / h < 1 ? CAMERA_FOV_TALL : CAMERA_FOV;
    this.camera.updateProjectionMatrix();
  }

  /** Battery Saver pins the cheapest look; turning it off hands control back to the automatic ladder. */
  setLowPower(on: boolean): void {
    if (on === this.locked) return;
    this.locked = on;
    this.slowFor = 0;
    this.setQuality(on ? QUALITY_LOWEST : QUALITY_FULL);
  }

  lockQuality(): void {
    this.locked = true;
  }

  /** Draws a frame, and steps quality down after sustained slow frames, but never past `floor`. */
  render(realSeconds: number, floor: number): void {
    this.composer.render();
    if (this.locked || this.quality >= floor) return;
    const slow = realSeconds > SLOW_FRAME_SECONDS;
    this.slowFor = slow ? this.slowFor + realSeconds : Math.max(0, this.slowFor - realSeconds * RECOVERY_RATE);
    if (this.slowFor > SLOW_BUDGET_SECONDS) {
      this.slowFor = 0;
      this.setQuality(this.quality + 1);
    }
  }

  private setQuality(level: number): void {
    const shadowSize = level >= QUALITY_LOWEST ? SHADOW_SIZE_LOW : SHADOW_SIZE;
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.quality = level;
    this.resize();
  }
}
