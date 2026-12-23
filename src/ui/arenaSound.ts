/**
 * The sound of the building, for a game being watched (2D or 3D): the crowd, louder as
 * play gets dangerous and on its feet for a goal or a fight; the home club's goal horn;
 * the referee's whistle; shots, saves and big hits into the boards; the horn at the end of
 * a period. The crowd is made of voices, by scripts/makeCrowd.ts (sound/*.mp3); the rest is made here, in the
 * browser (Web Audio). No recordings.
 *
 * The game's events drive it as the playback reveals them. At the faster speeds only the
 * crowd and the goals are heard, so it never turns into a rattle.
 */
import { useEffect, useRef, useState } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import { saveStorage } from "./saveStore.ts";
import murmurUrl from "./sound/murmur.mp3";
import cheerUrl from "./sound/cheer.mp3";
import oohUrl from "./sound/ooh.mp3";
import fansUrl from "./sound/fans.mp3";
import { FANS, LOOP, PAD, SLOT } from "./sound/loop.ts";

export const SOUND_KEY = "nhl-gm-sound";

type Ctx = AudioContext;
const now = (c: Ctx) => c.currentTime;

/** An envelope on a gain: up to a peak, held, then down. */
function env(g: Gain, t: number, peak: number, attack: number, hold: number, release: number) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.setValueAtTime(peak, t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
}
type GainLike = GainNode;
type Gain = GainLike;

export class ArenaSound {
  readonly ctx: Ctx;
  private master: GainNode;
  private noise: AudioBuffer;
  private bed: GainNode; // the crowd's murmur, always there
  private voices: Partial<Record<"cheer" | "ooh" | "fans", AudioBuffer>> = {}; // the crowd's, once they're in
  private hornUntil = 0;
  private bedLevel = 0;
  private lastFan = -1;

