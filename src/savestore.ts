// Where saves live: the browser's own storage on this computer, plus files the player keeps.

import { parseSave, type SaveData } from './savegame';
import type { GameSettings } from './settings';

const PRE = 'steel-and-steam-3d:';
/**
 * The 2D game's saves, when it has been played in the same browser. They can be opened here,
 * but this game never writes over them or deletes them.
 */
const FLAT = 'steel-and-steam:';
const FLAT_SLOT = 'flat/';
const BOOT = `${PRE}boot`;
export const AUTO_SLOTS = ['auto-1', 'auto-2', 'auto-3'];
const MAX_MANUAL = 12;

export interface SlotInfo {
  slot: string;
  name: string;
  auto: boolean;
  /** From the 2D game: can be loaded, never changed. */
  flat?: boolean;
  gameId: string;
  savedAt: number;
  title: SaveData['title'];
}

/** Storage can be missing or full (private windows, strict settings). */
function store(): Storage | null {
  try {
    const s = window.localStorage;
    s.setItem(`${PRE}test`, '1');
    s.removeItem(`${PRE}test`);
    return s;
  } catch {
    return null;
  }
}

/** Every save, newest first. */
export function listSaves(): SlotInfo[] {
  const s = store();
  if (!s) return [];
  const out: SlotInfo[] = [];
  for (let i = 0; i < s.length; i++) {
    const key = s.key(i)!;
    const flat = key.startsWith(`${FLAT}info:`);
    if (!flat && !key.startsWith(`${PRE}info:`)) continue;
    try {
      const info = JSON.parse(s.getItem(key)!) as SlotInfo;
      if (s.getItem(`${flat ? FLAT : PRE}save:${info.slot}`) === null) continue;
      out.push(flat ? { ...info, slot: FLAT_SLOT + info.slot, name: `${info.name} (2D game)`, flat: true } : info);
    } catch {
      // A broken entry is left out of the list.
    }
  }
  return out.sort((a, b) => b.savedAt - a.savedAt);
}

/** Writes a save. Returns why it failed, or null. */
export function writeSave(slot: string, name: string, data: SaveData): string | null {
  const s = store();
  if (!s) return "This browser won't let the game keep saves. Use “Save to a file” instead.";
  const info: SlotInfo = { slot, name, auto: AUTO_SLOTS.includes(slot), gameId: data.gameId, savedAt: data.savedAt, title: data.title };
  try {
    s.setItem(`${PRE}save:${slot}`, JSON.stringify(data));
    s.setItem(`${PRE}info:${slot}`, JSON.stringify(info));
    return null;
  } catch {
    return "There's no room left for saves in this browser. Delete an old save, or use “Save to a file”.";
  }
}

export function newSlot(): string | null {
  const used = listSaves().filter((x) => !x.auto && !x.flat);
  return used.length >= MAX_MANUAL ? null : `m-${Date.now().toString(36)}`;
}

/**
 * The autosave to write over when all are in use: the oldest that is not the newest of its own game,
 * so every game keeps its latest autosave for as long as there are places (a shared family computer).
 */
function victim(autos: SlotInfo[]): SlotInfo {
  const seen = new Set<string>();
  const spare: SlotInfo[] = [];
  for (const a of autos) {
    if (seen.has(a.gameId)) spare.push(a);
    else seen.add(a.gameId);
  }
  return spare[spare.length - 1] ?? autos[autos.length - 1];
}

/** Autosaves: the current game keeps writing to its newest one for a game year, then moves on to the oldest. */
export function autosave(data: SaveData): string | null {
  const autos = listSaves().filter((x) => x.auto && !x.flat);
  const mine = autos.find((x) => x.gameId === data.gameId);
  const slot =
    mine && mine === autos[0] && mine.title.year === data.title.year
      ? mine.slot
      : AUTO_SLOTS.find((a) => !autos.some((x) => x.slot === a)) ?? victim(autos).slot;
  return writeSave(slot, 'Autosave', data);
}

export function readSave(slot: string): SaveData {
  const text = store()?.getItem(slot.startsWith(FLAT_SLOT) ? `${FLAT}save:${slot.slice(FLAT_SLOT.length)}` : `${PRE}save:${slot}`);
  if (!text) throw new Error('That save is gone.');
  return parseSave(text);
}

export function deleteSave(slot: string): void {
  const s = store();
  s?.removeItem(`${PRE}save:${slot}`);
  s?.removeItem(`${PRE}info:${slot}`);
}

// ---------- starting over: the page reloads and picks up what to start ----------

export type Boot = { kind: 'load'; data: SaveData } | { kind: 'new'; settings: GameSettings };

/** Starts a saved or a new game by reloading the page. Returns why it can't, or never returns. */
export function bootWith(b: Boot): string | null {
  const s = store();
  if (!s) return "This browser won't let the game store anything, so it can't restart itself.";
  try {
    s.setItem(BOOT, JSON.stringify(b));
  } catch {
    return "There's no room left in this browser's storage. Delete an old save first.";
  }
  location.reload();
  return null;
}

/** What the page was reloaded to start, if anything. Read once. */
export function takeBoot(): Boot | null {
  const s = store();
  const text = s?.getItem(BOOT);
  if (!s || !text) return null;
  s.removeItem(BOOT);
  try {
    const b = JSON.parse(text) as Boot;
    return b.kind === 'load' ? { kind: 'load', data: parseSave(JSON.stringify(b.data)) } : b;
  } catch {
    return null;
  }
}

/** Hands the player a save as a file. */
export function downloadSave(data: SaveData): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = `Steel and Steam - ${data.title.home} ${data.title.date}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
