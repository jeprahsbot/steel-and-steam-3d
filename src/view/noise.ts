// Small repeatable noise for the 3D view: hashes, value noise and fractal noise.

/** A repeatable pseudo-random number in [0, 1) for two integers and a salt. */
export function hash2(x: number, y: number, s = 0): number {
  let h = (x * 374761393 + y * 668265263 + s * 1013904223) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Value noise in [0, 1). */
export function vnoise(x: number, y: number, s = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const a = hash2(xi, yi, s);
  const b = hash2(xi + 1, yi, s);
  const c = hash2(xi, yi + 1, s);
  const d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Fractal noise centred on 0, roughly in [-0.5, 0.5]. */
export function fbm(x: number, y: number, octaves = 4, s = 0): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += (vnoise(x, y, s + o * 17) - 0.5) * amp;
    norm += amp;
    x = x * 2.03 + 11.3;
    y = y * 2.03 + 7.1;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Ridged noise in [0, 1]: sharp crests, for mountains. */
export function ridged(x: number, y: number, octaves = 4, s = 0): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(vnoise(x, y, s + o * 31) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    x = x * 2.1 + 3.7;
    y = y * 2.1 + 9.2;
    amp *= 0.5;
  }
  return sum / norm;
}

/** A small seeded random generator. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