  constructor() {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new C();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = 0.55;
    // a gentle squeeze so a horn over a roar doesn't clip
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(c.destination);
    // two seconds of noise: what a puck, a pad and the boards are made of
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 3; } // a little weight in the lows
    // people talking, round and round
    this.bed = c.createGain(); this.bed.gain.value = 0; this.bed.connect(this.master);
    const load = async (url: string) => c.decodeAudioData(await (await fetch(url)).arrayBuffer());
    void load(murmurUrl).then((buf) => {
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true; src.loopStart = PAD / 2; src.loopEnd = PAD / 2 + LOOP;
      src.connect(this.bed); src.start(0, PAD / 2 + Math.random() * (LOOP - 1));
    }).catch(() => {}); // (no crowd, then: the rest still sounds)
    void load(cheerUrl).then((buf) => { this.voices.cheer = buf; }).catch(() => {});
    void load(fansUrl).then((buf) => { this.voices.fans = buf; }).catch(() => {});
    void load(oohUrl).then((buf) => { this.voices.ooh = buf; }).catch(() => {});
  }

  resume() { if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {}); }
  close() { void this.ctx.close().catch(() => {}); }

  /** A burst of filtered noise. */
  private burst(type: BiquadFilterType, freq: number, q: number, peak: number, attack: number, hold: number, release: number, at = now(this.ctx), rate = 1) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    s.loopStart = 0; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    env(g, at, peak, attack, hold, release);
    s.connect(f).connect(g).connect(this.master);
    s.start(at, Math.random() * 1.5);
    s.stop(at + attack + hold + release + 0.05);
    return f;
  }
  /** A tone that dies away. */
  private tone(type: OscillatorType, freq: number, peak: number, attack: number, hold: number, release: number, at = now(this.ctx), to?: GainNode) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain();
    env(g, at, peak, attack, hold, release);
    o.connect(g).connect(to ?? this.master);
    o.start(at); o.stop(at + attack + hold + release + 0.05);
    return o;
  }

  /** The crowd all at once: a cheer or an "ooh", so loud and for so long, a little different each time. */
  private people(which: "cheer" | "ooh", peak: number, at: number, secs = 99, rate = 1) {
    const buf = this.voices[which]; if (!buf) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), len = Math.min(secs, buf.duration / rate);
    s.buffer = buf; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
    g.gain.setValueAtTime(peak, at); if (secs < 99) { g.gain.setValueAtTime(peak, at + len * 0.45); g.gain.linearRampToValueAtTime(0.0001, at + len); }
    s.connect(g).connect(this.master); s.start(at); s.stop(at + len + 0.05);
  }

  /** How loud the crowd is between the big moments (0 quiet to 1 tense), eased toward: talk under the hockey, not over it. */
  crowd(level: number) {
    if (Math.random() < 0.28 + level * 0.4) this.fan(level);
    const target = 0.07 + Math.max(0, Math.min(1, level)) * 0.2;
    if (Math.abs(target - this.bedLevel) < 0.005) return;
    this.bedLevel = target;
    this.bed.gain.setTargetAtTime(target, now(this.ctx), 0.9);
  }
  /** Somebody near you: a shout, a whistle, a few claps, from anywhere in the row. They're what makes a crowd people and not a hum. */
  private fan(level: number) {
    const buf = this.voices.fans; if (!buf) return;
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), pan = c.createStereoPanner(), rate = 0.9 + Math.random() * 0.22, t = now(c) + Math.random() * 0.5;
    let i = Math.floor(Math.random() * FANS); if (i === this.lastFan || ((i === 6 || i === 7) && Math.random() < 0.6)) i = (i + 3) % FANS; // (whistles, 6 and 7, are rarer)
    this.lastFan = i;
    s.buffer = buf; s.playbackRate.value = rate; pan.pan.value = Math.random() * 1.7 - 0.85;
    g.gain.value = (0.02 + Math.random() ** 2 * 0.07) * (0.7 + 0.6 * Math.min(1, level));
    s.connect(g).connect(pan).connect(this.master); s.start(t, i * SLOT, SLOT);
  }
  /** Silence the murmur (paused, or the game's over). */
  hush(slow = false) { this.bedLevel = 0; this.bed.gain.setTargetAtTime(0, now(this.ctx), slow ? 2.5 : 0.25); }

  /** The building on its feet: a home goal's roar, smaller for the visitors' (their fans are a section), `late` seconds from now. */
  roar(home: boolean, late = 0) {
    const t = now(this.ctx) + late;
    if (home) this.people("cheer", 1.1, t);
    else { this.people("cheer", 0.25, t, 3.5); this.people("ooh", 0.4, t + 0.1, 99, 0.86); } // and a groan from everyone else
  }
  /** "Ooh": a big hit, a great chance, a fight. */
  ooh(size = 1) { this.people("ooh", 0.42 * size, now(this.ctx) + 0.12); }

  /** The home club's goal horn: a long low chord, a little flat as it starts, `late` seconds from now. */
  horn(late = 0) {
    const c = this.ctx, t = now(c) + late;
    if (t < this.hornUntil) return;
    this.hornUntil = t + 3.6;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 1400; lp.Q.value = 0.7;
    const g = c.createGain(); env(g, t, 0.16, 0.08, 2.9, 0.45);
    lp.connect(g).connect(this.master);
    for (const [f, det] of [[138.6, -6], [174.6, 4], [207.7, -3], [277.2, 7]] as const) {
      const o = c.createOscillator(); o.type = "sawtooth"; o.detune.value = det;
      o.frequency.setValueAtTime(f * 0.96, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.18);
      o.connect(lp); o.start(t); o.stop(t + 3.5);
    }
  }
  /** The horn at the end of a period. */
  periodHorn() {
    const c = this.ctx, t = now(c);
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
    const g = c.createGain(); env(g, t, 0.12, 0.03, 1.3, 0.25);
    lp.connect(g).connect(this.master);
    for (const f of [233, 349]) { const o = c.createOscillator(); o.type = "square"; o.frequency.value = f; o.connect(lp); o.start(t); o.stop(t + 1.7); }
  }
  /** The referee's whistle: a pea whistle's trill. */
  whistle() {
    const c = this.ctx, t = now(c);
    const g = c.createGain(); env(g, t, 0.07, 0.02, 0.32, 0.12);
    const trill = c.createOscillator(); trill.frequency.value = 27;
    const depth = c.createGain(); depth.gain.value = 0.5;
    const am = c.createGain(); am.gain.value = 0.5;
    trill.connect(depth).connect(am.gain);
    for (const f of [3080, 3330]) { const o = c.createOscillator(); o.type = "sine"; o.frequency.value = f; o.connect(am); o.start(t); o.stop(t + 0.5); }
    am.connect(g).connect(this.master);
    trill.start(t); trill.stop(t + 0.5);
  }
  /** A shot coming off the stick (a slapshot cracks). */
  shot(slap: boolean) {
    const t = now(this.ctx);
    this.burst("highpass", slap ? 1200 : 1800, 0.7, slap ? 0.22 : 0.12, 0.002, 0.01, slap ? 0.07 : 0.045, t);
    this.tone("sine", slap ? 160 : 220, slap ? 0.16 : 0.08, 0.002, 0.005, 0.06, t);
  }
  /** The puck stopped: into the goalie, or off a shin pad when it's blocked. */
  save(blocked: boolean, at = now(this.ctx)) {
    this.burst("lowpass", blocked ? 380 : 520, 0.8, blocked ? 0.12 : 0.18, 0.003, 0.02, 0.12, at);
    this.tone("sine", blocked ? 85 : 110, 0.12, 0.003, 0.01, 0.12, at);
  }
  /** Wide: the puck rings around the end boards. */
  wide(at = now(this.ctx)) { this.burst("bandpass", 260, 1.2, 0.1, 0.005, 0.05, 0.3, at); }
  /** A body into the boards; a big one rattles the glass and draws an "ooh". */
  hit(big: boolean) {
    const t = now(this.ctx);
    this.burst("bandpass", 150, 1, big ? 0.4 : 0.16, 0.004, 0.06, big ? 0.45 : 0.22, t);
    this.tone("sine", 60, big ? 0.22 : 0.08, 0.004, 0.03, 0.25, t);
    if (big) { this.burst("highpass", 3200, 0.5, 0.06, 0.01, 0.05, 0.35, t + 0.02); this.ooh(0.8); }
  }
}

