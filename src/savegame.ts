// Saving and loading (DESIGN.md §15). A save is one plain JSON object holding everything the
// rules need. Pure: no Pixi, no DOM (the browser's storage is in savestore.ts).

import type { Company } from './finance';
import type { Economy } from './economy';
import { TYCOONS, type Rival } from './rivals';
import { DEFAULT_SETTINGS, type GameSettings } from './settings';
import { LEVELS } from './rates';
import type { TrainSystem } from './trains';
import type { World } from './world';

/**
 * Raise when an older build could no longer read a save written by this one.
 * 2: trains keep their paths in a short form (trains.ts reads both forms, so version 1 saves still load).
 */
export const SAVE_VERSION = 2;

const LAYERS = ['terrain', 'track', 'kind', 'stationId', 'industryId', 'lanes', 'crossover', 'single', 'join', 'owner'] as const;

export interface SaveData {
  app: 'steel-and-steam';
  version: number;
  /** One game's saves share an id, so autosaves of another game are not overwritten first. */
  gameId: string;
  savedAt: number;
  /** For the list of saves. */
  title: { date: string; year: number; home: string; worth: number; trains: number };
  settings: GameSettings;
  world: { w: number; h: number; layers: Record<string, string>; cities: World['cities']; industries: World['industries']; stations: World['stations']; nextStationId: number };
  trains: ReturnType<TrainSystem['toSave']>;
  economy: ReturnType<Economy['toSave']>;
  player: ReturnType<Company['toSave']>;
  rivals: SavedRival[];
  cash: number;
  spent: number;
  view: { x: number; y: number; zoom: number };
  /** Later additions (patents, news…), each read only if present. */
  extra: Record<string, unknown>;
}

interface SavedRival extends Omit<Rival, 'tycoon' | 'company' | 'failed'> {
  tycoon: string;
  company: ReturnType<Company['toSave']>;
  failed: string[];
}

/** Run-length text for a map layer: "value*count" runs in base 36, joined by commas; a run of one leaves out its count. */
export function packLayer(a: ArrayLike<number>): string {
  const out: string[] = [];
  for (let i = 0; i < a.length; ) {
    let j = i + 1;
    while (j < a.length && a[j] === a[i]) j++;
    out.push(a[i].toString(36) + (j - i > 1 ? `*${(j - i).toString(36)}` : ''));
    i = j;
  }
  return out.join(',');
}

export function unpackLayer(s: string, into: { [i: number]: number; length: number }): void {
  let i = 0;
  for (const run of s.split(',')) {
    const [v, n] = run.split('*');
    const value = parseInt(v, 36);
    const end = i + (n ? parseInt(n, 36) : 1);
    if (Number.isNaN(value) || end > into.length) throw new Error('This save is damaged.');
    while (i < end) into[i++] = value;
  }
  if (i !== into.length) throw new Error('This save is damaged.');
}

export function packWorld(world: World): SaveData['world'] {
  const { w, h, cities, industries, stations, nextStationId } = world;
  return { w, h, layers: Object.fromEntries(LAYERS.map((l) => [l, packLayer(world[l])])), cities, industries, stations, nextStationId };
}

export function unpackWorld(s: SaveData['world'], world: World): void {
  if (s.w !== world.w || s.h !== world.h) throw new Error('This save is from a version with a different map.');
  for (const l of LAYERS) {
    if (s.layers[l] !== undefined) unpackLayer(s.layers[l], world[l]);
    else world[l].fill(0);
  }
  world.cities = s.cities;
  world.industries = s.industries;
  world.stations = s.stations;
  world.nextStationId = s.nextStationId;
}

export function packRival(r: Rival): SavedRival {
  return { ...r, tycoon: r.tycoon.id, company: r.company.toSave(), failed: [...r.failed] };
}

/** Rebuilds a rival; its company is filled in from the save. */
export function unpackRival(s: SavedRival, company: Company): Rival {
  const tycoon = TYCOONS.find((t) => t.id === s.tycoon);
  if (!tycoon) throw new Error('This save names a rival this version does not know.');
  company.fromSave(s.company);
  return { ...s, tycoon, company, failed: new Set(s.failed) };
}

/** The parts every save has, so a damaged file is refused before the running game is left. */
function wellFormed(d: SaveData): boolean {
  const list = Array.isArray;
  const obj = (v: unknown): boolean => !!v && typeof v === 'object';
  const t = d.trains as { day?: unknown; trains?: unknown };
  const w = d.world as Partial<SaveData['world']>;
  const e = d.economy as { waiting?: unknown } | undefined;
  return (
    Number.isFinite(d.cash) &&
    Number.isFinite(t.day) &&
    list(t.trains) &&
    t.trains.every((x) => obj(x) && list(x.route) && list(x.cars) && list(x.loads) && obj(x.at) && list(x.booked)) &&
    obj(w.layers) &&
    list(w.cities) &&
    list(w.industries) &&
    list(w.stations) &&
    obj(e) &&
    obj(e!.waiting) &&
    obj(d.player) &&
    list(d.rivals) &&
    Number.isInteger(d.settings.level) &&
    d.settings.level >= 0 &&
    d.settings.level < LEVELS.length &&
    Number.isFinite(d.settings.startYear) &&
    Number.isFinite(d.settings.endYear)
  );
}

/**
 * Names in a save (stations, towns, railroads, groups) are shown on screen, and a save can come from
 * someone else. No name needs the characters that start markup, so they are taken out of every text.
 */
function plainText<T>(v: T): T {
  if (typeof v === 'string') return v.replace(/[<>"`]/g, '') as T;
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) v[i] = plainText(v[i]);
  } else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    for (const k of Object.keys(o)) o[k] = plainText(o[k]);
  }
  return v;
}

/** Reads and checks a save's text. Throws an Error with a message for the player. */
export function parseSave(text: string): SaveData {
  let d: SaveData;
  try {
    d = JSON.parse(text) as SaveData;
  } catch {
    throw new Error("That file isn't a Steel & Steam save.");
  }
  if (!d || d.app !== 'steel-and-steam' || !d.world || !d.trains) throw new Error("That file isn't a Steel & Steam save.");
  if (d.version > SAVE_VERSION) throw new Error('This save is from a newer version of the game.');
  d.settings = { ...DEFAULT_SETTINGS, ...d.settings };
  d.extra ??= {};
  if (!wellFormed(d)) throw new Error('This save is damaged: part of it is missing.');
  return plainText(d);
}
