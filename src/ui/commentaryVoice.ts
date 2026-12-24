/**
 * The 3D view's commentary, out loud: plays the clips made ahead of time (public/commentary, scripts/commentary-voice.ts).
 * The game never makes any: a line without a clip isn't said. The clips are fetched when a game is first watched in 3D
 * with the voice on, and each is brought to the same loudness as it's played. Pausing the game stops it mid-word, and it
 * goes on from there.
 */
import { create } from "zustand";
import { saveStorage } from "./saveStore.ts";

const ON = "nhl-gm-voice", VOLUME = "nhl-gm-voice-volume";
const savedOn = () => { try { return saveStorage.getItem(ON) !== "off"; } catch { return true; } };
const savedVolume = () => { try { const v = Number(saveStorage.getItem(VOLUME) ?? 80); return v >= 0 && v <= 100 ? v : 80; } catch { return 80; } };
/** Whether the commentary's spoken in 3D, and how loud (0 to 100): kept when you switch careers. */
export const useVoicePref = create<{ on: boolean; volume: number; set: (on: boolean) => void; setVolume: (v: number) => void }>((set) => ({
  on: savedOn(), volume: savedVolume(),
  set: (on) => { set({ on }); try { saveStorage.setItem(ON, on ? "on" : "off"); } catch { /* not saved: fine */ } },
  setVolume: (volume) => { set({ volume }); try { saveStorage.setItem(VOLUME, String(volume)); } catch { /* not saved: fine */ } },
}));

const LOUD = 0.14, PEAK = 0.95, QUIET = 0.01; // how loud a clip is brought to, the most it may peak at, and what's silence

/** What to play a clip at, and where its words start: every clip as loud as the next, whoever's shouting. */
export function level(d: Float32Array, rate: number): { gain: number; from: number } {
  let sum = 0, n = 0, top = 0, first = -1;
  for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > top) top = a; if (a > QUIET) { if (first < 0) first = i; sum += a * a; n++; } }
  if (!n) return { gain: 0, from: 0 };
  return { gain: Math.min(4, LOUD / Math.sqrt(sum / n), PEAK / top), from: Math.max(0, first / rate - 0.03) };
}

export class CommentaryVoice {
  private ctx: AudioContext; private out: GainNode; private clips = new Map<string, { bytes: ArrayBuffer; seconds: number }>();
  private now: { src: AudioBufferSourceNode; gain: GainNode } | null = null; private turn = 0; private paused = false; private closed = false;
  /** The opening lines are in (or never will be): a game starts as soon as it's opened, so they're fetched first and waited for. */
  ready = false;
  constructor(volume: number) {
    this.ctx = new AudioContext(); this.out = this.ctx.createGain(); this.out.connect(this.ctx.destination); this.volume(volume);
    void this.load().catch(() => { /* offline, and never fetched: it stays quiet */ }).finally(() => { this.ready = true; });
  }
  private async load() {
    const base = `${import.meta.env.BASE_URL}commentary/`, r = await fetch(`${base}clips.json`); if (!r.ok) return;
    const all = Object.entries(((await r.json()) as { clips: Record<string, { seconds: number }> }).clips), opening = all.filter(([id]) => id.startsWith("p1-")), rest = all.filter((x) => !opening.includes(x));
    const some = async (left: typeof all) => { for (let x = left.shift(); x && !this.closed; x = left.shift()) { const f = await fetch(`${base}${x[0]}.mp3`).catch(() => null); if (f?.ok) this.clips.set(x[0], { bytes: await f.arrayBuffer(), seconds: x[1].seconds }); } };
    const four = (left: typeof all) => Promise.all([some(left), some(left), some(left), some(left)]);
    await four(opening); this.ready = true;
    await four(rest);
  }
  /** Whether a line can be said, and how long it takes, in seconds. */
  has(id: string) { return this.clips.has(id); }
  seconds(id: string) { return this.clips.get(id)?.seconds ?? 0; }
  volume(v: number) { this.out.gain.setTargetAtTime((v / 100) ** 1.5, this.ctx.currentTime, 0.02); }
  /** The page has been clicked: browsers allow sound from then on. */
  wake() { if (!this.paused && this.ctx.state === "suspended") void this.ctx.resume().catch(() => {}); }
  pause(on: boolean) { if (on === this.paused) return; this.paused = on; void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }

  /** Say a line, cutting off whatever's being said. */
  async say(id: string) {
    this.hush(); const turn = this.turn, clip = this.clips.get(id); if (!clip) return;
    this.wake();
    const buf = await this.ctx.decodeAudioData(clip.bytes.slice(0)).catch(() => null);
    if (!buf || turn !== this.turn || this.closed || (this.ctx.state !== "running" && !this.paused)) return; // (something else since, or the browser isn't allowing sound yet: too late for it once it does)
    const { gain, from } = level(buf.getChannelData(0), buf.sampleRate), src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = buf; g.gain.value = gain; src.connect(g).connect(this.out); src.start(0, from); this.now = { src, gain: g };
  }
  /** Stop talking, without a click. */
  hush() {
    this.turn++; const n = this.now; this.now = null; if (!n) return;
    const t = this.ctx.currentTime; n.gain.gain.setTargetAtTime(0, t, 0.02); try { n.src.stop(t + 0.1); } catch { /* over already */ }
  }
  close() { this.hush(); this.closed = true; void this.ctx.close().catch(() => {}); }
}