/** Whether you have the sound on (remembered in this browser; on unless you've turned it off). */
export function soundPref(): boolean { try { return saveStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } }
export function useSoundPref(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(soundPref);
  return [on, (v: boolean) => { setOn(v); try { saveStorage.setItem(SOUND_KEY, v ? "on" : "off"); } catch { /* not saved: fine */ } }];
}

export interface SoundState {
  revealed: readonly GameEvent[];
  running: boolean;
  done: boolean;
  speed: number;
  period: number;
  periodElapsed: number;
  homeGoals: number;
  awayGoals: number;
  pp: boolean; // a power play on
}

/** The building's sound for a game as it plays back. */
export function useArenaSound(s: SoundState, homeTri: string, on: boolean) {
  const snd = useRef<ArenaSound | null>(null);
  const seen = useRef(0);
  const lastShot = useRef(-99);
  const lastFight = useRef(-99);
  const lastLevel = useRef(0); // when the crowd's level was last set (real time)

  // made when first wanted (browsers allow sound once the page has been clicked), closed when done with
  useEffect(() => {
    if (!on) return;
    try { snd.current = new ArenaSound(); } catch { snd.current = null; }
    const wake = () => snd.current?.resume();
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => { window.removeEventListener("pointerdown", wake); window.removeEventListener("keydown", wake); snd.current?.close(); snd.current = null; };
  }, [on]);

  useEffect(() => {
    const a = snd.current;
    const evs = s.revealed;
    if (evs.length < seen.current) seen.current = evs.length; // started over
    const fresh = evs.slice(seen.current);
    seen.current = evs.length;
    if (!a) return;
    a.resume();
    if (!s.running) { if (s.done && fresh.some((e) => e.type === "gameEnd")) a.periodHorn(); a.hush(s.done); return; }
    // a jump (skipping ahead): no burst of everything at once
    if (fresh.length > 40) { a.crowd(0.3); return; }
    const detail = s.speed <= 6; // shots, saves, whistles and hits only when you can follow them
    const goals = s.speed <= 16;
    for (const e of fresh) {
      switch (e.type) {
        case "goal":
          if (!goals) break;
          {
            // the event is the shot leaving the stick: the building goes off when it's in (the 3D view's red light too)
            const flight = 0.5 / Math.max(1, s.speed);
            a.roar(e.team === homeTri, flight);
            if (e.team === homeTri) a.horn(flight);
          }
          break;
        case "shootout":
          if (goals) { if (e.scored) a.roar(e.team === homeTri); else a.ooh(0.6); }
          break;
        case "shot":
          if (!detail) break;
          a.shot(e.shotType === "slap");
          {
            const at = a.ctx.currentTime + 0.12; // the puck's flight
            if (e.result === "save") a.save(false, at);
            else if (e.result === "block") a.save(true, at - 0.07);
            else if (e.result === "miss") a.wide(at + 0.1);
          }
          if (e.danger === "high" && e.result !== "goal") a.ooh(0.7);
          lastShot.current = e.clock;
          break;
        case "hit":
          if (detail && (e.big || Math.random() < 0.5)) a.hit(!!e.big);
          break;
        case "whistle":
          if (detail) a.whistle();
          break;
        case "penalty":
          if (e.kind === "fight") { lastFight.current = e.clock; if (goals) a.ooh(1.6); }
          break;
        case "periodEnd":
        case "gameEnd":
          a.periodHorn();
          if (e.type === "gameEnd" && e.winner === homeTri && goals) a.roar(true);
          break;
      }
    }
    // between the big moments: louder with the puck near a net, a power play, a fight, a close game late
    const clock = evs.length ? evs[evs.length - 1].clock : 0;
    const close = Math.abs(s.homeGoals - s.awayGoals) <= 1;
    const late = s.period >= 3 && s.periodElapsed > 900 && close;
    const level = 0.25 + (clock - lastShot.current < 6 ? 0.25 : 0) + (s.pp ? 0.12 : 0) + (clock - lastFight.current < 30 ? 0.35 : 0) + (late ? 0.25 : 0) + (s.period >= 4 ? 0.2 : 0);
    const t = performance.now();
    if (t - lastLevel.current > 700) { lastLevel.current = t; a.crowd(level); }
  });
}
