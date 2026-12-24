// Names of towns and stations: page elements floating over the map, so they stay sharp.
import type { City, Station } from '../world';

export interface Label { el: HTMLDivElement; x: number; y: number; z: number; w: number; h: number; sx: number; sy: number; shown: boolean; rank: number; city?: City; st?: Station; under: boolean }

export class Labels {
  readonly box = document.createElement('div');
  readonly cities: Label[] = [];
  readonly stations = new Map<number, Label>();

  constructor(cities: City[], home: string) {
    this.box.id = 'labels';
    for (const c of cities) {
      const l = this.make(c.name, `city s${c.size}${c.name === home ? ' home' : ''}`);
      this.cities.push({ ...l, city: c, rank: (c.name === home ? 10 : 0) + c.size, under: false });
    }
  }
  private make(text: string, cls: string): Omit<Label, 'rank' | 'under'> {
    const el = document.createElement('div');
    el.className = `lab ${cls}`;
    el.textContent = text;
    el.style.visibility = 'hidden';
    this.box.append(el);
    return { el, x: 0, y: 0, z: 0, w: 0, h: 0, sx: 0, sy: 0, shown: false };
  }
  station(st: Station, color: string): Label {
    let l = this.stations.get(st.id);
    if (!l) {
      l = { ...this.make(st.name, 'stn'), st, rank: -1, under: true };
      this.stations.set(st.id, l);
    }
    if (l.el.textContent !== st.name) {
      l.el.textContent = st.name;
      l.w = 0;
    }
    l.el.style.setProperty('--c', color);
    return l;
  }
  dropStation(id: number): void {
    this.stations.get(id)?.el.remove();
    this.stations.delete(id);
  }

  /** Puts every name where its place is on screen; where two would touch, the bigger town's stays. */
  layout(project: (x: number, y: number, z: number) => [number, number, boolean], w: number, h: number, zoom: number): [number, number, number, number][] {
    const taken: [number, number, number, number][] = [];
    const all = [...this.cities, ...this.stations.values()].sort((a, b) => b.rank - a.rank);
    for (const l of all) {
      let show = true;
      if (l.city) {
        // A town that has grown has bigger letters.
        const cls = `lab city s${l.city.size}${l.rank >= 10 ? ' home' : ''}`;
        if (l.el.className !== cls) {
          l.el.className = cls;
          l.w = 0;
        }
        if (zoom === 1 && l.city.size < 1) show = false;
      } else if (zoom === 1 || (zoom < 5 && l.st!.name === l.st!.town)) show = false;
      let x = 0;
      let y = 0;
      if (show) {
        const [sx, sy, ok] = project(l.x, l.y, l.z);
        if (!l.w) {
          l.w = l.el.offsetWidth;
          l.h = l.el.offsetHeight;
        }
        x = Math.round(sx - l.w / 2);
        y = Math.round(l.under ? sy + 6 : sy - l.h - 4);
        show = ok && x > -l.w && x < w && y > -l.h && y < h && !taken.some(([a, b, p, q]) => x < a + p && a < x + l.w && y < b + q && b < y + l.h);
      }
      if (show) {
        taken.push([x, y, l.w, l.h]);
        [l.sx, l.sy] = [x, y];
        l.el.style.transform = `translate(${x}px,${y}px)`;
      }
      if (show !== l.shown) {
        l.shown = show;
        l.el.style.visibility = show ? 'visible' : 'hidden';
      }
    }
    return taken;
  }
}
