// The newspaper that slides in with big news, and the auction room. HTML only: the rules are in news.ts and auction.ts.

import { Auction, type Bidder } from './auction';
import type { Headline } from './news';
import { portraitSvg } from './portraits';
import type { Rival } from './rivals';
import { play } from './sound';
import { money } from './ui';

/** Our own paper. */
export const PAPER = 'The Tidewater Courier';

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let queue: { h: Headline; date: string }[] = [];
let timer = 0;

/** Shows a headline as a newspaper cutting; more wait their turn. A click puts it away. */
export function showPaper(h: Headline, date: string): void {
  queue.push({ h, date });
  // After a long absence only the latest matter.
  if (queue.length > 3) queue = queue.slice(-3);
  if (!document.querySelector('.paper')) next();
}

function next(): void {
  clearTimeout(timer);
  document.querySelector('.paper')?.remove();
  const n = queue.shift();
  if (!n) return;
  const el = document.createElement('div');
  el.className = `paper ${n.h.mood}`;
  el.title = 'Click to put the paper away';
  el.innerHTML = `<div class="mast">${PAPER}</div><div class="dateline"><span>${esc(n.date)}</span><span>Two cents</span></div><h4>${esc(n.h.title)}</h4><p>${esc(n.h.text)}</p>`;
  el.addEventListener('click', next);
  document.body.appendChild(el);
  timer = window.setTimeout(next, 13_000);
}

export interface Lot {
  heading: string;
  title: string;
  /** What the winner gets. */
  effect: string;
  text: string;
  opening: number;
}

export interface Room {
  rivals: Rival[];
  bidders: Bidder[];
  rnd: () => number;
  cash(): number;
  /** For the self-playtest: decides at once whether the player bids, with no window. */
  auto?: ((price: number) => boolean) | null;
  done(winner: number | null, price: number): void;
}

const BEAT_MS = 1300;

export const auctionOpen = (): boolean => !!document.querySelector('.auction');

export function holdAuction(lot: Lot, room: Room): void {
  const a = new Auction(lot.opening, room.bidders, room.rnd);
  if (room.auto) {
    for (let k = 0; k < 500 && !a.over; k++) {
      if (a.leader !== 0 && !a.playerOut) {
        if (room.auto(a.next())) a.playerBid(room.cash());
        else a.playerOut = true;
      }
      a.turn();
    }
    room.done(a.leader, a.price);
    return;
  }
  const el = document.createElement('div');
  el.className = 'auction';
  el.innerHTML = `<div class="shellbox"><h2>${esc(lot.heading)}</h2>
    <div class="lot"><b>${esc(lot.title)}</b><p class="effect">${esc(lot.effect)}</p><p class="dim">${esc(lot.text)}</p></div>
    <div class="bidders"></div>
    <p class="cry"></p>
    <div class="btnrow end"><button data-out></button><button class="primary go" data-bid></button></div><p class="err"></p></div>`;
  document.body.appendChild(el);
  const q = <T extends HTMLElement>(s: string): T => el.querySelector<T>(s)!;
  const nameOf = (id: number): string => (id === 0 ? 'You' : room.rivals.find((r) => r.id === id)?.tycoon.name ?? 'A stranger');
  let cry = `The bidding opens at ${money(lot.opening)}.`;
  const dropped = new Set<number>();
  const draw = (): void => {
    const keen = new Set(a.keen());
    for (const b of room.bidders) if (!keen.has(b.id) && a.leader !== b.id) dropped.add(b.id);
    q('.bidders').innerHTML = [
      `<div class="bidder ${a.leader === 0 ? 'lead' : ''} ${a.playerOut ? 'gone' : ''}"><div class="you">YOU</div><span>${a.leader === 0 ? money(a.price) : a.playerOut ? 'out' : 'cash ' + money(room.cash())}</span></div>`,
      ...room.rivals
        .filter((r) => room.bidders.some((b) => b.id === r.id))
        .map((r) => `<div class="bidder ${a.leader === r.id ? 'lead' : ''} ${dropped.has(r.id) && a.leader !== r.id ? 'gone' : ''}">${portraitSvg(r.tycoon, 54)}<span>${a.leader === r.id ? money(a.price) : dropped.has(r.id) ? 'out' : esc(r.tycoon.name.split(' ').pop()!)}</span></div>`),
    ].join('');
    q('.cry').textContent = cry;
    const bid = q<HTMLButtonElement>('[data-bid]');
    const p = a.next();
    bid.textContent = a.over ? 'Close' : a.leader === 0 ? 'Yours is the highest bid' : `Bid ${money(p)}`;
    bid.disabled = !a.over && (a.leader === 0 || a.playerOut || p > room.cash());
    const out = q<HTMLButtonElement>('[data-out]');
    out.textContent = 'Drop out';
    out.hidden = a.over || a.playerOut || a.leader === 0;
  };
  let clock = 0;
  const finish = (): void => {
    clearInterval(clock);
    el.remove();
    room.done(a.leader, a.price);
  };
  const beat = (): void => {
    const t = a.turn();
    play(t.type === 'bid' ? 'bid' : t.type === 'call' ? 'bid' : 'gavel', 1, t.type === 'call' ? 0.4 : 1);
    if (t.type === 'bid') cry = `${nameOf(t.id)} bids ${money(t.price)}.`;
    else if (t.type === 'call') cry = `${a.price ? money(a.price) : money(lot.opening)}: going ${t.n === 1 ? 'once' : 'twice'}…`;
    else {
      clearInterval(clock);
      cry = t.type === 'unsold' ? 'No bids. It is taken off the table.' : t.id === 0 ? `Sold to you for ${money(t.price)}!` : `Sold to ${nameOf(t.id)} for ${money(t.price)}.`;
    }
    draw();
  };
  q('[data-bid]').addEventListener('click', () => {
    if (a.over) {
      finish();
      return;
    }
    const e = a.playerBid(room.cash());
    q('.err').textContent = e ?? '';
    if (!e) {
      play('bid');
      cry = `You bid ${money(a.price)}.`;
      clearInterval(clock);
      clock = window.setInterval(beat, BEAT_MS);
    }
    draw();
  });
  q('[data-out]').addEventListener('click', () => {
    a.playerOut = true;
    cry = 'You drop out.';
    draw();
  });
  draw();
  // Time to read what is on offer before anyone bids.
  window.setTimeout(() => {
    if (!a.over && !clock) clock = window.setInterval(beat, BEAT_MS);
  }, 3500);
}
