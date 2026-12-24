// An auction between railroads (DESIGN.md §7, §13): bids rise a step at a time; when nobody
// bids for three calls the last bidder wins. Pure rules: no Pixi, no DOM.

export interface Bidder {
  /** Railroad id: 0 the player. */
  id: number;
  /** The most it will pay. The player decides for themself, so theirs is not used. */
  max: number;
}

export type Turn = { type: 'bid'; id: number; price: number } | { type: 'call'; n: 1 | 2 } | { type: 'sold'; id: number; price: number } | { type: 'unsold' };

export class Auction {
  /** The last bid, or 0 before the first. */
  price = 0;
  leader: number | null = null;
  calls = 0;
  over = false;
  /** The player has said they are out. */
  playerOut = false;

  constructor(
    readonly opening: number,
    private readonly rivals: Bidder[],
    private readonly rnd: () => number,
  ) {}

  /** What the next bid must be: the opening price, then about a tenth more each time, in round figures. */
  next(): number {
    if (!this.price) return this.opening;
    const step = this.price * 0.1;
    const round = 10 ** Math.max(3, Math.floor(Math.log10(step)));
    return this.price + Math.max(round, Math.round(step / round) * round);
  }

  playerBid(cash: number): string | null {
    if (this.over) return 'The auction is over.';
    if (this.leader === 0) return 'Yours is the highest bid.';
    const p = this.next();
    if (p > cash) return 'You can’t cover that bid.';
    this.take(0, p);
    return null;
  }

  private take(id: number, price: number): void {
    this.leader = id;
    this.price = price;
    this.calls = 0;
  }

  /** The rivals still willing to go on. */
  keen(): number[] {
    const p = this.next();
    return this.rivals.filter((r) => r.id !== this.leader && r.max >= p).map((r) => r.id);
  }

  /** One beat of the auctioneer: a rival bids, or the hammer comes a step nearer. */
  turn(): Turn {
    const keen = this.keen();
    if (keen.length) {
      const id = keen[Math.floor(this.rnd() * keen.length)];
      this.take(id, this.next());
      return { type: 'bid', id, price: this.price };
    }
    this.calls++;
    // Nobody left to wait for: no need to count slowly.
    if (this.calls < 3 && !(this.playerOut && this.leader !== 0)) return { type: 'call', n: this.calls as 1 | 2 };
    this.over = true;
    return this.leader === null ? { type: 'unsold' } : { type: 'sold', id: this.leader, price: this.price };
  }
}
