// The HTML parts of the screen: top bar, help panel, status bar, cost tag, messages.

import { overviewColor } from './art';
import { Kind } from './world';
import { T, TERRAIN, type TerrainId } from './terrain';
import { MAX_OPEN_WATER_SPAN, tilePrice, type BridgeType, type MountainMode } from './track';

export type Tool = 'look' | 'track' | 'double' | 'station' | 'demolish';

export interface UiHandlers {
  setTool(t: Tool): void;
  setBridge(b: BridgeType): void;
  setMountains(m: MountainMode): void;
  setZoom(z: number): void;
  setSpeed(i: number): void;
  showTrains(): void;
  showGoods(): void;
  showCompany(): void;
  showCompetition(): void;
  showMenu(): void;
  showNews(): void;
}

export interface UiState {
  sandbox: boolean;
  cash: number;
  spent: number;
  worth: number;
  /** This calendar year. */
  earned: number;
  running: number;
  tool: Tool;
  bridge: BridgeType;
  mountains: MountainMode;
  zoom: number;
  speed: number;
  date: string;
}

export const money = (n: number): string => (Math.round(n) < 0 ? '−' : '') + `$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;

const $ = (id: string): HTMLElement => document.getElementById(id)!;

export class Ui {
  private readonly marks = new Map<string, HTMLButtonElement[]>();
  private readonly ctx = [...document.querySelectorAll<HTMLElement>('.group.ctx')];
  private shown = '';

  constructor(h: UiHandlers) {
    const wire = (attr: string, fn: (v: string) => void): void => {
      document.querySelectorAll<HTMLButtonElement>(`[data-${attr}]`).forEach((b) => {
        b.addEventListener('click', () => {
          fn(b.dataset[attr]!);
          b.blur();
        });
      });
    };
    wire('tool', (v) => h.setTool(v as Tool));
    wire('bridge', (v) => h.setBridge(v as BridgeType));
    wire('mountains', (v) => h.setMountains(v as MountainMode));
    wire('zoom', (v) => h.setZoom(Number(v)));
    wire('speed', (v) => h.setSpeed(Number(v)));
    $('trainsbtn').addEventListener('click', (e) => {
      h.showTrains();
      (e.currentTarget as HTMLElement).blur();
    });
    $('companybtn').addEventListener('click', (e) => {
      h.showCompany();
      (e.currentTarget as HTMLElement).blur();
    });
    $('rivalsbtn').addEventListener('click', (e) => {
      h.showCompetition();
      (e.currentTarget as HTMLElement).blur();
    });
    $('goodsbtn').addEventListener('click', (e) => {
      h.showGoods();
      (e.currentTarget as HTMLElement).blur();
    });
    $('newsbtn').addEventListener('click', (e) => {
      h.showNews();
      (e.currentTarget as HTMLElement).blur();
    });
    $('menubtn').addEventListener('click', (e) => {
      h.showMenu();
      (e.currentTarget as HTMLElement).blur();
    });
    $('helpbtn').addEventListener('click', (e) => {
      this.toggleHelp();
      (e.currentTarget as HTMLElement).blur();
    });
    this.fillPrices();
  }

  private fillPrices(): void {
    const row = (color: string, name: string, price: string): string =>
      `<tr><td><span class="swatch" style="background:${color}"></span>${name}</td><td>${price}</td></tr>`;
    const land: TerrainId[] = [T.Clear, T.Woods, T.Hills, T.Mountains, T.Town];
    $('prices').innerHTML =
      land.map((t) => row(overviewColor(t), TERRAIN[t].name, money(tilePrice(t, Kind.Plain)))).join('') +
      row(overviewColor(T.River), 'River: wooden bridge (an extra)', money(tilePrice(T.River, Kind.WoodenBridge))) +
      row(overviewColor(T.River), 'River: stone bridge', money(tilePrice(T.River, Kind.StoneBridge))) +
      row(overviewColor(T.Mountains), 'Mountains: tunnel', money(tilePrice(T.Mountains, Kind.Tunnel))) +
      row(overviewColor(T.Ocean), `Bay or lake: stone bridge, up to ${MAX_OPEN_WATER_SPAN} squares`, money(tilePrice(T.Ocean, Kind.StoneBridge)));
  }

  /** Fills in the prices quoted in the help text: data-price="depot" and so on. */
  helpPrices(p: Record<string, number>): void {
    this.fillPrices();
    document.querySelectorAll<HTMLElement>('#ctxbar [data-price], #help [data-price]').forEach((el) => {
      const v = p[el.dataset.price!];
      if (v !== undefined) el.textContent = money(v);
    });
  }

  toggleHelp(): void {
    $('help').classList.toggle('hidden');
  }

  render(s: UiState): void {
    // Called often: nothing to do unless something shown has changed.
    const key = JSON.stringify(s);
    if (key === this.shown) return;
    this.shown = key;
    $('cash').textContent = s.sandbox ? 'Sandbox' : money(s.cash);
$('spent').textContent = s.sandbox ? `Trains earned ${money(s.earned)} this year` : `Net worth ${money(s.worth)} · earned ${money(s.earned)} this year`;
    $('cash').parentElement!.title = s.sandbox ? 'No money needed in the sandbox' : `This year: earned ${money(s.earned)}, running costs ${money(s.running)}. Spent on building so far: ${money(s.spent)}`;
    const mark = (attr: string, value: string): void => {
      let list = this.marks.get(attr);
      if (!list) this.marks.set(attr, (list = [...document.querySelectorAll<HTMLButtonElement>(`#topbar [data-${attr}], #ctxbar [data-${attr}], #zoombar [data-${attr}]`)]));
      for (const b of list) b.classList.toggle('on', b.dataset[attr] === value);
    };
    mark('tool', s.tool);
    mark('bridge', s.bridge);
    mark('mountains', s.mountains);
    mark('zoom', String(s.zoom));
    mark('speed', String(s.speed));
    for (const g of this.ctx) g.classList.toggle('hidden', g.dataset.for !== s.tool);
    this.setDate(s.date);
  }

  setDate(date: string): void {
    const el = $('date');
    if (el.textContent !== date) el.textContent = date;
  }

  hoverInfo(html: string): void {
    $('hoverinfo').innerHTML = html || '&nbsp;';
  }

  planInfo(html: string): void {
    $('planinfo').innerHTML = html || '&nbsp;';
  }

  costTag(x: number, y: number, text: string | null, cls = 'ok'): void {
    const el = $('costtag');
    if (text === null) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    el.className = cls;
    el.textContent = text;
    el.style.left = `${x + 18}px`;
    el.style.top = `${y + 14}px`;
  }

  toast(msg: string): void {
    const box = $('toasts');
    // The same message again just stays up longer.
    const same = [...box.children].find((c) => c.textContent === msg);
    same?.remove();
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 4) box.firstElementChild!.remove();
    // Longer messages stay up longer.
    setTimeout(() => el.remove(), Math.min(9000, 2200 + msg.length * 45));
  }

  private floats = 0;
  /** Where the last few were put, so that pay for one stop stacks up instead of overprinting. */
  private lately: { x: number; y: number; at: number }[] = [];

  float(x: number, y: number, text: string, cls: string): void {
    // Only what can be seen, and never so many that they slow the screen.
    if (document.hidden || this.floats >= 40 || x < -40 || y < 0 || x > innerWidth + 40 || y > innerHeight) return;
    this.floats++;
    const now = performance.now();
    this.lately = this.lately.filter((f) => now - f.at < 900);
    while (this.lately.some((f) => Math.abs(f.x - x) < 90 && Math.abs(f.y - y) < 16)) y -= 17;
    this.lately.push({ x, y, at: now });
    const el = document.createElement('div');
    el.className = `float ${cls}`;
    el.textContent = text;
    el.style.left = `${x}px`;
    el.style.top = `${y - 10}px`;
    document.body.appendChild(el);
    setTimeout(() => {
      el.remove();
      this.floats--;
    }, 1500);
  }
}
