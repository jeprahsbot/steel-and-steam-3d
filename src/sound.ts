// Sound effects, made in code with Web Audio: no sound files. Each effect is a function that
// schedules itself on any audio context, so it can also be rendered and measured (checkSounds).

export type SoundName = 'whistle' | 'horn' | 'chime' | 'clang' | 'build' | 'remove' | 'cash' | 'paper' | 'bid' | 'gavel' | 'fanfare' | 'alert' | 'chuff';

type Ctx = BaseAudioContext;
type Effect = (c: Ctx, out: AudioNode, t: number, k: number) => void;

const noiseBuffers = new WeakMap<Ctx, AudioBuffer>();
function noise(c: Ctx): AudioBufferSourceNode {
  let b = noiseBuffers.get(c);
  if (!b) {
    b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = b.getChannelData(0);
    let seed = 1;
    for (let i = 0; i < d.length; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) | 0;
      d[i] = seed / 2147483648;
    }
    noiseBuffers.set(c, b);
  }
  const s = c.createBufferSource();
  s.buffer = b;
  s.loop = true;
  return s;
}

/** A gain that rises to `peak` in `a` seconds, holds, and dies away by `end`. */
function env(c: Ctx, out: AudioNode, t: number, a: number, peak: number, hold: number, end: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + end);
  g.connect(out);
  return g;
}

function tone(c: Ctx, out: AudioNode, t: number, end: number, f: number, type: OscillatorType = 'sine', to = f): OscillatorNode {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + end);
  o.connect(out);
  o.start(t);
  o.stop(t + end + 0.05);
  return o;
}

function hiss(c: Ctx, out: AudioNode, t: number, end: number, freq: number, q: number, type: BiquadFilterType = 'bandpass'): void {
  const n = noise(c);
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  n.connect(f).connect(out);
  n.start(t);
  n.stop(t + end + 0.05);
}

/** A struck piece of metal: a few tones that don't agree, each dying at its own pace. */
function metal(c: Ctx, out: AudioNode, t: number, f: number, loud: number, len: number): void {
  [1, 2.76, 5.4, 8.93].forEach((m, i) => tone(c, env(c, out, t, 0.001, loud / (i + 1.4), 0, len / (1 + i * 0.7)), t, len, f * m));
  hiss(c, env(c, out, t, 0.001, loud * 0.5, 0, 0.03), t, 0.04, f * 4, 1);
}

const EFFECTS: Record<SoundName, Effect> = {
  // Three pipes and a breath of steam; `k` moves the pitch, so engines differ.
  whistle: (c, out, t, k) => {
    const blow = (at: number, len: number): void => {
      const g = env(c, out, at, 0.07, 0.1, Math.max(0.01, len - 0.22), len);
      const wobble = c.createOscillator();
      const depth = c.createGain();
      wobble.frequency.value = 5.5;
      depth.gain.value = 4;
      wobble.connect(depth);
      wobble.start(at);
      wobble.stop(at + len + 0.05);
      for (const f of [523, 659, 784]) {
        const o = tone(c, g, at, len, f * k, 'triangle');
        o.frequency.setValueAtTime(f * k * 0.94, at);
        o.frequency.linearRampToValueAtTime(f * k, at + 0.1);
        depth.connect(o.frequency);
      }
      hiss(c, env(c, out, at, 0.04, 0.05, Math.max(0.01, len - 0.2), len + 0.12), at, len + 0.12, 2600, 0.8);
    };
    blow(t, 0.32);
    blow(t + 0.45, 0.85);
  },
  horn: (c, out, t, k) => {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1500;
    f.connect(out);
    for (const [at, len] of [[0, 0.35], [0.45, 0.8]])
      for (const n of [233, 294, 349, 440]) tone(c, env(c, f, t + at, 0.04, 0.055, len - 0.15, len), t + at, len, n * k, 'sawtooth');
  },
  // Electrics: two clear notes.
  chime: (c, out, t, k) => {
    [660, 880].forEach((n, i) => {
      tone(c, env(c, out, t + i * 0.22, 0.01, 0.13, 0.05, 0.6), t + i * 0.22, 0.6, n * k);
      tone(c, env(c, out, t + i * 0.22, 0.01, 0.04, 0.02, 0.4), t + i * 0.22, 0.4, n * 2 * k);
    });
  },
  // Spikes driven into a new piece of line; `k` is how many blows.
  clang: (c, out, t, k) => {
    for (let i = 0; i < Math.round(k); i++) metal(c, out, t + i * 0.13, 620 + ((i * 137) % 160), 0.22, 0.3);
  },
  build: (c, out, t) => {
    for (const [at, f] of [[0, 170], [0.16, 150], [0.32, 185]]) {
      tone(c, env(c, out, t + at, 0.002, 0.3, 0.01, 0.13), t + at, 0.13, f, 'triangle', f * 0.6);
      hiss(c, env(c, out, t + at, 0.001, 0.2, 0, 0.05), t + at, 0.06, 1800, 1);
    }
    metal(c, out, t + 0.5, 880, 0.14, 0.7);
  },
  remove: (c, out, t) => {
    hiss(c, env(c, out, t, 0.005, 0.35, 0.05, 0.4), t, 0.4, 700, 0.6, 'lowpass');
    tone(c, env(c, out, t, 0.003, 0.3, 0.02, 0.28), t, 0.28, 110, 'triangle', 45);
    metal(c, out, t + 0.12, 410, 0.08, 0.25);
  },
  // A till: two bright notes, higher for more money.
  cash: (c, out, t, k) => {
    [1046, 1568].forEach((n, i) => {
      tone(c, env(c, out, t + i * 0.07, 0.002, 0.12, 0.01, 0.35), t + i * 0.07, 0.35, n * k);
      tone(c, env(c, out, t + i * 0.07, 0.002, 0.04, 0, 0.15), t + i * 0.07, 0.15, n * 2.7 * k);
    });
  },
  paper: (c, out, t) => {
    for (const [at, len, f] of [[0, 0.12, 3200], [0.1, 0.18, 4200], [0.26, 0.1, 2600]]) hiss(c, env(c, out, t + at, 0.02, 0.16, 0.01, len), t + at, len, f, 0.7);
  },
  bid: (c, out, t) => tone(c, env(c, out, t, 0.004, 0.16, 0.02, 0.16), t, 0.16, 440, 'triangle', 520),
  gavel: (c, out, t) => {
    for (const at of [0, 0.17]) {
      tone(c, env(c, out, t + at, 0.001, 0.45, 0.005, 0.1), t + at, 0.1, 320, 'triangle', 190);
      hiss(c, env(c, out, t + at, 0.001, 0.3, 0, 0.03), t + at, 0.04, 1400, 0.8);
    }
  },
  fanfare: (c, out, t) => {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2600;
    f.connect(out);
    [[0, 392, 0.16], [0.16, 523, 0.16], [0.32, 659, 0.16], [0.48, 784, 0.7], [0.48, 523, 0.7], [0.48, 659, 0.7]].forEach(([at, n, len]) =>
      tone(c, env(c, f, t + at, 0.015, 0.09, len * 0.6, len), t + at, len, n, 'sawtooth'),
    );
  },
  alert: (c, out, t) => {
    tone(c, env(c, out, t, 0.01, 0.13, 0.06, 0.22), t, 0.22, 330, 'triangle');
    tone(c, env(c, out, t + 0.2, 0.01, 0.13, 0.06, 0.3), t + 0.2, 0.3, 262, 'triangle');
  },
  // One beat of the exhaust, deeper and longer when slow (`k` near 0), sharper at speed (near 1).
  chuff: (c, out, t, k) => {
    const len = 0.22 - 0.13 * k;
    hiss(c, env(c, out, t, 0.008, 0.16, 0.01, len), t, len, 420 + 500 * k, 0.9);
    tone(c, env(c, out, t, 0.004, 0.09, 0, len * 0.7), t, len, 85, 'sine', 50);
  },
};

