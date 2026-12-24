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
    how: 'Press T. Click the end of your line, then click along the way. Right-click when you get there.',
    page: 'track',
    done: (w) => {
      // More track of your own than the short piece the home terminal comes with.
      let n = 0;
      for (let i = 0; i < w.track.length && n < 20; i++) if (w.track[i] && w.owner[i] === 0) n++;
      return n >= 20;
    },
  },
  { text: 'Build a depot there', how: 'Press S and click your track in or beside the town.', page: 'stations', done: (w) => own(w).some((s) => s.town && s.kind === 'depot') || own(w).filter((s) => s.town).length > 1 },
  { text: 'Buy a train', how: 'Click the depot, then “Buy a train here”. Passengers and mail are a safe start.', page: 'buy', done: (_w, t) => t.trains.some((x) => x.owner === 0) },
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
