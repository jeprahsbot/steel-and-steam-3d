import { DAYTIME_NAMES, DAYTIME_TEXT, type Daytime } from './view/atmos';
import { PICTURE_NAMES, PICTURE_TEXT, type Picture, type Power } from './view/power';
import { engineShed } from './view/shed';
import { KM_PER_KMH_DAY } from './units';
// Floating windows: station, buy a train, train details, train list, Goods report.

import { CARGO, CARGO_IDS, INDUSTRY, type CargoId, type IndustryKind } from './cargo';
import type { Economy } from './economy';
import {
  CARS,
  CAR_TYPES,
  MAX_CARS,
  MAX_STOPS,
  availableLocos,
  WORK_NAMES,
  bestLoco,
  levelSpeed,
  locoById,
  runningCostPerYear,
  trainPrice,
  type CarType,
} from './rolling';
import { STATION_TYPES, checkUpgrade, stationPrice, stationRefund } from './stations';
import { MAX_PLATFORMS } from './lanes';
import { planDouble } from './track';
import { cargoIcon } from './icons';
import type { Place, Source, Supply, Want } from './needs';
import { INDUSTRY_SIZE_NAMES, TOWN_SIZES, industriesOf } from './towns';
import { SHOP_PRICE, TRAFFIC_NAMES, TRAFFIC_TEXT, type Priority, type RouteStop, type Traffic, type Train, type TrainSystem } from './trains';
import { LEVELS, priced } from './rates';
import type { GameSettings } from './settings';
import type { SlotInfo } from './savestore';
import { patentById, type Newsroom } from './news';
import { goalText, type Goal, type Score } from './goals';
import { money } from './ui';
import { BOND_SIZE, COST_LINES, INCOME_LINES, LINE_NAMES, MAX_BONDS, SHARES, type Company } from './finance';
import { portraitSvg } from './portraits';
import { GRACE_YEARS, TAKEOVER_SHARES, type Rival } from './rivals';
import { ownerOf } from './world';
import type { City, Industry, Station, World } from './world';
import { BUILD_PRICE, LOTS, OWNER_SHARE, buildableIn, industryPrice, yearlyShare } from './property';

export interface PanelApi {
  world: World;
  trains: TrainSystem;
  economy: Economy;
  cash(): number;
  year(): number;
  company: Company;
  rivals: Rival[];
  priceOf(id: number): number;
  worthOf(id: number): number;
  trackOf(id: number): number;
  trainsOf(id: number): number;
  cashOf(id: number): number;
  tradeRival(id: number, what: 'buy' | 'sell' | 'buyout'): string | null;
  netWorth(): number;
  sharePrice(): number;
  yearIndex(): number;
  trade(what: 'sellShare' | 'buyShare' | 'issueBond' | 'repayBond'): string | null;
  settings: GameSettings;
  saves(): SlotInfo[];
  saveAs(name: string): string | null;
  saveOver(slot: string, name: string): string | null;
  saveFile(): void;
  loadSlot(slot: string): string | null;
  loadText(text: string): string | null;
  deleteSave(slot: string): void;
  dateText(): string;
  mainMenu(): void;
  news: Newsroom;
  guide(): boolean;
  setGuide(on: boolean): void;
  /** Opens the manual, at the page about a window. */
  help(window?: string): void;
  volume(): number;
  /** How hard the computer works. */
  power(): Power;
  setVolume(v: number): void;
  daytime(): Daytime;
  setDaytime(d: Daytime): void;
  /** Starts the auction (or buys at once with no rivals); returns an error or null. */
  buyIndustry(ind: Industry): string | null;
  buildPlant(c: City, kind: IndustryKind): string | null;
  dateOf(day: number): string;
  goals(): { goal: Goal; progress: [number, number] | null }[];
  score(): Score;
  setTraffic(t: Traffic): void;
  buyTrain(st: Station, locoId: string, cars: CarType[], route: RouteStop[], priority: Priority): string | null;
  sellTrain(t: Train): void;
  /** Buys another train with the same engine, cars, route and priority. */
  copyTrain(t: Train): string | null;
  setRoute(t: Train, route: RouteStop[]): void;
  /** Orders new engines, fitted at each train's next stop. */
  orderEngines(ts: Train[], locoId?: string): void;
  autoReplace(): number;
  setAutoReplace(years: number): void;
  upgradeStation(st: Station): string | null;
  /** Adds a maintenance shop (the breakdowns setting); returns an error or null. */
  buildShop(st: Station): string | null;
  /** Lays one more platform track at a station; returns an error or null. */
  addPlatform(st: Station): string | null;
  removeStation(st: Station): string | null;
  follow(t: Train | null): void;
  centreOn(x: number, y: number): void;
  /** What a town or an industry has and wants. */
  town(c: City): Place;
  industry(i: Industry): Place;
  sources(c: City, wants: CargoId[]): Source[];
  /** Shows one cargo on the map, or all again. */
  focusCargo(c: CargoId): void;
  focused(): CargoId | null;
  /** Tells the game which train or station the window is about, for highlighting. */
  select(sel: { train?: Train; station?: Station } | null): void;
}

type ListSort = 'problem' | 'id' | 'profit' | 'worst' | 'age';

type View =
  | { kind: 'station'; st: Station }
  | { kind: 'buy'; st: Station }
  | { kind: 'train'; t: Train }
  | { kind: 'list' }
  | { kind: 'stations' }
  | { kind: 'goods' }
  | { kind: 'company' }
  | { kind: 'competition' }
  | { kind: 'menu' }
  | { kind: 'news' }
  | { kind: 'industry'; ind: Industry }
  | { kind: 'industries' }
  | { kind: 'town'; c: City }
  | { kind: 'over' }
  | null;

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export const trainName = (t: Train): string => `No. ${t.id}`;

/** Chip colours for each cargo, matching the cars on the map where possible. */
export const CARGO_COLOR: Record<CargoId, string> = {
  passengers: '#8c2f2a',
  mail: '#2c527f',
  coal: '#3a3a40',
  steel: '#6f7a86',
  goods: '#8a5a32',
  grain: '#b8902f',
  livestock: '#a0522d',
  food: '#5f8f7a',
  wood: '#6b4a2f',
  paper: '#3f6b4a',
  oil: '#1f1f22',
  fuel: '#8d969e',
};

function chip(c: CarType, attrs: string, fill?: number): string {
  const bar = fill === undefined ? '' : `<i style="height:${Math.round(fill * 100)}%"></i>`;
  return `<span class="chip" style="background:${CARGO_COLOR[c]}" ${attrs}>${bar}<b>${CARS[c].short}</b></span>`;
}

function carChips(cars: CarType[], removable: boolean, loads?: number[]): string {
  if (!cars.length) return '<span class="dim">no cars</span>';
  return cars
    .map((c, i) =>
      chip(
        c,
        removable
          ? `data-rm="${i}" title="Remove this ${CARS[c].name.toLowerCase()}"`
          : `title="${CARS[c].name}${loads ? `: ${Math.round(loads[i] * 100)}% full of ${CARS[c].cargo.toLowerCase()}` : ''}"`,
        loads?.[i],
      ),
    )
    .join('');
}

function addCarButtons(first: CargoId[]): string {
  const order = [...first, ...CAR_TYPES.filter((c) => !first.includes(c))];
  return order
    .map((c) => `<button class="small car" data-add="${c}" title="${CARS[c].name}, ${money(priced(CARS[c].price))}"><span class="dot" style="background:${CARGO_COLOR[c]}"></span>${CARS[c].cargo}</button>`)
    .join('');
}

/** "Passengers 2.4, Mail 0.6" style list of amounts. */
function amounts(m: Partial<Record<CargoId, number>>, digits = 1): string {
  const parts = (Object.keys(m) as CargoId[])
    .filter((c) => (m[c] ?? 0) >= 0.05)
    .map((c) => `<span class="cg"><span class="dot" style="background:${CARGO_COLOR[c]}"></span>${CARGO[c].name} ${m[c]!.toFixed(digits)}</span>`);
  return parts.length ? parts.join(' ') : '<span class="dim">nothing</span>';
}

/** "Coal $1,800 a load" or "Passengers $14.40 a load per km", at today's market. */
function priceList(list: CargoId[], economy: Economy): string {
  return list.length
    ? list
        .map((c) => {
          const p = money(economy.priceNow(c));
          return `<span class="cg"><span class="dot" style="background:${CARGO_COLOR[c]}"></span>${CARGO[c].name} ${p}${CARGO[c].byDistance ? '/km' : ''}</span>`;
        })
        .join(' ')
    : '<span class="dim">nothing</span>';
}

const profitText = (income: number, costs: number): string => {
  const p = Math.round(income - costs);
  return `<span class="${p >= 0 ? 'ok' : 'bad'}">${p < 0 ? '-' : ''}${money(Math.abs(p))}</span>`;
};

export class Panels {
  private readonly el = document.getElementById('window')!;
  private readonly title = document.getElementById('wtitle')!;
  private readonly body = document.getElementById('wbody')!;
  view: View = null;
  listSort: ListSort = 'problem';
  /** Show only this group of trains. */
  listGroup: string | null = null;

