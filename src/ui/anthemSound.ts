/**
 * The anthem on the arena organ: it's worked out once, as the pre-game show begins, into a recording of its own (off
 * the main thread, in an OfflineAudioContext), with the building's echo in it. Then it plays along with the show's clock:
 * it stops when the show's paused, picks up where it was, and goes when you skip ahead.
 */
import { useEffect, useRef, type RefObject } from "react";
import type { ArenaSound } from "./arenaSound.ts";
import { anthem, type Played, type Tonight } from "./anthems.ts";

const RATE = 44100, ECHO = 2.2;
// the ranks: how strong each overtone is
const PRINCIPAL = [1, 0.62, 0.42, 0.26, 0.17, 0.12, 0.07, 0.05, 0.03], FLUTE = [1, 0.3, 0.16, 0.06, 0.03], PEDAL = [1, 0.55, 0.22, 0.1, 0.05];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** The building: a big bowl, bright at first and darker as it dies away. */
function bowl(c: BaseAudioContext): AudioBuffer {
  const n = Math.round(ECHO * RATE), b = c.createBuffer(2, n, RATE); let seed = 20261223;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch), before = Math.round((0.024 + ch * 0.005) * RATE); let low = 0; for (let i = before; i < n; i++) { const t = (i - before) / RATE, k = 0.5 * Math.exp(-t * 1.5) + 0.05; low += k * (rnd() - low); d[i] = low * Math.exp(-t * 3.3); }
    // (levelled so that, over the notes the tune's made of, what comes back is as loud as what went in: `wet` says how much of it there is)
    let got = 0; for (let m = 58; m < 94; m++) { const w = (2 * Math.PI * hz(m)) / RATE, k = 2 * Math.cos(w); let a = 0, z = 0; for (let i = 0; i < n; i++) { const s = d[i] + k * a - z; z = a; a = s; } got += a * a + z * z - k * a * z; }
    const g = 1 / Math.sqrt(got / 36); for (let i = 0; i < n; i++) d[i] *= g; }
  return b;
}

/** An anthem, played and recorded. */
export async function record(p: Played): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil((p.seconds + ECHO) * RATE), RATE);
  const wave = (h: number[]) => c.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h]), { disableNormalization: true });
  const ranks = { principal: wave(PRINCIPAL), flute: wave(FLUTE), pedal: wave(PEDAL) };
  const out = c.createGain(), dry = c.createGain(), wet = c.createGain(), hall = c.createConvolver(); hall.normalize = false; hall.buffer = bowl(c);
  // it swells a little toward the end
  out.gain.setValueAtTime(0.82, 0); out.gain.linearRampToValueAtTime(1, p.seconds * 0.85);
  dry.gain.value = 0.8; wet.gain.value = 0.17; const thin = c.createBiquadFilter(); thin.type = "highpass"; thin.frequency.value = 260; // (enough of the building to sit in, not so much the notes run together; and no boom)
  out.connect(dry).connect(c.destination); out.connect(thin).connect(hall).connect(wet).connect(c.destination);
  // the manuals go through the tremulant, a slow shiver in the pitch; the pedals don't
  const trem = c.createDelay(0.02), lfo = c.createOscillator(), deep = c.createGain(); trem.delayTime.value = 0.004; lfo.frequency.value = 5.7; deep.gain.value = 0.00011; lfo.connect(deep).connect(trem.delayTime); lfo.start(); trem.connect(out);
  const side = (pan: number, to: AudioNode) => { const s = c.createStereoPanner(); s.pan.value = pan; s.connect(to); return s; };
  const left = side(-0.35, trem), right = side(0.35, trem), mid = side(0, trem);
  const pipe = (rank: PeriodicWave, f: number, cents: number, level: number, at: number, long: number, attack: number, to: AudioNode) => {
    const o = c.createOscillator(), g = c.createGain(); o.setPeriodicWave(rank); o.frequency.value = f; o.detune.value = cents;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(level, at + attack); g.gain.setValueAtTime(level, at + Math.max(attack, long)); g.gain.linearRampToValueAtTime(0, at + Math.max(attack, long) + 0.07);
    o.connect(g).connect(to); o.start(at); o.stop(at + Math.max(attack, long) + 0.09);
  };
  for (const n of p.notes) {
    const f = hz(n.midi);
    if (n.part === "tune") { pipe(ranks.principal, f, -3, 0.12, n.at, n.long, 0.016, left); pipe(ranks.principal, f, 3, 0.12, n.at, n.long, 0.02, right); pipe(ranks.flute, f * 2, 0, 0.075, n.at, n.long, 0.014, mid); }
    else if (n.part === "chord") { pipe(ranks.flute, f, 2, 0.062, n.at, n.long, 0.035, right); pipe(ranks.principal, f, -2, 0.03, n.at, n.long, 0.035, left); }
    else { pipe(ranks.pedal, f, 0, 0.1, n.at, n.long, 0.03, out); pipe(ranks.flute, f / 2, 0, 0.13, n.at, n.long, 0.04, out); }
  }
  const b = await c.startRendering();
  // as loud as it can cleanly be
  let peak = 0; for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); }
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] *= 0.8 / peak; }
  return b;
}

/** Plays tonight's as the show comes to it. `at`: seconds since it might have begun (null: the show isn't on). */
export function useAnthemSound(snd: RefObject<ArenaSound | null>, tonight: Tonight | null, how: "short" | "full", at: number | null, running: boolean) {
  const tape = useRef<AudioBuffer | null>(null), on = useRef<{ by: ArenaSound; stop: () => void; from: number } | null>(null);
  useEffect(() => {
    if (!tonight) return;
    let gone = false;
    record(anthem(tonight.nation, how)).then((b) => { if (!gone) tape.current = b; }).catch(() => { /* a browser that can't: the show goes on without */ });
    return () => { gone = true; tape.current = null; };
  }, [tonight, how]);
  useEffect(() => {
    const by = snd.current, p = on.current, into = tonight && at !== null ? at - tonight.from : -1, due = !!tonight && running && into >= 0;
    // still in step with the show? (it may have been paused, skipped, or the sound turned off and on)
    const keep = !!p && due && p.by === by && by.ctx.state === "running" && at! < tonight!.to + 2 && Math.abs(by.ctx.currentTime - p.from - into) < 0.35;
    if (p && !keep) { p.stop(); on.current = null; }
    // (after the last note there's only the echo: nothing starts there)
    if (!keep && due && by && tape.current && at! < tonight!.to) { by.resume(); if (by.ctx.state === "running") on.current = { by, stop: by.play(tape.current, into), from: by.ctx.currentTime - into }; }
  }, [at, running, tonight, snd]);
  useEffect(() => () => on.current?.stop(), []);
}
