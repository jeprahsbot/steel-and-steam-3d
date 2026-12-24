import { describe, expect, it } from 'vitest';
import { COST, T, type TerrainId } from './terrain';
import { MAX_OPEN_WATER_SPAN, stepSpeeds, buildDouble, buildPlan, checkCrossover, planDouble, planPath, removeAt, stepDirs, toggleCrossover, type BuildOptions } from './track';
import { Kind, World } from './world';

const WOOD: BuildOptions = { bridge: 'wooden', mountains: 'over' };
const STONE: BuildOptions = { bridge: 'stone', mountains: 'over' };
const TUNNEL: BuildOptions = { bridge: 'wooden', mountains: 'tunnel' };

function flat(w = 10, h = 10, t: TerrainId = T.Clear): World {
  const world = new World(w, h);
  world.terrain.fill(t);
  return world;
}

function column(world: World, x: number, t: TerrainId): void {
  for (let y = 0; y < world.h; y++) world.setT(x, y, t);
}

describe('stepDirs', () => {
  it('goes diagonal then straight by default', () => {
    expect(stepDirs(0, 0, 4, 2, false)).toEqual([3, 3, 2, 2]);
  });
  it('goes straight first after a straight piece', () => {
    expect(stepDirs(0, 0, 4, 2, true)).toEqual([2, 2, 3, 3]);
  });
  it('is empty for the same tile', () => {
    expect(stepDirs(3, 3, 3, 3, false)).toEqual([]);
  });
});

