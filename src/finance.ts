// Money and the stock market (DESIGN.md §11): the ledger behind the Finance report, net worth,
// shares and the share price, and bonds (an optional setting). Pure rules: no Pixi, no DOM.

/** Kinds of income and cost in the Finance report. */
export const INCOME_LINES = ['passengers', 'mail', 'freight', 'bonuses', 'royalties', 'sales', 'trainSales', 'shareSales', 'otherShareSales', 'bondsIssued', 'mergers'] as const;
export const COST_LINES = ['running', 'track', 'stations', 'trains', 'interest', 'shareBuys', 'otherShareBuys', 'buyouts', 'bondsRepaid', 'patents', 'industries', 'shops'] as const;
export type IncomeLine = (typeof INCOME_LINES)[number];
export type CostLine = (typeof COST_LINES)[number];
export type Line = IncomeLine | CostLine;

export const LINE_NAMES: Record<Line, string> = {
  passengers: 'Passengers',
  mail: 'Mail',
  freight: 'Freight',
  bonuses: 'Bonuses',
  sales: 'Sold track and stations',
  trainSales: 'Sold trains',
  shareSales: 'Own shares sold',
  otherShareSales: "Other railroads' shares sold",
  otherShareBuys: "Other railroads' shares bought",
  buyouts: 'Takeovers',
  bondsIssued: 'Bonds issued',
  running: 'Train running costs',
  track: 'Track building',
  stations: 'Stations',
  trains: 'New trains',
  interest: 'Bond interest',
  shareBuys: 'Own shares bought',
  bondsRepaid: 'Bonds repaid',
  patents: 'Patents',
  mergers: 'Cash of railroads taken over',
  shops: 'Maintenance shops',
  industries: 'Industries bought and built',
  royalties: 'Shares from your industries',
};

/** Lines that count toward the year's operating profit (not building, shares or bonds). */
const OPERATING: Line[] = ['passengers', 'mail', 'freight', 'bonuses', 'royalties', 'running', 'interest'];

export type YearBook = Record<Line, number>;
const emptyYear = (): YearBook => Object.fromEntries([...INCOME_LINES, ...COST_LINES].map((l) => [l, 0])) as YearBook;

/** Every railroad has 10 shares; its founder starts with 4 (DESIGN.md §11). [RR] */
export const SHARES = 10;
export const FOUNDER_SHARES = 4;
/** Each own share sold or bought moves the price this much; the effect fades month by month. [Ours] */
export const SELL_PRESSURE = 0.06;
export const BUY_PRESSURE = 0.06;
/** Trading alone can move a price no further than this from its worth. */
const PRESSURE_RANGE = [-0.5, 1] as const;
export const PRESSURE_FADE = 0.8;
/** Bonds: each is this much; the rate starts at 5% and rises 1% for each bond already out. [Ours] */
export const BOND_SIZE = 500_000;
export const BOND_BASE_RATE = 0.05;
export const BOND_RATE_STEP = 0.01;
export const MAX_BONDS = 8;
/** Track and stations count toward net worth at what they cost; removing them refunds this share. */
export const REFUND_RATE = 0.3;

export interface Bond {
  amount: number;
  rate: number;
  /** Year issued, as an index from the start year. */
  year: number;
}

/** Railroads in a game: 0 is the player, 1 to 3 the rivals. */
export const MAX_RAILROADS = 4;

export class Company {
  readonly books: YearBook[] = [emptyYear()];
  /** Shares of this railroad held by each railroad (index = holder id); the rest are the public's. */
  readonly holdings: number[] = new Array(MAX_RAILROADS).fill(0);

  constructor(readonly id = 0) {
    this.holdings[id] = FOUNDER_SHARES;
  }

  /** Shares of its own the railroad holds. */
  get ownShares(): number {
    return this.holdings[this.id];
  }

  /** Shares still with the public, free for anyone to buy. */
  publicShares(): number {
    return SHARES - this.holdings.reduce((a, b) => a + b, 0);
  }
  /** Recent buying (+) or selling (−) of its own shares, fading each month. */
  pressure = 0;
  /** What its track and stations cost to build. */
  assets = 0;
  bonds: Bond[] = [];
  /**
   * Cash raised by selling its own shares, less cash spent buying them back. It belongs to the
   * shareholders, so it is not part of net worth: selling a share leaves net worth as it was.
   */
  equity = 0;
  /** The optional bonds setting (DESIGN.md §17). Off by default. */
  bondsAllowed = false;

  toSave() {
    const { books, holdings, pressure, assets, bonds, equity, bondsAllowed } = this;
    return { books, holdings, pressure, assets, bonds, equity, bondsAllowed };
  }

  fromSave(s: ReturnType<Company['toSave']>): void {
    // Lines added since the save was made start at zero.
    this.books.splice(0, this.books.length, ...s.books.map((b) => ({ ...emptyYear(), ...b })));
    this.holdings.splice(0, this.holdings.length, ...s.holdings);
    this.pressure = s.pressure;
    this.assets = s.assets;
    this.bonds = s.bonds;
    this.equity = s.equity;
    this.bondsAllowed = s.bondsAllowed;
  }

