// Patents, booms and busts, prices and headlines (DESIGN.md §13). Pure rules: no Pixi, no DOM.

import { CARGO, CARGO_IDS, type CargoId } from './cargo';
import type { Economy } from './economy';
import { LEVELS, RATES, STANDARD, type Rates } from './rates';
import type { GameSettings } from './settings';

export interface Patent {
  id: string;
  name: string;
  /** First year it can come up. */
  year: number;
  field: keyof Rates;
  value: number;
  effect: string;
  story: string;
}

const P = (id: string, name: string, year: number, field: keyof Rates, value: number, effect: string, story: string): Patent => ({ id, name, year, field, value, effect, story });

/** Named after the kind of invention that did this in its day; names and words are our own. */
export const PATENTS: Patent[] = [
  P('leadtruck', 'Swivelling Lead Truck', 1832, 'curve', 1.5, 'Your trains take bends 50% faster', 'Small wheels ahead of the drivers steer the engine into a bend.'),
  P('sanders', 'Steam Sanding Gear', 1841, 'climb', 1.5, 'Your trains climb 50% faster', 'A pinch of sand on the rail, and the wheels grip on the steepest grade.'),
  P('truss', 'Iron Truss Span', 1847, 'bridge', 0.5, 'Your bridges cost half', 'Triangles of iron carry a train on a fraction of the metal.'),
  P('jigs', 'Pattern-Built Parts', 1852, 'maintenance', 0.5, 'Your trains’ running costs are halved', 'Any part fits any engine, so nothing waits for a blacksmith.'),
  P('steelrail', 'Rolled Steel Rail', 1857, 'track', 0.75, 'Your track costs 25% less', 'Steel lasts ten times as long as iron and is soon cheaper to lay.'),
  P('airdrill', 'Compressed-Air Drill', 1861, 'tunnel', 0.5, 'Your tunnels cost half', 'A drill that never tires, and clean air for the men behind it.'),
  P('sleeper', 'Folding-Berth Sleeper', 1865, 'passengerPay', 1.25, 'Passengers pay you 25% more', 'Go to bed in one city and wake up in another.'),
  P('icecar', 'Ice-Bunker Car', 1868, 'perishablePay', 1.25, 'Food, grain and livestock pay you 25% more', 'Ice at both ends and cold air through the middle.'),
  P('compound', 'Compound Cylinders', 1889, 'pull', 1.25, 'Your engines pull 25% more cars', 'The same steam, used twice.'),
  P('cooledcoach', 'Air-Cooled Coach', 1931, 'passengerPay', 1.25, 'Passengers pay you 25% more', 'Cool cars and closed windows: no more cinders in the soup.'),
  P('dynbrake', 'Motor Braking', 1936, 'climb', 1.5, 'Your trains climb 50% faster', 'Motors that hold the train back on the way down let it run harder on the way up.'),
  P('welded', 'Long-Welded Rail', 1939, 'track', 0.75, 'Your track costs 25% less', 'No joints, no clatter, and far less work for the gangs.'),
  P('coldunit', 'Engine-Cooled Car', 1949, 'perishablePay', 1.25, 'Food, grain and livestock pay you 25% more', 'A refrigerator on wheels that needs no ice.'),
  P('concrete', 'Stressed-Concrete Span', 1951, 'bridge', 0.5, 'Your bridges cost half', 'Concrete squeezed by steel cables spans what used to need a truss.'),
  P('borer', 'Full-Face Borer', 1956, 'tunnel', 0.5, 'Your tunnels cost half', 'One great turning head cuts the whole tunnel at a pass.'),
  P('tilt', 'Tilting Coach', 1971, 'curve', 1.5, 'Your trains take bends 50% faster', 'The train leans into the bend and the coffee stays in the cup.'),
  P('sensors', 'Self-Checking Engine', 1986, 'maintenance', 0.5, 'Your trains’ running costs are halved', 'The engine reports what is wearing out before it breaks.'),
  P('actraction', 'Three-Phase Traction', 1991, 'pull', 1.25, 'Your engines pull 25% more cars', 'Motors that creep along at full pull without burning out.'),
];
export const patentById = (id: string): Patent => PATENTS.find((p) => p.id === id)!;

