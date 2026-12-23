/**
 * The crowd's sound, made voice by voice: each fan is a small voice (a buzzing throat, a mouth that changes shape with every
 * syllable, breaths and pauses), a couple of hundred of them sat round the building, and the building's echo over it all.
 * Nothing is recorded. src/ui/arenaSound.ts plays what this writes to src/ui/sound:
 *   murmur.mp3  people talking, for as long as you like: it goes round without a join (LOOP seconds, with a little more either side)
 *   cheer.mp3   everybody up: a goal
 *   ooh.mp3     a near thing
 *   fans.mp3    one fan at a time, close by: hands, a whistle through the fingers, a shout (FANS of them, SLOT seconds each)
 *
 * Run:  node --import tsx scripts/makeCrowd.ts [murmur|cheer|ooh|fans]   (needs ffmpeg)
 */
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { Rng } from "../src/engine/sim/rng.ts";
import { FANS, LOOP, PAD, SLOT } from "../src/ui/sound/loop.ts";

const SR = 48000, OUT = "src/ui/sound";
type Stereo = [Float32Array, Float32Array];
const blank = (secs: number): Stereo => [new Float32Array(Math.round(secs * SR)), new Float32Array(Math.round(secs * SR))];

/** The mouth's shapes: the first four resonances of a man's vowels (a woman's are about a sixth higher, a child's a third). */
const VOWEL: Record<string, number[]> = { a: [730, 1090, 2440, 3400], e: [530, 1840, 2480, 3500], i: [300, 2200, 2950, 3600], o: [520, 850, 2410, 3300], u: [320, 870, 2240, 3200], uh: [600, 1190, 2390, 3400], ae: [680, 1700, 2410, 3400], s: [2700, 4300, 5400, 6800] };
interface Note { t: number; dur: number; f0: number; f1: number; vowel: string; loud: number } // from one pitch to another
interface Voice { size: number; pan: number; far: number; rough: number; notes: Note[] }

/** One voice into the mix. `round`: what runs off the end comes in again at the start. */
function sing(out: Stereo, v: Voice, rng: Rng, round: boolean) {
  const N = out[0].length, gl = Math.cos((v.pan * Math.PI) / 2), gr = Math.sin((v.pan * Math.PI) / 2), dull = Math.exp((-2 * Math.PI * (12000 - 8000 * v.far)) / SR);
  const y1 = [0, 0, 0, 0], y2 = [0, 0, 0, 0], F = [600, 1200, 2400, 3400]; let ph = rng.next(), lp = 0, wob = rng.next() * 6, hp = 0;
  for (const n of v.notes) {
    const start = Math.round(n.t * SR), len = Math.round(n.dur * SR), to = VOWEL[n.vowel], up = Math.min(len * 0.35, 0.05 * SR), down = Math.min(len * 0.5, 0.09 * SR);
    const A = [0, 0, 0, 0], B = [0, 0, 0, 0], G = [1, 0.75, 0.5, 0.35], hiss = n.vowel === "s"; let jit = 0;
    for (let k = 0; k < len; k++) {
      if (k % 64 === 0) {
        jit = (rng.next() - 0.5) * v.rough;
        for (let j = 0; j < 4; j++) { F[j] += (to[j] * v.size - F[j]) * (hiss ? 1 : 0.09); if (F[j] > SR * 0.46) F[j] = SR * 0.46; const bw = hiss ? 700 : 70 + j * 45, r = Math.exp((-Math.PI * bw) / SR); A[j] = 2 * r * Math.cos((2 * Math.PI * F[j]) / SR); B[j] = -r * r; }
      }
      const u = k / len; wob += 5.3 / SR;
      const f = (n.f0 + (n.f1 - n.f0) * u) * (1 + jit + 0.012 * Math.sin(2 * Math.PI * wob));
      ph += f / SR; if (ph >= 1) ph -= 1;
      // the throat: opens, and snaps shut (that's what makes a voice bright)
      const open = 0.6, src = hiss ? (rng.next() - 0.5) * 1.6 : (ph < open ? 2 * ph * open - 3 * ph * ph : 0) * 2.4 + (rng.next() - 0.5) * 0.06;
      let s = 0;
      for (let j = 0; j < 4; j++) { const y = src * (1 - Math.sqrt(-B[j])) * 6 + A[j] * y1[j] + B[j] * y2[j]; y2[j] = y1[j]; y1[j] = y; s += y * G[j]; }
      const e = Math.min(1, k / up, (len - k) / down) * n.loud; s *= e;
      lp = s + (lp - s) * dull; hp += (lp - hp) * 0.03; const o = lp - hp; // (far off it's duller; and no rumble under it)
      let i = start + k; if (i >= N) { if (!round) break; i %= N; }
      out[0][i] += o * gl; out[1][i] += o * gr;
    }
  }
}