  constructor(readonly api: PanelApi) {
    document.getElementById('wclose')!.addEventListener('click', () => this.close());
    document.getElementById('whelp')!.addEventListener('click', () => this.api.help(this.view?.kind));
    // A cargo's picture in any window shows that cargo on the map. On the press, since rows are redrawn as time runs.
    this.body.addEventListener('pointerdown', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cargo]');
      if (el && e.button === 0) this.api.focusCargo(el.dataset.cargo as CargoId);
    });
  }

  get isOpen(): boolean {
    return this.view !== null;
  }

  /** Tells the messages how much of the screen the window takes, so they don't cover it. */
  private shareWidth(): void {
    const w = this.el.hidden ? 0 : this.el.offsetWidth + 10;
    document.documentElement.style.setProperty('--winw', `${innerWidth - w > 330 ? w : 0}px`);
  }

  close(): void {
    this.view = null;
    this.el.hidden = true;
    this.shareWidth();
    this.api.select(null);
    this.api.follow(null);
  }

  private open(title: string, html: string, wide = false): void {
    // A different window starts at its top; the same one redrawn stays where it was.
    const fresh = this.title.textContent !== title || this.el.hidden;
    this.el.classList.toggle('wide', wide);
    this.title.textContent = title;
    this.body.innerHTML = html;
    this.el.hidden = false;
    if (fresh) this.el.scrollTop = 0;
    this.shareWidth();
  }

  private on(selector: string, fn: (el: HTMLElement) => void, event = 'click'): void {
    this.body.querySelectorAll<HTMLElement>(selector).forEach((el) => el.addEventListener(event, () => fn(el)));
  }

  // ---------- station ----------

  showStation(st: Station): void {
    this.view = { kind: 'station', st };
    this.api.select({ station: st });
    const { trains, economy } = this.api;
    const type = STATION_TYPES[st.kind];
    const rep = economy.report(st);
    const users = trains.trainsUsing(st.id);
    const up = checkUpgrade(st, this.api.world);
    const tracks = this.api.world.tracksAt(st.x, st.y);
    const maxT = MAX_PLATFORMS[st.kind];
    const more = tracks < maxT ? planDouble(this.api.world, st, st) : null;
    let serves: string;
    if (rep.town) {
      const size = TOWN_SIZES[rep.town.size];
      const cs = economy.cityStats.get(rep.town.name)!;
      const grow = Number.isFinite(size.growTo) ? ` It grows with every carload delivered: ${Math.floor(cs.growth)} of ${size.growTo} loads to the next size.` : '';
      serves = `Serves the ${size.name.toLowerCase()} of <b>${esc(rep.town.name)}</b>${
        rep.industries.length ? ` and its industries: ${rep.industries.map((i) => `${esc(i.name)} <span class="dim">(${INDUSTRY_SIZE_NAMES[i.level].toLowerCase()} ${INDUSTRY[i.kind].name.toLowerCase()})</span>`).join(', ')}` : ''
      }.${grow}`;
    } else {
      const ind = rep.industries[0];
      serves = ind ? `Serves <b>${esc(ind.name)}</b> <span class="dim">(${INDUSTRY_SIZE_NAMES[ind.level].toLowerCase()} ${INDUSTRY[ind.kind].name.toLowerCase()})</span>.` : 'Serves nothing.';
    }
    this.open(
      `${st.name} · ${type.name}`,
      `<div class="btnrow"><button class="primary" data-buy>Buy a train here</button></div>
       <p>${serves}</p>
       <table class="kv">
         <tr><th>Waiting</th><td data-waiting></td></tr>
         <tr><th>Supplies</th><td>${amounts(rep.supplies)} <span class="dim">loads a month</span></td></tr>
         <tr><th>Accepts</th><td>${priceList(rep.accepts, economy)} <span class="dim">a load today</span></td></tr>
       </table>
       <p class="dim">Cargo only gathers once a train calls here, and the longer it waits the less it pays.</p>
       <h3>Trains calling here</h3>
       <p>${users.length ? users.map((t) => `<a href="#" data-train="${t.id}">${trainName(t)}</a>`).join(', ') : '<span class="dim">none yet</span>'}</p>
       <h3>Platforms and upgrades</h3>
       <p>Platform tracks: <b>${tracks}</b> of ${maxT}.${
         more && !more.blocked
           ? ` <button data-plat>Lay another: ${money(more.total)}</button>`
           : tracks >= maxT && up.ok
             ? ' <span class="dim">Upgrade for more.</span>'
             : more?.blocked
               ? ` <span class="dim">${esc(more.blocked)}.</span>`
               : ''
       }</p>
       ${up.ok ? `<div class="btnrow"><button data-up>Upgrade to a ${STATION_TYPES[up.to].name.toLowerCase()}, with all ${MAX_PLATFORMS[up.to]} platform tracks: ${money(up.cost)}</button></div>` : st.kind === 'terminal' ? '<p class="dim">Fully upgraded.</p>' : `<p class="${st.kind === 'annex' ? 'dim' : 'err'}">${esc(up.reason)}.</p>`}
       ${this.api.settings.breakdowns && st.kind !== 'annex' ? (st.shop ? '<p class="ok">Maintenance shop: every train that calls here is serviced.</p>' : `<div class="btnrow"><button data-shop title="Trains that call here are serviced, and break down far less">Add a maintenance shop: ${money(priced(SHOP_PRICE))}</button></div>`) : ''}
       ${st.kind === 'annex' ? '' : `<details><summary>What each level brings</summary>${ladder(st.kind)}</details>`}
       ${rep.town ? this.buildHtml(rep.town) : ''}
       <div class="btnrow"><button data-remove>Remove (refund ${money(stationRefund(st))})</button></div>
       <p class="err"></p>`,
    );
    this.on('[data-buy]', () => this.showBuy(st));
    this.tick();
    this.on('[data-train]', (el) => {
      const t = trains.trains.find((x) => x.id === Number(el.dataset.train));
      if (t) this.showTrain(t);
    });
    this.on('[data-up]', () => {
      const err = this.api.upgradeStation(st);
      if (err) this.error(err);
      else this.showStation(st);
    });
    this.on('[data-plant]', (el) => {
      const err = this.api.buildPlant(rep.town!, el.dataset.plant as IndustryKind);
      if (err) this.error(err);
      else this.showStation(st);
    });
    this.on('[data-shop]', () => {
      const err = this.api.buildShop(st);
      if (err) this.error(err);
      else this.showStation(st);
    });
    this.on('[data-plat]', () => {
      const err = this.api.addPlatform(st);
      if (err) this.error(err);
      else this.showStation(st);
    });
    this.on('[data-remove]', () => {
      const err = this.api.removeStation(st);
      if (err) this.error(err);
      else this.close();
    });
  }

  /** A station has gone: windows that offer stations to choose from are drawn afresh. */
  stationsChanged(): void {
    const v = this.view;
    if (v?.kind === 'train') this.showTrain(v.t);
    else if (v?.kind === 'buy' && this.api.world.stations.includes(v.st)) this.showBuy(v.st);
    else if (v?.kind === 'buy') this.close();
  }

  private error(msg: string): void {
    const e = this.body.querySelector('.err');
    if (e) e.textContent = msg;
  }

  // ---------- buy a train ----------

  showBuy(st: Station): void {
    this.view = { kind: 'buy', st };
    this.api.select({ station: st });
    const { world } = this.api;
    const locos = availableLocos(this.api.year());
    // The newest engine is chosen first (DESIGN.md §9).
    let locoId = [...locos].sort((a, b) => b.year - a.year)[0].id;
    let priority: Priority = 'normal';
    const supplied = (Object.keys(this.api.economy.report(st).supplies) as CargoId[]).sort(
      (a, b) => (this.api.economy.report(st).supplies[b] ?? 0) - (this.api.economy.report(st).supplies[a] ?? 0),
    );
    let cars: CarType[] = supplied.includes('passengers') ? ['passengers', 'mail'] : supplied.length ? [supplied[0], supplied[0]] : ['passengers'];
    const mine = world.stations.filter((s) => ownerOf(s) === 0);
    const others = mine
      .filter((s) => s !== st)
      .sort((a, b) => Math.hypot(a.x - st.x, a.y - st.y) - Math.hypot(b.x - st.x, b.y - st.y));
    let route: RouteStop[] = [newStop(st.id)];
    if (others.length) route.push(newStop(others[0].id));

    const render = (): void => {
      const loco = locoById(locoId);
      const price = trainPrice(loco, cars);
      this.open(
        `Buy a train at ${st.name}`,
        `<div class="shed">
           <button class="shedgo" data-step="-1" title="The engine to the left" ${locos[0].id === locoId ? 'disabled' : ''}>‹</button>
           <button class="shedgo right" data-step="1" title="The engine to the right" ${locos[locos.length - 1].id === locoId ? 'disabled' : ''}>›</button>
           <div class="plate"><b>${loco.name}</b><span>${loco.year}</span></div>
         </div>
         <div class="roster">${locos.map((l) => `<label class="${l.id === locoId ? 'on' : ''}"><input type="radio" name="loco" value="${l.id}" ${l.id === locoId ? 'checked' : ''}>${l.name}</label>`).join('')}</div>
         <div class="facts">
           <div><b>${loco.topSpeed} km/h</b><span>top speed</span></div>
           <div><b>${loco.pull} cars</b><span>pulls with ease</span></div>
           <div><b>${WORK_NAMES[loco.work]}</b><span>${loco.wheels}</span></div>
           <div><b>${money(trainPrice(loco, []))}</b><span>engine alone</span></div>
           <div><b>${money(runningCostPerYear(loco, 0, 0))}</b><span>upkeep a year when new</span></div>
         </div>
         <p class="blurb">${loco.blurb}</p>
         <div class="consist"></div>
         <div class="cars">${carChips(cars, true)}</div>
         <div class="btnrow cars-add">${cars.length < MAX_CARS ? addCarButtons(supplied) : `<span class="dim">At most ${MAX_CARS} cars.</span>`}</div>
         <p class="dim">${speedLine(locoId, cars)}</p>
         <h3>Route</h3>
         <div class="route"></div>
         <p>${priorityPicker(priority)}</p>
         <div class="buybar"><p class="err"></p><button class="primary" data-confirm>Buy train for ${money(price)}</button><span class="dim">Cash ${money(this.api.cash())}</span></div>`,
        true,
      );
      const shed = engineShed();
      if (shed) {
        this.body.querySelector('.shed')!.prepend(shed.canvas);
        this.body.querySelector('.consist')!.append(shed.strip);
        shed.onPick = (id) => {
          locoId = id;
          render();
        };
        shed.show(locos, locoId, cars);
        this.on('[data-step]', (el) => shed.step(Number(el.dataset.step)));
      } else this.body.querySelectorAll('.shed, .consist').forEach((el) => el.remove());
      this.on('input[name=loco]', (el) => {
        locoId = (el as HTMLInputElement).value;
        render();
      }, 'change');
      this.on('.cars [data-rm]', (el) => {
        cars.splice(Number(el.dataset.rm), 1);
        render();
      });
      this.on('[data-add]', (el) => {
        cars.push(el.dataset.add as CarType);
        render();
      });
      routeEditor(this.body.querySelector('.route')!, route, mine, null, (r) => (route = r), this.api.economy);
      this.on('[data-priority]', (el) => (priority = (el as HTMLSelectElement).value as Priority), 'change');
      this.on('[data-confirm]', () => {
        const err = this.api.buyTrain(st, locoId, cars, route, priority);
        if (err) this.error(err);
      });
    };
    render();
  }

  // ---------- train ----------

  showTrain(t: Train): void {
    this.view = { kind: 'train', t };
    this.api.select({ train: t });
    const loco = locoById(t.locoId);
    this.open(
      `${trainName(t)} · ${loco.name} ${loco.wheels}`,
      `<p class="status" data-status></p>
       <p>Speed <b data-speed></b> · cars <span class="cars" data-cars></span></p>
       <p class="dim" data-trip></p>
       <p class="dim" data-age></p>
       <table class="kv money" data-money></table>
       <h3>Route</h3>
       <div class="route"></div>
       <p>${priorityPicker(t.priority)} <label title="Your own name for a set of trains, such as Coal line: the train list can then change them all at once">Group <input type="text" data-tgroup maxlength="24" size="14" list="groups" value="${esc(t.group ?? '')}" placeholder="none"></label><datalist id="groups">${[...new Set(this.api.trains.trains.map((x) => x.group).filter(Boolean))].map((g) => `<option value="${esc(g!)}">`).join('')}</datalist></p>
       <p class="dim">Changes apply from the train's next stop.</p>
       <p class="err"></p>
       <div class="btnrow">
         <button data-follow>Follow</button>
         <button data-engine></button>
         <button data-copy title="Same engine, cars, route and priority">Buy another like it (${money(trainPrice(loco, t.cars))})</button>
         <button data-sell>Sell (refund ${money(Math.round(t.pricePaid * 0.5))})</button>
       </div>`,
    );
    routeEditor(this.body.querySelector('.route')!, t.route, this.api.world.stations.filter((s) => ownerOf(s) === 0), t, (r) => this.api.setRoute(t, r), this.api.economy);
    this.on('[data-priority]', (el) => (t.priority = (el as HTMLSelectElement).value as Priority), 'change');
    this.on('[data-follow]', () => this.api.follow(t));
    this.on('[data-engine]', () => {
      if (t.refit) t.refit = null;
      else this.api.orderEngines([t]);
      this.tick();
    });
    this.on('[data-tgroup]', (el) => {
      t.group = (el as HTMLInputElement).value.trim() || undefined;
    }, 'change');
    this.on('[data-copy]', () => {
      const err = this.api.copyTrain(t);
      if (err) this.error(err);
    });
    this.on('[data-sell]', () => {
      this.api.sellTrain(t);
      this.close();
    });
    this.tick();
  }

  // ---------- train list ----------

  showList(): void {
    this.view = { kind: 'list' };
    this.api.select(null);
    this.open('Your trains', `${this.listTabs('trains')}<div class="list"></div><p class="err"></p>`, true);
    this.wireTabs();
    const box = this.body.querySelector<HTMLElement>('.list')!;
    // The list redraws itself as trains move, so it listens for the press, not the click.
    box.addEventListener('pointerdown', (e) => {
      const el = e.target as HTMLElement;
      const own = this.api.trains.trains.filter((t) => t.owner === 0);
      const sort = el.closest<HTMLElement>('[data-sort]');
      const group = el.closest<HTMLElement>('[data-group]');
      const row = el.closest<HTMLElement>('tr[data-train]');
      if (sort) this.listSort = sort.dataset.sort as ListSort;
      else if (group) this.listGroup = group.dataset.group || null;
      else if (el.closest('[data-gengines]')) this.api.orderEngines(own.filter((t) => t.group === this.listGroup));
      else if (row) {
        const t = own.find((x) => x.id === Number(row.dataset.train));
        if (!t) return;
        const head = this.api.trains.headPoint(t);
        this.api.centreOn(head.x, head.y);
        this.showTrain(t);
        return;
      } else return;
      this.renderList();
    });
    box.addEventListener('change', (e) => {
      const el = e.target as HTMLSelectElement;
      if (el.matches('[data-gpriority]') && el.value) for (const t of this.api.trains.trains) if (t.owner === 0 && t.group === this.listGroup) t.priority = el.value as Priority;
      if (el.matches('[data-auto]')) this.api.setAutoReplace(Number(el.value));
      el.blur();
      this.renderList();
    });
    this.tick();
  }

  /** Trains, stations and industries side by side. */
  private listTabs(on: 'trains' | 'stations' | 'industries'): string {
    return `<div class="btnrow tabs">${(['trains', 'stations', 'industries'] as const).map((k) => `<button class="${k === on ? 'on' : ''}" data-tab="${k}">${k[0].toUpperCase()}${k.slice(1)}</button>`).join('')}</div>`;
  }

  private wireTabs(): void {
    this.on('[data-tab]', (el) => {
      if (el.dataset.tab === 'trains') this.showList();
      else if (el.dataset.tab === 'stations') this.showStations();
      else this.showIndustries();
    });
  }

  // ---------- station report ----------

  showStations(): void {
    this.view = { kind: 'stations' };
    this.api.select(null);
    this.open('Your stations', `${this.listTabs('stations')}<div class="stations"></div>`, true);
    this.wireTabs();
    this.body.querySelector('.stations')!.addEventListener('pointerdown', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('tr[data-st]');
      const st = row && this.api.world.stationById(Number(row.dataset.st));
      if (!st) return;
      this.api.centreOn(st.x, st.y);
      this.showStation(st);
    });
    this.renderStations();
  }

  private renderStations(): void {
    const box = this.body.querySelector('.stations');
    if (!box) return;
    const { world, economy, trains } = this.api;
    const rows = world.stations
      .filter((s) => ownerOf(s) === 0)
      .map((st) => {
        const w = economy.waiting.get(st.id);
        const sum = w ? Object.values(w).reduce((a, b) => a + b, 0) : 0;
        // Cargo near the most the station will hold is cargo being lost.
        const over = w ? (Object.keys(w) as CargoId[]).filter((c) => w[c] > 0.5 && w[c] >= economy.capFor(st, c) * 0.9) : [];
        return { st, w, sum, over, calls: trains.trainsUsing(st.id).length };
      })
      .sort((a, b) => b.over.length - a.over.length || Number(a.calls > 0) - Number(b.calls > 0) || b.sum - a.sum);
    const html = rows.length
      ? `<table class="trains goals"><tr><th>Station</th><th>Level</th><th>Trains</th><th>Waiting</th><th></th></tr>${rows
          .map(
            ({ st, w, over, calls }) => `<tr data-st="${st.id}"><td>${esc(st.name)}</td><td>${STATION_TYPES[st.kind].name}</td><td class="num">${calls}</td><td>${w ? amounts(w) : '<span class="dim">nothing</span>'}</td>
              <td>${!calls ? '<span class="warn">no trains call</span>' : over.length ? `<span class="warn">full of ${over.map((c) => CARGO[c].name.toLowerCase()).join(', ')}: more trains would pay</span>` : ''}</td></tr>`,
          )
          .join('')}</table><p class="dim">Click a station to go there. Those losing cargo or without trains come first.</p>`
      : '<p class="dim">No stations yet.</p>';
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  private renderList(): void {
    const box = this.body.querySelector('.list');
    if (!box) return;
    const { trains, world } = this.api;
    const all = trains.trains.filter((t) => t.owner === 0);
    const groups = [...new Set(all.map((t) => t.group).filter((g): g is string => !!g))].sort();
    if (this.listGroup && !groups.includes(this.listGroup)) this.listGroup = null;
    // Leave an open menu alone.
    if (box.contains(document.activeElement) && document.activeElement!.tagName === 'SELECT') return;
    const own = this.listGroup ? all.filter((t) => t.group === this.listGroup) : all;
    if (!all.length) {
      box.innerHTML = '<p class="dim">No trains yet. Build two stations, click one in Look mode and buy a train.</p>';
      return;
    }
    const profit = (t: Train): number => {
      const m = this.api.economy.trainMoney.get(t.id)?.year;
      return m ? m.income - m.costs : 0;
    };
    const order: Record<ListSort, (a: Train, b: Train) => number> = {
      problem: (a, b) => Number(b.problem) - Number(a.problem) || Number(b.waitingSince !== null) - Number(a.waitingSince !== null) || a.id - b.id,
      id: (a, b) => a.id - b.id,
      profit: (a, b) => profit(b) - profit(a) || a.id - b.id,
      worst: (a, b) => profit(a) - profit(b) || a.id - b.id,
      age: (a, b) => a.boughtDay - b.boughtDay || a.id - b.id,
    };
    const rows = [...own]
      .sort(order[this.listSort])
      .map((t) => {
        const names = t.route.map((s) => world.stationById(s.stationId)?.name ?? '?').map(esc).join(' → ');
        return `<tr class="${t.problem ? 'problem' : ''}" data-train="${t.id}">
          <td>${trainName(t)}</td><td>${locoById(t.locoId).name}${t.refit ? ' <span class="dim">→ new</span>' : ''}</td><td>${names}${t.group && !this.listGroup ? ` <span class="tag">${esc(t.group)}</span>` : ''}</td>
          <td>${esc(t.status)}</td><td class="num">${Math.round(t.speed)}</td>
          <td class="num">${profitText(this.api.economy.trainMoney.get(t.id)?.year.income ?? 0, this.api.economy.trainMoney.get(t.id)?.year.costs ?? 0)}</td></tr>`;
      })
      .join('');
    const sorts: [ListSort, string][] = [
      ['problem', 'Problems first'],
      ['profit', 'Best earners'],
      ['worst', 'Worst earners'],
      ['age', 'Oldest'],
      ['id', 'Number'],
    ];
    const auto = this.api.autoReplace();
    const tools = this.listGroup
      ? `<p>${own.length} train${own.length === 1 ? '' : 's'} in this group: <button data-gengines>New engines for all</button>
          <select data-gpriority><option value="">Priority for all…</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></select></p>`
      : `<p>Replace engines by themselves: <select data-auto>${[[0, 'never'], [15, 'after 15 years'], [20, 'after 20 years'], [25, 'after 25 years'], [30, 'after 30 years']].map(([v, n]) => `<option value="${v}" ${v === auto ? 'selected' : ''}>${n}</option>`).join('')}</select> <span class="dim">with the fastest engine for the train, while you have $200,000 in hand</span></p>`;
    const chips = groups.length ? `<p>Group: <button class="${this.listGroup ? '' : 'on'}" data-group="">All</button> ${groups.map((g) => `<button class="${g === this.listGroup ? 'on' : ''}" data-group="${esc(g)}">${esc(g)}</button>`).join(' ')}</p>` : '';
    box.innerHTML = `${chips}${tools}<p>Sort: ${sorts.map(([k, n]) => `<button class="${k === this.listSort ? 'on' : ''}" data-sort="${k}">${n}</button>`).join(' ')}</p>
      <table class="trains"><tr><th>Train</th><th>Engine</th><th>Route</th><th>Doing</th><th>km/h</th><th>Profit this year</th></tr>${rows}</table>
      <p class="dim">Click a train to open it. Keys <b>[</b> and <b>]</b> step through your trains, <b>{</b> and <b>}</b> through your stations.</p>`;
  }

  // ---------- Company and Finance report ----------

  showCompany(): void {
    this.view = { kind: 'company' };
    this.api.select(null);
    this.open('Your railroad', '<div class="company"></div><p class="err"></p>');
    const box = this.body.querySelector<HTMLElement>('.company')!;
    // One listener for the whole window, so redrawing it never loses a click.
    box.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-industries]')) {
        this.showIndustries();
        return;
      }
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-trade]');
      if (!b) return;
      const err = this.api.trade(b.dataset.trade as 'sellShare' | 'buyShare' | 'issueBond' | 'repayBond');
      this.error(err ?? '');
      this.renderCompany(true);
    });
    this.renderCompany(true);
  }

  /** This era's goals and the score so far. */
  private goalsHtml(): string {
    const { settings } = this.api;
    if (settings.sandbox) return '';
    const s = this.api.score();
    const list = this.api.goals();
    const open = list.filter((g) => g.goal.state === 'open');
    const era = open.length ? Math.min(...open.map((g) => g.goal.era)) : -1;
    const shown = list.filter((g) => g.goal.era === era || g.goal.state === 'met');
    const mark = { open: '○', met: '✓', missed: '✗' } as const;
    const rows = shown
      .map(({ goal: g, progress: p }) => `<tr class="${g.state === 'met' ? 'ok' : ''}"><td>${mark[g.state]} ${goalText(g)}${g.state === 'open' && p ? ` <span class="dim">(${Math.min(p[0], p[1])} of ${p[1]})</span>` : ''}${g.state === 'open' ? `, by the end of ${g.by}` : ''}</td><td class="num">${money(g.bonus)}</td></tr>`)
      .join('');
    const missed = list.filter((g) => g.goal.state === 'missed').length;
    return `${list.length ? `<h3>Goals</h3><table class="trains goals">${rows || '<tr><td class="dim">No goals left.</td></tr>'}</table>${missed ? `<p class="dim">${missed} missed.</p>` : ''}
      <p class="dim">Goals add to your score, not your cash. Meeting all three of an era adds $500,000 more.</p>` : ''}
      <p>Score so far <b>${money(s.total)}</b> <span class="dim">(${s.title}): net worth${s.goals ? ` + goals ${money(s.goals)}` : ''}, × ${s.factor.toFixed(1)} for your level and rivals. Final count on 1 January ${settings.endYear}.</span></p>`;
  }

  private companyHtml = '';

  private renderCompany(force = false): void {
    const box = this.body.querySelector<HTMLElement>('.company');
    if (!box) return;
    const { company: c } = this.api;
    const y = this.api.yearIndex();
    const year = this.api.year();
    const worth = this.api.netWorth();
    const price = this.api.sharePrice();
    const now = c.year(y);
    const last = c.year(y - 1);
    const row = (name: string, a: number, b: number, cls = ''): string =>
      `<tr class="${cls}"><td>${name}</td><td class="num">${money(Math.round(a))}</td><td class="num dim">${y > 0 ? money(Math.round(b)) : '–'}</td></tr>`;
    const sum = (b: typeof now, lines: readonly string[]): number => lines.reduce((s, l) => s + b[l as keyof typeof b], 0);
    const incomeRows = INCOME_LINES.filter((l) => now[l] || last[l]).map((l) => row(LINE_NAMES[l], now[l], last[l])).join('');
    const costRows = COST_LINES.filter((l) => now[l] || last[l]).map((l) => row(LINE_NAMES[l], now[l], last[l])).join('');
    const bonds = c.bonds.length
      ? c.bonds.map((b) => `${money(b.amount)} at ${Math.round(b.rate * 100)}%`).join(', ')
      : 'none';
    const html = `
      <table class="kv">
        <tr><td>Net worth</td><td class="num"><b>${money(worth)}</b></td></tr>
        <tr><td class="dim">Cash</td><td class="num">${money(this.api.cash())}</td></tr>
        <tr><td class="dim">Track, stations and industries (at cost)</td><td class="num">${money(Math.round(c.assets))}</td></tr>
        <tr><td class="dim">Trains (at resale)</td><td class="num">${money(worth - this.api.cash() - Math.round(c.assets) + c.debt() + c.equity)}</td></tr>
        ${c.equity ? `<tr><td class="dim">Raised from selling shares</td><td class="num">${c.equity > 0 ? '−' : ''}${money(Math.abs(c.equity))}</td></tr>` : ''}
        ${c.debt() ? `<tr><td class="dim">Bonds owed</td><td class="num warn">−${money(c.debt())}</td></tr>` : ''}
        <tr><td>Operating profit this year</td><td class="num ${c.profit(y) < 0 ? 'warn' : 'ok'}">${money(Math.round(c.profit(y)))}</td></tr>
      </table>
      ${this.goalsHtml()}
      <div class="btnrow"><button data-industries>Your industries (I)</button></div>
      <h3>Shares</h3>
      <p>Share price <b>${money(price)}</b>${c.pressure < -0.005 ? ' <span class="warn">(down after selling; it recovers over the months)</span>' : c.pressure > 0.005 ? ' <span class="ok">(up after buying)</span>' : ''}.
      The railroad holds <b>${c.ownShares} of ${SHARES}</b> of its own shares; the public holds ${c.publicShares()}${this.api.rivals
        .filter((r) => c.holdings[r.id] > 0)
        .map((r) => `; <span class="${c.holdings[r.id] >= 3 ? 'warn' : ''}">the ${r.name} holds ${c.holdings[r.id]}</span>`)
        .join('')}.</p>
      <div class="btnrow">
        <button data-trade="sellShare" ${c.ownShares ? '' : 'disabled'}>Sell one share (+${money(c.bidPrice(price))})</button>
        <button data-trade="buyShare" ${c.ownShares < SHARES ? '' : 'disabled'}>Buy one back (−${money(c.askPrice(price))})</button>
      </div>
      <p class="dim">Selling your own shares raises cash fast but lowers the price. A rival needs 5 of your shares to take you over, so once you hold 6 you are safe.</p>
      ${
        c.bondsAllowed || c.bonds.length
          ? `<h3>Bonds</h3><p>Bonds out: ${bonds}. Interest is paid every month.</p>
             <div class="btnrow">
               <button data-trade="issueBond" ${c.bondsAllowed && c.bonds.length < MAX_BONDS ? '' : 'disabled'}>Issue a bond (+${money(BOND_SIZE)} at ${Math.round(c.nextBondRate() * 100)}%)</button>
               <button data-trade="repayBond" ${c.bonds.length ? '' : 'disabled'}>Repay the dearest bond</button>
             </div>
             <p class="dim">Each bond borrows ${money(BOND_SIZE)}; the rate rises 1% for each bond already out, up to ${MAX_BONDS} bonds.</p>`
          : ''
      }
      <h3>Finance report</h3>
      <table class="trains fin">
        <tr><th></th><th class="num">${year}</th><th class="num">${y > 0 ? year - 1 : "last year"}</th></tr>
        <tr class="sub"><td colspan="3"><b>Income</b></td></tr>
        ${incomeRows || '<tr><td colspan="3" class="dim">nothing yet</td></tr>'}
        ${row('<b>Total income</b>', sum(now, INCOME_LINES), sum(last, INCOME_LINES))}
        <tr class="sub"><td colspan="3"><b>Costs</b></td></tr>
        ${costRows || '<tr><td colspan="3" class="dim">nothing yet</td></tr>'}
        ${row('<b>Total costs</b>', sum(now, COST_LINES), sum(last, COST_LINES))}
        ${row('<b>Operating profit</b>', c.profit(y), c.profit(y - 1))}
      </table>
      <p class="dim">Operating profit is what trains earned less running costs and interest. Building, shares and bonds are not part of it.</p>`;
    if (!force && html === this.companyHtml) return;
    this.companyHtml = html;
    box.innerHTML = html;
  }

  // ---------- the game menu ----------

  showMenu(): void {
    this.view = { kind: 'menu' };
    const power = this.api.power();
    this.api.select(null);
    const now = this.api.settings.traffic;
    this.open(
      'Game',
      `<h3>Save</h3>
       <div class="btnrow">
         <input type="text" data-savename maxlength="40" value="${esc(`${this.api.settings.home}, ${this.api.dateText()}`)}" aria-label="Name for this save">
         <button class="primary" data-save>Save game</button>
         <button data-savefile title="Keeps the game as a file you can copy to another computer">Save to a file</button>
       </div>
       <p class="err" data-saveerr></p>
       <h3>Load</h3>
       <div class="saves">${savesList(this.api.saves(), true)}</div>
       <div class="btnrow"><button data-loadfile>Load from a file…</button><input type="file" accept=".json,application/json" hidden></div>
       <p class="dim">The game saves itself four times a year and when you close it. Autosaves cover the last three game years or games.</p>
       <div class="btnrow"><button data-mainmenu>Main menu (saves this game first)</button></div>
       <p class="dim">${this.api.settings.sandbox ? 'Sandbox: no money, no end.' : `Level: ${LEVELS[this.api.settings.level].name}. The game is scored on 1 January ${this.api.settings.endYear}.`}</p>
       <p><label><input type="checkbox" data-guide ${this.api.guide() ? 'checked' : ''}> Show the first steps</label></p>
       <h3>Sound</h3>
       <p><label>Volume <input type="range" min="0" max="100" step="5" value="${Math.round(this.api.volume() * 100)}" data-vol></label> <span class="dim">V turns sound off and on.</span></p>
       <h3>Picture and battery</h3>
       ${(Object.keys(PICTURE_NAMES) as Picture[])
         .map((p) => `<label class="loco ${p === power.picture ? 'on' : ''}"><input type="radio" name="picture" value="${p}" ${p === power.picture ? 'checked' : ''}> <b>${PICTURE_NAMES[p]}</b><br><span class="dim">${PICTURE_TEXT[p]}${p === 'auto' ? (power.onBattery === null ? " This browser can't tell when you are on battery, so choose Cool yourself then." : power.onBattery ? ' On battery now.' : ' Plugged in now.') : ''}</span></label>`)
         .join('')}
       <h3>Light</h3>
       ${(Object.keys(DAYTIME_NAMES) as Daytime[])
         .map((d) => `<label class="loco ${d === this.api.daytime() ? 'on' : ''}"><input type="radio" name="daytime" value="${d}" ${d === this.api.daytime() ? 'checked' : ''}> <b>${DAYTIME_NAMES[d]}</b><br><span class="dim">${DAYTIME_TEXT[d]}</span></label>`)
         .join('')}
       <h3>Traffic</h3>
       ${(Object.keys(TRAFFIC_NAMES) as Traffic[])
         .map((t) => `<label class="loco ${t === now ? 'on' : ''}"><input type="radio" name="traffic" value="${t}" ${t === now ? 'checked' : ''}> <b>${TRAFFIC_NAMES[t]}</b><br><span class="dim">${TRAFFIC_TEXT[t]}</span></label>`)
         .join('')}
       <p class="dim">You can change this at any time. It applies the next time each train sets off.</p>
       <p class="err"></p>`,
    );
    const err = (m: string | null): void => {
      this.body.querySelector('[data-saveerr]')!.textContent = m ?? '';
      if (!m) this.showMenu();
    };
    const name = (): string => this.body.querySelector<HTMLInputElement>('[data-savename]')!.value.trim() || 'Untitled';
    this.on('[data-save]', () => err(this.api.saveAs(name())));
    this.on('[data-guide]', (el) => this.api.setGuide((el as HTMLInputElement).checked), 'change');
    this.on('[data-vol]', (el) => this.api.setVolume(Number((el as HTMLInputElement).value) / 100), 'change');
    this.on('[data-savefile]', () => this.api.saveFile());
    this.on('[data-mainmenu]', () => this.api.mainMenu());
    wireSaves(this.body, this.api, err);
    this.on('input[name=picture]', (el) => {
      power.set((el as HTMLInputElement).value as Picture);
      this.showMenu();
    }, 'change');
    this.on('input[name=daytime]', (el) => {
      this.api.setDaytime((el as HTMLInputElement).value as Daytime);
      this.showMenu();
    }, 'change');
    this.on('input[name=traffic]', (el) => {
      this.api.setTraffic((el as HTMLInputElement).value as Traffic);
      this.showMenu();
    }, 'change');
  }

  // ---------- towns ----------

  private cargoCell(c: CargoId): string {
    return `<button class="cargo${this.api.focused() === c ? ' on' : ''}" data-cargo="${c}" title="Show who has and who wants ${CARGO[c].name.toLowerCase()} on the map">${cargoIcon(c)}${CARGO[c].name}</button>`;
  }
  private stockCell(s: Supply): string {
    return s.waiting === null
      ? '<span class="dim">none yet</span>'
      : `<span class="gauge" title="${s.waiting.toFixed(1)} of ${s.cap} loads"><i style="width:${Math.min(100, (s.waiting / Math.max(1, s.cap)) * 100)}%"></i></span> <b>${s.waiting.toFixed(1)}</b> <span class="dim">of ${s.cap}</span>`;
  }
  private wantCell(w: Want): string {
    if (w.met) return `<span class="ok">✓ supplied</span> <span class="dim">last ${this.api.dateOf(w.last!)}</span>`;
    return `<span class="warn">wanted</span>${w.last === null ? '' : ` <span class="dim">last ${this.api.dateOf(w.last)}</span>`}`;
  }

  showTown(c: City): void {
    this.view = { kind: 'town', c };
    this.api.select(null);
    this.open(c.name, '<div class="town"></div>');
    this.renderTown(c);
  }

  private renderTown(c: City): void {
    const box = this.body.querySelector<HTMLElement>('.town');
    if (!box) return;
    const { economy, world } = this.api;
    const p = this.api.town(c);
    const size = TOWN_SIZES[c.size];
    const cs = economy.cityStats.get(c.name)!;
    const near = new Map(this.api.sources(c, p.wants.map((w) => w.cargo)).map((s) => [s.cargo, s]));
    const st = world.stations.find((s) => ownerOf(s) === 0 && s.town === c.name);
    const plants = industriesOf(world, c);
    const next = Number.isFinite(size.growTo);
    const html = `<p>${size.name}. ${
      next ? `<span class="gauge wide"><i style="width:${Math.min(100, (cs.growth / size.growTo) * 100)}%"></i></span> <b>${Math.floor(cs.growth)}</b> of ${size.growTo} carloads to become a ${TOWN_SIZES[(c.size + 1) as 1 | 2 | 3].name.toLowerCase()}` : 'It is as big as a town can get.'
    }</p>
      <h3>Has</h3>
      ${p.supplies.length ? `<table class="trains needs"><tr><th>Cargo</th><th>Waiting for you</th><th>A month</th></tr>${p.supplies.map((s) => `<tr><td>${this.cargoCell(s.cargo)}</td><td>${this.stockCell(s)}</td><td class="num">${s.rate.toFixed(1)}</td></tr>`).join('')}</table>` : '<p class="dim">Nothing yet: villages send no passengers or mail.</p>'}
      <h3>Wants</h3>
      <table class="trains needs"><tr><th>Cargo</th><th></th><th title="What a carload pays today">Pays</th></tr>${p.wants
        .map((w) => {
          const s = near.get(w.cargo);
          const from = s ? `<a href="#" data-src="${s.x},${s.y}">${esc(s.name)}, ${Math.round(s.km)} km</a>` : CARGO[w.cargo].byDistance ? '<span class="dim">any other town</span>' : '<span class="dim">nobody makes it</span>';
          return `<tr><td>${this.cargoCell(w.cargo)}</td><td>${this.wantCell(w)}<br><span class="dim">from</span> ${from}</td><td class="num">${money(economy.priceNow(w.cargo))}${CARGO[w.cargo].byDistance ? '/km' : ''}</td></tr>`;
        })
        .join('')}</table>
      ${plants.length ? `<h3>Its industries</h3><p>${plants.map((i) => {
        const { produces, consumes } = INDUSTRY[i.kind];
        return `<a href="#" class="works" data-ind="${i.id}">${esc(i.name)}: ${consumes.length ? `${consumes.map((k) => cargoIcon(k)).join('')} → ` : ''}${produces ? cargoIcon(produces) : 'used up'}</a>`;
      }).join('')}</p>` : ''}
      <div class="btnrow">${st ? `<button class="primary" data-st="${st.id}">Your ${STATION_TYPES[st.kind].name.toLowerCase()} here</button>` : '<span class="dim">You have no depot here. Press S, then click in or beside the town to build one.</span>'}</div>`;
    if (box.dataset.html === html) return;
    box.dataset.html = html;
    box.innerHTML = html;
    this.on('[data-src]', (el) => {
      const [x, y] = el.dataset.src!.split(',').map(Number);
      this.api.centreOn(x - 0.5, y - 0.5);
    });
    this.on('[data-ind]', (el) => this.showIndustry(world.industries[Number(el.dataset.ind) - 1]));
    this.on('[data-st]', (el) => this.showStation(world.stationById(Number(el.dataset.st))!));
  }

  // ---------- industries ----------

  private ownerText(ind: Industry): string {
    if (ind.owner === undefined) return 'its founders';
    return ind.owner === 0 ? '<b class="ok">you</b>' : `<span class="warn">the ${this.api.rivals.find((r) => r.id === ind.owner)?.name ?? 'a rival'}</span>`;
  }

  showIndustry(ind: Industry): void {
    this.view = { kind: 'industry', ind };
    this.api.select(null);
    const { economy } = this.api;
    const info = INDUSTRY[ind.kind];
    const place = this.api.industry(ind);
    const trade = economy.industryTrade.get(ind.id) ?? { year: 0, last: 0 };
    const price = industryPrice(ind, economy);
    const pct = Math.round(OWNER_SHARE * 100);
    this.open(
      ind.name,
      `<p>A ${INDUSTRY_SIZE_NAMES[ind.level].toLowerCase()} ${info.name.toLowerCase()}${ind.town ? ` in <b>${esc(ind.town)}</b>, served by the depot there` : ', served by an annex beside it'}.</p>
       <table class="kv">
         ${place.wants.map((w) => `<tr><th>Wants</th><td>${this.cargoCell(w.cargo)} ${this.wantCell(w)}</td></tr>`).join('')}
         ${place.supplies.map((s) => `<tr><th>Makes</th><td>${this.cargoCell(s.cargo)} ${s.rate.toFixed(1)} loads a month</td></tr><tr><th>Waiting for you</th><td>${this.stockCell(s)}</td></tr>`).join('')}
         <tr><th>Owner</th><td>${this.ownerText(ind)}</td></tr>
         <tr><th>Carloads in and out</th><td>paid ${money(trade.year)} this year, ${money(trade.last)} last year</td></tr>
         <tr><th>Owner’s share</th><td>${pct}%: ${money(trade.year * OWNER_SHARE)} this year, ${money(trade.last * OWNER_SHARE)} last year</td></tr>
         ${ind.owner === 0 && ind.paid ? `<tr><th>You paid</th><td>${money(ind.paid)}</td></tr>` : ''}
       </table>
       ${
         ind.owner === undefined && !this.api.settings.sandbox
           ? `<div class="btnrow"><button class="primary" data-buyind>${this.api.rivals.some((r) => !r.gone) ? `Bid for it: opens at ${money(price)}` : `Buy it: ${money(price)}`}</button></div>
              <p class="dim">The owner earns ${pct}% of the pay on every carload it sends or receives, on top of what the train earns, whoever hauls it.${this.api.rivals.some((r) => !r.gone) ? ' Your rivals can bid too.' : ''}</p>`
           : ''
       }
       <p class="err"></p>
       <div class="btnrow"><button data-allind>All industries (I)</button></div>`,
    );
    this.on('[data-buyind]', () => {
      const e = this.api.buyIndustry(ind);
      if (e) this.error(e);
    });
    this.on('[data-allind]', () => this.showIndustries());
  }

  /** After a sale: brings an open industry window up to date. */
  refreshIndustry(ind: Industry): void {
    if (this.view?.kind === 'industry' && this.view.ind === ind) this.showIndustry(ind);
    else if (this.view?.kind === 'industries') this.showIndustries();
  }

  showIndustries(): void {
    this.view = { kind: 'industries' };
    this.api.select(null);
    const { world, economy } = this.api;
    const trade = (i: Industry): { year: number; last: number } => economy.industryTrade.get(i.id) ?? { year: 0, last: 0 };
    const row = (i: Industry): string => `<tr data-ind="${i.id}"><td>${esc(i.name)}</td><td>${INDUSTRY_SIZE_NAMES[i.level]}</td><td>${this.ownerText(i)}</td>
      <td class="num">${money(trade(i).last * OWNER_SHARE)}</td><td class="num">${money(trade(i).year * OWNER_SHARE)}</td><td class="num">${i.owner === undefined ? money(industryPrice(i, economy)) : i.paid && i.owner === 0 ? `<span class="dim">paid ${money(i.paid)}</span>` : ''}</td></tr>`;
    const mine = world.industries.filter((i) => i.owner === 0);
    const rest = world.industries.filter((i) => i.owner !== 0 && yearlyShare(i, economy) > 0).sort((a, b) => yearlyShare(b, economy) - yearlyShare(a, economy));
    const head = '<tr><th>Industry</th><th>Size</th><th>Owner</th><th title="The owner’s share of the pay for its carloads">Share last year</th><th>This year</th><th>Price</th></tr>';
    this.open(
      'Industries',
      `${this.listTabs('industries')}<h3>Yours</h3>${mine.length ? `<table class="trains">${head}${mine.map(row).join('')}</table>` : '<p class="dim">None yet. Click an industry on the map, or one below, to bid for it.</p>'}
       <h3>Others with traffic</h3>${rest.length ? `<table class="trains">${head}${rest.slice(0, 30).map(row).join('')}</table>` : '<p class="dim">No carloads have moved yet.</p>'}
       <p class="dim">An owner earns ${Math.round(OWNER_SHARE * 100)}% of the pay on every carload an industry sends or receives, whoever hauls it. To build a new plant, open a town’s depot.</p>`,
      true,
    );
    this.wireTabs();
    this.on('[data-ind]', (el) => {
      const i = world.industries[Number(el.dataset.ind) - 1];
      this.api.centreOn(i.x, i.y);
      this.showIndustry(i);
    });
  }

  /** In a depot's window: the plants that can be built in its town. */
  private buildHtml(c: City): string {
    const n = industriesOf(this.api.world, c).length;
    const lots = LOTS[c.size];
    const list = buildableIn(this.api.world, c);
    return `<h3>Build an industry</h3><p class="dim">${n} of ${lots} lots used in ${esc(c.name)}. A small plant costs ${money(priced(BUILD_PRICE))}, and you own it.</p>
      ${n < lots ? `<div class="btnrow">${list.map(({ kind, why }) => `<button data-plant="${kind}" ${why ? `disabled title="Not here: ${esc(why)}"` : `title="Turns ${INDUSTRY[kind].consumes.map((g) => CARGO[g].name.toLowerCase()).join(' or ')} into ${CARGO[INDUSTRY[kind].produces!].name.toLowerCase()}"`}>${INDUSTRY[kind].name}</button>`).join('')}</div>` : ''}`;
  }

  // ---------- news and patents ----------

  showNews(): void {
    this.view = { kind: 'news' };
    this.api.select(null);
    this.open('News and patents', '<div class="newslog"></div>');
    this.renderNews();
  }

  private renderNews(): void {
    const box = this.body.querySelector('.newslog');
    if (!box) return;
    const { news, economy } = this.api;
    const who = (id: number): string => (id === 0 ? '<b class="ok">you</b>' : `the ${this.api.rivals.find((r) => r.id === id)?.name ?? '?'}`);
    const held = news.held.map((h) => {
      const p = patentById(h.id);
      return `<tr><td><b>${p.name}</b><br><span class="dim">${p.effect.replace('Your', h.owner === 0 ? 'Your' : 'Their').replace('pay you', h.owner === 0 ? 'pay you' : 'pay them')}</span></td><td>${who(h.owner)}<br><span class="dim">until ${this.api.dateOf(h.until)}</span></td></tr>`;
    });
    const now = [
      news.mood ? `<p class="${news.mood.kind === 'boom' ? 'ok' : 'bad'}">${news.mood.kind === 'boom' ? 'Boom: everything pays 20% more.' : 'Hard times: everything pays 20% less.'}</p>` : '',
      ...news.demand.map((d) => {
        const pct = Math.round((economy.demand[d.cargo] - 1) * 100);
        return `<p><span class="dot" style="background:${CARGO_COLOR[d.cargo]}"></span>${CARGO[d.cargo].name}: <span class="${pct > 0 ? 'ok' : 'bad'}">${pct > 0 ? '+' : '−'}${Math.abs(pct)}%</span></p>`;
      }),
    ].join('');
    const html = `<h3>Prices now</h3>${now || '<p class="dim">Nothing out of the ordinary.</p>'}
      <h3>Patents in force</h3>${held.length ? `<table class="trains goals">${held.join('')}</table>` : '<p class="dim">None at the moment.</p>'}
      ${news.open.length ? `<p class="dim">Free for everyone: ${news.open.map((id) => patentById(id).name).join(', ')}.</p>` : ''}
      <h3>Headlines</h3>
      ${news.log.length ? news.log.slice(0, 60).map((h) => `<p><span class="dim">${this.api.dateOf(h.day)}</span> <b class="${h.mood === 'good' ? 'ok' : h.mood === 'bad' ? 'bad' : ''}">${esc(h.title)}</b>${h.text ? ` <span class="dim">${esc(h.text)}</span>` : ''}</p>`).join('') : '<p class="dim">No news yet.</p>'}`;
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  // ---------- Competition report ----------

  showCompetition(): void {
    this.view = { kind: 'competition' };
    this.api.select(null);
    this.open('Rival railroads', '<div class="competition"></div><p class="err"></p>', true);
    const box = this.body.querySelector<HTMLElement>('.competition')!;
    box.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-rival]');
      if (!b) return;
      const err = this.api.tradeRival(Number(b.dataset.rival), b.dataset.what as 'buy' | 'sell' | 'buyout');
      this.error(err ?? '');
      this.renderCompetition(true);
    });
    this.renderCompetition(true);
  }

  private competitionHtml = '';

  private renderCompetition(force = false): void {
    const box = this.body.querySelector<HTMLElement>('.competition');
    if (!box) return;
    const api = this.api;
    const y = api.yearIndex();
    const live = api.rivals.filter((r) => !r.gone);
    const who = (c: Company): string => {
      const parts = [`you ${c.holdings[0]}`, ...api.rivals.filter((r) => c.holdings[r.id] > 0 && r.id !== c.id).map((r) => `${r.tycoon.name.split(' ').pop()} ${c.holdings[r.id]}`)];
      if (c.id !== 0) parts.splice(1, 0, `itself ${c.holdings[c.id]}`);
      return parts.join(', ') + `, public ${c.publicShares()}`;
    };
    const row = (id: number, name: string, c: Company, color: string): string => `<tr>
        <td><span class="dot" style="background:${color}"></span> ${name}</td>
        <td class="num">${money(api.worthOf(id))}</td><td class="num">${money(api.cashOf(id))}</td>
        <td class="num">${money(Math.round(c.profit(y)))}</td><td class="num">${api.trackOf(id)}</td>
        <td class="num">${api.trainsOf(id)}</td><td class="num">${money(api.priceOf(id))}</td>
        <td class="dim">${who(c)}</td></tr>`;
    const table = `<table class="trains comp"><tr><th>Railroad</th><th>Net worth</th><th>Cash</th><th title="Operating profit this year">Profit</th><th title="Squares of track">Track</th><th>Trains</th><th>Share</th><th>Shareholders</th></tr>
      ${row(0, '<b>Yours</b>', api.company, '#ffe08a')}
      ${live.map((r) => row(r.id, r.name, r.company, r.tycoon.color)).join('')}</table>`;
    const cards = live
      .map((r) => {
        const c = r.company;
        const price = api.priceOf(r.id);
        const canOut = c.canBuyOut(0);
        return `<div class="tycoon">${portraitSvg(r.tycoon, 60)}
          <div><b style="color:${r.tycoon.color}">${r.tycoon.name}</b> <span class="dim">(${r.tycoon.years})</span><br>
          The <b>${r.name}</b>, from ${r.home}. <span class="dim">${r.tycoon.bio}</span>
          <p>You hold <b>${c.holdings[0]} of ${SHARES}</b> shares; ${c.publicShares()} with the public.</p>
          <div class="btnrow">
            <button data-rival="${r.id}" data-what="buy" ${c.publicShares() ? '' : 'disabled'}>Buy a share (${money(c.askPrice(price))})</button>
            <button data-rival="${r.id}" data-what="sell" ${c.holdings[0] ? '' : 'disabled'}>Sell a share (${money(c.bidPrice(price))})</button>
            <button data-rival="${r.id}" data-what="buyout" ${canOut ? '' : 'disabled'} title="Possible once no shares are left with the public">Buy it out (${money(c.buyOutCost(0, price))})</button>
          </div></div></div>`;
      })
      .join('');
    const html = `${table}
      ${live.length ? cards : '<p class="dim">No rival railroads are running. Choose up to three when you start a new game.</p>'}
      <p class="dim">Rivals start far away and spread toward you. A town served by two railroads splits its passengers and mail between them, and the first railroad to link two towns wins the bonus. A railroad can be bought out once none of its shares are left with the public: the buyer pays twice the share price for every share it doesn't hold. A rival holding ${TAKEOVER_SHARES} or more of your shares may try (they leave your shares alone for the first ${GRACE_YEARS} years). Hold your own shares to stay safe.</p>`;
    if (!force && html === this.competitionHtml) return;
    this.competitionHtml = html;
    box.innerHTML = html;
  }

  /** The end of the game: the player's railroad was bought out. */
  showGameOver(text: string): void {
    this.view = { kind: 'over' };
    this.api.select(null);
    this.open('Bought out', `<p>${esc(text)}</p><p>Your score is not kept in the hall of fame.</p><div class="btnrow"><button class="primary" data-over>Main menu</button></div>`);
    this.on('[data-over]', () => this.api.mainMenu());
  }

  // ---------- Goods report ----------

  showGoods(): void {
    this.view = { kind: 'goods' };
    this.api.select(null);
    this.open('Goods report', '<div class="goods"></div>');
    this.tick();
  }

  private renderGoods(): void {
    const box = this.body.querySelector('.goods');
    if (!box) return;
    const { economy } = this.api;
    const rows = CARGO_IDS.map((c) => {
      const info = CARGO[c];
      const level = economy.market[c];
      const news = economy.demand[c] * economy.climate;
      const pct = Math.round(level * news * 100);
      return `<tr title="${news === 1 ? 'No news moves it now' : `The news: ${news > 1 ? '+' : '−'}${Math.round(Math.abs(news - 1) * 100)}%`}. Deliveries: ${level > 0.995 ? 'full price' : `−${Math.round((1 - level) * 100)}%`}.">
        <td>${this.cargoCell(c)}</td>
        <td class="num">${money(economy.priceNow(c))}${info.byDistance ? '/km' : ''}</td>
        <td class="num ${pct < 90 ? 'warn' : ''}">${pct}%</td>
        <td>${sparkline([...economy.priceHistory[c], level], CARGO_COLOR[c])}</td>
        <td class="num">${Math.round(economy.hauled[c])} <span class="dim">(${Math.round(economy.hauledLast[c])})</span></td></tr>`;
    }).join('');
    const html = `<table class="trains goods"><tr><th>Cargo</th><th>Today</th><th title="Share of the normal price">%</th><th>Last 2 years</th><th title="Loads you delivered this year (last year)">Hauled</th></tr>${rows}</table>
      <p class="dim">Click a cargo to see on the map who has it and who wants it. Hauled: loads you delivered this year (last year in brackets). Passengers and mail pay per km of distance, times a speed factor and the station bonuses. Freight pays a price per load wherever it goes. Every load delivered lowers its price a little (freight 0.5%, passengers and mail 0.1%, never below 40%), and it recovers by itself over a couple of months.</p>`;
    if (box.innerHTML !== html) box.innerHTML = html;
  }

  /** Updates the moving parts of the open window. */
  tick(): void {
    const v = this.view;
    if (!v) return;
    if (v.kind === 'news') {
      this.renderNews();
    } else if (v.kind === 'competition') {
      this.renderCompetition();
    } else if (v.kind === 'company') {
      this.renderCompany();
    } else if (v.kind === 'goods') {
      this.renderGoods();
    } else if (v.kind === 'stations') {
      this.renderStations();
    } else if (v.kind === 'list') {
      this.renderList();
    } else if (v.kind === 'town') {
      this.renderTown(v.c);
    } else if (v.kind === 'station') {
      const el = this.body.querySelector<HTMLElement>('[data-waiting]');
      if (el) {
        const w = this.api.economy.waiting.get(v.st.id);
        const html = w ? amounts(w) : '<span class="dim">nothing</span>';
        if (el.innerHTML !== html) el.innerHTML = html;
      }
    } else if (v.kind === 'train') {
      const t = v.t;
      if (!this.api.trains.trains.includes(t)) {
        this.close();
        return;
      }
      const status = this.body.querySelector<HTMLElement>('[data-status]');
      if (status) {
        status.textContent = t.givingWay ? `${t.status}, slowly: letting another train through` : t.status;
        status.className = `status ${t.problem ? 'bad' : 'ok'}`;
      }
      const set = (sel: string, html: string): void => {
        const el = this.body.querySelector<HTMLElement>(sel);
        if (el && el.innerHTML !== html) el.innerHTML = html;
      };
      const best = bestLoco(t.cars, this.api.year());
      const eb = this.body.querySelector<HTMLButtonElement>('[data-engine]');
      if (eb) {
        const text = t.refit
          ? `Cancel the new ${locoById(t.refit).name}`
          : best.id === t.locoId
            ? `New ${best.name} (${money(this.api.trains.refitCost(t, best.id))})`
            : `Change engine: ${best.name}, ${best.topSpeed} km/h (${money(this.api.trains.refitCost(t, best.id))})`;
        if (eb.textContent !== text) eb.textContent = text;
        eb.title = 'The fastest engine on sale for these cars, fitted at the next stop. The old one is traded in.';
      }
      set('[data-speed]', `${Math.round(t.speed)} km/h`);
      set('[data-cars]', carChips(t.cars, false, t.loads.map((l) => l.amount)));
      const m = this.api.economy.trainMoney.get(t.id);
      const row = (label: string, x: { income: number; costs: number } | undefined): string =>
        `<tr><th>${label}</th><td>${money(Math.round(x?.income ?? 0))} earned · ${money(Math.round(x?.costs ?? 0))} running costs · profit ${profitText(x?.income ?? 0, x?.costs ?? 0)}</td></tr>`;
      set('[data-money]', row('This year', m?.year) + row('Last year', m?.last) + row('Since bought', m?.total));
      const age = (this.api.trains.day - t.boughtDay) / 365;
      set(
        '[data-age]',
        `${WORK_NAMES[locoById(t.locoId).work]} engine, ${age < 1 ? 'less than a year' : `${Math.floor(age)} year${Math.floor(age) === 1 ? '' : 's'}`} old · running costs now ${money(runningCostPerYear(locoById(t.locoId), t.cars.length, age))} a year${this.api.settings.breakdowns ? ` · last serviced ${Math.max(0, Math.round((this.api.trains.day - t.serviced) / 30.4))} months ago, chance of a breakdown ${Math.round((1 - (1 - this.api.trains.breakdownRisk(t)) ** 30) * 100)}% a month` : ''}`,
      );
      set(
        '[data-trip]',
        t.lastTripDays === null ? 'No trip finished yet.' : `Last trip between stops: ${Math.round(t.lastTripDays)} days.`,
      );
      this.body.querySelectorAll<HTMLElement>('.stop').forEach((row) => {
        row.classList.toggle('next', Number(row.dataset.i) === t.stop);
      });
    }
  }
}

