// The manual: a book over the map with its contents down the side. The game waits while it is open.
import { CHAPTERS, PAGES, QUESTIONS, search, type Page } from './manual-pages';
import { TOWN_SIZES } from './towns';
import { CARGO, type CargoId } from './cargo';

export interface ManualApi {
  prices(): Record<string, number>;
  priceTable(): string;
  /** Your trains that need looking at. */
  alerts(): { id: number; name: string; text: string }[];
  goTrain(id: number): void;
  /** Shows a window or picks up a tool. */
  act(what: string): void;
  /** Whether a game is being played, so that its windows can be shown. */
  playing(): boolean;
}

const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Manual {
  private readonly el = document.getElementById('manual')!;
  private readonly nav: HTMLElement;
  private readonly page: HTMLElement;
  private readonly find: HTMLInputElement;
  private readonly back: HTMLButtonElement;
  /** 'home' or a page's id. */
  private now = 'home';
  private trail: string[] = [];
  private before: HTMLElement | null = null;

  constructor(private readonly api: ManualApi) {
    this.el.innerHTML = `<div class="book" role="dialog" aria-modal="true" aria-label="Manual">
      <nav aria-label="Contents">
        <button class="cover" data-page="home">Steel &amp; Steam<small>Player's manual</small></button>
        <input type="search" placeholder="Search, e.g. coal" aria-label="Search the manual" spellcheck="false">
        <div class="toc">${CHAPTERS.map((c) => `<h3>${c.name}</h3>${c.pages.map((p) => `<button data-page="${p.id}">${p.title}</button>`).join('')}`).join('')}</div>
      </nav>
      <section><header><button class="backbtn">‹ Back</button><span class="paused"></span><button class="closebtn" title="Close (Esc)">Close</button></header><article tabindex="-1"></article></section>
    </div>`;
    this.nav = this.el.querySelector('nav')!;
    this.page = this.el.querySelector('article')!;
    this.find = this.el.querySelector('input')!;
    this.back = this.el.querySelector('.backbtn')!;
    this.find.addEventListener('input', () => this.render());
    this.back.addEventListener('click', () => {
      this.find.value = '';
      this.now = this.trail.pop() ?? 'home';
      this.render();
    });
    this.el.querySelector('.closebtn')!.addEventListener('click', () => this.close());
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el) return this.close();
      const link = t.closest<HTMLElement>('[data-page]');
      if (link) {
        e.preventDefault();
        return this.go(link.dataset.page!);
      }
      const act = t.closest<HTMLElement>('[data-do]');
      if (act) {
        this.close();
        this.api.act(act.dataset.do!);
      }
      const train = t.closest<HTMLElement>('[data-train]');
      if (train) {
        this.close();
        this.api.goTrain(Number(train.dataset.train));
      }
    });
    // While it is open, keys are the manual's own.
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      e.stopImmediatePropagation();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const typing = document.activeElement === this.find;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (typing && this.find.value) {
          this.find.value = '';
          this.render();
        } else this.close();
      } else if (typing && e.key === 'Enter') this.page.querySelector<HTMLElement>('.hits [data-page]')?.click();
      else if (!typing && (e.key.toLowerCase() === 'h' || e.key === '?')) this.close();
      else if (!typing && e.key === '/') {
        e.preventDefault();
        this.find.focus();
      } else if (e.key === 'Tab') this.keepIn(e);
    }, true);
  }

  get isOpen(): boolean {
    return !this.el.hidden;
  }
  open(page = 'home'): void {
    if (!this.isOpen) this.before = document.activeElement as HTMLElement | null;
    this.el.hidden = false;
    this.find.value = '';
    this.now = page;
    this.trail = page === 'home' ? [] : ['home'];
    this.render();
    this.page.focus({ preventScroll: true });
  }
  close(): void {
    this.el.hidden = true;
    this.before?.blur?.();
  }
  private go(id: string): void {
    this.find.value = '';
    if (id !== this.now) this.trail.push(this.now);
    this.now = id;
    this.render();
    this.page.focus({ preventScroll: true });
  }
  /** Tab goes round inside the book. */
  private keepIn(e: KeyboardEvent): void {
    const all = [...this.el.querySelectorAll<HTMLElement>('button, input, a')].filter((x) => x.offsetParent && !(x as HTMLButtonElement).disabled);
    const [first, last] = [all[0], all[all.length - 1]];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  private render(): void {
    const q = this.find.value.trim();
    const p = PAGES.find((x) => x.id === this.now);
    this.page.innerHTML = q ? this.hits(q) : p ? this.leaf(p) : this.home();
    this.fill();
    this.page.parentElement!.scrollTop = 0;
    this.page.scrollTop = 0;
    this.back.style.visibility = this.trail.length || q ? 'visible' : 'hidden';
    this.el.querySelector('.paused')!.textContent = this.api.playing() ? 'The game is paused while you read' : '';
    for (const b of this.nav.querySelectorAll<HTMLElement>('.toc [data-page]')) {
      const on = !q && b.dataset.page === this.now;
      b.classList.toggle('on', on);
      if (on) {
        b.setAttribute('aria-current', 'page');
        b.scrollIntoView({ block: 'nearest' });
      } else b.removeAttribute('aria-current');
    }
  }
  private home(): string {
    return `<h1>What would you like to know?</h1>
      <div class="starter"><div><b>New to the game?</b><p>Six steps take you from an empty map to a train that earns money.</p></div><button class="show" data-page="first">Run your first train</button></div>
      <ul class="asks">${QUESTIONS.map(([text, id]) => `<li><a href="#" data-page="${id}">${text}</a></li>`).join('')}</ul>
      <p class="quiet">Everything else is in the contents on the left, or type a word in the search box. The <b>?</b> on any window in the game opens the page about it.</p>`;
  }
  private leaf(p: Page): string {
    const k = PAGES.indexOf(p);
    const [prev, next] = [PAGES[k - 1], PAGES[k + 1]];
    const see = (p.next ?? []).map((id) => PAGES.find((x) => x.id === id)!);
    return `<h1>${p.title}</h1><p class="sum">${p.sum}</p>${p.body}
      ${see.length ? `<p class="see"><b>See also</b> ${see.map((s) => `<a href="#" data-page="${s.id}">${s.title}</a>`).join('')}</p>` : ''}
      <footer>${prev ? `<button data-page="${prev.id}">‹ ${prev.title}</button>` : '<span></span>'}${next ? `<button data-page="${next.id}">${next.title} ›</button>` : ''}</footer>`;
  }
  private hits(q: string): string {
    const list = search(q);
    return list.length
      ? `<h1>${list.length === 1 ? 'One page' : `${list.length} pages`} about “${esc(q)}”</h1><ul class="hits">${list.map(({ page, line }) => `<li><a href="#" data-page="${page.id}">${page.title}</a><p>${esc(line)}</p></li>`).join('')}</ul>`
      : `<h1>Nothing about “${esc(q)}”</h1><p>Try one plain word, such as <a href="#" data-page="chains">coal</a>, <a href="#" data-page="stations">depot</a> or <a href="#" data-page="paid">price</a>, or pick a page from the contents.</p>`;
  }

  /** What only the game knows: prices, your trains. */
  private fill(): void {
    const prices = this.api.prices();
    this.page.querySelectorAll<HTMLElement>('[data-price]').forEach((e) => (e.textContent = money(prices[e.dataset.price!])));
    const live = (k: string, html: () => string): void => {
      const e = this.page.querySelector(`[data-live="${k}"]`);
      if (e) e.innerHTML = html();
    };
    live('prices', () => `<table class="grid">${this.api.priceTable()}</table>`);
    live('sizes', () => {
      const names = (l: CargoId[]): string => l.map((c) => CARGO[c].name.toLowerCase()).join(', ');
      const s = ([0, 1, 2, 3] as const).map((i) => TOWN_SIZES[i]);
      return `<tr><th></th><th>Sends a month</th><th>Wants</th><th>To grow</th></tr>${s.map((t) => `<tr><th>${t.name}</th><td>${t.sends.passengers ? `${t.sends.passengers} passengers, ${t.sends.mail} mail` : 'nothing'}</td><td>${names(t.wants)}</td><td>${Number.isFinite(t.growTo) ? `${t.growTo} loads` : 'biggest'}</td></tr>`).join('')}`;
    });
    live('alerts', () => {
      if (!this.api.playing()) return '';
      const list = this.api.alerts();
      return list.length
        ? `<div class="now"><b>Your trains that need you now</b>${list.slice(0, 6).map((a) => `<p><button data-train="${a.id}">Go to ${a.name}</button> ${esc(a.text)}</p>`).join('')}${list.length > 6 ? `<p>and ${list.length - 6} more.</p>` : ''}</div>`
        : '<div class="now"><b>None of your trains needs you now.</b></div>';
    });
    // Before a game is chosen there is nothing to show.
    if (!this.api.playing()) this.page.querySelectorAll('[data-do]').forEach((b) => b.remove());
  }
}