function person(rng: Rng): { size: number; base: number } { const k = rng.next(); return k < 0.55 ? { size: 1 + (rng.next() - 0.5) * 0.1, base: 100 + rng.next() * 45 } : k < 0.9 ? { size: 1.16 + (rng.next() - 0.5) * 0.1, base: 180 + rng.next() * 60 } : { size: 1.32, base: 260 + rng.next() * 60 }; }
const pick = <T,>(rng: Rng, a: T[]) => a[Math.floor(rng.next() * a.length)];

/** Somebody talking: a sentence, a pause to listen, another. */
function talk(rng: Rng, secs: number): Voice {
  const p = person(rng), notes: Note[] = []; let t = rng.next() * 3;
  while (t < secs - 0.4) {
    const words = 5 + Math.floor(rng.next() * 14), lively = rng.next() < 0.18 ? 1.45 : 1; let f = p.base * lively * (1.1 + rng.next() * 0.25);
    for (let w = 0; w < words && t < secs - 0.4; w++) {
      const dur = 0.09 + rng.next() * 0.16, to = f * (0.88 + rng.next() * 0.2);
      notes.push({ t, dur, f0: f, f1: to, vowel: pick(rng, ["a", "e", "i", "o", "uh", "uh", "ae", "u"]), loud: (0.6 + rng.next() * 0.5) * lively });
      if (rng.next() < 0.22) { t += dur; notes.push({ t, dur: 0.06 + rng.next() * 0.05, f0: f, f1: f, vowel: "s", loud: 0.3 }); t -= dur - 0.05; } // (an s, a t, an f)
      f = Math.max(p.base * 0.85, to * 0.985); t += dur + (rng.next() < 0.2 ? 0.09 : 0.025);
    }
    t += 0.4 + rng.next() * 2.6;
  }
  return { size: p.size, pan: rng.next(), far: rng.next(), rough: 0.02, notes };
}
/** Somebody yelling his head off: long open shouts, higher than he talks, a breath between, till he's had enough. */
function yell(rng: Rng, secs: number): Voice {
  const p = person(rng), notes: Note[] = [], quit = 2.6 + rng.next() * (secs - 3.6), hoot = rng.next() < 0.22; let t = 0.02 + rng.next() ** 2 * 0.55;
  while (t < quit) {
    const dur = 0.45 + rng.next() * 1.1, f = p.base * (1.9 + rng.next() * 0.8) * (1 - 0.18 * (t / secs)), fade = 1 - 0.55 * (t / secs);
    if (hoot) notes.push({ t, dur: dur * 0.8, f0: f * 0.9, f1: f * 1.6, vowel: "u", loud: 0.9 * fade });
    else { const v = pick(rng, ["a", "ae", "a", "e", "o", "uh"]); notes.push({ t, dur: dur * 0.3, f0: f * 0.82, f1: f * 1.08, vowel: pick(rng, ["i", v]), loud: fade }, { t: t + dur * 0.28, dur: dur * 0.72, f0: f * 1.08, f1: f * 0.88, vowel: v, loud: fade }); }
    t += dur + 0.12 + rng.next() * 0.5;
  }
  return { size: p.size, pan: rng.next(), far: rng.next(), rough: 0.05, notes };
}
/** "Ohhh": all together, near enough, and falling. */
function ooh(rng: Rng): Voice {
  const p = person(rng), f = p.base * (1.45 + rng.next() * 0.35), t = 0.02 + rng.next() * 0.22, d = 0.7 + rng.next() * 0.7;
  return { size: p.size, pan: rng.next(), far: rng.next(), rough: 0.03, notes: [{ t, dur: d * 0.4, f0: f * 0.92, f1: f * 1.1, vowel: "o", loud: 1 }, { t: t + d * 0.38, dur: d * 0.62, f0: f * 1.1, f1: f * 0.68, vowel: pick(rng, ["o", "u", "o"]), loud: 0.9 }] };
}

