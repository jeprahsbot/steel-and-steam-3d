import { describe, expect, it } from 'vitest';
import { MAX_PLATFORMS, assignTracks, axisNormal, branchTrack, centreOffset, edgeOffset, halfTracks, isLineEnd, nearestTrack, nextTracks, platformOffset, primaryMask, trackCentre } from './lanes';
import { T } from './terrain';
import { buildDouble, buildPlan, planDouble, planPath, rememberPlan, undoPlan } from './track';
import { DX, DY, World, opposite } from './world';

const OPTS = { bridge: 'wooden', mountains: 'over' } as const;

/** Every track end at a tile edge, as points, from one side of the edge. */
function ends(world: World, x: number, y: number, d: number): string[] {
  const [nx, ny] = axisNormal(d);
  const out = new Set<string>();
  for (let k = 0; k < halfTracks(world, x, y, d); k++) {
    const o = edgeOffset(world, x, y, d, k);
    out.add(`${(x + 0.5 + DX[d] / 2 + nx * o).toFixed(4)},${(y + 0.5 + DY[d] / 2 + ny * o).toFixed(4)}`);
  }
  return [...out].sort();
}

describe('parallel tracks', () => {
  it('meet exactly at every edge, fanning in and out where the count changes', () => {
    const world = new World(30, 12);
    world.terrain.fill(T.Clear);
    // A curving line: east, then south-east, then east again.
    for (const [a, b] of [[[2, 5], [10, 5]], [[10, 5], [13, 8]], [[13, 8], [24, 8]]] as const)
      buildPlan(world, planPath(world, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }, OPTS));
    buildDouble(world, planDouble(world, { x: 4, y: 5 }, { x: 20, y: 8 }));
    buildDouble(world, planDouble(world, { x: 6, y: 5 }, { x: 16, y: 8 }));
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 30; x++) {
        const m = world.track[world.idx(x, y)];
        for (let d = 0; d < 8; d++) {
          if (!(m & (1 << d))) continue;
          expect(ends(world, x, y, d)).toEqual(ends(world, x + DX[d], y + DY[d], opposite(d)));
        }
      }
    }
  });

  it('keep each track on its own side round a bend, so tracks never cross', () => {
    const world = new World(30, 12);
    world.terrain.fill(T.Clear);
    buildPlan(world, planPath(world, { x: 2, y: 5 }, { x: 10, y: 5 }, OPTS));
    buildPlan(world, planPath(world, { x: 10, y: 5 }, { x: 13, y: 8 }, OPTS));
    buildDouble(world, planDouble(world, { x: 2, y: 5 }, { x: 13, y: 8 }));
    // At the bend (10, 5) each track's two halves meet near each other: the tracks don't cross.
    for (const k of [0, 1]) {
      const w = centreOffset(world, 10, 5, 6, k);
      const se = centreOffset(world, 10, 5, 3, k);
      const [wx, wy] = axisNormal(6);
      const [sx, sy] = axisNormal(3);
      expect(Math.hypot(wx * w - sx * se, wy * w - sy * se)).toBeLessThan(0.2);
    }
    // A train on a track carries on to the track that meets it at the edge.
    for (const k of [0, 1]) {
      const [nx, ny] = axisNormal(2);
      const [next] = nextTracks(world, 9, 5, 2, k);
      expect(edgeOffset(world, 10, 5, 6, next) * nx).toBeCloseTo(edgeOffset(world, 9, 5, 2, k) * nx);
      expect(edgeOffset(world, 10, 5, 6, next) * ny).toBeCloseTo(edgeOffset(world, 9, 5, 2, k) * ny);
    }
  });

  it('join a branch to the one track on its side of a double line, not both', () => {
    const world = new World(30, 14);
    world.terrain.fill(T.Clear);
    buildPlan(world, planPath(world, { x: 2, y: 5 }, { x: 20, y: 5 }, OPTS));
    buildDouble(world, planDouble(world, { x: 4, y: 5 }, { x: 18, y: 5 }));
    // A single-track branch off to the south-east at (10, 5).
    buildPlan(world, planPath(world, { x: 10, y: 5 }, { x: 14, y: 9 }, OPTS));
    const m = world.track[world.idx(10, 5)];
    const prim = primaryMask(world, 10, 5);
    const d = [0, 1, 2, 3, 4, 5, 6, 7].find((e) => m & (1 << e) && !(prim & (1 << e)))!;
    expect(d).toBeDefined();
    const j = branchTrack(world, 10, 5, d);
    // The track it joins lies on the branch's (south) side of the line.
    const [, py] = trackCentre(world, 10, 5, j.half, j.k);
    expect(py).toBeGreaterThan(0);
    // A train can only take the branch from that track.
    const tiles = [{ x: 8, y: 5 }, { x: 9, y: 5 }, { x: 10, y: 5 }, { x: 11, y: 6 }, { x: 12, y: 7 }];
    const dirs = tiles.slice(1).map((t, k) => [0, 1, 2, 3, 4, 5, 6, 7].find((e) => tiles[k].x + [0, 1, 1, 1, 0, -1, -1, -1][e] === t.x && tiles[k].y + [-1, -1, 0, 1, 1, 1, 0, -1][e] === t.y)!);
    const runs = [0, 1].map((c) => assignTracks(world, tiles, dirs, c, () => true));
    expect(runs.filter((r) => r !== null)).toHaveLength(1);
  });

  it('carry on only one track when single track is laid on from the end of a double line', () => {
    const world = new World(30, 14);
    world.terrain.fill(T.Clear);
    buildPlan(world, planPath(world, { x: 2, y: 5 }, { x: 10, y: 5 }, OPTS));
    buildDouble(world, planDouble(world, { x: 2, y: 5 }, { x: 10, y: 5 }));
    // Single track on eastwards from the end of the double track.
    buildPlan(world, planPath(world, { x: 10, y: 5 }, { x: 18, y: 5 }, OPTS));
    const E = 1 << 2;
    expect(world.tracksAt(10, 5)).toBe(2);
    expect(primaryMask(world, 10, 5) & E).toBe(0);
    expect(halfTracks(world, 10, 5, 2)).toBe(1);
    // Only one of the two tracks leads on; the other ends at a buffer stop.
    const tiles = [{ x: 8, y: 5 }, { x: 9, y: 5 }, { x: 10, y: 5 }, { x: 11, y: 5 }, { x: 12, y: 5 }];
    const dirs = [2, 2, 2, 2];
    const runs = [0, 1].map((c) => assignTracks(world, tiles, dirs, c, () => true));
    expect(runs.filter((r) => r !== null)).toHaveLength(1);
    // Doubling the new stretch later widens that half instead of adding a third track.
    buildDouble(world, planDouble(world, { x: 10, y: 5 }, { x: 18, y: 5 }));
    expect(world.tracksAt(10, 5)).toBe(2);
    expect(primaryMask(world, 10, 5) & E).toBe(E);
    expect(world.tracksAt(14, 5)).toBe(2);
  });

  it('carry on whichever track the player picked at the end of a double line', () => {
    for (const pick of [0, 1]) {
      const world = new World(30, 14);
      world.terrain.fill(T.Clear);
      buildPlan(world, planPath(world, { x: 2, y: 5 }, { x: 10, y: 5 }, OPTS));
      buildDouble(world, planDouble(world, { x: 2, y: 5 }, { x: 10, y: 5 }));
      expect(isLineEnd(world, 10, 5)).toBe(true);
      const plan = planPath(world, { x: 10, y: 5 }, { x: 18, y: 5 }, OPTS);
      plan.fromTrack = pick;
      const undo = rememberPlan(world, plan)!;
      const before = [...world.track];
      buildPlan(world, plan);
      expect(isLineEnd(world, 10, 5)).toBe(false);
      expect(branchTrack(world, 10, 5, 2).k).toBe(pick);
      const tiles = [{ x: 9, y: 5 }, { x: 10, y: 5 }, { x: 11, y: 5 }];
      const ok = [0, 1].filter((c) => assignTracks(world, [{ x: 8, y: 5 }, ...tiles], [2, 2, 2], c, () => true));
      expect(ok).toHaveLength(1);
      // Undone, the line is a plain double end again.
      undoPlan(world, undo);
      expect([...world.track]).toEqual(before);
      expect(isLineEnd(world, 10, 5)).toBe(true);
    }
  });

  it('find the track nearest the pointer', () => {
    const world = new World(30, 14);
    world.terrain.fill(T.Clear);
    buildPlan(world, planPath(world, { x: 2, y: 5 }, { x: 10, y: 5 }, OPTS));
    expect(nearestTrack(world, 6, 5, 0.5, 0.5)).toBeNull();
    buildDouble(world, planDouble(world, { x: 2, y: 5 }, { x: 10, y: 5 }));
    const north = nearestTrack(world, 6, 5, 0.5, 0.1)!;
    const south = nearestTrack(world, 6, 5, 0.5, 0.9)!;
    expect(trackCentre(world, 6, 5, north.half, north.k)[1]).toBeLessThan(0);
    expect(trackCentre(world, 6, 5, south.half, south.k)[1]).toBeGreaterThan(0);
  });

  it('lay platform tracks in pairs round island platforms', () => {
    expect(MAX_PLATFORMS).toMatchObject({ depot: 2, station: 4, terminal: 6 });
    const pos = [0, 1, 2, 3].map((k) => platformOffset(k, 4));
    // Centred, with a wider gap (the platform) inside each pair than between the pairs.
    expect(pos[0] + pos[3]).toBeCloseTo(0);
    expect(pos[1] - pos[0]).toBeGreaterThan(pos[2] - pos[1]);
    expect(pos[3] - pos[2]).toBeCloseTo(pos[1] - pos[0]);
  });
});