describe('planPath costs', () => {
  it('charges the terrain price per square ($2,000 on clear land, $720 a km) on a straight line', () => {
    const p = planPath(flat(), { x: 0, y: 0 }, { x: 5, y: 0 }, WOOD);
    expect(p.blocked).toBeNull();
    expect(p.newSegments).toBe(5);
    expect(p.total).toBe(5 * 2_000);
  });

  it('charges more for diagonals', () => {
    const p = planPath(flat(), { x: 0, y: 0 }, { x: 3, y: 3 }, WOOD);
    expect(p.total).toBe(3 * Math.round(2_000 * COST.diagonalFactor));
  });

  it('bridges a river with the chosen bridge type', () => {
    const world = flat();
    column(world, 2, T.River);
    const wood = planPath(world, { x: 0, y: 0 }, { x: 4, y: 0 }, WOOD);
    expect(wood.total).toBe(3 * 2_000 + COST.woodenBridge);
    expect(wood.bridgeTiles).toBe(1);
    const stone = planPath(world, { x: 0, y: 0 }, { x: 4, y: 0 }, STONE);
    expect(stone.total).toBe(3 * 2_000 + COST.stoneBridge);
  });

  it('crosses a short stretch of open water on a stone bridge, whatever bridge is chosen', () => {
    const world = flat();
    column(world, 2, T.Ocean);
    column(world, 3, T.Lake);
    const p = planPath(world, { x: 0, y: 0 }, { x: 5, y: 0 }, WOOD);
    expect(p.blocked).toBeNull();
    expect(p.openWaterTiles).toBe(2);
    expect(p.total).toBe(3 * 2_000 + 2 * COST.openWaterBridge);
    buildPlan(world, p);
    expect(world.kind[world.idx(2, 0)]).toBe(Kind.StoneBridge);
    expect(world.kind[world.idx(3, 0)]).toBe(Kind.StoneBridge);
  });

  it(`refuses more than ${MAX_OPEN_WATER_SPAN} tiles of open water in a row`, () => {
    const world = flat(12, 4);
    for (let x = 2; x < 2 + MAX_OPEN_WATER_SPAN + 1; x++) column(world, x, T.Ocean);
    const p = planPath(world, { x: 0, y: 0 }, { x: 10, y: 0 }, STONE);
    expect(p.blocked).toMatch(/at most/);
    expect(p.blockedAt).toEqual({ x: 2 + MAX_OPEN_WATER_SPAN, y: 0 });
    expect(buildPlan(world, p).cost).toBe(0);
  });

  it('counts river tiles in the same crossing as open water', () => {
    const world = flat(12, 4);
    column(world, 2, T.River);
    for (let x = 3; x < 3 + MAX_OPEN_WATER_SPAN; x++) column(world, x, T.Ocean);
    const p = planPath(world, { x: 0, y: 0 }, { x: 10, y: 0 }, STONE);
    expect(p.blocked).toMatch(/at most/);
  });

  it('needs the bridge to reach land, and the line to start on land', () => {
    const world = flat();
    column(world, 2, T.Ocean);
    column(world, 3, T.Ocean);
    const p = planPath(world, { x: 0, y: 0 }, { x: 2, y: 0 }, WOOD);
    expect(p.blocked).toMatch(/land/);
    const q = planPath(world, { x: 2, y: 0 }, { x: 5, y: 0 }, WOOD);
    expect(q.blocked).toMatch(/land/);
  });

  it('refuses slipping diagonally between two water tiles', () => {
    const world = flat();
    world.setT(1, 0, T.River);
    world.setT(0, 1, T.River);
    const p = planPath(world, { x: 0, y: 0 }, { x: 1, y: 1 }, WOOD);
    expect(p.blocked).toMatch(/diagonally/);
  });

  it('rebuilds an industry in the way nearby, for a fee by its size', () => {
    const world = flat();
    const ind = world.addIndustry('coalMine', 'Test Colliery', 2, 0, 2);
    // Its ground is a 2×2 block.
    expect(world.industryAt(3, 1)?.name).toBe('Test Colliery');
    expect(world.industryAt(4, 0)).toBeUndefined();
    const p = planPath(world, { x: 0, y: 0 }, { x: 4, y: 0 }, WOOD);
    expect(p.blocked).toBeNull();
    expect(p.moves).toHaveLength(1);
    expect(p.moves[0].fee).toBe(20_000); // medium
    expect(p.total).toBe(4 * 2_000 + 20_000);
    buildPlan(world, p);
    // It stands within two squares of where it was, clear of the line.
    expect(Math.max(Math.abs(ind.x - 2), Math.abs(ind.y - 0))).toBeLessThanOrEqual(2);
    for (let x = 0; x <= 4; x++) expect(world.industryAt(x, 0)).toBeUndefined();
    expect(world.industryAt(ind.x, ind.y)).toBe(ind);
  });

  it('shows the top speed trains reach on each step: bends and climbs slow them', () => {
    const world = flat();
    world.setT(5, 2, T.Hills);
    // East along y = 2 over a hill square, then a 45° bend.
    const p = planPath(world, { x: 0, y: 2 }, { x: 7, y: 2 }, WOOD);
    const f = stepSpeeds(p, null);
    expect(f[0]).toBe(1);
    expect(f[3]).toBe(1);
    expect(f[4]).toBe(0.5); // onto the hill
    expect(f[5]).toBe(0.5); // off it again
    expect(stepSpeeds(planPath(world, { x: 0, y: 5 }, { x: 2, y: 7 }, WOOD), 2)[0]).toBe(0.85);
    expect(stepSpeeds(planPath(world, { x: 0, y: 5 }, { x: 0, y: 7 }, WOOD), 2)[0]).toBe(0.6);
  });

  it('lays double and triple track beside a line, at 60% of the first track', () => {
    const world = flat();
    buildPlan(world, planPath(world, { x: 0, y: 4 }, { x: 6, y: 4 }, WOOD));
    const d = planDouble(world, { x: 1, y: 4 }, { x: 5, y: 4 });
    expect(d.blocked).toBeNull();
    expect(d.adds).toHaveLength(5);
    expect(d.total).toBe(5 * 1_200);
    buildDouble(world, d);
    expect(world.tracksAt(3, 4)).toBe(2);
    expect(world.tracksAt(0, 4)).toBe(1);
    buildDouble(world, planDouble(world, { x: 1, y: 4 }, { x: 5, y: 4 }));
    expect(world.tracksAt(3, 4)).toBe(3);
    expect(planDouble(world, { x: 2, y: 4 }, { x: 4, y: 4 }).blocked).toMatch(/already/);
    // Not off the line.
    expect(planDouble(world, { x: 2, y: 5 }, { x: 4, y: 4 }).blocked).toMatch(/line/);
    // Crossovers on straight multi-track squares only.
    expect(checkCrossover(world, 3, 4)).toMatchObject({ ok: true, cost: 5_000 });
    expect(checkCrossover(world, 0, 4)).toMatchObject({ ok: false });
    toggleCrossover(world, 3, 4);
    expect(world.crossover[world.idx(3, 4)]).toBe(1);
    // Removing takes one track at a time; the crossover goes with the second.
    removeAt(world, 3, 4);
    expect(world.tracksAt(3, 4)).toBe(2);
    removeAt(world, 3, 4);
    expect(world.tracksAt(3, 4)).toBe(1);
    expect(world.crossover[world.idx(3, 4)]).toBe(0);
    // A branch off a straight multi-track line keeps the line's tracks (it joins one of them).
    buildPlan(world, planPath(world, { x: 4, y: 4 }, { x: 4, y: 8 }, WOOD));
    expect(world.tracksAt(4, 4)).toBe(3);
  });

  it('lets a bridge run diagonally over water', () => {
    const world = flat();
    for (let i = 1; i <= 2; i++) for (let j = 0; j < 10; j++) world.setT(j, i, T.Ocean);
    // From (0,0) south-east over (1,1) and (2,2) to land at (3,3).
    const p = planPath(world, { x: 0, y: 0 }, { x: 3, y: 3 }, WOOD);
    expect(p.blocked).toBeNull();
    expect(p.openWaterTiles).toBe(2);
  });

  it('counts grades and makes tunnels level', () => {
    const world = flat();
    column(world, 2, T.Mountains);
    const over = planPath(world, { x: 0, y: 0 }, { x: 4, y: 0 }, WOOD);
    expect(over.total).toBe(3 * 2_000 + 12_500);
    expect(over.steep).toBe(2);
    const tunnel = planPath(world, { x: 0, y: 0 }, { x: 4, y: 0 }, TUNNEL);
    expect(tunnel.total).toBe(3 * 2_000 + COST.tunnel);
    expect(tunnel.steep).toBe(0);
    expect(tunnel.tunnelTiles).toBe(1);
  });

  it('picks the cheaper of the two route shapes', () => {
    // A river along the diagonal from (0,0): diagonal-first would run down it.
    const world = flat();
    for (let i = 1; i < 4; i++) world.setT(i, i, T.River);
    const p = planPath(world, { x: 0, y: 0 }, { x: 6, y: 3 }, WOOD);
    expect(p.bridgeTiles).toBe(0);
    expect(p.steps.map((s) => s.dir)).toEqual([2, 2, 2, 3, 3, 3]);
  });

  it('keeps the preferred shape when both cost the same', () => {
    const p = planPath(flat(), { x: 0, y: 0 }, { x: 4, y: 2 }, WOOD);
    expect(p.steps.map((s) => s.dir)).toEqual([3, 3, 2, 2]);
  });

  it('flags a sharp curve when chaining', () => {
    const world = flat();
    expect(planPath(world, { x: 5, y: 5 }, { x: 5, y: 2 }, WOOD, 2).sharpCurve).toBe(true);
    expect(planPath(world, { x: 5, y: 5 }, { x: 8, y: 2 }, WOOD, 2).sharpCurve).toBe(false);
  });
});

