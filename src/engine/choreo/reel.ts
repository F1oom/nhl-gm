/**
 * A game's highlights: every goal and the biggest saves, cut out of the whole game's timeline (choreo.ts) and put one
 * after another on a clock of their own. Each goal runs from the play that led to it into the celebration, then again
 * in slow motion; a save is shown once; a shootout is represented by the attempt that settled it. The 3D view plays the
 * result like any other timeline (ui/HighlightReel.tsx).
 *
 * Working a whole game out takes about a second, so it's done in steps: call step() until it's done.
 */
import type { GameEvent } from "../sim/events.ts";
import type { TeamId } from "../types.ts";
import { Choreographer, REPLAY, SHOOTOUT, replayLength, type Frame, type PlayerInfo, type Role } from "./choreo.ts";
import type { StopPlan } from "./broadcast.ts";

type Goal = Extract<GameEvent, { type: "goal" }>;
type Shot = Extract<GameEvent, { type: "shot" }>;
type Attempt = Extract<GameEvent, { type: "shootout" }>;
export type Highlight = Goal | Shot | Attempt;

/** Seconds of play shown before and after each. */
export const CUT = { goal: [7.5, 5], save: [6, 2.6], attempt: [SHOOTOUT.release - SHOOTOUT.go + 1.6, 4.5] } as const;
export const REEL_SAVES = 4; // the most saves shown

export interface ReelMoment {
  e: Highlight; kind: "goal" | "save" | "attempt"; team: TeamId; // (whose moment it is: the goalie's club for a save)
  at: number; from: number; to: number; replay: [number, number] | null; // on the reel's clock
  before: [number, number]; after: [number, number]; // the score, home first
  period: number; remaining: number; shots: [number, number]; // the period's clock and the shots on goal by then
}
export interface ReelClip { from: number; to: number; at: number; cam: string; side: number; team: "home" | "away"; frames: Frame[] }
export interface Reel { roles: Role[]; frames: Frame[]; clips: ReelClip[]; stops: StopPlan[]; moments: ReelMoment[]; length: number; final: [number, number]; so: boolean }

/** How much a save deserves its place: a penalty shot, a rebound, a rush, from close in, late in a close game. */
function worth(e: Shot, margin: number): number {
  const near = e.x == null ? 0 : Math.max(0, 1 - Math.hypot(89 - Math.abs(e.x), e.y ?? 0) / 40);
  return near * 2 + (e.danger === "high" ? 2 : 0) + (e.penaltyShot ? 4 : 0) + (e.rebound ? 1 : 0) + (e.rush ? 0.8 : 0) + (e.period >= 3 && Math.abs(margin) <= 1 ? 1 : 0) + (e.period > 3 ? 1.5 : 0);
}

/** What makes the reel, in the order it happened. */
export function pickHighlights(events: readonly GameEvent[], home: TeamId): Highlight[] {
  const goals = events.filter((e): e is Goal => e.type === "goal" && !e.awarded);
  let margin = 0; const saves: { e: Shot; w: number }[] = [];
  for (const e of events) {
    if (e.type === "goal") margin += e.team === home ? 1 : -1;
    else if (e.type === "shot" && e.result === "save" && (e.danger === "high" || e.penaltyShot)) saves.push({ e, w: worth(e, margin) });
  }
  const kept: Shot[] = [];
  for (const { e } of saves.sort((a, b) => b.w - a.w || a.e.clock - b.e.clock)) {
    if (kept.length >= (goals.length > 8 ? 2 : REEL_SAVES)) break;
    if ([...goals, ...kept].some((g) => Math.abs(g.clock - e.clock) < 14)) continue; // (in the picture already)
    kept.push(e);
  }
  const winner = events.find((e) => e.type === "gameEnd"), attempts = events.filter((e): e is Attempt => e.type === "shootout");
  const settled = winner?.type === "gameEnd" ? attempts.filter((e) => e.scored && e.team === winner.winner).at(-1) ?? attempts.at(-1) : undefined;
  return [...[...goals, ...kept].sort((a, b) => a.clock - b.clock), ...(settled ? [settled] : [])];
}

export interface ReelSetup { home: TeamId; away: TeamId; events: readonly GameEvent[]; info: (id: number) => PlayerInfo | undefined; otLength?: number }

export class ReelMaker {
  private c: Choreographer; private kept = new Map<Highlight, Frame[]>(); private times = new Map<Highlight, number>(); private recent: Frame[] = [];
  private picks: Highlight[]; reel: Reel | null = null;
  constructor(private s: ReelSetup) {
    this.c = new Choreographer({ home: s.home, away: s.away, events: s.events, info: s.info, otLength: s.otLength });
    this.picks = pickHighlights(s.events, s.home);
  }
  private window(e: Highlight): readonly [number, number] { return CUT[e.type === "goal" ? "goal" : e.type === "shootout" ? "attempt" : "save"]; }

