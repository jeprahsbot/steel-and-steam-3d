// How hard the computer works. Only as many frames are drawn as the moment needs: many while the map
// is being moved, fewer while trains simply run, next to none while nothing moves. The rules are not
// affected: the game's clock runs on real time whatever is drawn.
// (The idea and the three pictures come from the pirates game, Weather Gage, build 17.)

export type Picture = 'auto' | 'cool' | 'even' | 'fine';

interface Look {
  /** Most frames a second: [while the map moves, while trains just run]. */
  fps: [number, number];
  /** Most dots drawn for each point on the screen. */
  sharp: number;
  /** Size of the shadow map. */
  shadow: number;
}

const LOOKS: Record<Exclude<Picture, 'auto'>, Look> = {
  cool: { fps: [30, 20], sharp: 1.25, shadow: 2048 },
  even: { fps: [60, 30], sharp: 1.5, shadow: 4096 },
  fine: { fps: [60, 60], sharp: 2, shadow: 4096 },
};

export const PICTURE_NAMES: Record<Picture, string> = { auto: 'Automatic', cool: 'Cool', even: 'Balanced', fine: 'Fine' };
export const PICTURE_TEXT: Record<Picture, string> = {
  auto: 'Balanced when plugged in, Cool on battery.',
  cool: 'Longest battery life: a little softer, and motion is less smooth.',
  even: 'Smooth when you move the map, lighter work when you just watch.',
  fine: 'Sharpest and smoothest. Uses the most battery.',
};

const KEY = 'steel-and-steam-3d:picture';
/** Frames a second when nothing on the map moves. */
const STILL = 1;
/** Frames a second at most when another window is in front. */
const BEHIND = 20;
/** How long after the last touch the map is still taken to be in use, in ms. */
const LINGER = 1200;

interface Battery extends EventTarget {
  charging: boolean;
}

export class Power {
  picture: Picture = 'auto';
  /** True on battery, false on mains, null when the browser won't say (Safari and Firefox). */
  onBattery: boolean | null = null;
  private pushed = -1e9;
  private moved = -1e9;
  private drawnAt = -1e9;
  /** What the last drawn frame was meant to take, in ms. */
  due = 1000 / 60;

  /** `apply` is called when the sharpness or the shadows should change. */
  constructor(private apply: (look: Look) => void) {
    try {
      const v = localStorage.getItem(KEY);
      if (v && v in PICTURE_NAMES) this.picture = v as Picture;
    } catch {
      // Not remembered, then.
    }
    const push = (): void => void (this.pushed = performance.now());
    for (const e of ['pointerdown', 'pointerup', 'wheel', 'keydown', 'keyup', 'resize', 'focus'] as const) window.addEventListener(e, push, { passive: true, capture: true });
    window.addEventListener('pointermove', (e) => {
      if (e.buttons) push();
      else this.moved = performance.now();
    }, { passive: true, capture: true });
    const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    nav.getBattery?.().then((b) => {
      const read = (): void => {
        this.onBattery = !b.charging;
        this.apply(this.look);
      };
      b.addEventListener('chargingchange', read);
      read();
    }).catch(() => undefined);
    this.apply(this.look);
  }

  get look(): Look {
    return LOOKS[this.picture === 'auto' ? (this.onBattery ? 'cool' : 'even') : this.picture];
  }

  set(p: Picture): void {
    this.picture = p;
    try {
      localStorage.setItem(KEY, p);
    } catch {
      // It lasts until the page closes.
    }
    this.pushed = performance.now();
    this.apply(this.look);
  }

  /**
   * Whether to draw now. `busy`: the map is gliding or still being built. `runs`: the clock is running
   * and the map is in sight. `far`: the whole map is shown, where trains are only dots.
   */
  wants(now: number, busy: boolean, runs: boolean, far: boolean): boolean {
    const [quick, slow] = this.look.fps;
    let fps: number;
    if (busy || now - this.pushed < LINGER) fps = quick;
    else if (now - this.moved < LINGER) fps = slow;
    else if (!runs) fps = STILL;
    else fps = far ? Math.min(slow, BEHIND) : slow;
    if (!document.hasFocus()) fps = Math.min(fps, runs || busy ? BEHIND : STILL);
    // A little early is let through, so that a 60 Hz screen gives 30 and not 20.
    if (now - this.drawnAt < 1000 / fps - 4) return false;
    this.drawnAt = now;
    this.due = 1000 / fps;
    return true;
  }
}
