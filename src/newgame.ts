// The title screen and the new-game form (DESIGN.md §15, §17). HTML only; the rules are in settings.ts and rates.ts.

import { OV, renderOverviewCanvas } from './art';
import { townBlurb, type Score } from './goals';
import { savesList, wireSaves, type SaveActions } from './panels';
import { LEVELS } from './rates';
import { DEFAULT_SETTINGS, type GameSettings } from './settings';
import { TRAFFIC_NAMES, TRAFFIC_TEXT, type Traffic } from './trains';
import { money } from './ui';
import type { World } from './world';

export interface ShellActions extends SaveActions {
  start(s: GameSettings): string | null;
}

const START_YEARS: [number, string][] = [
  [1830, 'The first engines'],
  [1860, 'Iron horses'],
  [1890, 'The golden age'],
  [1920, 'Super-power steam'],
  [1950, 'Diesels take over'],
  [1980, 'High speed'],
];
const LENGTHS = [20, 40, 60, 100];

const root = (): HTMLElement => document.getElementById('shell')!;
export const shellOpen = (): boolean => !root().hidden;
export function closeShell(): void {
  root().hidden = true;
}

const frame = (body: string, wide = false): void => {
  const el = root();
  el.hidden = false;
  el.innerHTML = `<div class="shellbox${wide ? ' big' : ''}"><h1>STEEL &amp; STEAM</h1><div class="rails"></div>${body}</div>`;
};

/** The first screen: carry on, start again, or load. */
export function showTitle(world: World, act: ShellActions, onQuickStart: () => void): void {
  const saves = act.saves();
  const last = saves[0];
  frame(`<p class="lead">Lay the line. Run the trains. Buy out the competition.</p>
    <div class="menu">
      ${last ? `<button class="primary" data-continue>Continue<small>${last.title.home}, ${last.title.date} · worth ${money(last.title.worth)}</small></button>` : ''}
      <button class="${last ? '' : 'primary'}" data-quick>Quick start<small>Baltimore, 1830, two rivals, the easiest level</small></button>
      <button data-new>New game…<small>Choose your town, years, level and rivals</small></button>
      <button data-load>Load a game…<small>${saves.length ? `${saves.length} saved` : 'From a file'}</small></button>
      <button data-manual="first">How to play<small>The manual: start here if you are new</small></button>
      <button data-fame>Hall of fame<small>Your best railroads</small></button>
    </div><p class="err"></p>`);
  const el = root();
  const err = (m: string | null): void => {
    const e = el.querySelector('.err');
    if (e) e.textContent = m ?? '';
  };
  el.querySelector('[data-continue]')?.addEventListener('click', () => err(act.loadSlot(last.slot)));
  el.querySelector('[data-quick]')!.addEventListener('click', () => {
    closeShell();
    onQuickStart();
  });
  const back = (): void => showTitle(world, act, onQuickStart);
  el.querySelector('[data-new]')!.addEventListener('click', () => showSetup(world, act, back));
  el.querySelector('[data-fame]')!.addEventListener('click', () => showFame(back));
  el.querySelector('[data-load]')!.addEventListener('click', () => {
    frame(`<h2>Load a game</h2><div class="saves">${savesList(act.saves(), false)}</div>
      <div class="btnrow"><button data-loadfile>Load from a file…</button><input type="file" accept=".json,application/json" hidden><button data-back>Back</button></div><p class="err"></p>`);
    root().querySelector('[data-back]')!.addEventListener('click', back);
    wireSaves(root(), act, (m) => {
      if (m) root().querySelector('.err')!.textContent = m;
      else {
        // A save was deleted: show the list again.
        back();
        root().querySelector<HTMLElement>('[data-load]')!.click();
      }
    });
  });
}

let form: GameSettings = { ...DEFAULT_SETTINGS };