/** Years the winner has a patent alone. [RR] */
export const PATENT_YEARS = 10;

/** Real panics and good times, which come whatever the dice say. [Ours] */
const HISTORY: [number, 'boom' | 'bust', string, string][] = [
  [1837, 'bust', 'Panic! Banks shut their doors', 'Gold runs short and credit dries up from New York to New Orleans.'],
  [1844, 'boom', 'Railroad fever sweeps the East', 'Every town wants a line, and every mill has orders.'],
  [1857, 'bust', 'Panic on Wall Street', 'A great insurance house fails and takes the markets with it.'],
  [1863, 'boom', 'Mills and yards work day and night', 'War orders fill the order books and the freight cars.'],
  [1873, 'bust', 'A great banking house falls', 'Too many rails laid on borrowed money: the bill has come in.'],
  [1880, 'boom', 'Good harvests, good business', 'Factories hire and the trains run full.'],
  [1893, 'bust', 'Panic: lines go to the receivers', 'Railroads fail by the dozen. The careful ones survive.'],
  [1901, 'boom', 'A new century of plenty', 'Steel, coal and people are on the move.'],
  [1907, 'bust', 'Run on the trust companies', 'Queues form outside the banks before breakfast.'],
  [1923, 'boom', 'The Twenties roar', 'New goods in every window, and all of them came by train.'],
  [1929, 'bust', 'The market crashes', 'Fortunes are gone by the closing bell. Hard years lie ahead.'],
  [1941, 'boom', 'Factories at full stretch', 'Every car that can roll is rolling.'],
  [1953, 'boom', 'Homes, cars and washing machines', 'The country is building, and buying.'],
  [1974, 'bust', 'Oil shock stalls the economy', 'Prices jump, orders drop.'],
  [1984, 'boom', 'Business is back', 'Containers stack up at the docks, waiting for trains.'],
  [2008, 'bust', 'Credit crunch', 'Banks stop lending and shelves stay full.'],
];

export interface Headline {
  day: number;
  title: string;
  text: string;
  /** Shown as a newspaper; small ones only go in the log. */
  big: boolean;
  /** good, bad or plain news for the player. */
  mood: 'good' | 'bad' | 'plain';
}

/** What the game should do besides printing the headline. */
export type NewsEvent = { type: 'headline'; h: Headline } | { type: 'patent'; patent: Patent } | { type: 'shares'; id: number; by: number };

export interface HeldPatent {
  id: string;
  owner: number;
  /** Day everyone gets it. */
  until: number;
}

const BOOM = 1.2;
const BUST = 0.8;

export class Newsroom {
  log: Headline[] = [];
  held: HeldPatent[] = [];
  /** Patents everyone has. */
  open: string[] = [];
  /** 'boom', 'bust' or neither, until a day. */
  mood: { kind: 'boom' | 'bust'; until: number } | null = null;
  demand: { cargo: CargoId; until: number }[] = [];
  private seed: number;
  private nextPatent: number;
  private nextStory: number;
  private lastHistory: number;

  constructor(
    private readonly settings: GameSettings,
    private readonly economy: Economy,
    seed: number,
  ) {
    this.seed = seed | 0;
    this.nextPatent = 365 * (1 + this.rnd());
    this.nextStory = 200 + 200 * this.rnd();
    this.lastHistory = settings.startYear;
    // What was invented long before the game began is common property.
    this.open = PATENTS.filter((p) => p.year + 25 < settings.startYear).map((p) => p.id);
    this.applyRates();
  }

