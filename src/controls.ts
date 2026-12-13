export type HoldName = 'left' | 'right' | 'go' | 'back' | 'action';

/** Keyboard and on-screen buttons folded into one small state object. */
export class Input {
  private readonly keys = new Set<string>();
  private readonly held: Record<HoldName, boolean> = { left: false, right: false, go: false, back: false, action: false };
  /** Set by tests to drive the game without real pointer events. */
  forced: Partial<Record<HoldName, boolean>> = {};
  enabled = true;
  onFirstGesture: (() => void) | null = null;
  onActionDown: (() => void) | null = null;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.gesture();
      if (!e.repeat && e.key === ' ') this.onActionDown?.();
      this.keys.add(e.key.toLowerCase());
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => document.hidden && this.releaseAll());
  }

  private gesture(): void {
    this.onFirstGesture?.();
  }

  releaseAll(): void {
    this.keys.clear();
    for (const k of Object.keys(this.held) as HoldName[]) this.held[k] = false;
  }

  /** Make a button act as a held control for as long as a finger or mouse is on it. */
  bindHold(el: HTMLElement, name: HoldName): void {
    const down = (e: PointerEvent): void => {
      e.preventDefault();
      this.gesture();
      el.setPointerCapture?.(e.pointerId);
      this.held[name] = true;
      el.classList.add('is-down');
      if (name === 'action') this.onActionDown?.();
    };
    const up = (): void => {
      this.held[name] = false;
      el.classList.remove('is-down');
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private key(...names: string[]): boolean {
    return names.some((n) => this.keys.has(n));
  }
  private on(name: HoldName): boolean {
    return this.enabled && (this.held[name] || !!this.forced[name]);
  }

  get go(): boolean {
    return this.on('go') || (this.enabled && this.key('arrowup', 'w'));
  }
  get back(): boolean {
    return this.on('back') || (this.enabled && this.key('arrowdown', 's'));
  }
  get action(): boolean {
    return this.on('action') || (this.enabled && this.key(' '));
  }
  /** +1 is left, -1 is right. */
  get steer(): number {
    if (!this.enabled) return 0;
    const l = this.held.left || this.key('arrowleft', 'a') ? 1 : 0;
    const r = this.held.right || this.key('arrowright', 'd') ? 1 : 0;
    return l - r;
  }
  /** True while someone is steering by hand with the keyboard, whatever the control mode. */
  get keySteering(): boolean {
    return this.enabled && this.key('arrowleft', 'a', 'arrowright', 'd');
  }
}