  /** Work on it for up to `ms`: how far along it is, from 0 to 1 (1: `reel` is ready). */
  step(ms = 12): number {
    if (this.reel) return 1;
    const until = performance.now() + ms;
    let wanted = this.picks.length;
    do {
      const was = this.c.made, got = this.c.advanceTo(was + 20);
      this.recent.push(...got);
      for (const e of this.picks) if (!this.times.has(e)) { const at = this.c.showTime(e); if (at != null) { this.times.set(e, at); this.kept.set(e, []); } }
      wanted = 0;
      for (const e of this.picks) {
        const at = this.times.get(e); if (at == null) { wanted++; continue; }
        const [b, a] = this.window(e), list = this.kept.get(e)!, last = list.at(-1)?.t ?? -1;
        for (const f of this.recent) if (f.t > last && f.t >= at - b - 0.05 && f.t <= at + a + 0.05) list.push(f);
        if (this.c.made < at + a) wanted++;
      }
      while (this.recent.length > 700) this.recent.splice(0, 200); // (a minute or so kept behind)
      if (this.c.made <= was + 1e-6) wanted = 0; // the end
    } while (wanted && performance.now() < until);
    if (!wanted) { this.reel = this.cut(); return 1; }
    return Math.min(0.99, this.c.made / Math.max(1, this.c.length));
  }

  private cut(): Reel {
    const { home, events } = this.s, out: Reel = { roles: this.c.roles, frames: [], clips: [], stops: [], moments: [], length: 0, final: [0, 0], so: events.some((e) => e.type === "shootout") };
    const starts = new Map<number, number>(); for (const e of events) if (e.type === "periodStart") starts.set(e.period, e.clock);
    let T = 0;
    for (const e of this.picks) {
      const src = this.kept.get(e), at = this.times.get(e);
      if (!src?.length || at == null || src[src.length - 1].t < at) continue;
      const move = T - src[0].t, now = at + move; // (Unity's clock is a float: a small number is a smooth one)
      src.forEach((f, i) => out.frames.push({ ...f, t: f.t + move, ...(i === 0 ? { cut: true as const } : {}) }));
      const end = out.frames[out.frames.length - 1].t, goal = e.type === "goal", team = goal || e.type === "shootout" ? e.team : e.team === home ? this.s.away : home;
      const side = goal || e.type === "shootout" ? (e.team === home ? "home" : "away") : team === home ? "home" : "away";
      let to = end, replay: [number, number] | null = null;
      if (goal || (e.type === "shootout" && e.scored)) {
        const frames = src.filter((f) => f.t >= at - REPLAY.before && f.t <= at + REPLAY.after).map((f) => ({ ...f, t: f.t + move }));
        const near = frames.find((f) => f.t >= now) ?? frames[frames.length - 1];
        replay = [end, end + replayLength(REPLAY.goalSpeed)]; to = replay[1];
        out.clips.push({ from: replay[0], to: replay[1], at: now, cam: "goal", side: near && near.puck[0] < 0 ? -1 : 1, team: side, frames });
      }
      if (goal) out.stops.push({ from: now, to, replay: replay![0], replayEnd: replay![1], cause: "goal", team: side, who: e.emptyNet ? [e.scorer] : [e.scorer, e.goalie] });
      // the score and the shots, up to and past this
      const before: [number, number] = [0, 0], shots: [number, number] = [0, 0];
      for (const x of events) {
        if (x === e) break;
        if (x.type === "goal") before[x.team === home ? 0 : 1]++;
        if (x.type === "goal" || (x.type === "shot" && x.result === "save")) shots[x.team === home ? 0 : 1]++;
      }
      if (e.type === "goal" || e.type === "shot") shots[e.team === home ? 0 : 1]++;
      const after: [number, number] = [...before]; if (goal || e.type === "shootout") after[team === home ? 0 : 1]++; // (the shootout's winner counts as one)
      const len = e.period <= 3 ? 1200 : this.s.otLength ?? 300, began = starts.get(e.period) ?? (Math.min(e.period, 4) - 1) * 1200;
      out.moments.push({ e, kind: goal ? "goal" : e.type === "shootout" ? "attempt" : "save", team, at: now, from: T, to, replay, before, after: e.type === "shootout" && !e.scored ? before : after, period: e.period,
        remaining: e.type === "shootout" ? 0 : Math.max(0, len - (e.clock - began)), shots });
      T = to + 0.1;
    }
    out.length = T;
    for (const e of events) if (e.type === "goal") out.final[e.team === home ? 0 : 1]++;
    const end = events.find((e) => e.type === "gameEnd"); if (out.so && end?.type === "gameEnd") out.final[end.winner === home ? 0 : 1]++;
    return out;
  }
}
