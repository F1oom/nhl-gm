/**
 * The sound of a game being watched (2D or 3D): the referee's whistle; shots, saves, goals, blocks and
 * pucks around the boards; hits into the glass; the home club's goal horn; the horn at the end
 * of a period; and in 3D, which knows where everyone is, passes, the boards and hard stops
 * (engine/choreo/iceSounds.ts). Before it, the anthems on the organ (anthemSound.ts). No crowd. Every sound is made here, in the browser (Web Audio): no recordings.
 *
 * The game's events drive it as the playback reveals them. At the faster speeds only the
 * horns are heard, so it never turns into a rattle.
 */
import { useEffect, useRef, useState } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import type { IceSound } from "../engine/choreo/iceSounds.ts";
import { create } from "zustand";
import { saveStorage } from "./saveStore.ts";

export const SOUND_KEY = "nhl-gm-sound", VOLUME_KEY = "nhl-gm-volume";
/** How loud it all is, 0 to 100 (remembered in this browser). */
export const USUAL_VOLUME = 70;
const level = (v: number) => Math.min(100, Math.max(0, Math.round(v)));
const savedVolume = () => { try { const v = saveStorage.getItem(VOLUME_KEY); return v === null || !Number.isFinite(+v) ? USUAL_VOLUME : level(+v); } catch { return USUAL_VOLUME; } };
export const useVolume = create<{ volume: number; set: (v: number) => void }>((set) => ({
  volume: savedVolume(),
  set: (v) => { set({ volume: level(v) }); try { saveStorage.setItem(VOLUME_KEY, String(level(v))); } catch { /* not saved: fine */ } },
}));
/** As a gain: 1 at the usual, twice that at the top (squared, so the slider moves about as evenly as it sounds). */
export const loudness = (v: number) => (level(v) / USUAL_VOLUME) ** 2;
const FULL = 0.55; // how loud it all is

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
  private hornUntil = 0;
  private deaf: () => void;

  constructor() {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new C();
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = FULL;
    // a gentle squeeze so a horn over a hit doesn't clip
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    // then your volume, with a stop on it so the loudest never crackles; it follows the slider as it moves
    const vol = c.createGain(), stop = c.createDynamicsCompressor(); stop.threshold.value = -4; stop.knee.value = 0; stop.ratio.value = 20; stop.attack.value = 0.002; stop.release.value = 0.12;
    const even = c.createGain(); even.gain.value = 0.769; // (a stop turns everything up by itself, by 2.3 dB as it's set: this takes it back)
    vol.gain.value = loudness(useVolume.getState().volume);
    this.deaf = useVolume.subscribe((s) => vol.gain.setTargetAtTime(loudness(s.volume), c.currentTime, 0.02));
    this.master.connect(comp).connect(vol).connect(stop).connect(even).connect(c.destination);
    // two seconds of noise: what a puck, a pad and the boards are made of
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 3; } // a little weight in the lows
  }

  private ducked = false;
  /** Under the commentary: everything else drops back while there's someone talking. */
  duck(on: boolean) { if (on === this.ducked) return; this.ducked = on; this.master.gain.setTargetAtTime(on ? FULL * 0.32 : FULL, now(this.ctx), on ? 0.05 : 0.25); }
  resume() { if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => {}); }
  close() { this.deaf(); void this.ctx.close().catch(() => {}); }

  /** A burst of filtered noise. */
  private burst(type: BiquadFilterType, freq: number, q: number, peak: number, attack: number, hold: number, release: number, at = now(this.ctx), rate = 1, to: AudioNode = this.master) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate;
    s.loopStart = 0; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    env(g, at, peak, attack, hold, release);
    s.connect(f).connect(g).connect(to);
    s.start(at, Math.random() * 1.5);
    s.stop(at + attack + hold + release + 0.05);
    return f;
  }
  /** A tone that dies away. */
  private tone(type: OscillatorType, freq: number, peak: number, attack: number, hold: number, release: number, at = now(this.ctx), to: AudioNode = this.master) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain();
    env(g, at, peak, attack, hold, release);
    o.connect(g).connect(to);
    o.start(at); o.stop(at + attack + hold + release + 0.05);
    return o;
  }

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
  /** The referee's whistle: a pea whistle's trill, `late` seconds from now. */
  whistle(late = 0) {
    const c = this.ctx, t = now(c) + late;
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
  /** The play between the shots: a pass off the blade, one taken, the puck off the boards, a hard stop (`late` seconds from now). */
  ice(e: IceSound, late = 0) {
    const t = now(this.ctx) + Math.max(0, late), h = e.hard, to = this.at(e.side * 0.6), r = 0.94 + Math.random() * 0.12;
    if (e.kind === "pass") { this.burst("bandpass", 1500 * r, 1.4, 0.12 + 0.18 * h, 0.001, 0.004, 0.035, t, 1, to); this.tone("triangle", 420 * r, 0.05 + 0.08 * h, 0.001, 0.003, 0.03, t, to); }
    else if (e.kind === "catch") { this.burst("bandpass", 900 * r, 1.2, 0.07 + 0.12 * h, 0.001, 0.005, 0.04, t, 1, to); this.tone("triangle", 300 * r, 0.035 + 0.06 * h, 0.001, 0.003, 0.035, t, to); }
    else if (e.kind === "boards") { this.burst("lowpass", 750 * r, 0.9, 0.14 + 0.2 * h, 0.002, 0.012, 0.11, t, 1, to); this.tone("sine", 135 * r, 0.07 + 0.13 * h, 0.002, 0.008, 0.1, t, to); }
    else this.burst("bandpass", 4200 * r, 0.8, 0.025 + 0.05 * h, 0.03, 0.05 + 0.06 * h, 0.16, t, 1, to);
  }
  /** Somewhere across the rink (-1 left to 1 right). */
  private at(side: number): AudioNode {
    const p = this.ctx.createStereoPanner(); p.pan.value = side; p.connect(this.master); return p;
  }
  /** Something recorded (an anthem), from `into` seconds in. Handed back: how to stop it. */
  play(tape: AudioBuffer, into: number): () => void {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), t = now(this.ctx); s.buffer = tape;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.03);
    s.connect(g).connect(this.master); s.start(t, Math.max(0, into));
    return () => { try { const e = now(this.ctx); g.gain.cancelScheduledValues(e); g.gain.setTargetAtTime(0, e, 0.05); s.stop(e + 0.4); } catch { /* the sound's been turned off */ } };
  }
  /** In: the puck into the back of the net. */
  net(late = 0) { const t = now(this.ctx) + late; this.burst("bandpass", 700, 0.8, 0.14, 0.004, 0.02, 0.16, t); this.tone("sine", 95, 0.12, 0.003, 0.01, 0.12, t); }
  /** Wide: the puck rings around the end boards. */
  wide(at = now(this.ctx)) { this.burst("bandpass", 260, 1.2, 0.1, 0.005, 0.05, 0.3, at); }
  /** A body into the boards; a big one rattles the glass. */
  hit(big: boolean) {
    const t = now(this.ctx);
    this.burst("bandpass", 150, 1, big ? 0.4 : 0.16, 0.004, 0.06, big ? 0.45 : 0.22, t);
    this.tone("sine", 60, big ? 0.22 : 0.08, 0.004, 0.03, 0.25, t);
    if (big) { this.burst("highpass", 3200, 0.5, 0.06, 0.01, 0.05, 0.35, t + 0.02); }
  }
}

