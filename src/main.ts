import { KM_PER_TILE, tilesToKm } from './units';
// Steel & Steam: the map, the camera, input, and drawing what the rules modules decide.
// Drawn in 3D by view/view.ts; this file tells it what has changed.

import './style.css';
import { setOwnerColors } from './art';
import { MAX_ZOOM, View } from './view/view';
import { CARGO, CARGO_IDS, INDUSTRY, type CargoId, type IndustryKind } from './cargo';
import { Economy } from './economy';
import { SECONDS_PER_DAY, SPEEDS, formatDate, monthIndex, yearFraction, yearOf } from './clock';
import { BOND_SIZE, Company, type CostLine, type IncomeLine } from './finance';
import { chooseRivals, mergeInto, rivalThink, trackLength, type Rival, type RivalContext, type RivalEvent } from './rivals';
import { iso } from './iso';
import { generateWorld, toLonLat, toTile } from './mapgen';
import { Panels, trainName } from './panels';
import { CARS, MAX_STOPS, SELL_RATE, bestLoco, locoById, newLocosIn, powerOf, showroom, trainPrice, type CarType } from './rolling';
import { STATION_AXIS_NAMES, STATION_TYPES, groundMoves, annexSpot, buildStation, checkStation, checkUpgrade, placeHome, removeStation, servesText, stationPrice, stationRefund, upgradeInWorld } from './stations';
import { MAX_PLATFORMS, SHIFT_HOLD, axisNormal, branchTrackIn, canCrossover, centreShift, exitBase, halfTracks, isLineEnd, nearestPlatform, nearestTrack, platformOffset, primaryMask, trackLine } from './lanes';
import { throatOf } from './view/curves';
import { INDUSTRY_SIZE_NAMES, TOWN_SIZES, industriesOf, sizeName, townTiles } from './towns';
import { T, TERRAIN } from './terrain';
import { CROSSOVER_COST, MAX_OPEN_WATER_SPAN, stepSpeeds, buildDouble, buildPlan, checkCrossover, extraTrackPrice, maxTracks, planDouble, planPath, removalRefund, removeAt, rememberPlan, tilePrice, toggleCrossover, undoPlan, untouched, type BuildOptions, type Plan, type Undo } from './track';
import { SHOP_PRICE, TRAFFIC_NAMES, TrainSystem, type Priority, type RouteStop, type Traffic, type Train } from './trains';
import { LEVELS, priced, resetRates } from './rates';
import { checkGoals, finalScore, goalProgress, goalText, makeGoals, type Goal, type GoalContext } from './goals';
import { Needs, plantKey, townKey } from './needs';
import { cargoIcon } from './icons';
import { addFame, closeShell, shellOpen, showEnd, showTitle } from './newgame';
import { findPath } from './pathfind';
import { HERITAGE_PAY, HERITAGE_YEAR, floods, isHeritage } from './hazards';
import { guideWanted, setGuide, updateGuide } from './guide';
import { Manual } from './manual';
import { PAGE_FOR } from './manual-pages';
import { Power } from './view/power';
import { getVolume, play, setVolume, wakeSound } from './sound';
import { BUILD_PRICE, OWNER_SHARE, buildIndustry, industryPrice, yearlyShare } from './property';
import { Newsroom, type NewsEvent, type Patent } from './news';
import { auctionOpen, holdAuction, showPaper, type Lot } from './newspaper';
import type { Bidder } from './auction';
import { DEFAULT_SETTINGS, type GameSettings } from './settings';
import { SAVE_VERSION, parseSave, packRival, packWorld, unpackRival, unpackWorld, type SaveData } from './savegame';
import { autosave, bootWith, deleteSave, downloadSave, listSaves, newSlot, readSave, takeBoot, writeSave } from './savestore';
import { Ui, money, type Tool } from './ui';
import { trainAlerts, type Alert } from './alerts';
import { DX, DY, KIND_NAMES, Kind, opposite, ownerOf, turnSize, type City, type Industry, type KindId, type Station, type Tile, type World } from './world';