const ago = (t: number): string => {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)} h ago`;
  return new Date(t).toLocaleDateString();
};

/** The saves as rows with Load, Save over and Delete. */
export function savesList(saves: SlotInfo[], playing: boolean): string {
  if (!saves.length) return '<p class="dim">No saved games yet.</p>';
  return saves
    .map(
      (s) => `<div class="save" data-slot="${esc(s.slot)}"><div><b>${esc(s.name)}</b> <span class="dim">${ago(s.savedAt)}</span><br>
        <span class="dim">${esc(s.title.home)} · ${esc(s.title.date)} · worth ${money(s.title.worth)} · ${s.title.trains} train${s.title.trains === 1 ? '' : 's'}</span></div>
        <div class="btnrow"><button class="small primary" data-load>Load</button>${playing && !s.auto && !s.flat ? '<button class="small" data-over>Save over</button>' : ''}${s.flat ? '' : '<button class="small" data-del>Delete</button>'}</div></div>`,
    )
    .join('');
}

export type SaveActions = Pick<PanelApi, 'saves' | 'saveOver' | 'loadSlot' | 'loadText' | 'deleteSave'>;

/** Makes the save rows and "Load from a file" work. Deleting, and loading over a running game, ask for a second click. */
export function wireSaves(box: HTMLElement, api: SaveActions, done: (error: string | null) => void): void {
  const sure = (b: HTMLElement, ask: string, act: () => void): void => {
    if (b.dataset.sure) act();
    else {
      b.dataset.sure = '1';
      const was = b.textContent;
      b.textContent = ask;
      setTimeout(() => {
        delete b.dataset.sure;
        b.textContent = was;
      }, 3000);
    }
  };
  box.querySelectorAll<HTMLElement>('.save').forEach((row) => {
    const info = api.saves().find((s) => s.slot === row.dataset.slot);
    if (!info) return;
    row.querySelector<HTMLElement>('[data-load]')?.addEventListener('click', () => {
      const e = api.loadSlot(info.slot);
      if (e) done(e);
    });
    row.querySelector<HTMLElement>('[data-over]')?.addEventListener('click', (e) => sure(e.currentTarget as HTMLElement, 'Really?', () => done(api.saveOver(info.slot, info.name))));
    row.querySelector<HTMLElement>('[data-del]')?.addEventListener('click', (e) =>
      sure(e.currentTarget as HTMLElement, 'Really?', () => {
        api.deleteSave(info.slot);
        done(null);
      }),
    );
  });
  const file = box.querySelector<HTMLInputElement>('input[type=file]');
  box.querySelector('[data-loadfile]')?.addEventListener('click', () => file?.click());
  file?.addEventListener('change', () => {
    const f = file.files?.[0];
    if (f) void f.text().then((t) => {
      const e = api.loadText(t);
      if (e) done(e);
    });
  });
}

function newStop(stationId: number): RouteStop {
  return { stationId, passThrough: false, fullLoad: false, cars: null };
}

function speedLine(locoId: string, cars: CarType[]): string {
  const loco = locoById(locoId);
  const v = levelSpeed(loco, cars);
  const kmPerDay = v * KM_PER_KMH_DAY;
  const n = cars.length;
  const off =
    loco.work === 'passengers' && cars.some((c) => c !== 'passengers' && c !== 'mail')
      ? ' A passenger engine pulls fewer freight cars.'
      : loco.work === 'freight' && cars.some((c) => c === 'passengers' || c === 'mail')
        ? ' A freight engine runs slower with passengers or mail.'
        : '';
  return `With ${n} car${n === 1 ? '' : 's'}: ${Math.round(v)} km/h on level track (about ${Math.round(kmPerDay)} km a day). Climbs halve it; sharp curves slow it.${off}`;
}

function priorityPicker(p: Priority): string {
  const opt = (v: Priority, label: string): string => `<option value="${v}" ${p === v ? 'selected' : ''}>${label}</option>`;
  return `<label title="Where two trains want the same track, the higher priority goes first">Priority <select data-priority>${opt('high', 'High')}${opt('normal', 'Normal')}${opt('low', 'Low')}</select></label>`;
}

/** A small line chart of market levels (0.4 to 1). */
function sparkline(values: number[], color: string): string {
  const w = 70;
  const h = 22;
  const n = values.length;
  const pts = values
    .map((v, i) => `${n === 1 ? w : ((i / (n - 1)) * w).toFixed(1)},${(h - 2 - ((v - 0.4) / 0.6) * (h - 4)).toFixed(1)}`)
    .join(' ');
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><line x1="0" y1="2" x2="${w}" y2="2" stroke="#bbb" stroke-dasharray="2 2"/><polyline fill="none" stroke="${color}" stroke-width="1.6" points="${pts}"/></svg>`;
}