export function showSetup(world: World, act: ShellActions, back: () => void): void {
  const map = renderOverviewCanvas(world);
  const towns = world.cities.filter((c) => c.size > 0);
  const render = (): void => {
    const s = form;
    const home = world.cityByName(s.home)!;
    const radio = (name: string, value: string | number, on: boolean, title: string, text: string): string =>
      `<label class="loco ${on ? 'on' : ''}"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}> <b>${title}</b> <span class="dim">${text}</span></label>`;
    const tick = (key: string, on: boolean, title: string, text: string): string =>
      `<label class="tick"><input type="checkbox" data-tick="${key}" ${on ? 'checked' : ''}> <b>${title}</b> <span class="dim">${text}</span></label>`;
    const pick = (attr: string, list: [string | number, string][], now: string | number): string =>
      `<div class="btnrow">${list.map(([v, t]) => `<button class="${v === now ? 'on' : ''}" data-${attr}="${v}">${t}</button>`).join('')}</div>`;
    frame(
      `<div class="setup"><div>
        <h2>Your home town</h2>
        <div class="mapbox"><canvas width="560" height="290" title="Click a town"></canvas></div>
        <p><b class="brass">${home.name}</b> · <span class="dim">${townBlurb(world, home)}. You start with a free terminal here.</span></p>
        <h2>Years</h2>
        ${pick('year', START_YEARS.map(([y]) => [y, String(y)]), s.startYear)}
        <p class="dim">${START_YEARS.find(([y]) => y === s.startYear)?.[1] ?? ''}. ${s.sandbox ? 'No end: play as long as you like.' : `The game is scored on 1 January ${s.endYear}.`}</p>
        ${s.sandbox ? '' : pick('len', LENGTHS.map((n) => [n, `${n} years`]), s.endYear - s.startYear)}
        <h2>Rivals</h2>
        ${s.sandbox ? '<p class="dim">None in the sandbox.</p>' : pick('rivals', [[0, 'None'], [1, 'One'], [2, 'Two'], [3, 'Three']], s.rivals)}
      </div><div>
        <h2>Game</h2>
        ${LEVELS.map((l, i) => radio('level', i, !s.sandbox && s.level === i, l.name, `${l.text} Start with ${money(l.cash)}. Score ×${l.score}.`)).join('')}
        ${radio('level', 'sandbox', s.sandbox, 'Sandbox', 'No money, rivals, news or end. Every engine is on sale.')}
        <h2>Traffic</h2>
        ${(Object.keys(TRAFFIC_NAMES) as Traffic[]).map((t) => radio('traffic', t, s.traffic === t, TRAFFIC_NAMES[t], TRAFFIC_TEXT[t])).join('')}
        <h2>Extras</h2>
        ${tick('goals', s.goals, 'Goals', 'Three for every 20 years, each worth points.')}
        ${tick('events', s.events, 'News', 'Booms, busts, moving prices, and patents at auction.')}
        ${tick('bonds', s.bonds, 'Bonds', 'Borrow $500,000 at a time.')}
        ${tick('trestles', s.trestles, 'Wooden trestles', 'River bridges at a third of the price, but spring floods can take them, and any train on them.')}
        ${tick('breakdowns', s.breakdowns, 'Breakdowns', 'Trains fail on the line unless a maintenance shop keeps them serviced.')}
        ${tick('heritage', s.heritage, 'Heritage steam', 'From 1986 tourists pay two and a half times the fare behind a steam engine.')}
      </div></div>
      <div class="btnrow end"><button data-back>Back</button><button class="primary go" data-go>Start the game</button></div><p class="err"></p>`,
      true,
    );
    const el = root();
    const q = (sel: string, fn: (v: string) => void, ev = 'click', attr?: string): void =>
      el.querySelectorAll<HTMLElement>(sel).forEach((b) => b.addEventListener(ev, () => {
        const box = el.querySelector('.shellbox')!;
        const top = box.scrollTop;
        fn(attr ? b.dataset[attr]! : (b as HTMLInputElement).value);
        render();
        root().querySelector('.shellbox')!.scrollTop = top;
      }));
    q('[data-year]', (v) => {
      const len = s.endYear - s.startYear;
      s.startYear = Number(v);
      s.endYear = s.startYear + len;
    }, 'click', 'year');
    q('[data-len]', (v) => (s.endYear = s.startYear + Number(v)), 'click', 'len');
    q('[data-rivals]', (v) => (s.rivals = Number(v)), 'click', 'rivals');
    q('input[name=level]', (v) => {
      s.sandbox = v === 'sandbox';
      if (!s.sandbox) s.level = Number(v);
    }, 'change');
    q('input[name=traffic]', (v) => (s.traffic = v as Traffic), 'change');
    el.querySelectorAll<HTMLInputElement>('[data-tick]').forEach((b) => b.addEventListener('change', () => ((s as unknown as Record<string, boolean>)[b.dataset.tick!] = b.checked)));
    el.querySelector('[data-back]')!.addEventListener('click', back);
    el.querySelector('[data-go]')!.addEventListener('click', () => {
      const e = act.start({ ...s });
      if (e) el.querySelector('.err')!.textContent = e;
    });
    drawMap(el.querySelector('canvas')!, s.home);
  };

  /** Where the map sits on the canvas: the land, cropped to its towns. */
  const scale = 560 / map.width;
  const at = (x: number, y: number): [number, number] => [((x - y) * OV + world.h * OV) * scale, (x + y) * (OV / 2) * scale];
  function drawMap(cv: HTMLCanvasElement, home: string): void {
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#e9e2d0';
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(map, 0, 0, map.width * scale, map.height * scale);
    for (const c of towns) {
      const [x, y] = at(c.x + 0.5, c.y + 0.5);
      const on = c.name === home;
      const r = on ? 6 : 1.8 + c.size;
      ctx.fillStyle = on ? '#ffd24a' : '#ffffff';
      ctx.strokeStyle = '#24262b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.fill();
      ctx.stroke();
    }
    ctx.font = '600 14px "Gill Sans", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3;
    const label = (name: string): void => {
      const c = world.cityByName(name)!;
      const [x, y] = at(c.x + 0.5, c.y + 0.5);
      const tx = Math.max(50, Math.min(cv.width - 50, x));
      ctx.fillStyle = '#ffffff';
      ctx.strokeText(name, tx, y - 10);
      ctx.fillText(name, tx, y - 10);
    };
    label(home);
    const nearest = (e: MouseEvent): string => {
      const b = cv.getBoundingClientRect();
      const mx = ((e.clientX - b.left) * cv.width) / b.width;
      const my = ((e.clientY - b.top) * cv.height) / b.height;
      return [...towns].sort((p, q) => {
        const [px, py] = at(p.x, p.y);
        const [qx, qy] = at(q.x, q.y);
        return Math.hypot(px - mx, py - my) - Math.hypot(qx - mx, qy - my);
      })[0].name;
    };
    cv.onclick = (e) => {
      form.home = nearest(e);
      render();
    };
    cv.onmousemove = (e) => {
      const n = nearest(e);
      if (cv.dataset.over === n) return;
      cv.dataset.over = n;
      const [mm, cl] = [cv.onmousemove, cv.onclick];
      drawMap(cv, home);
      cv.onmousemove = mm;
      cv.onclick = cl;
      if (n !== home) label(n);
    };
  }
  render();
}