const BUILD_ZOOM = 3;
/** The sandbox has no money: the purse is simply kept full. */
const SANDBOX_CASH = 1_000_000_000;
/** Settings given in the page's address, for testing: ?year=1860&home=Boston&rivals=0&traffic=hard. */
function settingsFromAddress(world: World): Partial<GameSettings> {
  const q = new URLSearchParams(location.search);
  const out: Partial<GameSettings> = {};
  const year = Number(q.get('year'));
  if (year >= 1830 && year <= 1980) {
    out.startYear = Math.floor(year);
    out.endYear = out.startYear + (DEFAULT_SETTINGS.endYear - DEFAULT_SETTINGS.startYear);
  }
  const home = q.get('home');
  if (home && world.cityByName(home)) out.home = home;
  if (q.has('rivals')) out.rivals = Math.max(0, Math.min(3, Math.floor(Number(q.get('rivals'))) || 0));
  const level = Number(q.get('level'));
  if (level >= 1 && level < LEVELS.length) out.level = Math.floor(level);
  if (q.has('sandbox')) out.sandbox = true;
  for (const k of ['trestles', 'breakdowns', 'heritage', 'bonds'] as const) if (q.has(k)) out[k] = true;
  const traffic = q.get('traffic');
  if (traffic && traffic in TRAFFIC_NAMES) out.traffic = traffic as Traffic;
  return out;
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

async function main(): Promise<void> {
  const world = generateWorld();
  // The page reloads itself to start a saved game or a new one with chosen settings (savestore.ts).
  const boot = takeBoot();
  const saved: SaveData | null = boot?.kind === 'load' ? boot.data : null;
  // A build can change the number of rivals with VITE_RIVALS (the drip-feed builds before rivals use 0).
  const rivalDefault = Number((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_RIVALS ?? DEFAULT_SETTINGS.rivals);
  const settings: GameSettings = saved?.settings ?? (boot?.kind === 'new' ? { ...DEFAULT_SETTINGS, ...boot.settings } : { ...DEFAULT_SETTINGS, rivals: rivalDefault, ...settingsFromAddress(world) });
  const gameId = saved?.gameId ?? Date.now().toString(36);
  const trains = new TrainSystem(world, settings.traffic);
  const startYear = settings.startYear;
  // The level sets what you pay and earn; the sandbox does away with money.
  resetRates();
  if (settings.sandbox) {
    settings.rivals = 0;
    settings.events = false;
    showroom.everything = true;
  }
  // Your home town: a free terminal and a stretch of track (DESIGN.md §5).
  if (saved) unpackWorld(saved.world, world);
  const homeName = settings.home;
  const homeCity = world.cityByName(homeName);
  const home = saved ? (world.stations.find((s) => ownerOf(s) === 0 && s.town === homeName) ?? homeCity ?? null) : placeHome(world, homeName);
  // Saves from before the home terminal was marked as free: it is the terminal in the home town.
  if (saved && !saved.extra.homeMarked && home && 'kind' in home && home.kind === 'terminal') home.free = true;
  // Saves from before upgrades laid every platform track: stations and terminals get the rest now, where nothing stands in the way.
  if (saved)
    for (const st of world.stations) {
      const max = MAX_PLATFORMS[st.kind];
      if ((st.kind !== 'station' && st.kind !== 'terminal') || world.tracksAt(st.x, st.y) >= max) continue;
      const moves = groundMoves(world, st, 0, max);
      if (Array.isArray(moves) && !moves.length) world.lanes[world.idx(st.x, st.y)] = max;
    }
  /** Squares of the free starting track: taking them up refunds nothing. */
  const freeTrack = new Set<number>((saved?.extra.freeTrack as number[] | undefined) ?? []);
  if (!saved) for (let i = 0; i < world.track.length; i++) if (world.track[i] && world.owner[i] === 0) freeTrack.add(i);
  // Rival railroads (DESIGN.md §12).
  const rivals = saved ? saved.rivals.map((r) => unpackRival(r, new Company(r.id))) : home ? chooseRivals(world, settings.rivals, home) : [];
  setOwnerColors(['', ...rivals.map((r) => r.tycoon.color)]);
  const economy = new Economy(world, (day) => yearOf(startYear, day) - startYear);
  trains.cargo = economy;
  if (saved) {
    trains.fromSave(saved.trains);
    economy.fromSave(saved.economy);
  }
  trains.breakdowns = settings.breakdowns;
  if (settings.heritage) {
    showroom.heritageFrom = HERITAGE_YEAR;
    economy.extraPay = (t, cargo) => (cargo === 'passengers' && isHeritage(t, yearOf(startYear, trains.day), true) ? HERITAGE_PAY : 1);
  }
  // Patents and news; it also sets what each railroad pays and earns (rates.ts).
  const news = new Newsroom(settings, economy, parseInt(gameId, 36));
  // What each place has and wants, for the tags on the map.
  const needs = new Needs(world, economy);
  if (saved?.extra.came) needs.fromSave(saved.extra.came as ReturnType<Needs['toSave']>);
  if (saved?.extra.news) news.fromSave(saved.extra.news as ReturnType<Newsroom['toSave']>);

  // ---------- the 3D view ----------
  const topBar = document.getElementById('topbar')!;
  const statusBar = document.getElementById('statusbar')!;
  const insets = (): { top: number; bottom: number } => ({ top: topBar.offsetHeight, bottom: statusBar.offsetHeight });
  const view = new View(world, {
    color: (id) => rivals.find((r) => r.id === id)?.tycoon.color,
    insets,
    home: homeName,
    windowWidth: () => {
      const w = document.getElementById('window')!;
      return w.hidden || w.classList.contains('wide') ? 0 : w.offsetWidth + 10;
    },
  }, document.getElementById('game')!);
  const { overlay } = view;

  // ---------- state ----------
  // Cheap trestles are an extra: without it every bridge is stone and never fails.
  const opts: BuildOptions = { bridge: settings.trestles ? 'wooden' : 'stone', mountains: 'over' };
  document.getElementById('bridgechoice')!.classList.toggle('off', !settings.trestles);
  const state = {
    cash: settings.sandbox ? SANDBOX_CASH : LEVELS[settings.level].cash,
    spent: 0,
    tool: 'look' as Tool,
    zoom: 2,
    speed: 1,
    anchor: null as Tile | null,
    /** Which way a station on open ground lies (an entry of STATION_AXES); null lets the game choose. R turns it. */
    stationAxis: null as number | null,
    anchorJustSet: false,
    /** The track picked at the end of a double line, for the anchor and for the square under the pointer. */
    anchorTrack: null as number | null,
    hoverTrack: null as { half: number; k: number } | null,
    /** The platform track pointed at beside one of the player's stations: the line that way can carry on from it. */
    hoverPlat: null as { st: Station; d: number; w: number; tile: Tile } | null,
    /** Where a drag with the Double track tool began. */
    dragFrom: null as Tile | null,
    lastDir: null as number | null,
    hover: null as Tile | null,
    plan: null as Plan | null,
    selTrain: null as Train | null,
    selStation: null as Station | null,
    follow: null as Train | null,
  };
  const mouse = { x: -1, y: -1, over: false };
  const dateText = (): string => formatDate(startYear, trains.day);

  const ui = new Ui({
    setTool,
    setBridge: (b) => {
      opts.bridge = b;
      refresh();
    },
    setMountains: (m) => {
      opts.mountains = m;
      refresh();
    },
    setZoom: (z) => setZoom(z),
    setSpeed: (i) => {
      state.speed = i;
      refresh();
    },
    showTrains: () => panels.showList(),
    showGoods: () => panels.showGoods(),
    showCompany: () => panels.showCompany(),
    showCompetition: () => panels.showCompetition(),
    showMenu: () => panels.showMenu(),
    showHelp: () => manual.open('home'),
    showNews: () => panels.showNews(),
  });
  const power = new Power((l) => view.setLook(l.sharp, l.shadow));

  // ---------- camera ----------

  /** The camera moved, or something on the map changed: marks and hints are drawn again. */
  function applyCam(): void {
    refresh();
  }

  function setZoom(level: number, sx = window.innerWidth / 2, sy = window.innerHeight / 2): void {
    level = Math.max(1, Math.min(MAX_ZOOM, level));
    if (level === state.zoom) return;
    state.zoom = level;
    view.setZoom(level, sx, sy);
    applyCam();
  }

  function centreOn(tx: number, ty: number, glide = false): void {
    view.centreOn(tx, ty, glide);
    applyCam();
  }

  function tileAt(sx: number, sy: number): Tile {
    const p = view.groundAt(sx, sy);
    return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }

  const screenOf = (t: Tile): [number, number] => view.screenOf(t.x + 0.5, t.y + 0.5);

  /** A station was built, upgraded or changed hands. */
  function syncStation(st: Station): void {
    view.syncStation(st);
    applyCam();
  }
  const dropStation = (st: Station): void => view.dropStation(st);

  /** Track, towns or industries changed on these squares. */
  const redrawTiles = (changed: Tile[]): void => view.changed(changed.filter((t) => world.inBounds(t.x, t.y)));

  /** How loud something on the map is, and how far left or right: by zoom and distance from the middle of the screen. */
  function earshot(x: number, y: number): { loud: number; pan: number } {
    if (state.zoom < 3) return { loud: 0, pan: 0 };
    const [sx, sy] = view.screenOf(x, y);
    const dx = (sx - window.innerWidth / 2) / (window.innerWidth / 2);
    const dy = (sy - window.innerHeight / 2) / (window.innerHeight / 2);
    const d = Math.hypot(dx, dy);
    return { loud: Math.max(0, 1 - d * 0.75) * [0, 0, 0, 0.4, 0.7, 1, 1][state.zoom], pan: dx * 0.7 };
  }

  const wasRunning = new Set<number>();
  /** Squares each engine has run since its last beat of exhaust. */
  const beat = new Map<number, number>();
  /** Whistles as trains set off, and the exhaust of steam engines close by. */
  function trainSounds(): void {
    let nearest: { t: Train; loud: number; pan: number } | null = null;
    for (const t of trains.trains) {
      const running = t.state === 'running';
      const set = running && !wasRunning.has(t.id);
      if (running) wasRunning.add(t.id);
      else wasRunning.delete(t.id);
      if (state.zoom < 3 || !running) continue;
      const h = trains.headPoint(t);
      const e = earshot(h.x, h.y);
      if (e.loud <= 0.02) continue;
      const power = powerOf(locoById(t.locoId));
      if (set && !t.via) play(power === 'steam' ? 'whistle' : power === 'diesel' ? 'horn' : 'chime', 0.88 + ((t.id * 37) % 25) / 100, e.loud * 0.7, e.pan);
      if (power === 'steam' && state.zoom >= 4 && (!nearest || e.loud > nearest.loud)) nearest = { t, ...e };
    }
    // Only the nearest engine: a yard full of them is just noise.
    if (nearest && state.speed) {
      const { t, loud, pan } = nearest;
      const d = beat.get(t.id) ?? 0;
      if (Math.abs(t.headDist - d) > 0.28) {
        beat.set(t.id, t.headDist);
        play('chuff', Math.min(1, t.speed / 90), loud * 0.8, pan);
      }
    }
  }

  /** What stands over a train: nothing, a red sign (stuck) or an amber one (broken down). */
  const warn = (t: Train): 0 | 1 | 2 => (t.owner !== 0 ? 0 : t.problem ? 1 : t.broken > 0 ? 2 : 0);
  view.headOf = (t) => trains.headPoint(t);

  // ---------- tools ----------
  function setTool(t: Tool): void {
    state.tool = t;
    if (t !== 'track') {
      state.anchor = null;
      state.anchorTrack = null;
      laid = [];
    }
    if (t !== 'look' && state.zoom < BUILD_ZOOM) {
      const [sx, sy] = mouse.over ? [mouse.x, mouse.y] : [window.innerWidth / 2, window.innerHeight / 2];
      setZoom(BUILD_ZOOM, sx, sy);
    }
    view.canvas.style.cursor = t === 'look' ? 'grab' : 'crosshair';
    refresh();
  }

  /** Pieces laid since the line was started, newest last: Z takes them up again for a full refund. */
  let laid: { undo: Undo; after: Undo; cost: number; anchor: Tile; lastDir: number | null; track: number | null; day: number }[] = [];

  function undoTrack(): void {
    const last = laid.pop();
    if (!last) {
      ui.toast('Nothing to undo: Z takes back track laid since you started this line.');
      return;
    }
    if (!untouched(world, last.after) || last.undo.cells.some((c) => trains.isBooked(c.i))) {
      laid = [];
      ui.toast('Too late to undo: that track is in use or has changed since. Use Remove (D) instead.');
      return;
    }
    const tiles = undoPlan(world, last.undo);
    play('remove', 1, 0.7);
    company.record(yearIdx(), 'track', -last.cost);
    state.cash += last.cost;
    state.spent -= last.cost;
    redrawTiles(tiles);
    state.tool = 'track';
    state.anchor = last.anchor;
    state.lastDir = last.lastDir;
    state.anchorTrack = last.track;
    ui.toast(`Taken up again: ${money(last.cost)} back.`);
    refresh();
  }

  function cancelTrack(): void {
    if (state.anchor) {
      state.anchor = null;
      state.lastDir = null;
      state.anchorTrack = null;
      laid = [];
      refresh();
    }
  }

  const canBuildHere = (): boolean => state.zoom >= BUILD_ZOOM;

  function primaryDown(t: Tile): void {
    if (state.tool === 'double' && canBuildHere()) {
      state.dragFrom = world.inBounds(t.x, t.y) ? t : null;
      refresh();
      return;
    }
    if (state.tool !== 'track' || !canBuildHere()) return;
    if (!state.anchor) {
      if (state.hoverPlat) t = state.hoverPlat.tile;
      if (!world.inBounds(t.x, t.y) || TERRAIN[world.t(t.x, t.y)].openWater) {
        ui.toast('Start the track on land.');
        return;
      }
      if (world.foreign(world.idx(t.x, t.y), 0)) {
        ui.toast("That's another railroad's track.");
        return;
      }
      if (!pickPlatform()) return;
      state.anchor = t;
      state.lastDir = null;
      state.anchorTrack = state.hoverTrack && isLineEnd(world, t.x, t.y) ? state.hoverTrack.k : null;
      laid = [];
      state.anchorJustSet = true;
      refresh();
    } else {
      state.anchorJustSet = false;
    }
  }

  const trainAtScreen = (sx: number, sy: number): Train | null => view.trainAt(sx, sy);

  /** Slides the map so a spot is not hidden under the window that has just opened. */
  function clearOfWindow(x: number, y: number): void {
    const box = document.getElementById('window')!;
    if (box.hidden) return;
    const r = box.getBoundingClientRect();
    const [sx, sy] = view.screenOf(x, y);
    if (sx > r.right + 40 || r.right > window.innerWidth * 0.7) return;
    const { top, bottom } = insets();
    view.pan(sx - (r.right + 120), sy < top + 60 || sy > window.innerHeight - bottom - 60 ? sy - window.innerHeight / 2 : 0, true);
    applyCam();
  }

  function openTown(c: City): void {
    panels.showTown(c);
    updateTags();
    clearOfWindow(c.x + 0.5, c.y + 0.5);
  }

  function lookClick(sx: number, sy: number): void {
    const t = trainAtScreen(sx, sy);
    if (t && t.owner !== 0) {
      ui.toast(`A ${rivalById(t.owner)?.name ?? 'rival'} train: ${locoById(t.locoId).name}, ${t.status.toLowerCase()}.`);
      panels.showCompetition();
      return;
    }
    if (t) {
      panels.showTrain(t);
      return;
    }
    const tile = tileAt(sx, sy);
    const st = world.inBounds(tile.x, tile.y) ? world.stationAt(tile.x, tile.y) : undefined;
    if (st && ownerOf(st) !== 0) {
      ui.toast(`${st.name}: a ${STATION_TYPES[st.kind].name.toLowerCase()} of the ${rivalById(ownerOf(st))?.name ?? 'rival railroad'}.`);
      panels.showCompetition();
      return;
    }
    if (st) {
      panels.showStation(st);
      clearOfWindow(st.x + 0.5, st.y + 0.5);
      return;
    }
    // A tag or a town's name next: they lie over the map, but never in the way of a train or station.
    const key = view.tags.hit(sx, sy);
    const name = view.labels.cities.find((l) => l.shown && sx >= l.sx && sx < l.sx + l.w && sy >= l.sy && sy < l.sy + l.h);
    const tagged = key?.startsWith('t:') ? world.cityByName(key.slice(2)) : name?.city;
    if (tagged) {
      openTown(tagged);
      return;
    }
    if (key) {
      const i = world.industries[Number(key.slice(2)) - 1];
      panels.showIndustry(i);
      clearOfWindow(i.x + 1, i.y + 1);
      return;
    }
    const ind = world.inBounds(tile.x, tile.y) ? world.industryAt(tile.x, tile.y) : undefined;
    if (ind) {
      panels.showIndustry(ind);
      clearOfWindow(ind.x + 1, ind.y + 1);
      return;
    }
    const town = world.inBounds(tile.x, tile.y) && world.t(tile.x, tile.y) === T.Town ? world.nearestCity(tile.x, tile.y, 8) : null;
    if (town) openTown(town);
  }

  /** Tells a plan which track was picked where it starts from, or runs into, the end of a double line. */
  function pickTracks(p: Plan): void {
    if (state.anchorTrack !== null) p.fromTrack = state.anchorTrack;
    if (state.hoverTrack && isLineEnd(world, p.to.x, p.to.y)) p.toTrack = state.hoverTrack.k;
  }

  const pickShape = (p: Plan): boolean => state.lastDir === null && unreachableBranch(p) !== null;

  /** Why no train of yours could turn onto a planned branch off existing track, or null if one could. */
  function unreachableBranch(p: Plan): string | null {
    const s0 = p.steps[0];
    if (!s0 || s0.existing) return null;
    const i = world.idx(s0.x, s0.y);
    if (world.stationId[i]) return null;
    const arms = [0, 1, 2, 3, 4, 5, 6, 7].filter((a) => world.track[i] & (1 << a));
    if (!arms.length) return null;
    // A train coming in along arm a is moving the opposite way, and can then turn up to 90°.
    const ok = arms.filter((a) => turnSize(opposite(a), s0.dir) <= 2);
    const say = 'Too sharp a turn off this line: no train could take it';
    if (!ok.length) return `${say}. Carry the line straight on a square or two before turning, or branch off from a square further back`;
    if (ok.length === arms.length) return null;
    // Some sides work. It is only a problem if none of those sides leads to a station of yours while another side does.
    const mine = world.stations.filter((st) => ownerOf(st) === 0);
    if (!mine.length) return null;
    const leads = (a: number): boolean => mine.some((st) => findPath(world, { x: s0.x + DX[a], y: s0.y + DY[a] }, a, st) !== null);
    if (ok.some(leads) || !arms.some(leads)) return null;
    return `${say} from your stations: only a train coming from the ${ok.map((a) => COMPASS[a]).join(' or ')} could, and nothing lies that way. Aim the branch the other way along the line, or carry on from the line's end`;
  }

  /** Lights up one track of a double or triple line. */
  function lightTrack(x: number, y: number, half: number, k: number, color: number): void {
    for (const pts of trackLine(world, x, y, half, k)) overlay.line(pts, Math.max(0.09, 4 * view.unitsPerPixel), color, 0.9, 0.09);
  }

  /** Makes the line beside a station carry on from the platform track pointed at. */
  function pickPlatform(): boolean {
    const hp = state.hoverPlat;
    if (!hp) return true;
    const { st, d, w } = hp;
    const [tx, ty] = [st.x + DX[d], st.y + DY[d]];
    const e = Math.min(halfTracks(world, tx, ty, opposite(d)), world.tracksAt(st.x, st.y));
    if (exitBase(world, st.x, st.y, d, e) === w && st.exit?.[d] !== undefined) return true;
    const was = exitBase(world, st.x, st.y, d, e);
    // The line runs straight on from the platform track for some squares: not if that would put it in the water.
    const [nx, ny] = axisNormal(d);
    const n = world.tracksAt(st.x, st.y);
    for (let k = 0; k < e; k++) {
      const o = platformOffset(Math.min(n - 1, Math.max(0, Math.min(n - e, w)) + k), n);
      for (let q = 1; q <= SHIFT_HOLD + 2; q++) {
        const [px, py] = [Math.floor(st.x + 0.5 + DX[d] * q + nx * o), Math.floor(st.y + 0.5 + DY[d] * q + ny * o)];
        if (world.inBounds(px, py) && TERRAIN[world.t(px, py)].openWater && !TERRAIN[world.t(st.x + DX[d] * q, st.y + DY[d] * q)]?.openWater) {
          ui.toast('A line from that platform track would run into the water. Pick another.');
          return false;
        }
      }
    }
    st.exit = { ...(st.exit ?? {}), [d]: w };
    redrawTiles([{ x: st.x, y: st.y }, { x: tx, y: ty }]);
    if (exitBase(world, st.x, st.y, d, e) !== was && world.track[world.idx(tx, ty)] & ~(1 << opposite(d))) ui.toast(`The line now runs on from platform track ${exitBase(world, st.x, st.y, d, e) + 1} at ${st.name}.`);
    return true;
  }

  /** The track a new line joins on a double or triple square when it leaves (or arrives) in direction d. */
  function joinedTrack(x: number, y: number, d: number, picked: number | null): { half: number; k: number } | null {
    if (!world.inBounds(x, y) || world.tracksAt(x, y) < 2 || world.stationId[world.idx(x, y)]) return null;
    if (world.track[world.idx(x, y)] & (1 << d)) return null;
    const prim = primaryMask(world, x, y);
    const half = [0, 1, 2, 3, 4, 5, 6, 7].find((e) => prim & (1 << e))!;
    if (picked !== null && isLineEnd(world, x, y)) return { half, k: picked };
    return { half, k: branchTrackIn(world, x, y, d, half) };
  }

  function primaryUp(t: Tile, moved: boolean): void {
    if (state.tool === 'look') return;
    if (!canBuildHere()) {
      if (!moved) {
        setZoom(BUILD_ZOOM, mouse.x, mouse.y);
        ui.toast('Zoomed in to Detail view: you build here.');
      }
      return;
    }
    if (state.tool === 'demolish') {
      if (!moved && world.inBounds(t.x, t.y)) demolish(t);
      return;
    }
    if (state.tool === 'station') {
      if (!moved && world.inBounds(t.x, t.y)) placeStation(t);
      return;
    }
    if (state.tool === 'double') {
      const from = state.dragFrom;
      state.dragFrom = null;
      if (from && world.inBounds(t.x, t.y)) addTrack(from, t);
      refresh();
      return;
    }
    const a = state.anchor;
    if (!a) return;
    // A click that only picked where the line starts (the pointer may be over the next square, on an outer platform track).
    if (state.anchorJustSet && !moved) {
      state.anchorJustSet = false;
      refresh();
      return;
    }
    if (t.x === a.x && t.y === a.y) {
      if (!state.anchorJustSet) {
        cancelTrack();
        ui.toast('Line finished.');
      }
      state.anchorJustSet = false;
      refresh();
      return;
    }
    state.anchorJustSet = false;
    const plan = planPath(world, a, t, opts, state.lastDir, pickShape);
    if (!plan.blocked && state.lastDir === null) {
      const why = unreachableBranch(plan);
      if (why) plan.blocked = why;
    }
    if (plan.blocked) {
      ui.toast(plan.blocked + '.');
      return;
    }
    if (plan.total > state.cash) {
      ui.toast(`Not enough cash: this needs ${money(plan.total)}.`);
      return;
    }
    pickTracks(plan);
    const undo = rememberPlan(world, plan);
    const before = { anchor: a, lastDir: state.lastDir, track: state.anchorTrack };
    const { cost, tiles } = buildPlan(world, plan);
    play('clang', Math.min(6, 2 + tiles.length / 6), 0.8);
    const after = undo && rememberPlan(world, plan);
    if (undo && after) laid.push({ undo, after, cost, ...before, day: trains.day });
    else laid = [];
    spend(cost, t);
    redrawTiles(tiles);
    state.anchor = t;
    state.anchorTrack = null;
    state.lastDir = plan.steps.length ? plan.steps[plan.steps.length - 1].dir : state.lastDir;
    refresh();
  }

  const company = new Company(0);
  company.bondsAllowed = settings.bonds;
  if (saved) company.fromSave(saved.player);
  const companies: Company[] = [company, ...rivals.map((r) => r.company)];
  const yearIdx = (): number => yearOf(startYear, trains.day) - startYear;
  const trainValue = (owner = 0): number =>
    trains.trains.reduce((s, t) => s + (t.owner === owner ? Math.round(t.pricePaid * SELL_RATE) : 0), 0);
  const rivalById = (id: number): Rival | undefined => rivals.find((r) => r.id === id);
  /** A rival's own worth (not counting shares it holds in others, which would go round in circles). */
  const rivalWorth = (r: Rival): number => r.company.netWorth(r.cash, trainValue(r.id));
  const rivalPrice = (r: Rival): number => r.company.sharePrice(rivalWorth(r), yearIdx(), yearFraction(startYear, trains.day));
  /** Value of the shares the player holds in rivals. */
  const heldValue = (): number => rivals.reduce((s, r) => s + (r.gone ? 0 : r.company.holdings[0] * rivalPrice(r)), 0);
  const netWorth = (): number => company.netWorth(state.cash, trainValue()) + heldValue();
  const sharePrice = (): number => company.sharePrice(netWorth(), yearIdx(), yearFraction(startYear, trains.day));
  const priceOf = (id: number): number => (id === 0 ? sharePrice() : rivalPrice(rivalById(id)!));
  const worthOf = (id: number): number => (id === 0 ? netWorth() : rivalWorth(rivalById(id)!));
  let gameOver = false;

  function spend(cost: number, at: Tile | null, line: CostLine = 'track'): void {
    company.record(yearIdx(), line, cost);
    state.cash -= cost;
    if (line === 'track' || line === 'stations') state.spent += cost;
    if (cost > 0 && at) {
      const [sx, sy] = screenOf(at);
      ui.float(sx, sy, `-${money(cost)}`, 'bad');
    }
  }

  const goals: Goal[] = saved ? ((saved.extra.goals as Goal[] | undefined) ?? []) : settings.goals && !settings.sandbox ? makeGoals(world, settings, parseInt(gameId, 36) % 1e9) : [];
  /** The game has been scored: played on, it is not scored again. */
  let scored = (saved?.extra.scored as boolean | undefined) ?? false;
  const goalCtx: GoalContext = {
    world,
    get hauled() {
      // In the first days of a year, last year's loads still count: its goals get their final check then.
      return yearFraction(startYear, trains.day) < 0.02 && yearIdx() > 0 ? economy.hauledLast : economy.hauled;
    },
    joined: (a, b) => {
      const st = (n: string): Station | undefined => world.stations.find((s) => ownerOf(s) === 0 && s.town === n);
      const [p, q] = [st(a), st(b)];
      return !!p && !!q && !!findPath(world, p, null, q);
    },
  };

  /** The game ends: the score, and a place in the hall of fame. */
  function endGame(heading: string, text: string): void {
    if (scored) return;
    scored = true;
    state.speed = 0;
    refresh();
    const score = finalScore(netWorth(), goals, settings);
    play('fanfare');
    const place = addFame({ total: score.total, title: score.title, home: homeName, years: `${startYear}–${yearOf(startYear, trains.day)}`, level: LEVELS[settings.level].name, when: Date.now() });
    autoSave();
    showEnd({ heading, text, score, place, canPlayOn: true, onPlay: () => ui.toast('Playing on. Press Space to start the clock.'), onNew: mainMenu });
  }

  let leaveUnsaved = 0;
  function mainMenu(): void {
    autoSave();
    // Never leave a game that could not be saved without saying so: a second click within a few seconds goes anyway.
    if (saveFailed && worthSaving() && performance.now() > leaveUnsaved) {
      leaveUnsaved = performance.now() + 8000;
      ui.toast('This game could NOT be saved: the browser has no room left. Use “Save to a file” or delete an old save first. Click Main menu again to leave without saving.');
      return;
    }
    // Without a query the page opens on the title screen.
    location.href = location.pathname;
  }

  function earn(amount: number, at: Tile | null, line: IncomeLine = 'sales'): void {
    company.record(yearIdx(), line, amount);
    state.cash += amount;
    if (at) {
      const [sx, sy] = screenOf(at);
      ui.float(sx, sy, `+${money(amount)}`, 'ok');
    }
  }

  function placeStation(at: Tile): void {
    const t = annexSpot(world, at.x, at.y);
    const check = checkStation(world, t.x, t.y, 0, state.stationAxis);
    if (!check.ok) {
      ui.toast(check.reason + '.');
      return;
    }
    if (check.cost > state.cash) {
      ui.toast(`Not enough cash: this needs ${money(check.cost)}.`);
      return;
    }
    const moved = check.moves.map((m) => m.ind.name).concat(check.track?.moves.map((m) => m.ind.name) ?? []);
    const { station, cost, tiles } = buildStation(world, t.x, t.y, 0, state.stationAxis);
    play('build');
    spend(cost, t, 'stations');
    if (moved.length) ui.toast(`${moved.join(' and ')} rebuilt out of the way.`);
    if (tiles.length) redrawTiles(tiles);
    syncStation(station);
    ui.toast(`${STATION_TYPES[station.kind].name} built for ${servesText(world, station)}.`);
    // Next comes a train: its window opens ready to buy one.
    setTool('look');
    panels.showStation(station);
    clearOfWindow(station.x + 0.5, station.y + 0.5);
  }

  /** Double track tool: a drag lays one more track along the line; a click on a straight
   * stretch of double track puts in (or takes out) a crossover; a click on a station or a
   * single square lays one more track there. */
  function addTrack(from: Tile, to: Tile): void {
    const click = from.x === to.x && from.y === to.y;
    if (world.foreign(world.idx(from.x, from.y), 0) || world.foreign(world.idx(to.x, to.y), 0)) {
      ui.toast("That's another railroad's track.");
      return;
    }
    if (click && (world.crossover[world.idx(to.x, to.y)] || (canCrossover(world, to.x, to.y)))) {
      const c = checkCrossover(world, to.x, to.y);
      if (!c.ok) {
        ui.toast(c.reason + '.');
        return;
      }
      if (c.cost > state.cash) {
        ui.toast(`Not enough cash: a crossover costs ${money(c.cost)}.`);
        return;
      }
      spend(toggleCrossover(world, to.x, to.y), to);
      play('clang', 2, 0.8);
      redrawTiles([to]);
      ui.toast(c.remove ? 'Crossover taken out.' : 'Crossover put in: trains can change track here.');
      return;
    }
    const plan = planDouble(world, from, to);
    if (plan.blocked) {
      ui.toast(plan.blocked + '.');
      return;
    }
    if (plan.total > state.cash) {
      ui.toast(`Not enough cash: this needs ${money(plan.total)}.`);
      return;
    }
    const { cost, tiles } = buildDouble(world, plan);
    play('clang', Math.min(6, 2 + plan.adds.length / 4), 0.8);
    spend(cost, to);
    redrawTiles(tiles);
    for (const a of plan.adds) {
      const st = world.stationAt(a.x, a.y);
      if (st) syncStation(st);
    }
    for (const m of plan.moves) ui.toast(`${m.ind.name} rebuilt out of the way for ${money(m.fee)}.`);
  }

  // ---------- rivals ----------

  function rivalContext(): RivalContext {
    return {
      world,
      trains,
      day: trains.day,
      year: yearOf(startYear, trains.day),
      yearIndex: yearIdx(),
      playerHome: home ?? { x: 0, y: 0 },
      // Railroads that have been bought out are no longer traded.
      companies: companies.filter((c) => c.id === 0 || !rivalById(c.id)?.gone),
      price: priceOf,
      accepts: (st: Station, cargo: CarType) => economy.report(st).accepts.includes(cargo),
      ...(settings.events ? { industryPrice: (i: Industry) => industryPrice(i, economy, 1), industryTrade: (i: Industry) => yearlyShare(i, economy) } : {}),
    };
  }

  // ---------- news and auctions ----------
  /** For the self-playtest: decides bids at once instead of opening the auction room. */
  const auto: { bid: ((what: string, price: number) => boolean) | null } = { bid: null };

  function handleNews(events: NewsEvent[]): void {
    for (const e of events) {
      if (e.type === 'headline') {
        if (e.h.big) {
          showPaper(e.h, dateText());
          play('paper');
        }
        else ui.toast(`${e.h.title}.`);
      } else if (e.type === 'shares') companies[e.id].pressure += e.by;
      else auctionPatent(e.patent);
    }
  }

  /** Puts something up for auction between you and every rival still running. The clock stops meanwhile. */
  function auction(lot: Lot, worthTo: (r: Rival) => number, done: (winner: number | null, price: number) => void): void {
    const live = rivals.filter((r) => !r.gone);
    const bidders: Bidder[] = live.map((r) => ({ id: r.id, max: Math.min(worthTo(r), r.cash * 0.6) }));
    state.anchor = null;
    holdAuction(lot, {
      rivals: live,
      bidders,
      rnd: news.rnd,
      cash: () => state.cash,
      auto: auto.bid ? (p) => p <= state.cash && auto.bid!(lot.title, p) : null,
      done: (winner, price) => {
        done(winner, price);
        refresh();
      },
    });
  }

  const STYLE_BID: Record<Rival['tycoon']['style'], number> = { expander: 1, builder: 1.25, speculator: 0.75, cautious: 0.8 };

  function auctionPatent(p: Patent): void {
    const live = rivals.filter((r) => !r.gone);
    const typical = Math.max(netWorth(), ...live.map(rivalWorth));
    const opening = Math.max(25_000, Math.round((Newsroom.value(typical) * 0.4) / 5_000) * 5_000);
    auction(
      { heading: 'Patent for sale', title: p.name, effect: `${p.effect} for ten years, for the winner alone.`, text: p.story, opening },
      (r) => Newsroom.value(rivalWorth(r)) * STYLE_BID[r.tycoon.style] * (0.6 + 0.8 * news.rnd()),
      (winner, price) => {
        if (winner === null) return;
        news.grant(p, winner, trains.day);
        if (winner === 0) spend(price, null, 'patents');
        else {
          const r = rivalById(winner)!;
          r.cash -= price;
          r.company.record(yearIdx(), 'patents', price);
        }
        const who = winner === 0 ? 'Your railroad' : `The ${rivalById(winner)!.name}`;
        handleNews([news.add({ day: trains.day, title: `${p.name} goes to ${winner === 0 ? 'you' : rivalById(winner)!.tycoon.name}`, text: `${who} pays ${money(price)} for ten years alone with it.`, big: false, mood: winner === 0 ? 'good' : 'plain' })]);
        ui.helpPrices(helpPrices());
      },
    );
  }

  /** An industry changes hands: straight away if nobody else is there to bid, else at auction. */
  function sellIndustry(ind: Industry, by: string, sure: number | null): void {
    const price = industryPrice(ind, economy);
    const share = yearlyShare(ind, economy);
    const done = (winner: number | null, paid: number): void => {
      if (winner === null) return;
      ind.owner = winner;
      ind.paid = paid;
      if (winner === 0) spend(paid, ind, 'industries');
      else {
        const r = rivalById(winner)!;
        r.cash -= paid;
        r.company.record(yearIdx(), 'industries', paid);
      }
      const who = winner === 0 ? 'you' : `the ${rivalById(winner)!.name}`;
      handleNews([news.add({ day: trains.day, title: `${ind.name} sold to ${who}`, text: `For ${money(paid)}. ${winner === 0 ? 'You earn' : 'It earns'} a fifth of the pay on every carload in or out, whoever hauls it.`, big: false, mood: winner === 0 ? 'good' : 'plain' })]);
      if (panels.isOpen) panels.refreshIndustry(ind);
    };
    if (sure === 0 && rivals.every((r) => r.gone)) {
      done(0, price);
      return;
    }
    auction(
      {
        heading: `${by} an industry`,
        title: ind.name,
        effect: `Its owner earns ${Math.round(OWNER_SHARE * 100)}% of the pay on every carload in or out, whoever hauls it.`,
        text: share > 500 ? `At last year's traffic that is about ${money(share)} a year.` : 'Hardly any traffic yet.',
        opening: price,
      },
      (r) => price * STYLE_BID[r.tycoon.style] * (0.75 + 0.7 * news.rnd()),
      done,
    );
  }

  function buildPlant(c: City, kind: IndustryKind): string | null {
    const price = priced(BUILD_PRICE);
    if (price > state.cash) return `Not enough cash: this costs ${money(price)}.`;
    const ind = buildIndustry(world, economy, c, kind, 0);
    if (typeof ind === 'string') return ind;
    spend(price, ind, 'industries');
    play('build');
    redrawTiles([ind, { x: ind.x + 1, y: ind.y + 1 }]);
    handleNews([news.add({ day: trains.day, title: `${ind.name} opens`, text: `Your railroad builds a ${INDUSTRY[kind].name.toLowerCase()} in ${c.name}.`, big: true, mood: 'good' })]);
    return null;
  }

  /** Warned already that a rival holds 30% or more of the player's shares. */
  const warned = new Set<number>((saved?.extra.warned as number[] | undefined) ?? []);

  function runRivals(): void {
    for (const r of rivals) {
      if (r.gone) continue;
      for (const e of rivalThink(r, rivalContext())) handleRival(e);
    }
  }

  function handleRival(e: RivalEvent): void {
    if (e.type === 'toast') {
      ui.toast(e.text);
      news.add({ day: trains.day, title: e.text.replace(/\.$/, ''), text: '', big: false, mood: 'plain' });
    } else if (e.type === 'redraw') redrawTiles(e.tiles);
    else if (e.type === 'station') syncStation(e.station);
    else if (e.type === 'industry') {
      if (!auctionOpen() && e.industry.owner === undefined) sellIndustry(e.industry, `${e.rival.tycoon.name} wants`, null);
    }
    else if (e.type === 'trade') {
      if (e.target === 0) {
        const held = company.holdings[e.rival.id];
        ui.toast(`${e.rival.tycoon.name} ${e.buy ? 'buys' : 'sells'} a share of your railroad for ${money(e.price)}: the ${e.rival.name} now holds ${held} of 10.`);
        if (held >= 3 && !warned.has(e.rival.id)) {
          warned.add(e.rival.id);
          ui.toast(`Warning: the ${e.rival.name} holds ${held * 10}% of your shares. If the public's shares run out, it can buy you out. Buy your own shares back (Company window) to stay safe.`);
        }
      }
    } else if (e.type === 'takeover') {
      if (e.target === 0) {
        gameOver = true;
        state.speed = 0;
        refresh();
        panels.showGameOver(`${e.rival.tycoon.name} has bought out your railroad: the ${e.rival.name} paid ${money(e.cost)} for the shares it didn't own. Your game is over.`);
        return;
      }
      const victim = rivalById(e.target)!;
      // The buyer pays the other shareholders, the player among them.
      const paid = 2 * priceOf(victim.id) * victim.company.holdings[0];
      if (paid) {
        earn(paid, null, 'otherShareSales');
        ui.toast(`You are paid ${money(paid)} for your ${victim.company.holdings[0]} shares of the ${victim.name}.`);
      }
      takeOver(victim, e.rival.id);
      handleNews([news.add({ day: trains.day, title: `${e.rival.tycoon.name} swallows the ${victim.name}`, text: `Its lines, trains and patents are now part of the ${e.rival.name}.`, big: true, mood: 'bad' })]);
    }
  }

  /** Railroad `to` takes over rival `victim`: its track, stations, trains, cash and shares. */
  function takeOver(victim: Rival, to: number): void {
    const { tiles } = mergeInto(world, trains, companies, victim.id, to);
    news.transfer(victim.id, to);
    if (to === 0) state.cash += victim.cash;
    else rivalById(to)!.cash += victim.cash;
    companies[to].record(yearIdx(), 'mergers', victim.cash);
    victim.cash = 0;
    victim.gone = true;
    redrawTiles(tiles);
    for (const st of world.stations) syncStation(st);
    refresh();
  }

  /** The player trades a rival's shares, or buys it out. */
  function tradeRival(id: number, what: 'buy' | 'sell' | 'buyout'): string | null {
    const r = rivalById(id);
    if (!r || r.gone) return 'That railroad is gone.';
    const mid = rivalPrice(r);
    const price = what === 'buy' ? r.company.askPrice(mid) : what === 'sell' ? r.company.bidPrice(mid) : mid;
    if (what === 'buy') {
      if (price > state.cash) return `Not enough cash: a share costs ${money(price)}.`;
      const err = r.company.buyBy(0);
      if (err) return err;
      spend(price, null, 'otherShareBuys');
      ui.toast(`Bought a share of the ${r.name} for ${money(price)}. You hold ${r.company.holdings[0]} of 10.`);
    } else if (what === 'sell') {
      const err = r.company.sellTo(0);
      if (err) return err;
      earn(price, null, 'otherShareSales');
      ui.toast(`Sold a share of the ${r.name} for ${money(price)}.`);
    } else {
      if (!r.company.canBuyOut(0)) return 'A takeover needs every share out of the public’s hands, and some of them in yours.';
      const cost = r.company.buyOutCost(0, price);
      if (cost > state.cash) return `Not enough cash: the takeover costs ${money(cost)}.`;
      spend(cost, null, 'buyouts');
      takeOver(r, 0);
      handleNews([news.add({ day: trains.day, title: `${r.name} sold!`, text: 'You own every share. Its lines, stations, trains and patents are yours.', big: true, mood: 'good' })]);
      if (rivals.every((x) => x.gone)) endGame('A monopoly!', 'Every rival railroad is yours. There is nobody left to buy.');
    }
    refresh();
    return null;
  }

  /** Keys [ and ]: the previous or next train, by number. */
  function jumpTrain(step: number): void {
    const list = trains.trains.filter((t) => t.owner === 0).sort((a, b) => a.id - b.id);
    if (!list.length) return;
    const cur = state.selTrain ? list.indexOf(state.selTrain) : -1;
    const t = list[(cur + step + list.length) % list.length];
    const head = trains.headPoint(t);
    centreOn(head.x, head.y);
    panels.showTrain(t);
  }

  /** Keys { and }: the previous or next station, by when it was built. */
  function jumpStation(step: number): void {
    const list = world.stations.filter((s) => ownerOf(s) === 0);
    if (!list.length) return;
    const cur = state.selStation ? list.indexOf(state.selStation) : -1;
    const st = list[(cur + step + list.length) % list.length];
    centreOn(st.x + 0.5, st.y + 0.5);
    panels.showStation(st);
  }

  /** Why a station can't be removed right now, or null. */
  function stationBlocker(st: Station): string | null {
    const users = trains.trainsUsing(st.id);
    if (users.length) return `${users.map(trainName).join(', ')} call${users.length === 1 ? 's' : ''} at ${st.name}: take it off their routes first`;
    const here = trains.trains.some(
      (t) => (t.state === 'stopped' && t.at.x === st.x && t.at.y === st.y) || t.path?.tiles.some((p) => p.x === st.x && p.y === st.y),
    );
    if (here) return `A train is using ${st.name} right now`;
    return null;
  }

  /** The station a first click of Remove asked about, and until when a second click removes it. */
  let removing: { id: number; until: number } | null = null;

  function demolish(t: Tile): void {
    if (world.foreign(world.idx(t.x, t.y), 0)) {
      ui.toast(`That belongs to the ${rivalById(world.owner[world.idx(t.x, t.y)])?.name ?? 'another railroad'}.`);
      return;
    }
    const st = world.stationAt(t.x, t.y);
    if (st) {
      const why = stationBlocker(st);
      if (why) {
        ui.toast(why + '.');
        return;
      }
      // A station is too dear to lose to one stray click: the first click asks, the second removes.
      if (removing?.id !== st.id || performance.now() > removing.until) {
        removing = { id: st.id, until: performance.now() + 6000 };
        const back = stationRefund(st);
        ui.toast(`Remove ${st.name}? ${back ? `You get ${money(back)} back, 30% of what it cost` : 'It was free, so nothing comes back'}. Click it again to remove it.`);
        return;
      }
      removing = null;
      earn(removeStation(world, st), t);
      play('remove');
      dropStation(st);
      if (state.selStation === st) panels.close();
      panels.stationsChanged();
      ui.toast(`${st.name} removed. Click again to remove its track.`);
      refresh();
      return;
    }
    const i = world.idx(t.x, t.y);
    if (!world.track[i]) {
      ui.toast('No track here.');
      return;
    }
    if (trains.isBooked(i)) {
      ui.toast('A train has this track booked. Wait for it to pass.');
      return;
    }
    // A station must keep a track into it.
    if (world.tracksAt(t.x, t.y) <= 1)
      for (let d = 0; d < 8; d++) {
        if (!(world.track[i] & (1 << d))) continue;
        const n = world.stationAt(t.x + DX[d], t.y + DY[d]);
        const mask = n ? world.track[world.idx(n.x, n.y)] : 0;
        if (n && (mask & (mask - 1)) === 0) {
          ui.toast(`That is the only track into ${n.name}. Remove the station first.`);
          return;
        }
      }
    const paid = !freeTrack.has(i);
    const { refund, tiles } = removeAt(world, t.x, t.y);
    if (!world.track[i]) freeTrack.delete(i);
    play('remove', 1, 0.8);
    earn(paid ? refund : 0, t);
    redrawTiles(tiles);
    refresh();
  }

  // ---------- saving ----------
  function makeSave(): SaveData {
    return {
      app: 'steel-and-steam',
      version: SAVE_VERSION,
      gameId,
      savedAt: Date.now(),
      title: { date: dateText(), year: yearOf(startYear, trains.day), home: homeName, worth: netWorth(), trains: trains.trains.filter((t) => t.owner === 0).length },
      settings,
      world: packWorld(world),
      trains: trains.toSave(),
      economy: economy.toSave(),
      player: company.toSave(),
      rivals: rivals.map(packRival),
      cash: state.cash,
      spent: state.spent,
      view: { x: iso(view.goal.x, view.goal.z)[0], y: iso(view.goal.x, view.goal.z)[1], zoom: state.zoom },
      extra: { homeMarked: true, freeTrack: [...freeTrack], warned: [...warned], goals, scored, autoYears, news: news.toSave(), came: needs.toSave(), view3d: { x: view.goal.x, y: view.goal.z } },
    };
  }

  /** Something has happened since the game began or was loaded, so there is a game worth keeping. */
  const signature = (): string => JSON.stringify([Math.round(state.cash), state.spent, company.holdings, trains.trains.map((t) => [t.id, t.route, t.priority, t.group])]);
  const opened = signature();
  const worthSaving = (): boolean => !gameOver && (trains.day > (saved?.trains.day ?? 0) + 5 || signature() !== opened);
  let saveFailed = false;

  function autoSave(): void {
    if (!worthSaving()) return;
    const err = autosave(makeSave());
    // The mark in the top bar stays for as long as the game is not being saved.
    saveWarn.hidden = !err;
    if (err && !saveFailed) ui.toast(`Autosave failed. ${err}`);
    saveFailed = !!err;
  }
  const saveWarn = document.getElementById('savewarn')!;
  saveWarn.addEventListener('click', () => {
    panels.showMenu();
    saveWarn.blur();
  });
  window.addEventListener('pagehide', autoSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') autoSave();
  });

  // ---------- windows ----------
  const panels = new Panels({
    world,
    trains,
    economy,
    cash: () => state.cash,
    year: () => yearOf(startYear, trains.day),
    buyTrain: (st: Station, locoId: string, cars: CarType[], route: RouteStop[], priority: Priority): string | null => {
      if (route.length < 2) return 'The route needs at least two stops.';
      if (route.length > MAX_STOPS) return `At most ${MAX_STOPS} stops.`;
      if (new Set(route.map((s) => s.stationId)).size < 2) return 'The route needs two different stations.';
      if (route.some((s) => !world.stationById(s.stationId))) return 'A station on this route has been removed. Choose another.';
      if (route.every((s) => s.passThrough)) return 'The train has to stop somewhere.';
      const price = trainPrice(locoById(locoId), cars);
      if (price > state.cash) return `Not enough cash: this train costs ${money(price)}.`;
      spend(price, st, 'trains');
      const t = trains.buy(st.id, locoId, cars, route);
      t.priority = priority;
      ui.toast(`${trainName(t)} bought: ${locoById(locoId).name} with ${cars.length ? cars.map((c) => CARS[c].short).join('') : 'no cars'}.`);
      panels.showTrain(t);
      refresh();
      return null;
    },
    copyTrain: (t: Train): string | null => {
      // Bought at the station it stands at if that is on its route, else at its first stop.
      const here = t.state === 'stopped' ? world.stationAt(t.at.x, t.at.y) : undefined;
      const st = here && t.route.some((s) => s.stationId === here.id) ? here : world.stationById(t.route[0]?.stationId ?? -1);
      if (!st) return 'Its route has no station to start from.';
      return panels.api.buyTrain(st, t.locoId, t.cars, t.route, t.priority);
    },
    company,
    rivals,
    priceOf,
    worthOf,
    trackOf: (id: number) => trackLength(world, id),
    trainsOf: (id: number) => trains.trains.filter((t) => t.owner === id).length,
    cashOf: (id: number) => (id === 0 ? state.cash : rivalById(id)?.cash ?? 0),
    tradeRival,
    netWorth,
    sharePrice,
    yearIndex: yearIdx,
    trade: (what: 'sellShare' | 'buyShare' | 'issueBond' | 'repayBond'): string | null => {
      const price = what === 'buyShare' ? company.askPrice(sharePrice()) : company.bidPrice(sharePrice());
      if (what === 'sellShare') {
        const err = company.sellShare();
        if (err) return err;
        earn(price, null, 'shareSales');
        ui.toast(`Sold one share for ${money(price)}. The share price dips.`);
      } else if (what === 'buyShare') {
        if (price > state.cash) return `Not enough cash: a share costs ${money(price)}.`;
        const err = company.buyShare();
        if (err) return err;
        spend(price, null, 'shareBuys');
        ui.toast(`Bought back one share for ${money(price)}.`);
      } else if (what === 'issueBond') {
        const rate = company.nextBondRate();
        const err = company.issueBond(yearIdx());
        if (err) return err;
        earn(BOND_SIZE, null, 'bondsIssued');
        ui.toast(`Bond issued: ${money(BOND_SIZE)} at ${(rate * 100).toFixed(0)}% a year.`);
      } else {
        const b = [...company.bonds].sort((a, b) => b.rate - a.rate)[0];
        if (!b) return 'No bonds to repay.';
        if (b.amount > state.cash) return `Not enough cash: repaying a bond needs ${money(b.amount)}.`;
        company.repayBond();
        spend(b.amount, null, 'bondsRepaid');
        ui.toast(`Bond repaid: ${money(b.amount)}.`);
      }
      refresh();
      return null;
    },
    settings,
    saves: listSaves,
    saveAs: (name: string): string | null => {
      if (gameOver) return 'This game is over: there is nothing to save.';
      const slot = newSlot();
      if (!slot) return 'You have 12 saves, the most the game keeps. Delete one first.';
      const err = writeSave(slot, name, makeSave());
      if (!err) ui.toast(`Game saved: ${name}.`);
      return err;
    },
    saveOver: (slot: string, name: string): string | null => {
      if (gameOver) return 'This game is over: there is nothing to save.';
      const err = writeSave(slot, name, makeSave());
      if (!err) ui.toast(`Game saved over ${name}.`);
      return err;
    },
    saveFile: () => {
      if (gameOver) ui.toast('This game is over: there is nothing to save.');
      else downloadSave(makeSave());
    },
    loadSlot: (slot: string): string | null => {
      try {
        return bootWith({ kind: 'load', data: readSave(slot) });
      } catch (e) {
        return (e as Error).message;
      }
    },
    loadText: (text: string): string | null => {
      try {
        return bootWith({ kind: 'load', data: parseSave(text) });
      } catch (e) {
        return (e as Error).message;
      }
    },
    deleteSave,
    dateText,
    mainMenu,
    goals: () => goals.map((goal) => ({ goal, progress: goalProgress(goal, goalCtx) })),
    guide: guideWanted,
    setGuide,
    help: (w) => manual.open(w ? PAGE_FOR[w] : 'home'),
    volume: getVolume,
    power: () => power,
    daytime: () => view.atmos.mode,
    setDaytime: (d) => view.atmos.set(d),
    setVolume: (v: number) => {
      setVolume(v);
      play('cash');
    },
    news,
    buyIndustry: (ind: Industry): string | null => {
      if (ind.owner !== undefined) return 'It already belongs to a railroad.';
      if (industryPrice(ind, economy) > state.cash) return `Not enough cash: the bidding opens at ${money(industryPrice(ind, economy))}.`;
      sellIndustry(ind, 'You bid for', 0);
      return null;
    },
    buildPlant,
    dateOf: (day: number) => formatDate(startYear, day),
    score: () => finalScore(netWorth(), goals, settings),
    setTraffic: (t: Traffic) => {
      settings.traffic = t;
      trains.traffic = t;
    },
    sellTrain: (t: Train) => {
      const at = trains.headPoint(t);
      earn(trains.sell(t), { x: Math.floor(at.x), y: Math.floor(at.y) }, 'trainSales');
      ui.toast(`${trainName(t)} sold.`);
      refresh();
    },
    setRoute: (t: Train, route: RouteStop[]) => trains.setRoute(t, route.filter((s) => world.stationById(s.stationId))),
    orderEngines: (ts: Train[], locoId?: string) => {
      const year = yearOf(startYear, trains.day);
      let n = 0;
      let cost = 0;
      for (const t of ts) {
        const id = locoId ?? bestLoco(t.cars, year).id;
        // A whole group: leave alone those that already run a young engine of the best kind.
        if (ts.length > 1 && id === t.locoId && trains.day - t.boughtDay < 10 * 365) continue;
        t.refit = id;
        n++;
        cost += trains.refitCost(t, id);
      }
      ui.toast(n ? `${n === 1 ? 'A new engine' : `${n} new engines`} ordered for about ${money(cost)}: fitted at ${n === 1 ? 'the' : 'each'} next stop, as cash allows.` : 'These trains already have the best engine on sale.');
    },
    autoReplace: () => autoYears,
    setAutoReplace: (years: number) => {
      autoYears = years;
    },
    upgradeStation: (st: Station): string | null => {
      const check = checkUpgrade(st, world);
      if (!check.ok) return check.reason;
      if (check.cost > state.cash) return `Not enough cash: this needs ${money(check.cost)}.`;
      const up = upgradeInWorld(world, st);
      play('build');
      spend(up.cost, st, 'stations');
      redrawTiles(up.tiles);
      syncStation(st);
      ui.toast(`${st.name} is now a ${STATION_TYPES[st.kind].name.toLowerCase()}.`);
      refresh();
      return null;
    },
    buildShop: (st: Station): string | null => {
      const cost = priced(SHOP_PRICE);
      if (cost > state.cash) return `Not enough cash: this needs ${money(cost)}.`;
      st.shop = true;
      spend(cost, st, 'shops');
      play('build');
      ui.toast(`${st.name} has a maintenance shop: every train that calls is serviced.`);
      return null;
    },
    addPlatform: (st: Station): string | null => {
      const plan = planDouble(world, st, st);
      if (plan.blocked) return plan.blocked + '.';
      if (plan.total > state.cash) return `Not enough cash: this needs ${money(plan.total)}.`;
      const { cost, tiles } = buildDouble(world, plan);
      spend(cost, st, 'stations');
      redrawTiles(tiles);
      syncStation(st);
      for (const m of plan.moves) ui.toast(`${m.ind.name} rebuilt out of the way for ${money(m.fee)}.`);
      refresh();
      return null;
    },
    removeStation: (st: Station): string | null => {
      const why = stationBlocker(st);
      if (why) return why + '.';
      earn(removeStation(world, st), st);
      dropStation(st);
      refresh();
      return null;
    },
    follow: (t: Train | null) => {
      state.follow = t;
      if (t && state.zoom < 2) setZoom(2);
    },
    centreOn: (x: number, y: number) => centreOn(x + 0.5, y + 0.5),
    town: (c: City) => needs.town(c, trains.day, calledAt()),
    industry: (i: Industry) => needs.industry(i, trains.day, calledAt()),
    sources: (c: City, wants: CargoId[]) => needs.sources(c, wants),
    focusCargo,
    focused: () => view.tags.focus,
    select: (sel) => {
      state.selTrain = sel?.train ?? null;
      state.selStation = sel?.station ?? null;
      refresh();
    },
  });

  // ---------- overlay, status bar, cost tag ----------
  function describeTile(t: Tile): string {
    const ter = world.t(t.x, t.y);
    const info = TERRAIN[ter];
    const [lon, lat] = toLonLat(t.x + 0.5, t.y + 0.5);
    const city = world.nearestCity(t.x, t.y, 8);
    let price: string;
    if (info.openWater) price = `stone bridge ${money(tilePrice(ter, Kind.StoneBridge))} a square, at most ${MAX_OPEN_WATER_SPAN} in a row`;
    else if (ter === T.River) price = settings.trestles ? `bridge ${money(tilePrice(ter, Kind.WoodenBridge))} wooden / ${money(tilePrice(ter, Kind.StoneBridge))} stone a square` : `stone bridge ${money(tilePrice(ter, Kind.StoneBridge))} a square`;
    else if (ter === T.Mountains) price = `${money(tilePrice(ter, Kind.Plain))} over (steep) / ${money(tilePrice(ter, Kind.Tunnel))} tunnel a square`;
    else price = `track ${money(tilePrice(ter, Kind.Plain))} a square (${money(tilePrice(ter, Kind.Plain) / KM_PER_TILE)} a km)`;
    const i = world.idx(t.x, t.y);
    const st = world.stationAt(t.x, t.y);
    const rival = world.foreign(i, 0) ? rivalById(world.owner[i]) : undefined;
    const yours = rival
      ? ` · <span style="color:${rival.tycoon.color}">${st ? `${st.name}, ` : ''}${rival.name} (${rival.tycoon.name})</span>`
      : st
        ? ` · <span class="ok">your ${STATION_TYPES[st.kind].name.toLowerCase()} ${st.name}</span>`
        : world.track[i]
          ? ` · <span class="ok">your ${KIND_NAMES[world.kind[i] as KindId]}</span>`
          : '';
    const near = city ? ` · near ${city.name}` : '';
    const ind = world.industryAt(t.x, t.y);
    if (ind) {
      const ii = INDUSTRY[ind.kind];
      const makes = ii.produces ? `makes ${CARGO[ii.produces].name.toLowerCase()} (${economy.monthlyOutput(ind).toFixed(1)} loads a month)` : '';
      const uses = ii.consumes.length ? `from ${ii.consumes.map((c) => CARGO[c].name.toLowerCase()).join(' and ')}` : '';
      const where = ind.town ? `served by the depot in ${ind.town}` : 'build an annex next to it';
      const owner = ind.owner === undefined ? '' : ` · <span class="${ind.owner ? 'warn' : 'ok'}">owned by ${ind.owner ? `the ${rivalById(ind.owner)?.name ?? 'a rival'}` : 'you'}</span>`;
      return `<b>${ind.name}</b>${owner} · ${INDUSTRY_SIZE_NAMES[ind.level].toLowerCase()} ${ii.name.toLowerCase()} · ${[makes, uses].filter(Boolean).join(' ')} · ${where}`;
    }
    if (ter === T.Town && city) return townInfo(city) + yours;
    return `<b>${info.name}</b> · ${price}${yours} · ${lat.toFixed(2)}°N ${(-lon).toFixed(2)}°W${near}`;
  }

  /** A town at a glance (DESIGN.md §6): size, what it sends and wants, what its industries make, and where to find what it wants. */
  function townInfo(c: City): string {
    const info = TOWN_SIZES[c.size];
    const sends = (Object.entries(info.sends) as [CargoId, number][]).map(([k, n]) => `${CARGO[k].name.toLowerCase()} ${n}`);
    const inds = industriesOf(world, c);
    const wants = new Set<CargoId>(info.wants);
    for (const i of inds) for (const k of INDUSTRY[i.kind].consumes) wants.add(k);
    const makes = inds
      .filter((i) => INDUSTRY[i.kind].produces)
      .map((i) => {
        const ii = INDUSTRY[i.kind];
        return ii.consumes.length
          ? `${ii.consumes.map((k) => CARGO[k].name.toLowerCase()).join(' or ')} → ${CARGO[ii.produces!].name.toLowerCase()}`
          : CARGO[ii.produces!].name.toLowerCase();
      });
    // The nearest place that makes each wanted freight cargo.
    const finds: string[] = [];
    for (const k of wants) {
      if (CARGO[k].byDistance) continue;
      let best: { name: string; d: number } | null = null;
      for (const i of world.industries) {
        if (INDUSTRY[i.kind].produces !== k || i.town === c.name) continue;
        const d = Math.hypot(i.x - c.x, i.y - c.y);
        if (!best || d < best.d) best = { name: i.town ?? i.name, d };
      }
      if (best) finds.push(`${CARGO[k].name.toLowerCase()} at ${best.name} (${Math.round(tilesToKm(best.d))} km)`);
    }
    const cs = economy.cityStats.get(c.name)!;
    const grow = Number.isFinite(info.growTo) ? ` · growth ${Math.floor(cs.growth)}/${info.growTo} loads` : '';
    return (
      `<b>${c.name}</b> · ${info.name.toLowerCase()}${grow} · sends ${sends.join(', ') || 'no passengers or mail'} a month` +
      ` · wants ${[...wants].map((k) => CARGO[k].name.toLowerCase()).join(', ')}` +
      (makes.length ? ` · works: ${makes.join(', ')}` : '') +
      (finds.length ? ` · find ${finds.join('; ')}` : '')
    );
  }

  function describePlan(p: Plan): [string, string] {
    if (p.blocked) return [`<span class="bad">${p.blocked}.</span>`, 'bad'];
    if (!p.steps.length) return [laid.length ? `Click here again to finish, or click where the line goes next. <b>Z</b> takes back the last piece (${money(laid[laid.length - 1].cost)}).` : 'Move to where the track should go, then click; each click carries the line on. Right-click or Esc to stop.', 'ok'];
    const parts: string[] = [];
    const afford = p.total <= state.cash;
    parts.push(`<span class="${afford ? 'ok' : 'bad'}">${p.newSegments} new piece${p.newSegments === 1 ? '' : 's'} of track: ${money(p.total)}</span>`);
    if (!afford) parts.push('<span class="bad">not enough cash</span>');
    if (p.bridgeTiles) parts.push(`${p.bridgeTiles} ${opts.bridge} bridge square${p.bridgeTiles === 1 ? '' : 's'}`);
    if (p.openWaterTiles) parts.push(`${p.openWaterTiles} square${p.openWaterTiles === 1 ? '' : 's'} of stone bridge over open water`);
    if (p.tunnelTiles) parts.push(`${p.tunnelTiles} tunnel square${p.tunnelTiles === 1 ? '' : 's'}`);
    const speeds = stepSpeeds(p, state.lastDir);
    const slowest = Math.min(1, ...speeds);
    const bends = speeds.filter((f, k) => f < 1 && !p.steps[k].steep).length;
    parts.push(
      slowest >= 1
        ? '<span class="ok">top speed all the way</span>'
        : `<span class="warn">top speed drops to ${Math.round(slowest * 100)}%${bends ? ` on ${bends} bend${bends === 1 ? '' : 's'}` : ''}${p.steep ? `${bends ? ',' : ''} half speed up ${p.steep} steep grade${p.steep === 1 ? '' : 's'}` : ''}</span>`,
    );
    for (const m of p.moves) parts.push(`<span class="warn">rebuilds ${m.ind.name} nearby (${money(m.fee)}, included)</span>`);
    parts.push('click to build');
    return [parts.join(' · '), afford ? 'ok' : 'bad'];
  }

  /** Outlines what a station serves: its town's tiles and industries, or its one industry. */
  function shadeServed(tiles: Tile[], color: number): void {
    for (const t of tiles) {
      overlay.fill(t.x, t.y, color, 0.2);
      overlay.outline(t.x, t.y, Math.max(0.02, view.unitsPerPixel * 1.2), color, 0.6);
    }
  }

  function servedTiles(town: City | null, industryId: number | null): Tile[] {
    if (town) return [...townTiles(world, town), ...industriesOf(world, town).map((i) => ({ x: i.x, y: i.y }))];
    const ind = industryId ? world.industries[industryId - 1] : undefined;
    return ind ? [{ x: ind.x, y: ind.y }] : [];
  }

  function refresh(): void {
    const h = state.hover;
    state.plan = state.tool === 'track' && state.anchor && h && canBuildHere() ? planPath(world, state.anchor, h, opts, state.lastDir, pickShape) : null;
    // A branch must be one your trains can turn onto. Trains turn at most 90° on a square, so a branch that leaves
    // the wrong way (or off a dead end) would be track no train could reach: refuse it and say which way works.
    if (state.plan && !state.plan.blocked && state.lastDir === null) {
      const why = unreachableBranch(state.plan);
      if (why) {
        state.plan.blocked = why;
        state.plan.blockedAt = { x: state.plan.steps[0].nx, y: state.plan.steps[0].ny };
      }
    }

    overlay.clear();
    const px = view.unitsPerPixel;

    if (state.plan) {
      const p = state.plan;
      const bad = !!p.blocked || p.total > state.cash;
      const color = bad ? 0xff5a4a : 0x8cf29e;
      // The line and its squares show the top speed trains will reach: green at full speed, yellow round a bend, orange where they crawl.
      const speeds = stepSpeeds(p, state.lastDir);
      const speedColor = (k: number): number => (bad ? color : speeds[k] >= 1 ? 0x8cf29e : speeds[k] >= 0.85 ? 0xffd24a : 0xff9a3a);
      p.steps.forEach((s, k) => {
        const slow = !bad && speeds[k] < 1;
        // A slow step tints both its squares: the bend or climb is at the joint between them.
        overlay.fill(s.nx, s.ny, speedColor(k), slow ? 0.45 : 0.25);
        if (slow) overlay.fill(s.x, s.y, speedColor(k), 0.45);
      });
      // New track running straight on from a platform track is shown where it will lie, not down the middle of its squares.
      let ox = 0;
      let oy = 0;
      let lead = -1;
      const s0 = p.steps[0];
      if (s0 && world.tracksAt(s0.x, s0.y) === 1 && !world.stationId[world.idx(s0.x, s0.y)]) {
        const o = centreShift(world, s0.x, s0.y, 0, 1);
        const m = world.track[world.idx(s0.x, s0.y)];
        if (o && (m === 1 << opposite(s0.dir) || m === ((1 << s0.dir) | (1 << opposite(s0.dir))))) {
          const [nx, ny] = axisNormal(s0.dir);
          [ox, oy, lead] = [nx * o, ny * o, s0.dir];
        }
      }
      const drift = (k: number): number => (lead < 0 || p.steps.slice(0, k + 2).some((q) => q.dir !== lead) ? 0 : Math.max(0, Math.min(1, 1 - (k - 2) / 6)));
      p.steps.forEach((s, k) => {
        const c = speedColor(k);
        const [f0, f1] = [k === 0 ? (lead < 0 ? 0 : 1) : drift(k - 1), drift(k)];
        overlay.line([[s.x + 0.5 + ox * f0, s.y + 0.5 + oy * f0], [s.nx + 0.5 + ox * f1, s.ny + 0.5 + oy * f1]], Math.max(0.07, 3.5 * px), c, 0.95, 0.08);
      });
      if (p.blockedAt) overlay.fill(p.blockedAt.x, p.blockedAt.y, 0xff2a1a, 0.5);
    }
    if (state.tool === 'track' && canBuildHere()) {
      // Which of the parallel tracks the new line joins, lit in blue.
      const lit = 0x62d6ff;
      if (state.plan && !state.plan.blocked && state.plan.steps.length) {
        const { steps } = state.plan;
        const first = steps[0];
        const last = steps[steps.length - 1];
        const a = joinedTrack(first.x, first.y, first.dir, state.anchorTrack);
        const b = joinedTrack(last.nx, last.ny, opposite(last.dir), state.hoverTrack?.k ?? null);
        if (a) lightTrack(first.x, first.y, a.half, a.k, lit);
        if (b) lightTrack(last.nx, last.ny, b.half, b.k, lit);
      } else if (!state.anchor && h && state.hoverTrack) lightTrack(h.x, h.y, state.hoverTrack.half, state.hoverTrack.k, lit);
      const picked = state.anchor && !state.plan?.steps.some((q) => q.existing) ? throatOf(world, state.anchor.x, state.anchor.y) : -1;
      const anchorSt = picked >= 0 ? world.stations.find((q) => q.x === state.anchor!.x + DX[picked] && q.y === state.anchor!.y + DY[picked]) : undefined;
      const showPlat = !state.anchor ? state.hoverPlat : anchorSt && world.tracksAt(state.anchor!.x, state.anchor!.y) === 1 ? { st: anchorSt, d: opposite(picked), w: exitBase(world, anchorSt.x, anchorSt.y, opposite(picked), 1) } : null;
      if (showPlat && !state.hoverTrack) {
        const { st, d, w } = showPlat;
        const [nx, ny] = axisNormal(d);
        const o = platformOffset(w, world.tracksAt(st.x, st.y));
        const at = (f: number): [number, number] => [st.x + 0.5 + nx * o + DX[d] * f, st.y + 0.5 + ny * o + DY[d] * f];
        overlay.line([at(0.1), at(0.95)], Math.max(0.09, 4 * view.unitsPerPixel), lit, 0.9, 0.09);
      }
      else if (state.anchor) {
        const k = state.anchorTrack;
        const near = k === null ? null : nearestTrack(world, state.anchor.x, state.anchor.y, 0.5, 0.5);
        if (near) lightTrack(state.anchor.x, state.anchor.y, near.half, k!, lit);
      }
    }
    if (state.anchor) {
      overlay.outline(state.anchor.x, state.anchor.y, Math.max(0.03, 2 * 1.4 * px), 0xffd24a, 1);
    }
    const dbl = state.tool === 'double' && state.dragFrom && h && canBuildHere() && world.inBounds(h.x, h.y) ? planDouble(world, state.dragFrom, h) : null;
    if (dbl) {
      const color = dbl.blocked || dbl.total > state.cash ? 0xff5a4a : 0x8cf29e;
      for (const t of dbl.route) overlay.fill(t.x, t.y, color, 0.12);
      for (const t of dbl.adds) overlay.fill(t.x, t.y, color, 0.3);
    }

    const hovered = h && world.inBounds(h.x, h.y) ? world.stationAt(h.x, h.y) : undefined;
    let stationCheck: ReturnType<typeof checkStation> | null = null;
    if (state.tool === 'station' && h && canBuildHere() && world.inBounds(h.x, h.y)) {
      const spot = annexSpot(world, h.x, h.y);
      stationCheck = checkStation(world, spot.x, spot.y, 0, state.stationAxis);
      if (spot.x !== h.x || spot.y !== h.y) overlay.fill(spot.x, spot.y, 0x8cf29e, 0.5);
      if (stationCheck.ok) {
        // The way it will lie: the square it stands on and the track it brings.
        if (stationCheck.track) {
          overlay.fill(stationCheck.track.from.x, stationCheck.track.from.y, 0x8cf29e, 0.55);
          for (const s of stationCheck.track.steps) overlay.fill(s.nx, s.ny, 0x8cf29e, 0.55);
        }
        const site = stationCheck.site;
        shadeServed(servedTiles(site.kind === 'depot' ? site.town : null, site.kind === 'annex' ? site.industry.id : null), 0xffd24a);
      }
    } else if (state.zoom > 1) {
      const st = state.selStation ?? (state.tool === 'look' ? hovered : undefined);
      if (st) shadeServed(servedTiles(world.cityByName(st.town) ?? null, st.industryId), 0xffd24a);
    }
    if (state.selStation) {
      const s = state.selStation;
      overlay.outline(s.x, s.y, Math.max(0.03, 2 * 1.4 * px), 0xffd24a, 1);
    }
    if (h && world.inBounds(h.x, h.y) && state.zoom > 1) {
      overlay.outline(h.x, h.y, Math.max(0.03, 1.5 * 1.4 * px), state.tool === 'demolish' ? 0xff6a5a : 0xffffff, 0.9);
    }

    ui.hoverInfo(h && world.inBounds(h.x, h.y) ? describeTile(h) : '');

    let tag: string | null = null;
    let tagCls = 'ok';
    if (state.tool === 'look') {
      ui.planInfo(
        hovered
          ? `Click <b>${hovered.name}</b> to see it and buy trains.`
          : 'Look mode: drag or two-finger scroll to move, pinch to zoom, click a station, train or industry. <b>Space</b> pause, <b>T</b> track, <b>S</b> station, <b>H</b> manual.',
      );
    } else if (!canBuildHere()) {
      ui.planInfo('<span class="warn">Zoom in to Detail (3) to build: click the map or press 3.</span>');
    } else if (state.tool === 'track') {
      if (state.plan) {
        const [text, cls] = describePlan(state.plan);
        const s0 = state.plan.steps[0];
        const joins = s0 && joinedTrack(s0.x, s0.y, s0.dir, state.anchorTrack);
        ui.planInfo(text + (joins ? (isLineEnd(world, s0.x, s0.y) ? ' · <span class="lit">carries on the lit track</span>' : ' · <span class="lit">joins the lit track, the one on its side</span>') : ''));
        tag = state.plan.blocked ? 'blocked' : state.plan.steps.length ? money(state.plan.total) : null;
        tagCls = cls;
      } else if (state.anchor) {
        ui.planInfo(
          laid.length
            ? `Click where the line goes next. Right-click or Esc to stop, <b>Z</b> to take back the last piece (${money(laid[laid.length - 1].cost)}).`
            : 'Move to where the track should go, then click; each click carries the line on. Right-click or Esc to stop.',
        );
      } else {
        ui.planInfo(
          state.hoverPlat
            ? 'Click to run the line on from the <span class="lit">lit platform track</span>. Point at another to pick that; the rest end at buffer stops.'
            : state.hoverTrack && h
            ? isLineEnd(world, h.x, h.y)
              ? 'Click to carry on the <span class="lit">lit track</span>. Point at the other one to pick that; the rest end at buffer stops.'
              : 'Click to start a branch here. It joins the track on the side it leaves from, <span class="lit">lit</span> as you move.'
            : 'Lay track: click a square to start the line, then click again and again to carry it on (or press, drag and let go).',
        );
      }
    } else if (state.tool === 'station') {
      if (stationCheck && stationCheck.ok && h) {
        const afford = stationCheck.cost <= state.cash;
        const site = stationCheck.site;
        const preview = economy.report({
          id: -1,
          name: '',
          x: h.x,
          y: h.y,
          kind: site.kind,
          town: site.kind === 'depot' ? site.town.name : null,
          industryId: site.kind === 'annex' ? site.industry.id : null,
        });
        const sup = (Object.keys(preview.supplies) as CargoId[]).map((c) => CARGO[c].name.toLowerCase());
        const acc = preview.accepts.map((c) => CARGO[c].name.toLowerCase());
        const what =
          site.kind === 'depot'
            ? `Depot for ${site.town.name} (${sizeName(site.town.size).toLowerCase()})`
            : `Annex for ${site.industry.name}`;
        ui.planInfo(
          `<span class="${afford ? 'ok' : 'bad'}">${what}: ${money(stationCheck.cost)}</span> · supplies ${sup.join(', ') || 'nothing'} · accepts ${acc.join(', ') || 'nothing'} · ${stationCheck.track ? `lies ${state.stationAxis === null ? 'the cheapest way' : STATION_AXIS_NAMES[state.stationAxis]}, <b>R</b> turns it` : 'follows the track here'} · click to build${afford ? '' : ' · <span class="bad">not enough cash</span>'}`,
        );
        tag = money(stationCheck.cost);
        tagCls = afford ? 'ok' : 'bad';
      } else if (stationCheck && !stationCheck.ok) {
        ui.planInfo(`<span class="bad">${stationCheck.reason}.</span>`);
      } else {
        ui.planInfo('Station: on open ground <b>R</b> turns it to face another way. Click your track in or beside a town for a depot (' + money(stationPrice('depot')) + '), or next to a mine, farm, camp or well for an annex (' + money(stationPrice('annex')) + ').');
      }
    } else if (state.tool === 'double') {
      if (dbl) {
        if (dbl.blocked) {
          ui.planInfo(`<span class="bad">${dbl.blocked}.</span>`);
          tag = 'blocked';
          tagCls = 'bad';
        } else {
          const afford = dbl.total <= state.cash;
          const moves = dbl.moves.map((m) => ` · <span class="warn">rebuilds ${m.ind.name} (${money(m.fee)})</span>`).join('');
          ui.planInfo(
            `<span class="${afford ? 'ok' : 'bad'}">One more track on ${dbl.adds.length} square${dbl.adds.length === 1 ? '' : 's'}: ${money(dbl.total)}</span>${dbl.skipped ? ` · ${dbl.skipped} already full or a junction` : ''}${moves} · let go to build`,
          );
          tag = money(dbl.total);
          tagCls = afford ? 'ok' : 'bad';
        }
      } else if (h && world.inBounds(h.x, h.y) && world.track[world.idx(h.x, h.y)]) {
        const i = world.idx(h.x, h.y);
        const n = world.tracksAt(h.x, h.y);
        const max = maxTracks(world, h.x, h.y);
        const st = world.stationAt(h.x, h.y);
        const what = st ? `${st.name}: ${n} of ${max} platform tracks` : `${n} track${n === 1 ? '' : 's'} here (most ${max})`;
        const xo = world.crossover[i] ? ' · click to take out its crossover' : canCrossover(world, h.x, h.y) ? ` · click for a crossover (${money(priced(CROSSOVER_COST))})` : n < max ? ` · click for one more here (${money(extraTrackPrice(world, h.x, h.y))})` : '';
        ui.planInfo(`Double track: drag along your line to lay another track beside it. ${what}${xo}.`);
      } else {
        ui.planInfo('Double track: drag along your line to lay one more track beside it (60% of the first track\'s price), up to three; on a station, more platform tracks. Click double track for a crossover.');
      }
    } else if (state.tool === 'demolish') {
      if (hovered) {
        ui.planInfo(`Click to remove ${hovered.name} (refund ${money(stationRefund(hovered))}). Its track stays.`);
      } else if (h && world.inBounds(h.x, h.y) && world.track[world.idx(h.x, h.y)]) {
        const refund = removalRefund(world, h.x, h.y);
        const many = world.tracksAt(h.x, h.y) > 1;
        ui.planInfo(`Click to remove ${many ? 'one of the tracks' : 'the track'} on this square: refund <span class="ok">${money(refund)}</span> (30%).`);
        tag = `+${money(refund)}`;
      } else {
        ui.planInfo('Remove: click a square with track or a station on it.');
      }
    }
    ui.costTag(mouse.x, mouse.y, mouse.over ? tag : null, tagCls);
    ui.render({
      sandbox: settings.sandbox,
      cash: state.cash,
      spent: state.spent,
      worth: netWorth(),
      earned: economy.yearly[yearOf(startYear, trains.day) - startYear]?.income ?? 0,
      running: economy.yearly[yearOf(startYear, trains.day) - startYear]?.costs ?? 0,
      tool: state.tool,
      bridge: opts.bridge,
      mountains: opts.mountains,
      zoom: state.zoom,
      speed: state.speed,
      date: dateText(),
    });
  }

  function updateHover(): void {
    const t = mouse.over ? tileAt(mouse.x, mouse.y) : null;
    state.hover = t && world.inBounds(t.x, t.y) ? t : null;
    state.hoverTrack = null;
    state.hoverPlat = null;
    if (state.hover && state.tool === 'track') {
      const p = view.groundAt(mouse.x, mouse.y);
      state.hoverTrack = nearestTrack(world, state.hover.x, state.hover.y, p.x - state.hover.x, p.y - state.hover.y);
      // Beside one of your stations: the platform track nearest the pointer (the outer ones lie over the next squares).
      for (let q = 0; q < 9 && !state.hoverPlat && !state.anchor; q++) {
        const [tx, ty] = [state.hover.x + [0, 0, 0, 1, -1, 1, 1, -1, -1][q], state.hover.y + [0, 1, -1, 0, 0, 1, -1, 1, -1][q]];
        const to = throatOf(world, tx, ty);
        if (to < 0) continue;
        const [sx, sy] = [tx + DX[to], ty + DY[to]];
        const st = world.stations.find((z) => z.x === sx && z.y === sy);
        if (!st || ownerOf(st) !== 0) continue;
        const [nx, ny] = axisNormal(to);
        const len = Math.hypot(DX[to], DY[to]);
        const along = ((p.x - tx - 0.5) * DX[to] + (p.y - ty - 0.5) * DY[to]) / len;
        const across = (p.x - sx - 0.5) * nx + (p.y - sy - 0.5) * ny;
        const n = world.tracksAt(sx, sy);
        if (Math.abs(along) > len / 2 || Math.abs(across) > platformOffset(n - 1, n) + 0.2) continue;
        if (q > 0 && Math.abs(across) < 0.5) continue;
        state.hoverPlat = { st, d: opposite(to), w: nearestPlatform(world, sx, sy, across), tile: { x: tx, y: ty } };
      }
    }
    refresh();
  }

  // ---------- input ----------
  const { canvas } = view;
  let pointer: { button: number; sx: number; sy: number; lx: number; ly: number; pan: boolean; moved: boolean } | null = null;
  const keys = new Set<string>();

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const pan = e.button === 1 || e.button === 2 || (e.button === 0 && state.tool === 'look');
    pointer = { button: e.button, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, pan, moved: false };
    if (e.button === 0 && !pan) primaryDown(tileAt(e.clientX, e.clientY));
  });

  canvas.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.over = true;
    if (pointer) {
      const dx = e.clientX - pointer.sx;
      const dy = e.clientY - pointer.sy;
      if (Math.hypot(dx, dy) > 4) pointer.moved = true;
      if (pointer.pan && pointer.moved) {
        canvas.style.cursor = 'grabbing';
        state.follow = null;
        view.pan(pointer.lx - e.clientX, pointer.ly - e.clientY);
        pointer.lx = e.clientX;
        pointer.ly = e.clientY;
        applyCam();
      }
    }
    updateHover();
  });

  canvas.addEventListener('pointerup', (e) => {
    const p = pointer;
    pointer = null;
    canvas.style.cursor = state.tool === 'look' ? 'grab' : 'crosshair';
    if (!p) return;
    if (p.button === 0 && !p.pan) primaryUp(tileAt(e.clientX, e.clientY), p.moved);
    else if (p.button === 0 && state.tool === 'look' && !p.moved) lookClick(e.clientX, e.clientY);
    else if (p.button === 2 && !p.moved) cancelTrack();
  });

  canvas.addEventListener('pointerleave', () => {
    mouse.over = false;
    state.hover = null;
    refresh();
  });

  let wheelAcc = 0;
  let wheelLock = 0;
  let wheelAt = 0;
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      // Two fingers on a trackpad (or a mouse wheel) scroll the map in any tool. Pinching
      // (which the browser sends with Ctrl held), or Ctrl/Alt/⌘ with the wheel, zooms.
      const zoomGesture = e.ctrlKey || e.metaKey || e.altKey;
      if (!zoomGesture) {
        const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
        state.follow = null;
        view.pan(e.deltaX * k, e.deltaY * k);
        applyCam();
        updateHover();
        return;
      }
      const now = performance.now();
      // A pinch has to be a deliberate one: it takes a fair squeeze to change level, a pause starts the count
      // again, and levels follow one another no faster than about two a second. A mouse wheel still gives a level a notch.
      if (now - wheelAt > 300) wheelAcc = 0;
      wheelAt = now;
      if (now < wheelLock) return;
      wheelAcc += e.deltaY;
      if (Math.abs(wheelAcc) < 45) return;
      setZoom(state.zoom + (wheelAcc < 0 ? 1 : -1), e.clientX, e.clientY);
      wheelAcc = 0;
      wheelLock = now + 450;
    },
    { passive: false },
  );

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || shellOpen() || auctionOpen()) return;
    const target = e.target as HTMLElement;
    if (target.tagName === 'SELECT' || (target.tagName === 'INPUT' && (target as HTMLInputElement).type === 'text')) return;
    if (e.key === ' ') {
      // Space pauses and unpauses, like P.
      e.preventDefault();
      if (e.repeat) return;
      state.speed = state.speed === 0 ? 1 : 0;
      ui.toast(state.speed === 0 ? 'Paused. Space to carry on.' : 'Running.');
      refresh();
      return;
    }
    if (e.key.startsWith('Arrow')) {
      keys.add(e.key);
      state.follow = null;
      e.preventDefault();
      return;
    }
    const [zx, zy] = mouse.over ? [mouse.x, mouse.y] : [window.innerWidth / 2, window.innerHeight / 2];
    switch (e.key.toLowerCase()) {
      case 't':
        setTool('track');
        break;
      case 's':
        setTool('station');
        break;
      case 'd':
        setTool('demolish');
        break;
      case 'z':
        undoTrack();
        break;
      case 'a':
        setTool('double');
        break;
      case '[':
      case ']':
        jumpTrain(e.key === ']' ? 1 : -1);
        break;
      case '{':
      case '}':
        jumpStation(e.key === '}' ? 1 : -1);
        break;
      case 'v':
        setVolume(getVolume() ? 0 : 0.6);
        ui.toast(getVolume() ? 'Sound on.' : 'Sound off. V to turn it on again.');
        play('cash');
        break;
      case 'i':
        panels.showIndustries();
        break;
      case 'n':
        panels.showNews();
        break;
      case 'm':
        panels.showMenu();
        break;
      case 'l':
        panels.showList();
        break;
      case 'k':
        toggleTags();
        break;
      case 'g':
        panels.showGoods();
        break;
      case 'c':
        panels.showCompany();
        break;
      case 'r':
        if (state.tool === 'station') {
          // Turns the station that is about to be built; after the fourth way, back to the game's choice.
          state.stationAxis = state.stationAxis === null ? 0 : state.stationAxis === 3 ? null : state.stationAxis + 1;
          ui.toast(state.stationAxis === null ? 'Station lies the cheapest way.' : `Station lies ${STATION_AXIS_NAMES[state.stationAxis]}.`);
          updateHover();
          break;
        }
        panels.showCompetition();
        break;
      case 'p':
        state.speed = state.speed === 0 ? 1 : 0;
        refresh();
        break;
      case 'escape':
        if (state.anchor) cancelTrack();
        else if (panels.isOpen) panels.close();
        else setTool('look');
        break;
      case 'b':
        if (!settings.trestles) {
          ui.toast('Every bridge is stone in this game. Wooden trestles are an extra you switch on when starting a new game.');
          break;
        }
        opts.bridge = opts.bridge === 'wooden' ? 'stone' : 'wooden';
        ui.toast(`Bridges: ${opts.bridge}.`);
        refresh();
        break;
      case 'u':
        opts.mountains = opts.mountains === 'over' ? 'tunnel' : 'over';
        ui.toast(opts.mountains === 'over' ? 'Mountains: build over the top.' : 'Mountains: tunnel through.');
        refresh();
        break;
      case 'h':
      case '?':
        manual.open('home');
        break;
      case '1':
      case '2':
      case '3':
      case '4':
      case '5':
      case '6':
        setZoom(Number(e.key), zx, zy);
        break;
      case '+':
      case '=':
        setZoom(state.zoom + 1, zx, zy);
        break;
      case '-':
      case '_':
        setZoom(state.zoom - 1, zx, zy);
        break;
    }
  });

  for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, wakeSound, true);

  window.addEventListener('keyup', (e) => {
    keys.delete(e.key);
  });
  window.addEventListener('blur', () => {
    keys.clear();
  });

  // ---------- money and news from the economy ----------
  let lastCashShown = 0;
  function drainEconomy(): void {
    if (!economy.events.length) return;
    const redraw: Tile[] = [];
    for (const e of economy.events) {
      if (e.type === 'pay') {
        const st = world.stationAt(e.at.x, e.at.y);
        const cargo = CARGO_IDS.find((c) => CARGO[c].name === e.text);
        if (st && cargo) needs.note(st, cargo, trains.day);
      }
      if (e.type === 'pay' && e.owner) {
        const r = rivalById(e.owner);
        if (r) {
          r.cash += e.amount;
          r.company.record(yearIdx(), e.line, e.amount);
        }
      } else if (e.type === 'cost' && e.owner) {
        const r = rivalById(e.owner);
        if (r) {
          r.cash -= e.amount;
          r.company.record(yearIdx(), 'running', e.amount);
        }
      } else if (e.type === 'pay') {
        state.cash += e.amount;
        company.record(yearIdx(), e.line, e.amount);
        if (state.zoom > 1) {
          const [sx, sy] = screenOf(e.at);
          ui.float(sx, sy, `+${money(e.amount)} ${e.text.toLowerCase()}`, 'ok');
          const ear = earshot(e.at.x, e.at.y);
          play('cash', 0.9 + Math.min(0.5, e.amount / 40_000), ear.loud * 0.45, ear.pan);
        }
      } else if (e.type === 'cost') {
        state.cash -= e.amount;
        company.record(yearIdx(), 'running', e.amount);
      } else if (e.type === 'toast') {
        ui.toast(e.owner ? e.text.replace('RIVAL', `The ${rivalById(e.owner)?.name ?? 'rival'}`) : e.text);
      } else if (e.type === 'redraw') {
        redraw.push(...e.tiles);
      }
    }
    economy.events = [];
    if (redraw.length) redrawTiles(redraw);
    // Keep the top bar current without redrawing the overlay every frame.
    if (Math.round(state.cash) !== lastCashShown) {
      lastCashShown = Math.round(state.cash);
      refresh();
    }
  }

  // ---------- the manual ----------
  /** What the manual's buttons do. */
  const SHOW: Record<string, () => void> = {
    track: () => setTool('track'),
    double: () => setTool('double'),
    station: () => setTool('station'),
    buy: () => {
      const st = state.selStation && ownerOf(state.selStation) === 0 ? state.selStation : world.stations.find((s) => ownerOf(s) === 0);
      if (!st) return void ui.toast('Build a depot first: press S and click your track beside a town.');
      setTool('look');
      centreOn(st.x + 0.5, st.y + 0.5);
      panels.showStation(st);
    },
    trains: () => panels.showList(),
    company: () => panels.showCompany(),
    rivals: () => panels.showCompetition(),
    goods: () => panels.showGoods(),
    industries: () => panels.showIndustries(),
    news: () => panels.showNews(),
    menu: () => panels.showMenu(),
  };
  const manual = new Manual({
    prices: helpPrices,
    priceTable: () => ui.priceTable(),
    alerts: () => currentAlerts().map((a) => ({ id: a.train.id, name: trainName(a.train), text: a.text })),
    goTrain: (id) => {
      const t = trains.trains.find((x) => x.id === id);
      if (!t) return;
      const head = trains.headPoint(t);
      centreOn(head.x, head.y);
      panels.showTrain(t);
    },
    act: (what) => SHOW[what]?.(),
    playing: () => !shellOpen(),
  });
  document.addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-manual]');
    if (el) manual.open(el.dataset.manual);
  });

  function helpPrices(): Record<string, number> {
    return {
      depot: stationPrice('depot'),
      annex: stationPrice('annex'),
      station: stationPrice('station'),
      terminal: stationPrice('terminal'),
      crossover: priced(CROSSOVER_COST),
      small: priced(10_000),
      medium: priced(20_000),
      large: priced(40_000),
    };
  }

  // ---------- cargo tags on the map ----------
  const calledAt = (): Set<number> => {
    const ids = new Set<number>();
    for (const t of trains.trains) if (t.owner === 0) for (const s of t.route) if (!s.passThrough) ids.add(s.stationId);
    return ids;
  };
  function updateTags(): void {
    const { tags } = view;
    if (tags.on) {
      for (const l of view.labels.cities) {
        const c = l.city!;
        tags.put({ key: townKey(c.name), kind: 'town', x: l.x, y: l.y, z: l.z, rank: 10 + c.size, over: () => (l.shown ? [l.sx, l.sy, l.w, l.h] : null) });
      }
      for (const i of world.industries) tags.put({ key: plantKey(i.id), kind: i.town ? 'plant' : 'source', x: i.x + 1, y: Math.max(0, view.heights.trackY(i.x + 1, i.y + 1)) + 0.75, z: i.y + 1, rank: i.town ? 0 : i.level });
      const called = calledAt();
      tags.fill((key) => {
        if (key[0] === 't') {
          const c = world.cityByName(key.slice(2));
          return c ? needs.town(c, trains.day, called) : null;
        }
        const i = world.industries[Number(key.slice(2)) - 1];
        return i ? needs.industry(i, trains.day, called) : null;
      });
    }
    const v = panels.view;
    const c = v?.kind === 'town' ? v.c : null;
    tags.setPins(c ? needs.sources(c, needs.town(c, trains.day, new Set()).wants.map((w) => w.cargo)) : []);
    cargoBtn.classList.toggle('on', tags.on);
    const f = tags.focus;
    focusBar.hidden = !f;
    if (f && focusBar.dataset.c !== f) {
      focusBar.dataset.c = f;
      focusBar.innerHTML = `${cargoIcon(f)} Showing who has and who wants <b>${CARGO[f].name.toLowerCase()}</b> <span>×</span>`;
    }
  }
  const cargoBtn = document.getElementById('cargobtn') as HTMLButtonElement;
  const focusBar = document.getElementById('focusbar') as HTMLButtonElement;
  const TAGS_KEY = 'steel-and-steam-3d:tags';
  try {
    view.tags.on = localStorage.getItem(TAGS_KEY) !== 'off';
  } catch {
    // Shown, then.
  }
  /** One cargo only, at any zoom; the same one again (or null) goes back to all. */
  function focusCargo(c: CargoId | null): void {
    view.tags.focus = c === view.tags.focus ? null : c;
    if (view.tags.focus) view.tags.on = true;
    updateTags();
    refresh();
  }
  function toggleTags(): void {
    if (view.tags.focus) return focusCargo(null);
    view.tags.on = !view.tags.on;
    try {
      localStorage.setItem(TAGS_KEY, view.tags.on ? 'on' : 'off');
    } catch {
      // It lasts until the page closes.
    }
    updateTags();
    refresh();
  }
  cargoBtn.onclick = () => {
    toggleTags();
    cargoBtn.blur();
  };
  focusBar.onclick = () => focusCargo(null);
  view.tags.onPin = (s) => {
    if (state.zoom < 3) setZoom(3);
    centreOn(s.x, s.y, true);
  };

  // ---------- the game loop ----------
  let panelTimer = 0;
  let lastDate = '';
  let lastYear = 0;
  let lastMonth = saved ? monthIndex(startYear, trains.day) : -1;
  const problems = new Set<number>();
  let alertClock = 0;
  let alertNext = 0;
  const alertBtn = document.getElementById('alertsbtn') as HTMLButtonElement;
  const currentAlerts = (): Alert[] => trainAlerts(trains.trains.filter((t) => t.owner === 0), (id) => economy.trainMoney.get(id), trains.day, trains.day - (yearFraction(startYear, trains.day) + 1) * 365);
  function updateAlerts(): void {
    const list = currentAlerts();
    alertBtn.hidden = list.length === 0;
    alertBtn.textContent = `⚠ ${list.length}`;
    alertBtn.title = list.map((a) => `${trainName(a.train)}: ${a.text}`).join('\n') + '\nClick to go to each in turn.';
  }
  /** Jumps to the next train that needs looking at. */
  function nextAlert(): void {
    const list = currentAlerts();
    if (!list.length) return;
    const a = list[alertNext++ % list.length];
    const head = trains.headPoint(a.train);
    centreOn(head.x, head.y);
    panels.showTrain(a.train);
    ui.toast(`${trainName(a.train)}: ${a.text}`);
  }
  alertBtn.addEventListener('click', () => {
    nextAlert();
    alertBtn.blur();
  });

  /** Engines older than this many years are replaced by themselves; 0 for never. */
  let autoYears = (saved?.extra.autoYears as number | undefined) ?? 0;
  const AUTO_RESERVE = 200_000;

  /** Fits ordered engines on standing trains, and orders them for old ones. */
  function fitEngines(): void {
    const year = yearOf(startYear, trains.day);
    for (const t of trains.trains) {
      if (t.owner !== 0) continue;
      const old = autoYears > 0 && !t.refit && trains.day - t.boughtDay > autoYears * 365;
      if (t.state !== 'stopped' || !(t.refit || old)) continue;
      const id = t.refit ?? bestLoco(t.cars, year).id;
      const cost = trains.refitCost(t, id);
      // An order goes ahead as soon as there is cash; the automatic kind keeps some in hand.
      if (cost > state.cash - (old ? AUTO_RESERVE : 0)) continue;
      trains.refit(t, id);
      spend(cost, null, 'trains');
      if (panels.view?.kind === 'train' && panels.view.t === t) panels.showTrain(t);
    }
  }

  /** Moves the whole game on by some days: trains, economy, months, rivals, the year's news. */
  function stepGame(days: number): void {
    trains.update(days);
    economy.update(trains.day, trains.trains);
    drainEconomy();

    // Once a month: share trading fades, and bond interest is paid.
    const month = monthIndex(startYear, trains.day);
    if (month !== lastMonth) {
      if (lastMonth >= 0) {
        for (const r of rivals) r.company.monthly();
        const interest = company.monthly();
        if (interest) {
          state.cash -= interest;
          company.record(yearIdx(), 'interest', interest);
        }
      }
      lastMonth = month;
      if (settings.events) handleNews(news.monthly(trains.day, yearOf(startYear, trains.day), [{ id: 0, name: 'your railroad' }, ...rivals.filter((r) => !r.gone).map((r) => ({ id: r.id, name: r.name }))]));
      if (settings.trestles) for (const w of floods(world, trains, month, news.rnd)) {
        redrawTiles(w.tiles);
        const near = world.nearestCity(w.at.x, w.at.y, 60)?.name ?? 'the river';
        if (w.owner !== 0) continue;
        play('remove');
        handleNews([news.add({ day: trains.day, title: `Flood takes the trestle near ${near}`, text: `${w.lost ? `${trainName(w.lost)} went down with it. ` : 'No train was on it. '}Lay the crossing again to reopen the line; a stone bridge would have stood.`, big: true, mood: 'bad' })]);
        if (state.zoom > 1) centreOn(w.at.x + 0.5, w.at.y + 0.5);
      }
      for (const g of checkGoals(goals, yearOf(startYear, trains.day), goalCtx)) {
        play(g.state === 'met' ? 'fanfare' : 'alert');
        ui.toast(g.state === 'met' ? `Goal met: ${goalText(g)}. ${money(g.bonus)} on your score.` : `Goal missed: ${goalText(g)}.`);
      }
      if (state.cash < 0 && !settings.sandbox) ui.toast(`You are ${money(-state.cash)} in debt. You can't build until your trains earn it back; selling a train or a share brings in cash.`);
      // Four times a year the game saves itself.
      if (month % 3 === 0 && trains.day > 1) autoSave();
    }

    if (!gameOver) {
      runRivals();
      fitEngines();
    }
    if (settings.sandbox) state.cash = SANDBOX_CASH;

    const year = yearOf(startYear, trains.day);
    if (year !== lastYear) {
      // Headline for engines that go on sale this year (DESIGN.md §13).
      if (lastYear) for (const m of newLocosIn(year)) handleNews([news.add({ day: trains.day, title: `New engine: the ${m.name}`, text: `${m.blurb} ${m.wheels}, ${m.topSpeed} km/h, ${money(trainPrice(m, []))}. On sale now.`, big: !settings.sandbox, mood: 'good' })]);
      lastYear = year;
      view.setYear(year);
    }
    if (!settings.sandbox && !gameOver && !scored && year >= settings.endYear) endGame(`${settings.endYear}: the final count`, `The books are closed on your railroad after ${settings.endYear - startYear} years.`);
  }

  let lastFrame = performance.now();
  view.renderer.setAnimationLoop(() => {
    const now = performance.now();
    const runs = !gameOver && state.speed > 0 && !auctionOpen() && !shellOpen() && !manual.isOpen;
    if (!power.wants(now, view.busy || keys.size > 0, runs, state.zoom === 1)) return;
    const dtReal = Math.min((now - lastFrame) / 1000, 0.1);
    lastFrame = now;
    const mult = gameOver || auctionOpen() || manual.isOpen ? 0 : SPEEDS[state.speed];
    if (mult) {
      try {
        stepGame((dtReal * mult) / SECONDS_PER_DAY);
      } catch (e) {
        // A fault in the rules must not freeze the screen: stop the clock and say so.
        console.error(e);
        state.speed = 0;
        refresh();
        ui.toast('Something went wrong inside the game, so it has paused. Save under a new name (Menu), then press Space to try to carry on.');
      }
    }

    // The alerts button: how many trains need looking at.
    alertClock += dtReal;
    if (alertClock > 0.5) {
      alertClock = 0;
      updateAlerts();
      updateTags();
      if (!settings.sandbox && !shellOpen() && updateGuide(world, trains, economy)) play('chime', 1, 0.7);
    }

    for (const t of trains.stranded.splice(0)) if (t.owner === 0) ui.toast(`${trainName(t)} has broken down. It will be moving again in a few days.${world.stations.some((s) => s.shop) ? '' : ' A maintenance shop at one of its stations keeps it reliable.'}`);
    // Tell the player once when a train gets stuck.
    for (const t of trains.trains) {
      if (t.owner !== 0) continue;
      if (t.problem && !problems.has(t.id)) {
        problems.add(t.id);
        play('alert', 1, 0.6);
        ui.toast(`${trainName(t)}: ${t.status}.`);
      } else if (!t.problem) {
        problems.delete(t.id);
      }
    }

    if (keys.size) {
      const step = 800 * dtReal;
      view.pan((Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))) * step, (Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'))) * step, true);
      applyCam();
    } else if (state.follow) {
      if (trains.trains.includes(state.follow)) {
        const h = trains.headPoint(state.follow);
        view.centreOn(h.x, h.y, true);
      } else {
        state.follow = null;
      }
    }

    view.frame(dtReal, runs ? mult : 0, trains.trains, { selected: state.selTrain && trains.trains.includes(state.selTrain) ? state.selTrain : null, warn }, power.due);
    trainSounds();

    const date = dateText();
    if (date !== lastDate) {
      lastDate = date;
      ui.setDate(date);
    }
    panelTimer += dtReal;
    if (panelTimer > 0.25) {
      panelTimer = 0;
      panels.tick();
    }
  });

  // Windows and messages sit just under the top bar, however many rows it takes.
  const fitTop = (): void => document.documentElement.style.setProperty('--top', `${topBar.offsetHeight + 8}px`);
  new ResizeObserver(fitTop).observe(topBar);
  fitTop();

  window.addEventListener('resize', () => {
    view.resize();
    applyCam();
  });

  // ---------- start: Area view over your home town ----------
  // Draw any track the game starts with (the home terminal's line).
  const startTrack: Tile[] = [];
  for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) if (world.track[world.idx(x, y)]) startTrack.push({ x, y });
  view.setYear(yearOf(startYear, trains.day));
  redrawTiles(startTrack);
  view.syncStations(world.stations);
  if (saved) {
    state.cash = saved.cash;
    state.spent = saved.spent;
    state.speed = 0;
    state.zoom = Math.max(1, Math.min(MAX_ZOOM, saved.view.zoom));
    view.jump(state.zoom);
    // Saves from the older flat game hold no 3D view: those open over the home town.
    const v = (saved.extra.view3d as { x: number; y: number } | undefined) ?? (home ? { x: home.x + 0.5, y: home.y + 0.5 } : { x: world.w / 2, y: world.h / 2 });
    centreOn(v.x, v.y);
    applyCam();
  } else if (home) {
    view.jump(state.zoom);
    centreOn(home.x + 0.5, home.y + 0.5);
  } else {
    const [sx, sy] = toTile(-74.9, 40.3);
    centreOn(sx + 0.5, sy + 0.5);
  }
  setTool('look');
  if (saved) ui.toast(`Welcome back to ${dateText()}. The game is paused: press Space to carry on.`);
  else if (boot || location.search) ui.toast(
    `Welcome to Steel & Steam, ${formatDate(startYear, 0)}. Your railroad starts with a terminal in ${homeName}. Press T to lay track, S for stations, H for the manual.`,
  );

  ui.helpPrices(helpPrices());
  // Opened plainly, the game starts on its title screen, over the map.
  if (!boot && !location.search) {
    state.speed = 0;
    refresh();
    // The biggest town close up, behind the menu.
    const front = world.cityByName('New York');
    if (front) {
      view.jump(4);
      view.centreOn(front.x + 1.5, front.y + 0.5);
    }
    document.body.classList.add('title');
    showTitle(world, { ...panels.api, start: (s) => bootWith({ kind: 'new', settings: s }) }, () => {
      closeShell();
      document.body.classList.remove('title');
      view.jump(state.zoom);
      if (home) centreOn(home.x + 0.5, home.y + 0.5);
      ui.toast(`Your railroad starts with a terminal in ${homeName}. Press T to lay track to the next town, S to build a depot there, H for the manual.`);
      state.speed = 1;
      refresh();
    });
  }

  // A handle for checking the game from the browser console while testing.
  (window as unknown as { __game: unknown }).__game = { world, trains, economy, state, view, power, redrawTiles, syncStation, applyCam, setZoom, centreOn, panels, rivals, runRivals, drainEconomy, stepGame, company, spend, news, auto, auctionPatent, handleNews };
}

main().catch((e) => {
  console.error(e);
  const shell = document.getElementById('shell')!;
  shell.hidden = false;
  shell.innerHTML = `<div class="shellbox"><h1>Steel &amp; Steam</h1><p>That game could not be opened: ${e instanceof Error && /save/i.test(e.message) ? e.message.replace(/[<>&]/g, '') : 'something in it is damaged'}. Your other saves are untouched.</p><div class="btnrow"><button class="primary" id="bootback">Back to the title screen</button></div></div>`;
  document.getElementById('bootback')!.addEventListener('click', () => (location.href = location.pathname));
});