/**
 * Up to MAX_STOPS stops. Each: a station, pass through or stop, and the cars to
 * leave with. Calls onChange with a fresh copy after every edit.
 */
function routeEditor(
  box: HTMLElement,
  initial: RouteStop[],
  stations: Station[],
  train: Train | null,
  onChange: (r: RouteStop[]) => void,
  economy: Economy,
): void {
  const route = initial.map((s) => ({ ...s, cars: s.cars ? [...s.cars] : null }));
  const changed = (): void => {
    onChange(route.map((s) => ({ ...s, cars: s.cars ? [...s.cars] : null })));
    render();
  };
  const render = (): void => {
    const options = (selected: number): string =>
      stations
        .map((s) => `<option value="${s.id}" ${s.id === selected ? 'selected' : ''}>${esc(s.name)}</option>`)
        .join('');
    box.innerHTML =
      route
        .map(
          (s, i) => `<div class="stop ${train && train.stop === i ? 'next' : ''}" data-i="${i}">
            <div class="stoprow">
              <span class="num">${i + 1}</span>
              <select data-st="${i}">${options(s.stationId)}</select>
              <select data-mode="${i}" title="What the train does here">
                <option value="stop" ${!s.passThrough && !s.fullLoad ? 'selected' : ''}>Stop</option>
                <option value="full" ${s.fullLoad ? 'selected' : ''}>Wait for full</option>
                <option value="pass" ${s.passThrough ? 'selected' : ''}>Pass through</option>
              </select>
              ${route.length > 1 ? `<button class="small" data-del="${i}" title="Remove stop">×</button>` : ''}
            </div>
            <div class="stophint">${
              s.passThrough
                ? 'Runs straight through without stopping: nothing is loaded or unloaded. Use it to steer the train along a particular line.'
                : s.fullLoad
                  ? 'Stops, unloads, then waits here until every car is full before leaving.'
                  : 'Stops, unloads what this station takes, loads what is waiting and leaves.'
            }</div>
            ${(() => {
              const st = stations.find((x) => x.id === s.stationId);
              return st ? `<div class="stophint dim">Takes: ${economy.report(st).accepts.map((c) => CARGO[c].name).join(', ') || 'nothing'}</div>` : '';
            })()}
            ${
              s.passThrough
                ? ''
                : `<div class="stopcars">Leave with: ${
                    s.cars === null
                      ? `<span class="dim">same cars</span> <button class="small" data-setcars="${i}">change…</button>`
                      : `${carChips(s.cars, true).replace(/data-rm="/g, `data-stop="${i}" data-rm="`)} ${
                          s.cars.length < MAX_CARS
                            ? CAR_TYPES.map((c) => `<button class="small" data-stop="${i}" data-addcar="${c}" title="Add a ${CARS[c].name.toLowerCase()}">+${CARS[c].short}</button>`).join('')
                            : ''
                        } <button class="small" data-keep="${i}">same cars</button>`
                  }</div>`
            }
          </div>`,
        )
        .join('') +
      (route.length < MAX_STOPS && stations.length
        ? '<button class="small" data-addstop>+ Add a stop</button>'
        : '') +
      (route.length < 2 ? '<p class="warn">A route needs at least two stations.</p>' : '');

    const q = (sel: string): NodeListOf<HTMLElement> => box.querySelectorAll<HTMLElement>(sel);
    q('[data-st]').forEach((el) =>
      el.addEventListener('change', () => {
        route[Number(el.dataset.st)].stationId = Number((el as HTMLSelectElement).value);
        changed();
      }),
    );
    q('[data-mode]').forEach((el) =>
      el.addEventListener('change', () => {
        const s = route[Number(el.dataset.mode)];
        const mode = (el as HTMLSelectElement).value;
        s.passThrough = mode === 'pass';
        s.fullLoad = mode === 'full';
        if (s.passThrough) s.cars = null;
        changed();
      }),
    );
    q('[data-del]').forEach((el) =>
      el.addEventListener('click', () => {
        route.splice(Number(el.dataset.del), 1);
        changed();
      }),
    );
    q('[data-setcars]').forEach((el) =>
      el.addEventListener('click', () => {
        route[Number(el.dataset.setcars)].cars = train ? [...train.cars] : ['passengers'];
        changed();
      }),
    );
    q('[data-keep]').forEach((el) =>
      el.addEventListener('click', () => {
        route[Number(el.dataset.keep)].cars = null;
        changed();
      }),
    );
    q('[data-stop][data-rm]').forEach((el) =>
      el.addEventListener('click', () => {
        route[Number(el.dataset.stop)].cars!.splice(Number(el.dataset.rm), 1);
        changed();
      }),
    );
    q('[data-addcar]').forEach((el) =>
      el.addEventListener('click', () => {
        route[Number(el.dataset.stop)].cars!.push(el.dataset.addcar as CarType);
        changed();
      }),
    );
    q('[data-addstop]').forEach((el) =>
      el.addEventListener('click', () => {
        const last = route[route.length - 1];
        const next = stations.find((s) => s.id !== last?.stationId) ?? stations[0];
        route.push(newStop(next.id));
        changed();
      }),
    );
  };
  render();
}

/** The three levels of a town station side by side, with this one marked. */
function ladder(kind: Station['kind']): string {
  if (kind === 'annex')
    return `<h3>Level</h3><p class="dim">An annex is a loading siding for one industry (${money(stationPrice('annex'))}). It has no services and can't be upgraded.</p>`;
  const rows: [Station['kind'], string, string][] = [
    ['depot', money(stationPrice('depot')), 'Basic: loads and unloads<br>Up to 2 platform tracks'],
    ['station', `+${money(stationPrice('station'))}`, 'Post office: mail +25%<br>Restaurant: passengers +25%<br>Exchange siding: loading 25% faster, changing cars 50% faster<br>Up to 4 platform tracks'],
    ['terminal', `+${money(stationPrice('terminal'))}`, 'Everything a station has, plus<br>Hotel: passengers +25% more (+50% in all)<br>Marshalling yard: loading 50% faster, changing cars 75% faster in all<br>Up to 6 platform tracks'],
  ];
  const at = rows.findIndex((r) => r[0] === kind);
  return `<h3>Level ${at + 1} of 3</h3><table class="ladder">${rows
    .map(
      ([k, cost, what], i) =>
        `<tr class="${i === at ? 'here' : i < at ? 'done' : ''}"><th>${i === at ? '▶ ' : i < at ? '✓ ' : ''}${STATION_TYPES[k].name}</th><td class="num">${cost}</td><td>${what}</td></tr>`,
    )
    .join('')}</table><p class="dim">Bonuses count at both ends of a trip, averaged. Each upgrade lays all the platform tracks its level allows; at a depot you can lay the second with the Double track tool, up to the level's limit. A line reaches one platform track for each track it has: with Lay track, click the end of a platform track to run the line on from that one.</p>`;
}