/** Clapping: each pair of hands at its own pace and its own pitch. */
function clap(out: Stereo, rng: Rng, people: number, from: number, secs: number, loud: number, over = 2.2) {
  for (let i = 0; i < people; i++) {
    const pace = 0.21 + rng.next() * 0.14, starts = rng.next() ** 0.7 * over, pan = rng.next(), f = 900 + rng.next() * 1300, r = Math.exp((-Math.PI * 520) / SR), a = 2 * r * Math.cos((2 * Math.PI * f) / SR), quit = from + secs * (0.45 + rng.next() * 0.55), g = loud * (0.3 + rng.next() * 0.7);
    for (let t = from + starts; t < quit; t += pace * (0.9 + rng.next() * 0.2)) {
      let y1 = 0, y2 = 0; const at = Math.round(t * SR), n = Math.round(0.018 * SR);
      for (let k = 0; k < n && at + k < out[0].length; k++) { const y = (k < 60 ? (rng.next() - 0.5) * (1 - k / 60) : 0) + a * y1 - r * r * y2; y2 = y1; y1 = y; out[0][at + k] += y * g * Math.cos((pan * Math.PI) / 2); out[1][at + k] += y * g * Math.sin((pan * Math.PI) / 2); }
    }
  }
}

/** Two fingers in the mouth: up, and down again. */
function whistle(out: Stereo, rng: Rng, from: number, pan: number, loud: number) {
  const secs = 0.45 + rng.next() * 0.35, f0 = 1900 + rng.next() * 500, top = f0 * (1.35 + rng.next() * 0.25), N = Math.round(secs * SR), at = Math.round(from * SR), gl = Math.cos((pan * Math.PI) / 2), gr = Math.sin((pan * Math.PI) / 2); let ph = 0, air = 0;
  for (let k = 0; k < N && at + k < out[0].length; k++) {
    const u = k / N, f = u < 0.3 ? f0 + (top - f0) * Math.sin((u / 0.3) * Math.PI / 2) : top - (top - f0 * 0.95) * ((u - 0.3) / 0.7) ** 2; ph += (2 * Math.PI * f * (1 + 0.004 * Math.sin(k / 900))) / SR; air += ((rng.next() - 0.5) - air) * 0.4;
    const e = Math.min(1, u / 0.06, (1 - u) / 0.2) * loud, s = (Math.sin(ph) + 0.12 * Math.sin(2 * ph) + air * 0.25) * e; out[0][at + k] += s * gl; out[1][at + k] += s * gr;
  }
}

/** The rest of the building: the same voices again and again from other seats, a moment later (a loop: from anywhere in it), and farther off. */
function fill(near: Stereo, rng: Rng, copies: number, level: number, round: boolean): Stereo {
  const N = near[0].length, out: Stereo = [near[0].slice(), near[1].slice()];
  for (let c = 0; c < copies; c++) {
    const by = Math.round(round ? rng.next() * N : (0.02 + rng.next() * 0.3) * SR), rate = 0.94 + rng.next() * 0.12, flip = c % 2; let l = 0, r = 0; const g = level / Math.sqrt(copies), k = Math.exp((-2 * Math.PI * 5500) / SR);
    for (let i = 0; i < N; i++) {
      // (a loop has to come out whole: it isn't slowed down or sped up)
      const at = round ? (i + by) % N : (i - by) * rate; if (at < 0 || at >= N - 1) continue; const j = Math.floor(at), u = at - j;
      const a = near[flip][j] * (1 - u) + near[flip][(j + 1) % N] * u, b = near[1 - flip][j] * (1 - u) + near[1 - flip][(j + 1) % N] * u;
      l = a + (l - a) * k; r = b + (r - b) * k; out[0][i] += l * g; out[1][i] += r * g;
    }
  }
  return out;
}