const KEY = 'steel-and-steam-3d:sound';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let volume = 0.6;
try {
  const v = Number(localStorage.getItem(KEY) ?? '0.6');
  if (v >= 0 && v <= 1) volume = v;
} catch {
  // No storage: the default volume.
}
/** When each sound last played, so a busy railroad doesn't become a din. */
const last = new Map<SoundName, number>();
const GAP: Partial<Record<SoundName, number>> = { whistle: 3.5, horn: 3.5, chime: 3.5, cash: 0.25, alert: 4, paper: 0.5, chuff: 0.05 };

/** Browsers only allow sound after a click or a key press. */
export function wakeSound(): void {
  if (!ctx) {
    try {
      ctx = new AudioContext();
    } catch {
      return;
    }
    const squash = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(squash).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

/** Plays a sound: `k` shapes it (see EFFECTS), `loud` 0 to 1, `pan` −1 left to 1 right. */
export function play(name: SoundName, k = 1, loud = 1, pan = 0): void {
  if (!ctx || !master || !volume || ctx.state !== 'running' || loud <= 0.02 || document.hidden) return;
  const now = ctx.currentTime;
  if (now - (last.get(name) ?? -99) < (GAP[name] ?? 0.05)) return;
  last.set(name, now);
  const g = ctx.createGain();
  g.gain.value = loud;
  const p = ctx.createStereoPanner();
  p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
  g.connect(p).connect(master);
  EFFECTS[name](ctx, g, now + 0.01, k);
  setTimeout(() => p.disconnect(), 3000);
}

export const getVolume = (): number => volume;
export function setVolume(v: number): void {
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = volume;
  try {
    localStorage.setItem(KEY, String(volume));
  } catch {
    // Not kept, but it still applies now.
  }
}

/** Renders every effect and measures it: peak and average level, and how long it lasts. For tests in the browser. */
export async function checkSounds(): Promise<Record<string, { peak: number; rms: number; seconds: number }>> {
  const out: Record<string, { peak: number; rms: number; seconds: number }> = {};
  for (const name of Object.keys(EFFECTS) as SoundName[]) {
    const c = new OfflineAudioContext(1, 44100 * 3, 44100);
    EFFECTS[name](c, c.destination, 0, name === 'clang' ? 4 : name === 'chuff' ? 0.5 : 1);
    const d = (await c.startRendering()).getChannelData(0);
    let peak = 0;
    let end = 0;
    let sum = 0;
    d.forEach((v, i) => {
      peak = Math.max(peak, Math.abs(v));
      if (Math.abs(v) > 0.003) end = i;
      sum += v * v;
    });
    out[name] = { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / Math.max(1, end)).toFixed(3), seconds: +(end / 44100).toFixed(2) };
  }
  return out;
}