describe('building and removing', () => {
  it('builds both ends of each piece and never charges twice', () => {
    const world = flat();
    const p = planPath(world, { x: 0, y: 0 }, { x: 2, y: 0 }, WOOD);
    expect(buildPlan(world, p).cost).toBe(4_000);
    expect(world.track[world.idx(0, 0)]).toBe(1 << 2);
    expect(world.track[world.idx(1, 0)]).toBe((1 << 2) | (1 << 6));
    const again = planPath(world, { x: 0, y: 0 }, { x: 2, y: 0 }, WOOD);
    expect(again.total).toBe(0);
    expect(again.newSegments).toBe(0);
  });

  it('keeps the bridge type chosen when the bridge was built', () => {
    const world = flat();
    column(world, 2, T.River);
    buildPlan(world, planPath(world, { x: 0, y: 0 }, { x: 4, y: 0 }, STONE));
    expect(world.kind[world.idx(2, 0)]).toBe(Kind.StoneBridge);
    // A later piece from the stone tile to a new river tile with "wooden" set:
    // half of the stone tile plus half of a new wooden tile.
    const branch = planPath(world, { x: 2, y: 0 }, { x: 2, y: 1 }, WOOD);
    expect(branch.total).toBe((COST.stoneBridge + COST.woodenBridge) / 2);
  });

  it('refunds part of the cost and clears the neighbours', () => {
    const world = flat();
    buildPlan(world, planPath(world, { x: 0, y: 0 }, { x: 2, y: 0 }, WOOD));
    const { refund } = removeAt(world, 1, 0);
    expect(refund).toBe(Math.round(4_000 * COST.refundRate));
    expect(world.track.every((m) => m === 0)).toBe(true);
    expect(world.kind.every((k) => k === Kind.None)).toBe(true);
  });
});
