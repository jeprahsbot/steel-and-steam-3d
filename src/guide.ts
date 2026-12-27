// First steps: a short list that ticks itself off, for a player's first railroad. HTML only.

import type { Economy } from './economy';
import type { TrainSystem } from './trains';
import { ownerOf, type World } from './world';

const KEY = 'steel-and-steam-3d:guide';

interface Step {
  text: string;
  how: string;
  /** The manual's page about it. */
  page: string;
  done(w: World, t: TrainSystem, e: Economy): boolean;
}

const own = (w: World): World['stations'] => w.stations.filter((s) => ownerOf(s) === 0);

const STEPS: Step[] = [
  {
    text: 'Lay track to the next town',
    how: 'Press T. Click the track at either end of your terminal, then click along the way, ending on dry land beside the town. Right-click when you get there.',
    page: 'track',
    done: (w) => {
      // Your track has come within reach of a town you have no station in (or you have stations in two places already).
      const mine = own(w);
      if (new Set(mine.map((s) => s.town ?? s.name)).size > 1) return true;
      const have = new Set(mine.map((s) => s.town));
      for (let i = 0; i < w.track.length; i++) {
        if (!w.track[i] || w.owner[i] !== 0) continue;
        const c = w.nearestCity(i % w.w, Math.floor(i / w.w), 3);
        if (c && !have.has(c.name)) return true;
      }
      return false;
    },
  },
  { text: 'Build a depot there', how: 'Press S and click your track in or beside the town.', page: 'stations', done: (w) => own(w).some((s) => s.town && s.kind === 'depot') || own(w).filter((s) => s.town).length > 1 },
  { text: 'Buy a train', how: 'Click the depot, then “Buy a train here”, pick an engine, and press “Buy train” at the bottom. Passengers and mail are a safe start.', page: 'buy', done: (_w, t) => t.trains.some((x) => x.owner === 0) },
  { text: 'Earn your first fare', how: 'Speed up time with 2× or 4×, and watch the train arrive.', page: 'paid', done: (_w, _t, e) => e.yearly.some((y) => y.income > 0) },
  {
    text: 'Haul some freight',
    how: 'Build an annex beside a mine or farm, join it to a town that wants its cargo, and buy a freight engine with matching cars.',
    page: 'chains',
    done: (_w, _t, e) => Object.entries(e.hauled).some(([c, n]) => n > 0 && c !== 'passengers' && c !== 'mail'),
  },
];

let shown = -1;
export const guideWanted = (): boolean => {
  try {
    return localStorage.getItem(KEY) !== 'done';
  } catch {
    return true;
  }
};
export function setGuide(on: boolean): void {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'done');
  } catch {
    // Not kept.
  }
  shown = -1;
  if (!on) document.getElementById('guide')!.hidden = true;
}

/** Call now and then: shows the first step not yet done. Returns true when a step was just finished. */
export function updateGuide(w: World, t: TrainSystem, e: Economy): boolean {
  if (!guideWanted()) return false;
  const el = document.getElementById('guide')!;
  let k = 0;
  while (k < STEPS.length && STEPS[k].done(w, t, e)) k++;
  if (k === shown) return false;
  const finished = shown >= 0 && k > shown;
  shown = k;
  if (k >= STEPS.length) {
    if (finished) {
      el.innerHTML = '<h4>First steps: done</h4><p>You have a railroad. The Company window (C) has your goals.</p>';
      el.hidden = false;
      setTimeout(() => setGuide(false), 12_000);
    } else setGuide(false);
    return finished;
  }
  el.hidden = false;
  el.innerHTML = `<h4>First steps ${k + 1} of ${STEPS.length} <button class="small" title="Hide these for good (Menu brings them back)">Hide</button></h4>
    <p><b>${STEPS[k].text}</b></p><p class="dim">${STEPS[k].how} <a href="#" data-manual="${STEPS[k].page}">Show me how</a></p>`;
  el.querySelector('button')!.addEventListener('click', () => setGuide(false));
  return finished;
}
