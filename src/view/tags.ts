// Cargo tags over towns, mines and plants: what each has waiting and what it wants. Page elements, like
// the names, so they stay sharp. A gold-lined plate is what a place has; a cream one is what it wants.
import { CARGO, type CargoId } from '../cargo';
import { cargoIcon } from '../icons';
import type { Place, Source, Supply, Want } from '../needs';

type Project = (x: number, y: number, z: number) => [number, number, boolean];
type Box = [number, number, number, number];
export interface TagSpot {
  key: string;
  kind: 'town' | 'source' | 'plant';
  x: number;
  y: number;
  z: number;
  /** Bigger places first where two would touch. */
  rank: number;
  /** Where a town's name is on screen, to sit on top of it. */
  over?: () => Box | null;
}
interface Tag extends TagSpot { el: HTMLDivElement; html: string; w: number; h: number; shown: boolean; at: Box; place: Place | null }

const round = (n: number): string => (n >= 0.95 ? String(Math.floor(n + 0.05)) : n > 0.05 ? '<1' : '0');
const perMonth = (n: number): string => `${n < 0.05 ? '0' : n < 1 ? n.toFixed(1).replace(/^0/, '') : Math.round(n)}/mo`;

function supplyHtml(s: Supply): string {
  const full = s.waiting !== null && s.cap > 0 && s.waiting >= s.cap - 0.05;
  return `<span class="${s.waiting === null ? 'idle' : full ? 'full' : ''}">${cargoIcon(s.cargo)}<b>${s.waiting === null ? perMonth(s.rate) : round(s.waiting)}</b></span>`;
}
const wantHtml = (w: Want): string => `<span class="${w.met ? 'met' : ''}">${cargoIcon(w.cargo)}</span>`;

export class Tags {
  readonly box = document.createElement('div');
  /** Markers lie over the names; the tags lie under them. */
  readonly pinBox = document.createElement('div');
  private tags = new Map<string, Tag>();
  private pins: { el: HTMLButtonElement; s: Source }[] = [];
  private pinKey = '';
  private dots = false;
  /** Shown at all (the Cargo button, K). */
  on = true;
  /** Only this cargo, and at every zoom. */
  focus: CargoId | null = null;
  onPin: (s: Source) => void = () => {};

  constructor() {
    this.box.id = 'tags';
    this.pinBox.id = 'pins';
  }

  put(spot: TagSpot): void {
    const old = this.tags.get(spot.key);
    if (old) {
      Object.assign(old, spot);
      return;
    }
    const el = document.createElement('div');
    el.className = `ctag ${spot.kind}`;
    el.style.visibility = 'hidden';
    this.box.append(el);
    this.tags.set(spot.key, { ...spot, el, html: '', w: 0, h: 0, shown: false, at: [0, 0, 0, 0], place: null });
  }

  /** New figures; the page is only touched where something shown has changed. */
  fill(of: (key: string) => Place | null): void {
    for (const t of this.tags.values()) {
      t.place = of(t.key);
      const f = this.focus;
      const has = (t.place?.supplies ?? []).filter((s) => (f ? s.cargo === f : s.waiting !== null || s.rate >= 0.05 || t.kind === 'plant'));
      const wants = (t.place?.wants ?? []).filter((w) => !f || w.cargo === f);
      const html =
        (has.length ? `<div class="has">${has.map(supplyHtml).join('')}</div>` : '') +
        (wants.length ? `<div class="wants">${wants.map(wantHtml).join('')}${f ? '<i>wants</i>' : ''}</div>` : '');
      if (html === t.html) continue;
      t.html = html;
      t.el.innerHTML = html;
      t.w = 0;
    }
  }

  /** Markers for where a town's wants can be fetched; an empty list clears them. */
  setPins(list: Source[]): void {
    const key = list.map((s) => s.cargo + s.name).join();
    if (key === this.pinKey) return;
    this.pinKey = key;
    for (const p of this.pins) p.el.remove();
    // One marker a place, however many cargoes it has.
    this.pins = list.filter((s, i) => list.findIndex((o) => o.name === s.name) === i).map((s) => {
      const all = list.filter((o) => o.name === s.name);
      const el = document.createElement('button');
      el.className = 'pin';
      el.title = `${all.map((o) => CARGO[o.cargo].name).join(', ')}: ${s.name}, ${Math.round(s.km)} km away. Click to go there.`;
      el.innerHTML = `<i class="arrow"></i>${all.map((o) => cargoIcon(o.cargo)).join('')}<span></span>`;
      el.querySelector('span')!.textContent = `${s.name}, ${Math.round(s.km)} km`;
      el.addEventListener('click', () => {
        el.blur();
        this.onPin(s);
      });
      this.pinBox.append(el);
      return { el, s };
    });
  }