// ---------- the end, and the hall of fame ----------

export interface FameEntry {
  total: number;
  title: string;
  home: string;
  years: string;
  level: string;
  when: number;
}
const FAME = 'steel-and-steam-3d:fame';

export function readFame(): FameEntry[] {
  try {
    return JSON.parse(localStorage.getItem(FAME) ?? '[]') as FameEntry[];
  } catch {
    return [];
  }
}

/** Adds a score; returns its place from 1, or 0 if it isn't among the ten best. */
export function addFame(e: FameEntry): number {
  const list = [...readFame(), e].sort((a, b) => b.total - a.total).slice(0, 10);
  try {
    localStorage.setItem(FAME, JSON.stringify(list));
  } catch {
    // Without storage the score is still shown, just not kept.
  }
  return list.indexOf(e) + 1;
}

const fameTable = (mark = 0): string => {
  const list = readFame();
  return list.length
    ? `<table class="trains"><tr><th></th><th>Score</th><th>Title</th><th>Railroad</th><th>Level</th></tr>${list
        .map((e, i) => `<tr class="${i + 1 === mark ? 'here' : ''}"><td>${i + 1}</td><td>${money(e.total)}</td><td>${e.title}</td><td>${e.home}, ${e.years}</td><td>${e.level}</td></tr>`)
        .join('')}</table>`
    : '<p class="dim">No scores yet. Finish a game to put your name on the wall.</p>';
};

export function showFame(back: () => void): void {
  frame(`<h2>Hall of fame</h2>${fameTable()}<div class="btnrow end"><button data-back>Back</button></div>`);
  root().querySelector('[data-back]')!.addEventListener('click', back);
}

export function showEnd(o: { heading: string; text: string; score: Score; place: number; canPlayOn: boolean; onPlay(): void; onNew(): void }): void {
  const s = o.score;
  frame(`<h2>${o.heading}</h2><p>${o.text}</p>
    <p class="verdict">${s.title}</p>
    <table class="kv"><tr><th>Net worth</th><td>${money(s.worth)}</td></tr>
      <tr><th>Goals</th><td>${money(s.goals)}</td></tr>
      <tr><th>Level and rivals</th><td>× ${s.factor.toFixed(1)}</td></tr>
      <tr><th>Final score</th><td><b class="brass">${money(s.total)}</b></td></tr></table>
    ${fameTable(o.place)}
    <div class="btnrow end">${o.canPlayOn ? '<button data-play>Play on</button>' : ''}<button class="primary" data-new>Main menu</button></div>`);
  root().querySelector('[data-play]')?.addEventListener('click', () => {
    closeShell();
    o.onPlay();
  });
  root().querySelector('[data-new]')!.addEventListener('click', o.onNew);
}

