import { describe, expect, it } from 'vitest';
import { AXIS, Frame, Kit, fromIso, iso } from './iso';

describe('isometric projection', () => {
  it('round-trips ground points', () => {
    for (const [x, y] of [
      [0, 0],
      [10.5, 3.25],
      [190, 189],
      [-2, 7],
    ]) {
      const [ix, iy] = iso(x, y, 0);
      const p = fromIso(ix, iy);
      expect(p.x).toBeCloseTo(x, 9);
      expect(p.y).toBeCloseTo(y, 9);
    }
  });

  it('puts +x to the lower right and +y to the lower left, height straight up', () => {
    const [ox, oy] = iso(0, 0, 0);
    const [xx, xy] = iso(1, 0, 0);
    const [yx, yy] = iso(0, 1, 0);
    const [, zy] = iso(0, 0, 1);
    expect(xx > ox && xy > oy).toBe(true);
    expect(yx < ox && yy > oy).toBe(true);
    expect(zy < oy).toBe(true);
  });

  it('draws only the faces of a box that face the viewer, plus its top', () => {
    const k = new Kit();
    k.box(AXIS, 0, 0, 0, 1, 1, 1, '#888888');
    // An axis-aligned box shows its +x face, +y face and top.
    expect(k.shapes().length).toBe(3);
  });

  it('draws old art at twice the scale so it keeps its size on screen: one old square fills a 2×2 block', () => {
    const k = new Kit();
    k.scaleAbout(10, 4, 2).box(AXIS, 10, 4, 0, 1, 1, 1, '#888888');
    k.ellipse(10, 4, 0, 6, 3, '#000000');
    expect(k.maxX - k.minX).toBeCloseTo(64, 6); // a 64-px square, as on the first maps
    expect(k.px).toBe(1);
    const [x0, y0] = k.toScreen(11, 5, 0);
    const [x1, y1] = iso(12, 6, 0);
    expect(x0).toBeCloseTo(x1, 9);
    expect(y0).toBeCloseTo(y1, 9);
  });

  it('turns frames: a frame facing east has its side axis pointing south', () => {
    const f = new Frame(0, 0, 1, 0);
    const p = f.p(0, 1, 0);
    expect(p[0]).toBeCloseTo(0, 9);
    expect(Math.abs(p[1])).toBeCloseTo(1, 9);
  });
});