/** Whether you have the sound on (remembered in this browser; on unless you've turned it off). */
/** Whether there's sound: not when it's been turned off, or all the way down. */
export function soundPref(): boolean { return useVolume.getState().volume > 0 && turnedOn(); }
function turnedOn(): boolean { try { return saveStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } }
export function useSoundPref(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(turnedOn), up = useVolume((s) => s.volume > 0);
  return [on && up, (v: boolean) => { if (v && !up && !useVolume.getState().volume) useVolume.getState().set(USUAL_VOLUME); setOn(v); try { saveStorage.setItem(SOUND_KEY, v ? "on" : "off"); } catch { /* not saved: fine */ } }];
}

export interface SoundState {
  revealed: readonly GameEvent[];
  running: boolean;
  done: boolean;
  speed: number;
  won?: string; // the Stanley Cup, just now: by whom
}

/** The sound for a game as it plays back. (Handed back so the 3D view can add the play between the shots.) */
export function useArenaSound(s: SoundState, homeTri: string, on: boolean) {
  const snd = useRef<ArenaSound | null>(null);
  const seen = useRef(0);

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
    if (!s.running) { if (s.done && fresh.some((e) => e.type === "gameEnd")) a.periodHorn(); return; }
    // a jump (skipping ahead): no burst of everything at once
    if (fresh.length > 40) return;
    const detail = s.speed <= 6; // shots, saves, whistles and hits only when you can follow them
    const goals = s.speed <= 16;
    for (const e of fresh) {
      switch (e.type) {
        case "goal":
          if (!goals) break;
          {
            // the event is the shot leaving the stick: the horn goes when it's in (the 3D view's red light too)
            const flight = 0.5 / Math.max(1, s.speed);
            if (detail) { a.shot(e.shotType === "slap"); a.net(flight); a.whistle(flight + 0.25); }
            if (e.team === homeTri) a.horn(flight);
          }
          break;
        case "shootout":
          if (goals && e.scored && e.team === homeTri) a.horn();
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
          break;
        case "hit":
          if (detail && (e.big || Math.random() < 0.5)) a.hit(!!e.big);
          break;
        case "whistle":
          if (detail) a.whistle();
          break;
        case "periodEnd":
        case "gameEnd":
          a.periodHorn();
          if (e.type === "gameEnd" && s.won === homeTri) a.horn(1.4); // the Cup, won at home: the goal horn once more
          break;
      }
    }
  });
  return snd;
}
