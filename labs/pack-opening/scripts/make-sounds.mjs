/**
 * Makes the sounds of the pack as 16-bit mono WAV files, from filtered noise and tones.
 *   npm run sounds
 * Nothing is recorded or downloaded, so there is nothing to license.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100, OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sounds');
let seed = 7;
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
const make = (seconds, f) => Array.from({ length: Math.round(seconds * RATE) }, (_, i) => f(i / RATE, i));

/** Two-pole band filter whose middle frequency can move. */
function band(samples, hz, q) {
  let lo = 0, mid = 0;
  return samples.map((x, i) => {
    const f = 2 * Math.sin((Math.PI * Math.min(9000, hz(i / RATE))) / RATE), hi = x - lo - mid / q;
    mid += f * hi; lo += f * mid;
    return mid;
  });
}
const add = (...parts) => parts[0].map((_, i) => parts.reduce((s, p) => s + (p[i] ?? 0), 0));
const shape = (samples, env) => samples.map((v, i) => v * env(i / RATE));
const fade = (t, a, d) => Math.min(1, t / a) * Math.exp(-Math.max(0, t - a) / d);

/** Paper and foil tearing: a rough hiss that is really hundreds of tiny snaps. */
function snaps(seconds, perSecond, env) {
  const out = new Array(Math.round(seconds * RATE)).fill(0);
  for (let t = 0; t < seconds; ) {
    const at = Math.round(t * RATE), size = env(t) * (0.35 + 0.65 * Math.abs(noise())), len = 60 + Math.round(Math.abs(noise()) * 160);
    for (let k = 0; k < len && at + k < out.length; k++) out[at + k] += noise() * size * Math.exp(-k / (len / 4));
    t += (0.3 + Math.abs(noise()) * 1.4) / perSecond(t);
  }
  return out;
}

const SOUNDS = {
  crackle: () => band(snaps(0.07, () => 260, (t) => fade(t, 0.002, 0.02)), () => 4200, 1.2),
  rip: () => {
    const grit = band(snaps(0.42, (t) => 420 + t * 1500, (t) => Math.min(1, t / 0.03) * (t < 0.33 ? 0.75 + t : Math.exp(-(t - 0.33) / 0.03))), (t) => 2400 + t * 5200, 1.1);
    const hiss = band(shape(make(0.42, noise), (t) => Math.min(1, t / 0.05) * (t < 0.33 ? 0.4 + t * 0.7 : Math.exp(-(t - 0.33) / 0.025))), (t) => 3000 + t * 7000, 1.6);
    return add(grit.map((v) => v * 1.5), hiss.map((v) => v * 0.5));
  },
  burst: () => {
    const air = band(shape(make(0.9, noise), (t) => fade(t, 0.02, 0.16)), (t) => 700 + 3200 * Math.exp(-t * 6), 0.9);
    const thump = make(0.9, (t) => Math.sin(2 * Math.PI * (62 * t + 34 * (1 - Math.exp(-t * 26)) / 26)) * fade(t, 0.004, 0.1) * 0.9);
    const chime = [1318.5, 1760, 2217.5, 2637].map((hz, k) => make(0.9, (t) => (t < k * 0.045 ? 0 : Math.sin(2 * Math.PI * hz * t) * fade(t - k * 0.045, 0.004, 0.22) * 0.1)));
    return add(air.map((v) => v * 0.7), thump, ...chime);
  },
  deal: () => band(shape(make(0.11, noise), (t) => fade(t, 0.012, 0.022)), (t) => 1500 + t * 16000, 1.4),
  flip: () => add(band(shape(make(0.09, noise), (t) => fade(t, 0.002, 0.009)), () => 3600, 1.8).map((v) => v * 1.1), make(0.09, (t) => Math.sin(2 * Math.PI * 2093 * t) * fade(t, 0.002, 0.02) * 0.12)),
  land: () => add(make(0.3, (t) => Math.sin(2 * Math.PI * (88 * t + 40 * (1 - Math.exp(-t * 40)) / 40)) * fade(t, 0.003, 0.06)), band(shape(make(0.3, noise), (t) => fade(t, 0.002, 0.012)), () => 2200, 1).map((v) => v * 0.5)),
};
const PEAK = { crackle: 0.5, rip: 0.8, burst: 0.9, deal: 0.4, flip: 0.5, land: 0.8 };

function wav(samples) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + samples.length * 2, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return data;
}

mkdirSync(OUT, { recursive: true });
for (const [name, build] of Object.entries(SOUNDS)) {
  const raw = build(), top = Math.max(...raw.map(Math.abs)), tail = Math.round(0.004 * RATE);
  const out = raw.map((v, i) => (v / top) * PEAK[name] * Math.min(1, (raw.length - 1 - i) / tail));
  writeFileSync(join(OUT, `${name}.wav`), wav(out));
  console.log(name.padEnd(8), (out.length / RATE).toFixed(2) + ' s');
}
