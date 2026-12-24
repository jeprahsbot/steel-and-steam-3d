import { describe, expect, it } from 'vitest';
import main from './main.ts?raw';
import { PAGES, PAGE_FOR, QUESTIONS, search } from './manual-pages';

const ids = new Set(PAGES.map((p) => p.id));
const all = PAGES.map((p) => p.body).join('');
const found = (re: RegExp): string[] => [...all.matchAll(re)].map((m) => m[1]);

describe('the manual', () => {
  it('has no link that goes nowhere', () => {
    expect(ids.size).toBe(PAGES.length);
    const to = [...found(/data-page="(\w+)"/g), ...PAGES.flatMap((p) => p.next ?? []), ...QUESTIONS.map((q) => q[1]), ...Object.values(PAGE_FOR)];
    expect(to.filter((t) => !ids.has(t))).toEqual([]);
  });
  it('names only prices and actions the game has', () => {
    const prices = main.slice(main.indexOf('function helpPrices'));
    for (const p of found(/data-price="(\w+)"/g)) expect(prices).toContain(`${p}: `);
    const acts = main.slice(main.indexOf('const SHOW'));
    for (const a of found(/data-do="(\w+)"/g)) expect(acts).toContain(`${a}: () =>`);
  });
  it('lists every key the game answers to', () => {
    const keys = PAGES.find((p) => p.id === 'keys')!.body.toLowerCase();
    const known = [...main.matchAll(/^ {6}case '([a-z[\]{}])':/gm)].map((m) => m[1]);
    expect(known.length).toBeGreaterThan(18);
    expect(known.filter((k) => !keys.includes(`<kbd>${k}</kbd>`))).toEqual([]);
  });
  it('finds what a new player would type', () => {
    const top = (q: string) => search(q)[0]?.page.id;
    expect(top('coal')).toBe('chains');
    expect(top('how do I win')).toBe('aim');
    expect(top('train stuck')).toBe('stuck');
    expect(top('town needs')).toBe('needs');
    expect(top('battery')).toBe('battery');
    expect(top('upgrade')).toBe('stations');
    expect(top('shortcuts')).toBe('keys');
    expect(search('zeppelin')).toEqual([]);
  });
});