  record(yearIndex: number, line: Line, amount: number): void {
    while (this.books.length <= yearIndex) this.books.push(emptyYear());
    this.books[yearIndex][line] += amount;
    if (line === 'track' || line === 'stations' || line === 'industries' || line === 'shops') this.assets += amount;
    if (line === 'shareSales') this.equity += amount;
    if (line === 'shareBuys') this.equity -= amount;
    if (line === 'sales') this.assets = Math.max(0, this.assets - amount / REFUND_RATE);
  }

  year(yearIndex: number): YearBook {
    return this.books[yearIndex] ?? emptyYear();
  }

  /** Operating profit: what trains earned less running costs and interest. */
  profit(yearIndex: number): number {
    const b = this.year(yearIndex);
    return OPERATING.reduce((sum, l) => sum + ((INCOME_LINES as readonly string[]).includes(l) ? b[l] : -b[l]), 0);
  }

  debt(): number {
    return this.bonds.reduce((s, b) => s + b.amount, 0);
  }

  /** Net worth: cash, track and stations at cost, trains at resale, less debt and cash raised from shares. */
  netWorth(cash: number, trainValue: number): number {
    return Math.round(cash + this.assets + trainValue - this.debt() - this.equity);
  }

  /**
   * Share price: a tenth of net worth plus two years' profit, moved by recent buying and
   * selling. Profit is this year's so far scaled to a whole year, blended with last year's. [Ours]
   */
  sharePrice(netWorth: number, yearIndex: number, yearFraction: number): number {
    const now = this.profit(yearIndex);
    const last = yearIndex > 0 ? this.profit(yearIndex - 1) : now / Math.max(0.1, yearFraction);
    const f = Math.min(1, Math.max(0, yearFraction));
    const annual = f * (now / Math.max(0.1, yearFraction)) + (1 - f) * last;
    const base = (netWorth + 2 * Math.max(0, annual)) / SHARES;
    return Math.max(1_000, Math.round((base * (1 + this.pressure)) / 100) * 100);
  }

  /** What a buyer pays for one share, or a seller gets: the price as that trade leaves it, so buying and selling back never pays. */
  askPrice(price: number): number {
    return Math.round(price * (1 + BUY_PRESSURE / (1 + this.pressure)));
  }
  bidPrice(price: number): number {
    return Math.round(price * (1 - SELL_PRESSURE / (1 + this.pressure)));
  }

  /** Once a month: the effect of share trading fades, and bond interest is due. Returns the interest. */
  monthly(): number {
    this.pressure *= PRESSURE_FADE;
    if (Math.abs(this.pressure) < 0.001) this.pressure = 0;
    return Math.round(this.bonds.reduce((s, b) => s + (b.amount * b.rate) / 12, 0));
  }

  sellShare(): string | null {
    return this.sellTo(this.id);
  }

  buyShare(): string | null {
    return this.buyBy(this.id);
  }

  /** Holder `by` buys one share from the public. Lifts the price. */
  buyBy(by: number): string | null {
    if (this.publicShares() <= 0) return 'No shares are left with the public.';
    this.holdings[by]++;
    this.pressure = Math.min(PRESSURE_RANGE[1], this.pressure + BUY_PRESSURE);
    return null;
  }

  /** Holder `by` sells one share back to the public. Lowers the price. */
  sellTo(by: number): string | null {
    if (this.holdings[by] <= 0) return by === this.id ? 'The railroad holds none of its own shares.' : 'None of these shares to sell.';
    this.holdings[by]--;
    this.pressure = Math.max(PRESSURE_RANGE[0], this.pressure - SELL_PRESSURE);
    return null;
  }

  /** Can railroad `by` take this one over? Only when no share is left with the public (DESIGN.md §11). */
  canBuyOut(by: number): boolean {
    return by !== this.id && this.publicShares() === 0 && this.holdings[by] > 0;
  }

  /** What a takeover costs railroad `by`: twice the share price for every share it doesn't hold. [RR] */
  buyOutCost(by: number, price: number): number {
    return 2 * price * (SHARES - this.holdings[by]);
  }

  nextBondRate(): number {
    return Math.round((BOND_BASE_RATE + BOND_RATE_STEP * this.bonds.length) * 1000) / 1000;
  }

  issueBond(yearIndex: number): string | null {
    if (!this.bondsAllowed) return 'Bonds are switched off.';
    if (this.bonds.length >= MAX_BONDS) return `At most ${MAX_BONDS} bonds.`;
    this.bonds.push({ amount: BOND_SIZE, rate: this.nextBondRate(), year: yearIndex });
    return null;
  }

  /** Repays the dearest bond first. Returns its amount, or null if there is none. */
  repayBond(): number | null {
    if (!this.bonds.length) return null;
    this.bonds.sort((a, b) => a.rate - b.rate);
    return this.bonds.pop()!.amount;
  }
}