  /** The place whose tag is under the pointer. */
  hit(x: number, y: number): string | null {
    for (const t of this.tags.values()) if (t.shown && x >= t.at[0] && x < t.at[0] + t.at[2] && y >= t.at[1] && y < t.at[1] + t.at[3]) return t.key;
    return null;
  }

  layout(project: Project, land: (x: number, z: number) => number, w: number, h: number, zoom: number, inset: { left: number; top: number; bottom: number }, names: Box[]): void {
    const taken = [...names];
    const clash = ([x, y, a, b]: Box): boolean => taken.some(([p, q, c, d]) => x < p + c && p < x + a && y < q + d && q < y + b);
    const small = zoom < 3;
    this.box.classList.toggle('small', small);
    if (this.box.classList.toggle('dots', !!this.focus && zoom === 1) !== this.dots) {
      this.dots = !this.dots;
      for (const t of this.tags.values()) t.w = 0;
    }
    for (const t of [...this.tags.values()].sort((a, b) => b.rank - a.rank)) {
      let show = this.on && !!t.html && (this.focus ? t.kind !== 'plant' : zoom > 1 && (t.kind !== 'plant' || zoom > 3));
      if (show) {
        const [sx, sy, ok] = project(t.x, t.y, t.z);
        show = ok && sx > -120 && sx < w + 120 && sy > -40 && sy < h + 120;
        if (show) {
          if (!t.w) {
            t.w = t.el.offsetWidth;
            t.h = t.el.offsetHeight;
          }
          const name = t.over?.();
          const y = Math.round((name ? name[1] - 2 : sy - (t.kind === 'town' ? 4 : 8)) - t.h);
          const x = Math.round(sx - t.w / 2);
          // Where it would cover something it moves up a little, or round the name; if that is no use it is left out.
          const tries = [[x, y], [x, y - 10], [x, y - 20]];
          if (name) {
            const mid = Math.round(name[1] + (name[3] - t.h) / 2);
            tries.push([x, name[1] + name[3] + 2], [name[0] - t.w - 3, mid], [name[0] + name[2] + 3, mid]);
          }
          const spot = tries.find(([a, b]) => !clash([a, b, t.w, t.h]));
          show = !!spot;
          if (spot) {
            t.at = [spot[0], spot[1], t.w, t.h];
            taken.push(t.at);
            t.el.style.transform = `translate(${spot[0]}px,${spot[1]}px)`;
          }
        }
      }
      if (show !== t.shown) {
        t.shown = show;
        t.el.style.visibility = show ? 'visible' : 'hidden';
      }
    }
    this.layPins(project, land, w, h, inset);
  }

  /** On the spot where it can be seen, else at the edge of the map with an arrow that way. */
  private layPins(project: Project, land: (x: number, z: number) => number, w: number, h: number, inset: { left: number; top: number; bottom: number }): void {
    const [l, r, t, b] = [inset.left + 14, w - 70, inset.top + 14, h - inset.bottom - 14];
    const placed: Box[] = [];
    for (const { el, s } of this.pins) {
      const [pw, ph] = [el.offsetWidth, el.offsetHeight];
      let [sx, sy, ok] = project(s.x, land(s.x, s.y) + 0.5, s.y);
      const mid: [number, number] = [(l + r) / 2, (t + b) / 2];
      if (!ok) [sx, sy] = [2 * mid[0] - sx, 2 * mid[1] - sy];
      const seen = ok && sx > l + pw / 2 && sx < r - pw / 2 && sy > t + ph + 14 && sy < b;
      let x: number;
      let y: number;
      let turn = 180;
      if (seen) [x, y] = [sx - pw / 2, sy - ph - 16];
      else {
        const [dx, dy] = [sx - mid[0], sy - mid[1]];
        const k = Math.min(1, ((r - l) / 2 - pw / 2 - 12) / Math.max(1, Math.abs(dx)), ((b - t) / 2 - ph / 2 - 12) / Math.max(1, Math.abs(dy)));
        [x, y] = [mid[0] + dx * k - pw / 2, mid[1] + dy * k - ph / 2];
        turn = (Math.atan2(dx, -dy) * 180) / Math.PI;
      }
      // Two bound for the same place stand one above the other.
      const step = y > mid[1] ? -(ph + 4) : ph + 4;
      while (placed.some(([p, q, c, d]) => x < p + c && p < x + pw && y < q + d && q < y + ph)) y += step;
      placed.push([x, y, pw, ph]);
      el.classList.toggle('off', !seen);
      el.style.setProperty('--turn', `${turn}deg`);
      el.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    }
  }
}