/** The echo of a big room: eight delays feeding back on themselves, duller each time round, and two to smear them. */
function room(x: Stereo, wet: number, secs: number, round: boolean): Stereo {
  const N = x[0].length;
  return x.map((ch, side) => {
    const out = new Float32Array(N), combs = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116].map((d) => Math.round((d * 1.35 * SR) / 44100) + side * 23);
    const wetted = new Float32Array(N);
    for (const d of combs) { const buf = new Float32Array(d), g = 10 ** ((-3 * d) / SR / secs); let p = 0, l = 0; for (let pass = round ? 0 : 1; pass < 2; pass++) for (let i = 0; i < N; i++) { const y = buf[p]; l = y * 0.62 + l * 0.38; buf[p] = ch[i] + l * g; p = (p + 1) % d; if (pass) wetted[i] += y / 8; } }
    for (const d of [556, 441].map((q) => Math.round((q * SR) / 44100) + side * 11)) { const buf = new Float32Array(d); let p = 0; for (let pass = round ? 0 : 1; pass < 2; pass++) { const src = wetted.slice(); for (let i = 0; i < N; i++) { const b = buf[p], y = -src[i] * 0.5 + b; buf[p] = src[i] + b * 0.5; p = (p + 1) % d; if (pass) wetted[i] = y; } } }
    // the voice itself comes first and clear; then the nearest walls; the tail a moment behind, so it never covers a word
    const late = Math.round(0.045 * SR), walls = [[0.019, 0.5], [0.031, -0.4], [0.047, 0.32], [0.068, -0.24]].map(([s, g]) => [Math.round((s + side * 0.0023) * SR), g * wet]);
    const from = (a: Float32Array, i: number) => (i >= 0 ? a[i] : round ? a[i + N] : 0);
    for (let i = 0; i < N; i++) { let y = ch[i] + from(wetted, i - late) * wet; for (const [d, g] of walls) y += from(ch, i - d) * g; out[i] = y; }
    return out;
  }) as Stereo;
}

/** How a broadcast has it: nothing down low, where it only booms, and the middle brought up, where the words are. */
const MIX = "highpass=f=200:p=2,equalizer=f=380:t=q:w=0.9:g=-6,equalizer=f=1700:t=q:w=0.6:g=8,equalizer=f=3400:t=q:w=0.8:g=8,treble=f=7500:g=4,volume=0.7,alimiter=limit=0.85:attack=2:release=60:level=false";

