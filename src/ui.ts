import { VEHICLES, type VehicleId } from './config';
import { cleanName, NAP_OPTIONS, PLAY_OPTIONS, type ControlMode, type Save } from './settings';
import { UNTIL_MORNING } from './sleep';
import { collectedCount, jobsForVehicle, STICKERS, type StickerId } from './stickers';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

export type ToolName = 'weather' | 'time' | 'camera' | 'sound' | 'home';

export interface UiHooks {
  onPick(id: VehicleId): void;
  onTool(name: ToolName): void;
  /** A grown-up changed something. Persist and re-apply. */
  onSettings(): void;
  onWake(): void;
  onResetStars(): void;
  onGesture(): void;
  isAsleep(): boolean;
  stickerArt(): Record<StickerId, string>;
  /** A small click sound for taps that do nothing else. */
  onTap(): void;
}

export interface Reward {
  art: string;
  cheer: string;
  sticker: string;
  isNew: boolean;
  seconds: number;
}

const CONFETTI_PIECES = 30;
const CONFETTI_COLOURS = ['#ff8a3d', '#ffd45e', '#1fa89a', '#e0567a', '#7b8ff0', '#fff6e4'];
const REWARD_FADE_MS = 320;
const CONFETTI_ANGLE_JITTER = 0.3;
const CONFETTI_MIN_REACH_PX = 130;
const CONFETTI_REACH_SPREAD_PX = 120;

/** Everything that is plain HTML: title screen, HUD, sleep screen, grown-up panel. */
export class Ui {
  private toastTimer = 0;
  private rewardTimer = 0;
  private lastJob = '';
  private gateAnswer = 0;
  private gateTyped = '';
  private gateMisses = 0;
  private gateThen: (() => void) | null = null;

  constructor(private readonly save: Save, private readonly hooks: UiHooks) {
    const tools: [string, ToolName][] = [
      ['toolWeather', 'weather'],
      ['toolTime', 'time'],
      ['toolCamera', 'camera'],
      ['toolSound', 'sound'],
      ['toolHome', 'home'],
    ];
    for (const [id, name] of tools) {
      $(id).addEventListener('click', () => {
        hooks.onGesture();
        hooks.onTool(name);
      });
    }
    $('openGrown').addEventListener('click', () => this.askGrownUp(() => this.openGrown()));
    $('openBook').addEventListener('click', () => {
      hooks.onGesture();
      this.openBook();
    });
    $('bookDone').addEventListener('click', () => ($('book').hidden = true));
    $('sleepGrown').addEventListener('click', () => this.askGrownUp(() => this.openGrown()));
    $('gateCancel').addEventListener('click', () => ($('gate').hidden = true));
    $('grownDone').addEventListener('click', () => this.closeGrown());
    $('wakeBtn').addEventListener('click', () => {
      hooks.onWake();
      this.closeGrown();
    });
    $('resetStars').addEventListener('click', () => {
      hooks.onResetStars();
      this.renderGrown();
    });
    const name = $<HTMLInputElement>('setName');
    name.addEventListener('input', () => {
      this.save.settings.kidName = cleanName(name.value);
      hooks.onSettings();
    });
    name.addEventListener('blur', () => (name.value = this.save.settings.kidName));
    this.buildKeypad();
    document.addEventListener('contextmenu', (e) => {
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    });
    // iOS Safari ignores user-scalable=no, so pinch and double-tap zoom are blocked here.
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    this.buildConfetti();
  }

  // ---- title ------------------------------------------------------------
  buildGarage(thumbs: Record<VehicleId, string>): void {
    const garage = $('garage');
    garage.replaceChildren();
    for (const v of VEHICLES) {
      if (!this.save.settings.garage[v.id]) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'vcard';
      b.dataset.vehicle = v.id;
      b.style.setProperty('--v', v.colour);
      const img = document.createElement('img');
      img.src = thumbs[v.id];
      img.alt = '';
      img.draggable = false;
      const name = document.createElement('b');
      name.textContent = v.name;
      const blurb = document.createElement('small');
      blurb.textContent = v.blurb;
      b.append(img, name, blurb);
      const jobs = jobsForVehicle(this.save.stickers, v.id);
      if (jobs > 0) {
        const badge = document.createElement('i');
        badge.className = 'vbadge';
        badge.textContent = String(jobs);
        badge.setAttribute('aria-label', `${jobs} Jobs Done`);
        b.append(badge);
      }
      b.addEventListener('click', () => {
        this.hooks.onGesture();
        this.hooks.onPick(v.id);
      });
      garage.append(b);
    }
  }

