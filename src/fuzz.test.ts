// Lays, doubles, branches and pulls up track at random, then checks that what is left still makes sense.
import { describe, expect, it } from 'vitest';
import { centreOffset, edgeOffset, halfTracks, isLineEnd, nearestTrack, nextTracks, primaryMask, trackLine } from './lanes';
import { T } from './terrain';
import { buildDouble, buildPlan, checkCrossover, maxTracks, planDouble, planPath, removeAt, rememberPlan, toggleCrossover, undoPlan } from './track';
import { DX, DY, World, opposite } from './world';

const OPTS = { bridge: 'wooden', mountains: 'over' } as const;

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function checkWorld(w: World, tag: string): void {
  for (let y = 0; y < w.h; y++)
    for (let x = 0; x < w.w; x++) {
      const i = w.idx(x, y);
      const at = `${tag} at ${x},${y}`;
      if (!w.track[i]) {
        expect([w.lanes[i], w.crossover[i], w.single[i], w.join[i], w.kind[i]], at).toEqual([0, 0, 0, 0, 0]);
        continue;
      }
      expect(w.tracksAt(x, y), at).toBeLessThanOrEqual(maxTracks(w, x, y));
      expect(w.single[i] & ~w.track[i], at).toBe(0);
      expect(primaryMask(w, x, y), at).not.toBe(0);
      if (w.tracksAt(x, y) < 2) expect([w.single[i], w.join[i], w.crossover[i]], at).toEqual([0, 0, 0]);
      for (let d = 0; d < 8; d++) {
        if (!(w.track[i] & (1 << d))) continue;
        const [nx, ny] = [x + DX[d], y + DY[d]];
        expect(w.track[w.idx(nx, ny)] & (1 << opposite(d)), at).not.toBe(0);
        for (let k = 0; k < halfTracks(w, x, y, d); k++) {
          expect(Number.isFinite(centreOffset(w, x, y, d, k)), at).toBe(true);
          const next = nextTracks(w, x, y, d, k);
          expect(next.length, at).toBeGreaterThan(0);
          // The track meets its neighbour at the edge: no gap in the drawing.
          const e = edgeOffset(w, x, y, d, k);
          expect(next.some((j) => Math.abs(edgeOffset(w, nx, ny, opposite(d), j) - e) < 1e-6), `${at} gap towards ${d}`).toBe(true);
        }
      }
    }
}

describe('any track the player can lay', () => {
  it('stays joined up, whatever order it is built, doubled, undone and removed in', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const r = rng(seed);
      const w = new World(16, 12);
      w.terrain.fill(T.Clear);
      const pt = () => ({ x: 1 + Math.floor(r() * 14), y: 1 + Math.floor(r() * 10) });
      const onTrack = () => {
        for (let k = 0; k < 40; k++) {
          const p = pt();
          if (w.track[w.idx(p.x, p.y)]) return p;
        }
        return pt();
      };
      for (let step = 0; step < 40; step++) {
        const what = r();
        if (what < 0.45) {
          const plan = planPath(w, step ? onTrack() : pt(), pt(), OPTS);
          if (plan.blocked) continue;
          if (isLineEnd(w, plan.from.x, plan.from.y)) plan.fromTrack = Math.floor(r() * w.tracksAt(plan.from.x, plan.from.y));
          const before = JSON.stringify([w.track, w.lanes, w.single, w.join, w.crossover, w.kind].map((a) => [...a]));
          const undo = rememberPlan(w, plan)!;
          buildPlan(w, plan);
          if (r() < 0.2) {
            undoPlan(w, undo);
            expect(JSON.stringify([w.track, w.lanes, w.single, w.join, w.crossover, w.kind].map((a) => [...a]))).toBe(before);
          }
        } else if (what < 0.75) buildDouble(w, planDouble(w, onTrack(), onTrack()));
        else if (what < 0.85) {
          const p = onTrack();
          if (checkCrossover(w, p.x, p.y).ok) toggleCrossover(w, p.x, p.y);
        } else {
          const p = onTrack();
          if (w.track[w.idx(p.x, p.y)]) removeAt(w, p.x, p.y);
        }
        checkWorld(w, `seed ${seed} step ${step}`);
        const p = onTrack();
        const n = nearestTrack(w, p.x, p.y, r(), r());
        if (n) for (const pts of trackLine(w, p.x, p.y, n.half, n.k)) for (const [a, b] of pts) expect(Number.isFinite(a + b)).toBe(true);
      }
    }
  }, 60_000);
});