function write(name: string, x: Stereo, rms: number, fade = 0) {
  const N = x[0].length; let sum = 0; for (const c of x) for (const v of c) sum += v * v; const g = rms / Math.sqrt(sum / N / 2), pcm = Buffer.alloc(N * 8);
  for (let i = 0; i < N; i++) for (let c = 0; c < 2; c++) pcm.writeFloatLE(Math.tanh(x[c][i] * g * (fade ? Math.min(1, (N - i) / (fade * SR)) : 1)), (i * 2 + c) * 4);
  mkdirSync(OUT, { recursive: true });
  const r = spawnSync("ffmpeg", ["-y", "-v", "error", "-f", "f32le", "-ar", String(SR), "-ac", "2", "-i", "-", "-af", MIX, "-codec:a", "libmp3lame", "-b:a", "160k", "-map_metadata", "-1", `${OUT}/${name}.mp3`], { input: pcm, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(String(r.stderr)); console.log(`${name}.mp3: ${(N / SR).toFixed(1)} s`);
}

const want = process.argv[2];
if (!want || want === "murmur") {
  const rng = new Rng(11), mix = blank(LOOP); for (let i = 0; i < 34; i++) { const v = talk(rng, LOOP); for (const n of v.notes) n.loud *= 0.12 + 0.88 * (1 - v.far) ** 3; sing(mix, v, rng, true); }
  const all = room(fill(mix, rng, 1, 0.3, true), 0.16, 1.1, true), n = all[0].length, pad = Math.round(PAD * SR);
  write("murmur", all.map((c) => { const o = new Float32Array(n + 2 * pad); for (let i = 0; i < o.length; i++) o[i] = c[(i - pad + n) % n]; return o; }) as Stereo, 0.1);
}
if (!want || want === "cheer") {
  const rng = new Rng(23), secs = 8, mix = blank(secs); for (let i = 0; i < 60; i++) { const v = yell(rng, secs); for (const n of v.notes) n.loud *= 0.15 + 0.85 * (1 - v.far) ** 3; sing(mix, v, rng, false); }
  let e = 0; for (const v of mix[0]) e += v * v; e = Math.sqrt(e / mix[0].length); clap(mix, rng, 26, 0.6, 7, e * 1.1); for (let i = 0; i < 7; i++) whistle(mix, rng, 0.5 + rng.next() * 5.5, rng.next(), e * (0.06 + rng.next() * 0.12));
  write("cheer", room(fill(mix, rng, 2, 0.45, false), 0.2, 1.3, false), 0.12, 2.2);
}
if (!want || want === "ooh") {
  const rng = new Rng(37), mix = blank(3); for (let i = 0; i < 60; i++) { const v = ooh(rng); for (const n of v.notes) n.loud *= 0.15 + 0.85 * (1 - v.far) ** 3; sing(mix, v, rng, false); }
  write("ooh", room(fill(mix, rng, 2, 0.5, false), 0.2, 1.3, false), 0.12, 0.8);
}
if (!want || want === "fans") {
  const rng = new Rng(53), all = blank(FANS * SLOT), say = (words: [string, number, number, number][], base: number, size: number): Voice => { let t = 0.03; const notes: Note[] = []; for (const [vowel, dur, a, b] of words) { if (vowel !== "-") notes.push({ t, dur, f0: base * a, f1: base * b, vowel, loud: vowel === "s" ? 0.35 : 1 }); t += dur * (vowel === "-" ? 1 : 0.93); } return { size, pan: 0.5, far: 0.1, rough: 0.045, notes }; };
  const shouts = [
    say([["e", 0.1, 1.7, 2.1], ["i", 0.34, 2.1, 1.5]], 125, 1), // hey!
    say([["e", 0.13, 1.7, 1.9], ["s", 0.09, 1.9, 1.9], ["o", 0.16, 2, 2.2], ["u", 0.42, 2.2, 1.7]], 118, 0.97), // let's go!
    say([["u", 0.2, 1.8, 2.7], ["u", 0.55, 2.7, 2.2]], 190, 1.15), // woo!
    say([["uh", 0.12, 1.7, 1.8], ["-", 0.03, 1, 1], ["a", 0.42, 2.1, 1.5]], 130, 1.02), // come on!
    say([["u", 0.05, 1.8, 1.9], ["o", 0.2, 1.9, 2.2], ["u", 0.3, 2.2, 1.8]], 205, 1.17), // go!
    say([["ae", 0.12, 1.9, 2.2], ["a", 0.5, 2.2, 1.6]], 112, 0.96), // yeah!
  ];
  for (let i = 0; i < FANS; i++) {
    const one = blank(SLOT);
    if (i < shouts.length) sing(one, shouts[i], rng, false);
    else if (i < shouts.length + 2) whistle(one, rng, 0.03, 0.5, 0.5);
    else clap(one, rng, i % 2 ? 1 : 3, 0.02, SLOT * 0.9, 0.5, 0.15);
    const r = room(one, 0.3, 0.9, false); let peak = 0; for (const c of r) for (const v of c) peak = Math.max(peak, Math.abs(v));
    const at = Math.round(i * SLOT * SR), n = r[0].length; for (const c of [0, 1]) for (let k = 0; k < n; k++) all[c][at + k] = ((r[c][k] * (i < shouts.length ? 0.6 : i < shouts.length + 2 ? 0.1 : 0.3)) / peak) * Math.min(1, k / 100, (n - k) / (0.2 * SR));
  }
  write("fans", all, 0.07);
}