  refreshTitle(): void {
    const s = this.save.settings;
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
    $('greeting').textContent = s.kidName ? `${hello}, ${s.kidName}` : hello;
    $('pickLine').textContent = 'Pick A Vehicle';
    $('titleStars').textContent = String(this.save.stars);
    $('bookCount').textContent = `${collectedCount(this.save.stickers)}/${STICKERS.length}`;
    if (s.playMinutes <= 0) {
      $('timeLeft').textContent = '';
      $('timeLabel').textContent = 'No Time Limit';
    } else {
      const left = Math.max(1, Math.ceil((s.playMinutes * 60_000 - this.save.usedMs) / 60_000));
      $('timeLeft').textContent = String(left);
      $('timeLabel').textContent = left === 1 ? 'Minute Left' : 'Minutes Left';
    }
  }

  show(which: 'title' | 'hud' | 'none'): void {
    $('title').hidden = which !== 'title';
    $('hud').hidden = which !== 'hud';
    if (which === 'title') this.refreshTitle();
  }
  loaded(): void {
    $('loading').classList.add('is-gone');
    window.setTimeout(() => ($('loading').hidden = true), 600);
  }

  // ---- HUD --------------------------------------------------------------
  /** Tint the HUD with the vehicle being driven and show its picture on the job card. */
  setVehicle(thumb: string, colour: string): void {
    $<HTMLImageElement>('jobIcon').src = thumb;
    $('hud').style.setProperty('--v', colour);
  }
  applySettings(): void {
    const s = this.save.settings;
    const hud = $('hud');
    hud.classList.toggle('mode-one', s.controls === 'one');
    hud.classList.toggle('mode-tap', s.controls === 'tap');
    hud.classList.toggle('mode-full', s.controls === 'full');
    hud.classList.toggle('big', s.bigButtons);
    $('toolSound').classList.toggle('is-off', !s.sound);
  }
  setAsleep(on: boolean): void {
    $('hud').classList.toggle('asleep', on);
  }
  setToolOn(tool: 'toolTime' | 'toolWeather' | 'toolCamera', on: boolean): void {
    $(tool).classList.toggle('is-on', on);
  }
  setStars(n: number, pop = false): void {
    $('starCount').textContent = String(n);
    if (pop) {
      const chip = $('starCount').parentElement!;
      chip.classList.remove('pop');
      void chip.offsetWidth;
      chip.classList.add('pop');
    }
  }
  setJob(title: string, hint: string): void {
    $('jobHint').textContent = hint;
    if (title === this.lastJob) return;
    this.lastJob = title;
    $('jobTitle').textContent = title;
    const pill = $('jobPill');
    pill.classList.remove('swap');
    void pill.offsetWidth;
    pill.classList.add('swap');
  }
  setProgress(p: number): void {
    $('jobBar').style.width = `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`;
  }
  /** label is what the action button does right now; ready means the vehicle is close enough to use it. */
  setAction(label: string, ready: boolean): void {
    const one = this.save.settings.controls === 'one';
    $('actionLabel').textContent = label;
    $('btnAction').classList.toggle('ready', ready && !one);
    $('goLabel').textContent = one && ready ? label : 'Go';
    $('btnGo').classList.toggle('ready', ready && one);
  }
  toast(text: string, ms = 2200): void {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('is-on');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.remove('is-on'), ms);
  }

  reward(r: Reward): void {
    const box = $('reward');
    $<HTMLImageElement>('rewardArt').src = r.art;
    $('rewardCheer').textContent = r.cheer;
    $('rewardName').textContent = r.sticker;
    $('rewardNew').hidden = !r.isNew;
    box.classList.remove('is-leaving');
    box.hidden = false;
    // Restart the CSS animations on every reward.
    box.classList.remove('is-on');
    void box.offsetWidth;
    box.classList.add('is-on');
    window.clearTimeout(this.rewardTimer);
    this.rewardTimer = window.setTimeout(() => {
      box.classList.add('is-leaving');
      this.rewardTimer = window.setTimeout(() => (box.hidden = true), REWARD_FADE_MS);
    }, r.seconds * 1000 - REWARD_FADE_MS);
  }
  private buildConfetti(): void {
    const layer = $('confetti');
    for (let i = 0; i < CONFETTI_PIECES; i++) {
      const piece = document.createElement('i');
      const angle = (i / CONFETTI_PIECES) * Math.PI * 2 + Math.random() * CONFETTI_ANGLE_JITTER;
      const reach = CONFETTI_MIN_REACH_PX + Math.random() * CONFETTI_REACH_SPREAD_PX;
      piece.style.setProperty('--x', `${Math.cos(angle) * reach}px`);
      piece.style.setProperty('--y', `${Math.sin(angle) * reach * 0.8 + 60}px`);
      piece.style.setProperty('--r', `${Math.round(Math.random() * 720 - 360)}deg`);
      piece.style.setProperty('--c', CONFETTI_COLOURS[i % CONFETTI_COLOURS.length]!);
      piece.style.setProperty('--d', `${Math.round(Math.random() * 120)}ms`);
      layer.append(piece);
    }
  }

  // ---- sticker book -----------------------------------------------------
  private openBook(): void {
    const counts = this.save.stickers;
    const art = this.hooks.stickerArt();
    const grid = $('bookGrid');
    grid.replaceChildren();
    for (const s of STICKERS) {
      const have = counts[s.id];
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = have > 0 ? 'slot is-got' : 'slot';
      const img = document.createElement('img');
      img.src = art[s.id];
      img.alt = '';
      img.draggable = false;
      const label = document.createElement('b');
      label.textContent = have > 0 ? s.name : (VEHICLES.find((v) => v.id === s.vehicle)?.name ?? '');
      slot.append(img, label);
      slot.setAttribute('aria-label', have > 0 ? `${s.name}, ${have} Collected` : `Not Found Yet. Play The ${label.textContent}`);
      if (have > 1) {
        const n = document.createElement('i');
        n.className = 'slot-count';
        n.textContent = `×${have}`;
        slot.append(n);
      }
      slot.addEventListener('click', () => {
        this.hooks.onTap();
        slot.classList.remove('wiggle');
        void slot.offsetWidth;
        slot.classList.add('wiggle');
      });
      grid.append(slot);
    }
    $('bookTally').textContent = `${collectedCount(counts)} Of ${STICKERS.length}`;
    $('book').hidden = false;
  }

  // ---- asleep -----------------------------------------------------------
  showSleep(line: string): void {
    $('sleepLine').textContent = line;
    $('sleep').hidden = false;
  }
  hideSleep(): void {
    $('sleep').hidden = true;
  }

  // ---- grown-up gate ----------------------------------------------------
  private buildKeypad(): void {
    const pad = $('keypad');
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'OK'];
    for (const k of keys) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = k;
      if (k === 'OK') b.className = 'ok';
      b.addEventListener('click', () => this.gateKey(k));
      pad.append(b);
    }
  }
  private newQuestion(): void {
    const a = 3 + Math.floor(Math.random() * 7);
    const b = 3 + Math.floor(Math.random() * 7);
    this.gateAnswer = a * b;
    this.gateTyped = '';
    $('gateQ').textContent = `${a} × ${b}`;
    $('gateOut').textContent = '';
  }
  /** A small sum keeps little fingers out of the settings. */
  askGrownUp(then: () => void): void {
    this.gateThen = then;
    this.gateMisses = 0;
    this.newQuestion();
    $('gate').hidden = false;
  }
  private gateKey(k: string): void {
    const out = $('gateOut');
    if (k === 'Clear') this.gateTyped = '';
    else if (k === 'OK') {
      if (Number(this.gateTyped) === this.gateAnswer && this.gateTyped !== '') {
        $('gate').hidden = true;
        this.gateThen?.();
        return;
      }
      this.gateMisses++;
      out.classList.remove('is-wrong');
      void out.offsetWidth;
      out.classList.add('is-wrong');
      if (this.gateMisses >= 3) {
        $('gate').hidden = true;
        return;
      }
      this.newQuestion();
      return;
    } else if (this.gateTyped.length < 3) this.gateTyped += k;
    out.textContent = this.gateTyped;
  }
  /** Used by the automated tests. */
  get gateSolution(): number {
    return this.gateAnswer;
  }

  // ---- grown-up panel ---------------------------------------------------
  openGrown(): void {
    this.renderGrown();
    $('grown').hidden = false;
  }
  private closeGrown(): void {
    $('grown').hidden = true;
    this.hooks.onSettings();
    this.refreshTitle();
  }
  private seg<T>(id: string, options: [T, string, string?][], current: T, set: (v: T) => void): void {
    const box = $(id);
    box.replaceChildren();
    for (const [value, label, note] of options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(value === current));
      b.textContent = label;
      if (note) {
        const sm = document.createElement('small');
        sm.textContent = note;
        b.append(sm);
      }
      b.addEventListener('click', () => {
        set(value);
        this.hooks.onSettings();
        this.renderGrown();
      });
      box.append(b);
    }
  }
  private renderGrown(): void {
    const s = this.save.settings;
    $<HTMLInputElement>('setName').value = s.kidName;
    this.seg('setPlay', PLAY_OPTIONS.map((m) => [m, m === 0 ? 'Off' : `${m} Min`] as [number, string]), s.playMinutes, (v) => (s.playMinutes = v));
    const used = Math.floor(this.save.usedMs / 60_000);
    $('playNote').textContent =
      s.playMinutes > 0 ? `Played So Far: ${used} Of ${s.playMinutes} Minutes. Then The Sun Sets And The Game Locks.` : 'No Limit. The Town Never Goes To Sleep.';
    this.seg(
      'setNap',
      NAP_OPTIONS.map((m) => [m, m === UNTIL_MORNING ? 'Until Morning' : m === 60 ? '1 Hour' : `${m} Min`] as [number, string]),
      s.napMinutes,
      (v) => (s.napMinutes = v),
    );
    this.seg<ControlMode>(
      'setControls',
      [
        ['one', 'One Button', 'Hold Go. It Steers Itself.'],
        ['tap', 'Tap To Drive', 'Tap A Spot On The Road.'],
        ['full', 'Full Steering', 'Left, Right, Go, Back.'],
      ],
      s.controls,
      (v) => (s.controls = v),
    );
    this.seg('setSpeed', [[false, 'Gentle'], [true, 'Zippy']] as [boolean, string][], s.zippy, (v) => (s.zippy = v));
    this.seg('setGraphics', [[false, 'Detailed'], [true, 'Battery Saver']] as [boolean, string][], s.lowPower, (v) => (s.lowPower = v));
    this.seg('setSize', [[false, 'Regular'], [true, 'Big']] as [boolean, string][], s.bigButtons, (v) => (s.bigButtons = v));
    const chips = $('setGarage');
    chips.replaceChildren();
    for (const v of VEHICLES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = v.name;
      b.setAttribute('aria-pressed', String(s.garage[v.id]));
      b.addEventListener('click', () => {
        const onCount = VEHICLES.filter((x) => s.garage[x.id]).length;
        if (s.garage[v.id] && onCount <= 1) return; // keep at least one vehicle
        s.garage[v.id] = !s.garage[v.id];
        this.hooks.onSettings();
        this.renderGrown();
      });
      chips.append(b);
    }
    const asleep = this.hooks.isAsleep();
    const wake = $<HTMLButtonElement>('wakeBtn');
    wake.textContent = asleep ? 'Wake The Town' : 'Restart Play Time';
    wake.disabled = !asleep && this.save.usedMs < 1000;
    $<HTMLButtonElement>('resetStars').disabled = this.save.stars === 0 && collectedCount(this.save.stickers) === 0;
  }
}