  rnd = (): number => {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  toSave() {
    const { log, held, open, mood, demand, seed, nextPatent, nextStory, lastHistory } = this;
    return { log, held, open, mood, demand, seed, nextPatent, nextStory, lastHistory };
  }

  fromSave(s: ReturnType<Newsroom['toSave']>): void {
    Object.assign(this, s);
    this.applyRates();
  }

  /** Sets every railroad's prices and pay from the level and the patents. */
  applyRates(): void {
    RATES.forEach((r, owner) => {
      Object.assign(r, STANDARD);
      if (owner === 0 && !this.settings.sandbox) {
        r.cost = LEVELS[this.settings.level].cost;
        r.pay = LEVELS[this.settings.level].pay;
      }
      // A later invention builds on the earlier one of its kind.
      for (const p of PATENTS) if (this.open.includes(p.id) || this.held.some((h) => h.id === p.id && h.owner === owner)) r[p.field] *= p.value;
    });
  }

  add(h: Headline): NewsEvent {
    this.log.unshift(h);
    if (this.log.length > 200) this.log.pop();
    return { type: 'headline', h };
  }

  /** The best estimate of what a patent is worth to a railroad: more, the bigger it is. */
  static value(worth: number): number {
    return Math.max(60_000, Math.round((worth * 0.05) / 10_000) * 10_000);
  }

  grant(patent: Patent, owner: number, day: number): void {
    this.held.push({ id: patent.id, owner, until: day + PATENT_YEARS * 365 });
    this.applyRates();
  }

  /** A takeover hands over the patents too. */
  transfer(from: number, to: number): void {
    for (const h of this.held) if (h.owner === from) h.owner = to;
    this.applyRates();
  }

  /** Once a month. `railroads` are the ids still running. */
  monthly(day: number, year: number, railroads: { id: number; name: string }[]): NewsEvent[] {
    const out: NewsEvent[] = [];
    const say = (title: string, text: string, mood: Headline['mood'], big = true): void => void out.push(this.add({ day, title, text, big, mood }));

    // Patents that run out become everyone's.
    for (const h of this.held.filter((x) => day >= x.until)) {
      const p = patentById(h.id);
      this.held.splice(this.held.indexOf(h), 1);
      this.open.push(p.id);
      this.applyRates();
      say(`${p.name}: patent runs out`, `Every railroad may use it now. ${p.effect.replace(/^Your/, 'All').replace(/pay you/, 'pay everyone')}.`, h.owner === 0 ? 'bad' : 'good', h.owner === 0);
    }
    if (!this.settings.events) return out;

    // The economy: history first, then the odd good or bad year of its own.
    if (this.mood && day >= this.mood.until) {
      say(this.mood.kind === 'boom' ? 'The boom is over' : 'Business picks up again', 'Freight rates and fares are back to normal.', this.mood.kind === 'boom' ? 'bad' : 'good', false);
      this.mood = null;
    }
    if (year > this.lastHistory) {
      const h = HISTORY.find(([y]) => y === year);
      this.lastHistory = year;
      if (h) {
        this.mood = { kind: h[1], until: day + 365 * (1 + this.rnd()) };
        say(h[2], `${h[3]} Everything trains carry pays 20% ${h[1] === 'boom' ? 'more' : 'less'} for a year or two.`, h[1] === 'boom' ? 'good' : 'bad');
      }
    }

    // One cargo's price moves for about a year.
    for (const d of this.demand.filter((x) => day >= x.until)) {
      this.demand.splice(this.demand.indexOf(d), 1);
      this.economy.demand[d.cargo] = 1;
    }
    if (day >= this.nextStory) {
      this.nextStory = day + 240 + 360 * this.rnd();
      if (this.rnd() < 0.7) {
        const free = CARGO_IDS.filter((c) => !this.demand.some((d) => d.cargo === c));
        const c = free[Math.floor(this.rnd() * free.length)];
        const up = this.rnd() < 0.6;
        const by = up ? 1.25 + 0.25 * this.rnd() : 0.7 + 0.1 * this.rnd();
        this.economy.demand[c] = Math.round(by * 20) / 20;
        this.demand.push({ cargo: c, until: day + 270 + 180 * this.rnd() });
        const pct = Math.round(Math.abs(this.economy.demand[c] - 1) * 100);
        const [title, text] = STORIES[c][up ? 0 : 1];
        say(title, `${text} ${CARGO[c].name} ${c === 'goods' || c === 'passengers' ? 'pay' : 'pays'} ${pct}% ${up ? 'more' : 'less'} for about a year.`, up ? 'good' : 'bad');
      } else if (railroads.length > 1) {
        const r = railroads[Math.floor(this.rnd() * railroads.length)];
        const up = this.rnd() < 0.5;
        out.push({ type: 'shares', id: r.id, by: up ? 0.15 : -0.15 });
        const who = r.id === 0 ? 'your railroad' : `the ${r.name}`;
        say(up ? `Investors warm to ${who}` : `Investors cool on ${who}`, up ? 'Its shares jump 15%. The excitement will fade over the coming months.' : 'Its shares drop 15%. A chance for a patient buyer.', r.id === 0 ? (up ? 'good' : 'bad') : 'plain');
      }
    }

    if (day >= this.nextPatent) {
      const ready = PATENTS.filter((p) => p.year <= year && !this.open.includes(p.id) && !this.held.some((h) => h.id === p.id));
      this.nextPatent = day + 365 * (1.5 + 2 * this.rnd());
      if (ready.length) out.push({ type: 'patent', patent: ready[Math.floor(this.rnd() * ready.length)] });
    }
    this.economy.climate = this.mood ? (this.mood.kind === 'boom' ? BOOM : BUST) : 1;
    return out;
  }
}

/** For each cargo: why its price rises, and why it falls. */
const STORIES: Record<CargoId, [[string, string], [string, string]]> = {
  passengers: [['Everyone is travelling', 'Families, salesmen and sightseers crowd the platforms.'], ['Travellers stay at home', 'Sickness in the cities keeps people off the trains.']],
  mail: [['Letters by the sackful', 'Cheap postage fills the mail vans.'], ['Post office cuts its rates', 'Washington wants its letters carried for less.']],
  coal: [['Cold winter, hungry furnaces', 'Cellars and mills call for coal.'], ['Mild winter leaves coal in heaps', 'Nobody is filling the cellar.']],
  steel: [['Steel in short supply', 'Builders bid against each other for every beam.'], ['Steel piles up at the mills', 'Orders are slow this season.']],
  goods: [['Shops can’t fill their shelves', 'Whatever the factories make is sold by noon.'], ['Warehouses are full', 'Merchants are living off their stock.']],
  grain: [['Poor harvest overseas', 'Every bushel is wanted at the docks.'], ['A bumper harvest', 'There is more grain than anyone can grind.']],
  livestock: [['Beef is dear', 'Packers send buyers out to the ranches.'], ['Too many cattle at market', 'Prices tumble in the stockyards.']],
  food: [['Growing cities are hungry', 'Grocers pay well for fresh food.'], ['Full larders', 'Town gardens did well this year.']],
  wood: [['Building boom wants timber', 'Sawmills are buying every log.'], ['Lumber yards overstocked', 'Logs lie in the rivers unsold.']],
  paper: [['Newspapers double their pages', 'Printers can’t get enough paper.'], ['Paper prices fold', 'Too many mills, too few readers.']],
  oil: [['A scramble for oil', 'Refineries pay over the odds for crude.'], ['Gushers flood the market', 'New wells bring the price down.']],
  fuel: [['Lamps and engines burn bright', 'Fuel is sold as fast as it is refined.'], ['Fuel tanks are brimming', 'Dealers have more than they can sell.']],
};
