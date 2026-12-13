import { VEHICLES, type VehicleId } from './config';
import { cleanName, NAP_OPTIONS, PLAY_OPTIONS, type ControlMode, type Save } from './settings';
import { UNTIL_MORNING } from './sleep';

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
}

/** Everything that is plain HTML: title screen, HUD, sleep screen, grown-up panel. */
export class Ui {
  private toastTimer = 0;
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
      const img = document.createElement('img');
      img.src = thumbs[v.id];
      img.alt = '';
      img.draggable = false;
      const name = document.createElement('b');
      name.textContent = v.name;
      const blurb = document.createElement('small');
      blurb.textContent = v.blurb;
      b.append(img, name, blurb);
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
    const chip = $('timeChip');
    if (s.playMinutes <= 0) chip.textContent = 'No Time Limit';
    else {
      const left = Math.max(1, Math.ceil((s.playMinutes * 60_000 - this.save.usedMs) / 60_000));
      chip.textContent = `${left} ${left === 1 ? 'Minute' : 'Minutes'} Of Play Left`;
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
  applySettings(thumb?: string): void {
    const s = this.save.settings;
    const hud = $('hud');
    hud.classList.toggle('mode-one', s.controls === 'one');
    hud.classList.toggle('mode-tap', s.controls === 'tap');
    hud.classList.toggle('mode-full', s.controls === 'full');
    hud.classList.toggle('big', s.bigButtons);
    $('toolSound').classList.toggle('is-off', !s.sound);
    if (thumb) $<HTMLImageElement>('jobIcon').src = thumb;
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
    $<HTMLButtonElement>('resetStars').disabled = this.save.stars === 0;
  }
}
