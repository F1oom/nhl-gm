/**
 * The position layer for the 3D match view: turns a game's event stream into
 * where every skater, both goalies, the four officials and the puck are, ten
 * times a game-second, with what each is doing (skating, shooting, passing,
 * checking, saving, taking a faceoff, heading to the bench or the box).
 *
 * The game engine simulates possessions, not positions, so this fills in the
 * movement the way a broadcast would show it:
 *  - The puck is a thing on the ice: carried on a stick, passed or shot
 *    through the air, or loose, sliding and coming off the boards (round the
 *    corners). Nobody gets it without skating to it: a possession starts with
 *    its nearest man going for the puck (the taker of a takeaway skates in and
 *    lifts it off the carrier's stick; a puck given away is shot around the
 *    boards or a pass goes astray), a won faceoff goes back to a defenceman.
 *  - Each possession is a rush up ice (when it was won in open play), a
 *    carry-in or a dump-in (forecheckers chase it into the corner and win a
 *    battle for it along the boards), then a set play in the offensive zone:
 *    the puck carrier moves the puck around the zone (corner, half-wall,
 *    point, slot) and passes it every couple of seconds, and the shooter has
 *    it at the spot the engine recorded for the shot.
 *  - Shots: a save the goalie covers stays in his glove; the rest kick out as
 *    rebounds (to the man who takes the rebound shot, when there is one); a
 *    shot wide rims round the boards behind the net; a blocked one comes off
 *    the defender who stepped into the lane (the one the engine names).
 *  - Hits: the hitter skates at the man the engine says he hit and knocks him
 *    off his line.
 *  - The other attackers take their places around the puck (the defence at
 *    the points, a forward at the net front, one high), and the defenders
 *    cover them goal-side, man to man.
 *  - Goalies square up to the puck at the top of the crease; the referees
 *    and linesmen follow play along the boards and the blue lines.
 *  - Play stops the way it does on television: at a whistle (a frozen puck,
 *    icing, offside, a puck out of play, a penalty), a goal or the start of a
 *    period the game clock stops, and the show runs on through the dead time
 *    (`DEAD`): players coast to a stop (a goal's scorers celebrate), changes
 *    are made, everyone skates to his place at the right dot, a linesman
 *    fetches the puck and drops it. So the timeline runs on show time: game
 *    seconds plus every stoppage's dead time so far (`showTime`).
 *  - Shift changes skate to and from each club's bench, penalized players to
 *    the box.
 *  - Everyone skates within NHL limits (top speed by skating rating, about 26
 *    to 33 feet a second, with a limit on acceleration).
 *  - Teams switch ends each period (home attacks +x in the 1st and 3rd).
 *
 * It's deterministic (the same game always moves the same way) and streams:
 * `advanceTo(t)` returns the frames up to show-second t, so a long game never
 * has to be held in full. Coordinates are feet from centre ice: x along the
 * rink (goal lines at ±89), y across it (boards at ±42.5; the benches at +y,
 * opposite the main camera, the penalty boxes at -y). Shootouts aren't shown.
 */
import type { GameEvent } from "../sim/events.ts";
import type { Position, TeamId } from "../types.ts";

export const RINK = { halfLength: 100, halfWidth: 42.5, goalLine: 89, blueLine: 25, dotX: 69, dotY: 22 };
export const Act = { Glide: 0, Skate: 1, Shoot: 2, Pass: 3, Check: 4, Save: 5, Faceoff: 6, Bench: 7, Celebrate: 8, Box: 9 } as const;
export type Act = (typeof Act)[keyof typeof Act];
export interface Role { id: number; team: TeamId | "REF"; kind: "F" | "D" | "G" | "ref" | "lines"; pos?: Position; name: string; number?: number | null }
/** One moment: the puck (x, y, height) and every entity on the ice as [role index, x, y, heading in degrees, act]. `cut`: play stopped and everyone reset (a faceoff): no motion to blend across. */
/** `c` is the role carrying the puck (-1 when nobody has it: a pass or shot in flight, a loose puck). */
export interface Frame { t: number; puck: [number, number, number]; p: number[]; c: number; cut?: true }
export interface PlayerInfo { pos: Position; skating: number; name: string; number?: number | null }
export interface ChoreoSetup { home: TeamId; away: TeamId; events: readonly GameEvent[]; info: (id: number) => PlayerInfo | undefined; otLength?: number }

/**
 * The dead time the show plays out before a faceoff, in seconds (the game clock is stopped): a real stoppage runs
 * half a minute or more, so this is the broadcast's version of it, long enough to see the whistle, the changes and
 * the players skating to the dot. A goal's runs longest (the celebration, then the replay), a period's start is
 * short (the teams come out from their benches) plus the last period's highlights, a fight's or a scrum's in between.
 */
export const DEAD = { goal: 26, period: 9, whistle: 10, other: 12 } as const;

/**
 * Replays: each shows the moment from `before` seconds ahead of it to `after` past it, in slow motion. A goal's plays
 * `goalAt` seconds into the stoppage after it (once the celebration has had its moment); a period's highlights (its
 * goals, then its best saves: `reelMax` at most) play one after another at the start of the next.
 */
export const REPLAY = { before: 4.2, after: 1.4, goalSpeed: 0.5, reelSpeed: 0.6, goalAt: 6, reelAt: 1.5, gap: 0.6, reelMax: 3 } as const;
/** How long one replay runs on the show's clock. */
export const replayLength = (speed: number) => (REPLAY.before + REPLAY.after) / speed;

/** What stopped play before the faceoff at events[i]. */
export function stopCause(events: readonly GameEvent[], i: number): "goal" | "period" | "whistle" | "other" {
  const c = events[i].clock;
  for (let j = i - 1; j >= 0 && events[j].clock === c; j--) {
    const t = events[j].type;
    if (t === "goal") return "goal";
    if (t === "periodStart") return "period";
    if (t === "whistle") return "whistle";
  }
  return "other";
}

/** The moments worth showing again from the period before the one starting at events[i]: its goals, then its best saves. */
export function highlightsBefore(events: readonly GameEvent[], i: number): Extract<GameEvent, { type: "goal" | "shot" }>[] {
  const per = events[i].period - 1;
  if (per < 1) return [];
  const goals: Extract<GameEvent, { type: "goal" | "shot" }>[] = [], saves: Extract<GameEvent, { type: "goal" | "shot" }>[] = [];
  for (let j = i - 1; j >= 0 && events[j].period >= per; j--) {
    const e = events[j];
    if (e.period !== per) continue;
    if (e.type === "goal") goals.push(e);
    else if (e.type === "shot" && e.result === "save" && e.danger === "high") saves.push(e);
  }
  return [...goals, ...saves].slice(0, REPLAY.reelMax).sort((a, b) => a.clock - b.clock);
}

/** The dead time before the faceoff at events[i], by what stopped play. */
export function deadBefore(events: readonly GameEvent[], i: number): number {
  const cause = stopCause(events, i);
  if (cause === "period") {
    const n = highlightsBefore(events, i).length;
    return DEAD.period + (n ? REPLAY.reelAt + n * (replayLength(REPLAY.reelSpeed) + REPLAY.gap) : 0);
  }
  return DEAD[cause];
}

/** Every faceoff's dead time added up: how far the show runs past the game clock by the end. */
export function totalDead(events: readonly GameEvent[]): number {
  let d = 0;
  events.forEach((e, i) => { if (e.type === "faceoff" && e.period <= 4) d += deadBefore(events, i); });
  return d;
}

const DT = 0.1;
const OUT_EVERY = 1; // a frame every step (10 a second)
const BENCH: Record<"home" | "away", [number, number]> = { home: [-17, 44], away: [17, 44] };
const BOX: Record<"home" | "away", [number, number]> = { home: [-8, -44], away: [8, -44] };
const REFS: Role[] = [
  { id: -1, team: "REF", kind: "ref", name: "Referee" }, { id: -2, team: "REF", kind: "ref", name: "Referee" },
  { id: -3, team: "REF", kind: "lines", name: "Linesman" }, { id: -4, team: "REF", kind: "lines", name: "Linesman" },
];

interface Ent { role: number; x: number; y: number; vx: number; vy: number; h: number; act: Act; vmax: number; on: boolean; leaving: "bench" | "box" | null; side: "home" | "away" | "ref" }
interface Plan {
  team: "home" | "away"; start: number; end: number; rush: boolean;
  touches: { t: number; id: number }[]; // who's meant to have the puck from when (passes go to them)
  ti: number; // the next touch to play
  shot?: { t: number; id: number; x: number; y: number; result: "goal" | "save" | "miss" | "block" };
  entry: "rush" | "carry" | "dump" | "zone"; // how the puck gets into the zone (zone: it's there already)
  got: number | null; // when one of them got the puck (null: still going for it)
  g0: [number, number]; // where he got it
  setAt: number | null; // when the set play in the zone began
  dumped: boolean; // the dump-in is away (the forecheckers go after it)
  chaser: number | null; // who's going for a loose puck
  taker?: number; // a takeaway: who lifts it off the carrier's stick
}

/** Feet: the rink's boards, with corners rounded at 28 feet. */
const CORNER = 28;
/** A point kept inside the boards (by `m` feet). */
function inRink(x: number, y: number, m: number): [number, number] {
  const hx = RINK.halfLength - m, hy = RINK.halfWidth - m, r = CORNER - m;
  x = clamp(x, -hx, hx); y = clamp(y, -hy, hy);
  const cx = RINK.halfLength - CORNER, cy = RINK.halfWidth - CORNER;
  const dx = Math.abs(x) - cx, dy = Math.abs(y) - cy;
  if (dx > 0 && dy > 0) {
    const d = Math.hypot(dx, dy);
    if (d > r) { x = Math.sign(x) * (cx + (dx / d) * r); y = Math.sign(y) * (cy + (dy / d) * r); }
  }
  return [x, y];
}

/** A stoppage being played out: from the whistle (`start`) to the drop of the puck (`drop`). */
interface Stop {
  start: number; drop: number; form: number; // form: when everyone heads for his faceoff place
  cause: "goal" | "period" | "whistle" | "other"; reason?: string; by?: "home" | "away";
  zone: "DZ" | "NZ" | "OZ"; winner: "home" | "away"; taker: number;
  fx: number; fy: number; // the dot
  scorer?: number; linesman: number; fetched: boolean;
  toss?: [number, number]; // where he let go of it for the drop
}

const hash = (n: number) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Choreographer {
  readonly roles: Role[] = [...REFS];
  private index = new Map<number, number>(); // player id -> role index
  private ents: Ent[] = [];
  private t = 0;
  private ev = 0; // next event to apply
  private onIce: Record<"home" | "away", number[]> = { home: [], away: [] };
  private goalie: Record<"home" | "away", number | null> = { home: null, away: null };
  private plan: Plan | null = null;
  private flight: { from: [number, number]; to: [number, number, number]; t0: number; t1: number; hold?: number; shot?: true; then?: { vx: number; vy: number }; next?: [number, number] } | null = null;
  private puck: [number, number, number] = [0, 0, 0];
  private carry = -1; // the role with the puck on his stick
  private has: Ent | null = null; // who has it
  private loose: { vx: number; vy: number } | null = null; // sliding free (off the boards, round the corners)
  private battle = 0; // seconds of a fight for a loose puck along the boards
  private lastDrop = -9; // when the last faceoff was dropped
  private hitQ: { at: number; by: number; on: number; done: boolean }[] = [];
  /** What the timeline has shown so far (for the checks). */
  readonly tally = { hits: 0, landed: 0, dumps: 0, battles: 0, steals: 0, rebounds: 0, rims: 0, blocks: 0 };
  private faceoffUntil = -1;
  private stop: Stop | null = null;
  private period = 1;
  // the events in show order (the changes made at a stoppage moved ahead of its faceoff), and when each happens on show time
  private evs: GameEvent[] = [];
  private showT: number[] = [];
  private stopAt = new Map<GameEvent, number>(); // a faceoff -> when its stoppage starts
  private deadSum = 0;
  private showOf = new Map<GameEvent, number>();
  private centres = new Set<Ent>();
  private launches: { at: number; e: Extract<GameEvent, { type: "shot" | "goal" }>; whistle?: string }[] = [];
  private flightEnd = -1;
  private cutNext = false;
  private acts = new Map<number, { act: Act; until: number }>();
  private end = 0;
  private seen = 0; // events looked at for the end of the timeline
  private lastShow = 0;
  private over = false;

  constructor(private s: ChoreoSetup) {
    REFS.forEach((_r, i) => this.ents.push({ role: i, x: [0, 0, -25, 25][i], y: [-38, 38, -40, 40][i], vx: 0, vy: 0, h: 0, act: Act.Glide, vmax: 24, on: true, leaving: null, side: "ref" }));
    this.refreshEnd();
  }

  /** How far the events go: a live game's grow as it's played (the timeline stays a moment behind them until the game ends). */
  private refreshEnd() {
    const raw = this.s.events;
    for (let i = this.seen; i < raw.length; i++) {
      const e = raw[i];
      if (e.type === "gameEnd") this.over = true;
      let at = e.clock + this.deadSum;
      if (e.type === "faceoff" && e.period <= 4) {
        const dead = deadBefore(raw, i);
        this.stopAt.set(e, at);
        this.deadSum += dead;
        at += dead;
      }
      // a change at a stoppage is made before the faceoff, not just after the puck drops
      if (e.type === "lineChange") {
        let k = this.evs.length - 1;
        while (k >= this.ev && this.evs[k].type === "lineChange" && this.evs[k].clock === e.clock) k--;
        const f = this.evs[k];
        if (k >= this.ev && f && f.type === "faceoff" && f.clock === e.clock) {
          const st = this.stopAt.get(f)!;
          const t = st + Math.min(2.5, (this.showT[k] - st) * 0.25);
          this.evs.splice(k, 0, e); this.showT.splice(k, 0, t); this.showOf.set(e, t);
          continue;
        }
      }
      this.evs.push(e); this.showT.push(at); this.showOf.set(e, at);
      if (e.period <= 4) this.lastShow = Math.max(this.lastShow, at);
    }
    this.seen = raw.length;
    this.end = this.over ? this.lastShow + 2 : Math.max(this.end, this.lastShow - 1); // a moment past the last play once it's over, so a winner at the horn reaches the net
  }

  /** Show seconds the timeline covers (regulation and overtime, with every stoppage's dead time). */
  get length() { return this.end; }
  /** When an event happens on the show's clock (undefined until the timeline has seen it). */
  showTime(e: GameEvent): number | undefined { return this.showOf.get(e); }

  private sideOf(team: TeamId): "home" | "away" { return team === this.s.home ? "home" : "away"; }
  /** Which way a side attacks in a period: home +x in the 1st and 3rd, -x in the 2nd and overtime. */
  private dir(side: "home" | "away", period: number) { const homeDir = period === 1 || period === 3 ? 1 : -1; return side === "home" ? homeDir : -homeDir; }

  private roleOf(id: number, side: "home" | "away"): number {
    let i = this.index.get(id);
    if (i != null) return i;
    const info = this.s.info(id);
    const goalie = info?.pos === "G";
    this.roles.push({ id, team: side === "home" ? this.s.home : this.s.away, kind: goalie ? "G" : info?.pos === "D" ? "D" : "F", pos: info?.pos, name: info?.name ?? `#${id}`, number: info?.number ?? null });
    i = this.roles.length - 1;
    this.index.set(id, i);
    const [bx, by] = BENCH[side];
    const vmax = goalie ? 14 : 24 + clamp(((info?.skating ?? 70) - 50) / 40, 0, 1) * 9; // 24 to 33 ft/s by skating
    this.ents.push({ role: i, x: bx, y: by, vx: 0, vy: 0, h: 270, act: Act.Glide, vmax, on: false, leaving: null, side });
    return i;
  }
  private ent(id: number) { const i = this.index.get(id); return i != null ? this.ents[i] : undefined; }

  /** Frames from where the timeline is now up to game-second `t`. */
  advanceTo(t: number): Frame[] {
    this.refreshEnd();
    const out: Frame[] = [];
    const stop = Math.min(t, this.end);
    let n = 0;
    while (this.t < stop - 1e-9) {
      this.applyEvents(this.t);
      this.step(this.t);
      if (n++ % OUT_EVERY === 0) out.push(this.frame());
      this.t = Math.round((this.t + DT) * 1000) / 1000;
    }
    return out;
  }

  private frame(): Frame {
    const p: number[] = [];
    for (const e of this.ents) {
      if (!e.on) continue;
      p.push(e.role, Math.round(e.x * 10) / 10, Math.round(e.y * 10) / 10, Math.round(e.h), e.act);
    }
    const f: Frame = { t: this.t, puck: [Math.round(this.puck[0] * 10) / 10, Math.round(this.puck[1] * 10) / 10, Math.round(this.puck[2] * 10) / 10], p, c: this.carry };
    if (this.cutNext) { f.cut = true; this.cutNext = false; }
    return f;
  }

  // --- events -----------------------------------------------------------------------------

  private applyEvents(now: number) {
    const evs = this.evs;
    while (this.ev < evs.length && this.showT[this.ev] <= now + DT / 2) {
      const e = evs[this.ev];
      const t = this.showT[this.ev];
      if (e.period <= 4) this.period = Math.min(4, Math.max(this.period, e.period));
      this.ev++;
      if (e.period > 4) continue;
      switch (e.type) {
        case "lineChange": this.shift(this.sideOf(e.team), e.ids ?? [], e.goalie ?? null); break;
        case "possession": this.newPlan(this.sideOf(e.team), t, !!e.rush); break;
        case "faceoff": this.dropPuck(now); break;
        case "shot": case "goal": {
          // a rebound follows the save it came off
          const prev = this.launches.length ? this.launches[this.launches.length - 1].at : this.flightEnd;
          // did the referee blow it dead (the goalie covered it, it went out of play)?
          let whistle: string | undefined;
          for (let j = this.ev; j < evs.length && evs[j].clock === e.clock; j++) { const w = evs[j]; if (w.type === "whistle") { whistle = w.reason; break; } if (w.type === "shot" || w.type === "goal") break; }
          this.launches.push({ at: e.type === "shot" && e.rebound && prev >= t - 0.05 ? prev + 0.45 : Math.max(t, prev + 0.05), e, whistle });
          if (e.type === "goal") { const side = this.sideOf(e.team); for (const id of this.onIce[side]) this.acts.set(id, { act: Act.Celebrate, until: t + 6 }); }
          break;
        }
        case "penalty": { const p = this.ent(e.offender); if (p && p.on && e.minutes > 0 && e.kind !== "bench") p.leaving = "box"; break; }
        case "hit": {
          // the engine counts a possession's hits at its start: spread them through it
          const room = this.plan ? this.plan.end - t : 4;
          const at = room > 3 ? t + 1.5 + hash(e.byPlayer + Math.round(t * 10)) * Math.min(8, room - 3) : t + Math.max(0.3, room * 0.5);
          this.hitQ.push({ at, by: e.byPlayer, on: e.onPlayer, done: false });
          break;
        }
        default: break;
      }
      // the whistle's events are in: if the next faceoff's dead time has begun, play has stopped
      if (!this.stop) this.beginStop(now);
    }
    if (!this.stop) this.beginStop(now);
  }

  /** Play has stopped if the next faceoff's dead time has begun: everything about the stoppage is settled now. */
  private beginStop(now: number) {
    let fi = this.ev;
    while (fi < this.evs.length && this.evs[fi].type !== "faceoff") fi++;
    const f = this.evs[fi];
    if (!f || f.type !== "faceoff" || f.period > 4) return;
    const start = this.stopAt.get(f)!;
    if (start > now + DT / 2) return;
    // events still to come before the stoppage starts (the whistle itself, a goal): not yet
    for (let j = this.ev; j < fi; j++) if (this.showT[j] <= start + 1e-6 && this.evs[j].type !== "lineChange") return;
    // what stopped play: the events at the faceoff's clock just before it
    const raw = this.s.events;
    let cause: Stop["cause"] = "other", reason: string | undefined, by: "home" | "away" | undefined, scorer: number | undefined;
    for (let j = raw.indexOf(f) - 1; j >= 0 && raw[j].clock === f.clock; j--) {
      const e = raw[j];
      if (e.type === "goal") { cause = "goal"; scorer = e.scorer; break; }
      if (e.type === "periodStart") { cause = "period"; break; }
      if (e.type === "whistle") { cause = "whistle"; reason = e.reason; by = this.sideOf(e.team); break; }
    }
    this.period = Math.min(4, Math.max(this.period, f.period));
    const winner = this.sideOf(f.winner);
    const d = this.dir(winner, f.period);
    const dotY = hash(Math.round(f.clock * 7) + 3) < 0.5 ? RINK.dotY : -RINK.dotY;
    let fx = 0, fy = 0;
    if (f.zone !== "NZ") { fx = (f.zone === "OZ" ? RINK.dotX : -RINK.dotX) * d; fy = dotY; }
    else if (reason === "offside" && by) { fx = (RINK.blueLine - 5) * this.dir(by, f.period); fy = dotY; } // outside the blue line they crossed
    const drop = this.showT[fi];
    const form = cause === "goal" ? start + REPLAY.goalAt + replayLength(REPLAY.goalSpeed) - 1 : cause === "period" ? Math.max(start + 0.5, drop - DEAD.period + 0.5) : start + 1.8;
    // the linesman nearer the dot drops it
    const ls = [2, 3].sort((a, b) => Math.hypot(this.ents[a].x - fx, this.ents[a].y - fy) - Math.hypot(this.ents[b].x - fx, this.ents[b].y - fy))[0];
    this.stop = { start, drop, form, cause, reason, by, zone: f.zone, winner, taker: f.byPlayer, fx, fy, scorer, linesman: ls, fetched: false };
    this.plan = null;
    if (this.has) { this.loose = { vx: this.has.vx * 0.8, vy: this.has.vy * 0.8 }; this.has = null; }
    if (reason === "icing" && by && !this.flight) {
      // iced: fired down the ice from behind the red line
      const dd = this.dir(by, f.period);
      const tx = (RINK.halfLength - 2) * dd, ty = clamp(this.puck[1] * 0.5 + (hash(start) - 0.5) * 30, -30, 30);
      const dist = Math.hypot(tx - this.puck[0], ty - this.puck[1]) || 1;
      this.loose = { vx: ((tx - this.puck[0]) / dist) * 85, vy: ((ty - this.puck[1]) / dist) * 85 };
    }
    if (cause === "period") {
      // the teams come out from their benches, the goalies are in their creases (each club at its new end)
      for (const side of ["home", "away"] as const) {
        const ids = [...this.onIce[side], ...(this.goalie[side] != null ? [this.goalie[side]!] : [])];
        ids.forEach((id, k) => {
          const p = this.ent(id); if (!p || !p.on) return;
          if (this.roles[p.role].kind === "G") { const sd = this.dir(side, f.period); p.x = -RINK.goalLine * sd + 4 * sd; p.y = 0; }
          else { p.x = BENCH[side][0] + (k - 2) * 2.5; p.y = RINK.halfWidth - 2; }
          p.vx = 0; p.vy = 0; p.leaving = null;
        });
      }
      this.puck = [0, 0, 0]; this.flight = null; this.launches = []; this.loose = null; this.has = null;
      this.cutNext = true;
    }
  }

  /** Each player's place for the faceoff: the centres at the dot, wingers on the hash marks, the defence behind. */
  private formation(st: Stop): Map<Ent, [number, number]> {
    const out = new Map<Ent, [number, number]>();
    this.centres.clear();
    for (const side of ["home", "away"] as const) {
      const sd = this.dir(side, this.period);
      const ids = this.onIce[side];
      const cid = ids.find((id) => id === st.taker) ?? ids.find((id) => this.roles[this.roleOf(id, side)].pos === "C") ?? ids.find((id) => this.roles[this.roleOf(id, side)].kind === "F") ?? ids[0];
      let w = 0, dd = 0;
      for (const id of ids) {
        const p = this.ents[this.roleOf(id, side)];
        if (!p.on || p.leaving) continue;
        const kind = this.roles[p.role].kind;
        let x: number, y: number;
        if (id === cid) { x = st.fx - 1.5 * sd; y = st.fy; }
        else if (kind === "D") { x = st.fx - 14 * sd; y = st.fy + (dd++ % 2 ? -9 : 9); }
        else { x = st.fx - 3 * sd; y = st.fy + (w++ % 2 ? -14 : 14); }
        out.set(p, [clamp(x, -RINK.goalLine + 2, RINK.goalLine - 2), clamp(y, -RINK.halfWidth + 3, RINK.halfWidth - 3)]);
        if (id === cid) this.centres.add(p);
      }
    }
    return out;
  }

  /** The linesman drops the puck: the faceoff is on. */
  private dropPuck(now: number) {
    const st = this.stop;
    if (!st) return;
    const places = this.formation(st);
    // anyone still well short of his place is put there (a long skate the dead time didn't cover)
    for (const [p, [x, y]] of places) {
      if (Math.hypot(p.x - x, p.y - y) > 10) { p.x = x; p.y = y; p.vx = 0; p.vy = 0; this.cutNext = true; }
      if (this.centres.has(p)) { p.h = p.x < st.fx ? 0 : 180; this.acts.set(this.roles[p.role].id, { act: Act.Faceoff, until: now + 0.4 }); }
    }
    this.puck = [st.fx, st.fy, 0];
    this.flight = null; this.loose = null; this.has = null;
    this.faceoffUntil = now + 0.4;
    this.lastDrop = now;
    this.stop = null;
  }

  /** A new set of skaters: those leaving head for the bench, those coming on start at the bench door. */
  private shift(side: "home" | "away", ids: number[], goalie: number | null) {
    const was = new Set([...this.onIce[side], ...(this.goalie[side] != null ? [this.goalie[side]!] : [])]);
    const now = new Set([...ids, ...(goalie != null ? [goalie] : [])]);
    for (const id of was) if (!now.has(id)) { const p = this.ent(id); if (p && p.on && !p.leaving) p.leaving = "bench"; }
    for (const id of now) {
      const r = this.roleOf(id, side);
      const p = this.ents[r];
      if (!p.on) {
        p.on = true; p.leaving = null;
        if (this.roles[r].kind === "G") { const d = this.dir(side, this.period); p.x = -RINK.goalLine * d + 4 * d; p.y = 0; }
        else { [p.x, p.y] = BENCH[side]; p.y -= 2; }
        p.vx = 0; p.vy = 0;
      } else p.leaving = null;
    }
    this.onIce[side] = ids;
    this.goalie[side] = goalie;
  }

  /** Plan a possession: how long it runs, who's meant to touch the puck when, how it gets into the zone, and the shot if there is one. */
  private newPlan(side: "home" | "away", start: number, rush: boolean) {
    const evs = this.evs;
    let end = this.end;
    let shot: Plan["shot"];
    for (let i = this.ev; i < evs.length; i++) {
      const e = evs[i];
      if (e.type === "possession") { end = this.showT[i]; break; }
      if (e.type === "faceoff") { end = this.stopAt.get(e) ?? this.showT[i]; break; }
      if ((e.type === "shot" || e.type === "goal") && this.sideOf(e.team) === side && !shot) {
        const id = e.type === "goal" ? e.scorer : e.shooter;
        const d = this.dir(side, e.period);
        const sx = e.x ?? 60, sy = e.y ?? 0;
        shot = { t: this.showT[i], id, x: sx * d, y: sy * d, result: e.type === "goal" ? "goal" : e.result };
      }
    }
    end = Math.max(end, start + 0.5);
    const d = this.dir(side, this.period);
    const seed = Math.round(start * 10);
    // a takeaway just now: its taker lifts the puck off the carrier's stick
    let taker: number | undefined;
    const c0 = this.evs[this.ev - 1]?.clock;
    for (let j = this.ev - 2; j >= 0 && this.evs[j].clock === c0; j--) { const e = this.evs[j]; if (e.type === "takeaway") { if (this.sideOf(e.team) === side) taker = e.byPlayer; break; } }
    const men = this.onIce[side].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G");
    const near = (x: number, y: number) => men.slice().sort((u, v) => Math.hypot(u.x - x, u.y - y) - Math.hypot(v.x - x, v.y - y))[0];
    const tk = taker != null ? this.ent(taker) : undefined;
    let first: Ent | undefined;
    if (this.has && this.has.side === side) first = this.has; // he has it already
    else if (tk && tk.on) first = tk;
    else if (start - this.lastDrop < 0.6 && !this.flight) {
      // a faceoff won: the centre draws it back to a defenceman
      const back = men.filter((p) => this.roles[p.role].kind === "D").sort((u, v) => Math.hypot(u.x - this.puck[0], u.y - this.puck[1]) - Math.hypot(v.x - this.puck[0], v.y - this.puck[1]))[0];
      first = back ?? near(this.puck[0], this.puck[1]);
      if (first) { const dist = Math.hypot(first.x - this.puck[0], first.y - this.puck[1]) || 1; this.loose = { vx: ((first.x - this.puck[0]) / dist) * Math.min(40, dist * 2.5), vy: ((first.y - this.puck[1]) / dist) * Math.min(40, dist * 2.5) }; }
    } else first = near(this.puck[0], this.puck[1]);
    // the other side had it with no takeaway: they gave it away (shot it round the boards in their end of the ice, else a pass astray)
    if (this.has && this.has.side !== side && !(first === tk && tk && this.has)) {
      const opp = this.has, od = -d;
      let tx: number, ty: number, sp: number;
      if (this.puck[0] * od > RINK.blueLine - 10) { tx = (RINK.halfLength - 3) * od; ty = (this.puck[1] >= 0 ? -1 : 1) * 30; sp = 60; } // around the boards
      else if (first) { tx = first.x + (hash(seed + 3) - 0.5) * 16; ty = first.y + (hash(seed + 4) - 0.5) * 16; sp = 45; } // picked off
      else { tx = 0; ty = 0; sp = 30; }
      const dist = Math.hypot(tx - this.puck[0], ty - this.puck[1]) || 1;
      this.loose = { vx: ((tx - this.puck[0]) / dist) * sp, vy: ((ty - this.puck[1]) / dist) * sp };
      this.acts.set(this.roles[opp.role].id, { act: Act.Pass, until: start + 0.3 });
      this.has = null;
    }
    const touches: Plan["touches"] = [];
    const ids = men.map((p) => this.roles[p.role].id);
    if (first) {
      let holder = this.roles[first.role].id;
      touches.push({ t: start, id: holder });
      const until = shot ? shot.t - 3 : end;
      let t = start + 2 + hash(seed + 2) * 1.4;
      let k = 3;
      // on a rush the carrier keeps it from the red line to the zone entry (a drop pass there would leave him offside)
      const rushT = rush ? Math.min(6, (end - start) * 0.6) : 0;
      const quiet: [number, number] = [start + rushT * 0.35, start + rushT + 0.8];
      while (t < until - 0.8) {
        if (rush && t >= quiet[0] && t < quiet[1]) { t = quiet[1]; continue; }
        const others = ids.filter((id) => id !== holder);
        if (!others.length) break;
        holder = others[Math.floor(hash(seed + k++) * others.length)];
        touches.push({ t, id: holder });
        t += 1.8 + hash(seed + k++) * 1.6;
      }
      if (shot && shot.id !== holder && this.onIce[side].includes(shot.id)) touches.push({ t: Math.max(start + 0.1, shot.t - 3), id: shot.id });
    }
    const inZone = this.puck[0] * d > RINK.blueLine;
    const room = !shot || shot.t - start > 13; // a dump-in and the battle for it take time
    const entry: Plan["entry"] = rush ? "rush" : inZone ? "zone" : room && hash(seed + 11) < 0.42 ? "dump" : "carry";
    const got = this.has && this.has.side === side ? start : null;
    this.plan = { team: side, start, end, rush, touches, ti: 1, ...(shot ? { shot } : {}), entry, got, g0: [this.puck[0], this.puck[1]], setAt: got != null && entry === "zone" ? start : null, dumped: false, chaser: first ? this.roles[first.role].id : null, ...(first === tk && tk ? { taker } : {}) };
  }

  // --- motion -----------------------------------------------------------------------------

  /** Where the man with the puck is taking it now (feet), or where the puck is while they go for it; dump: time to dump it in. */
  private anchor(now: number): { x: number; y: number; d: number; dump?: true } | null {
    const pl = this.plan;
    if (!pl) return null;
    const d = this.dir(pl.team, this.period);
    const seed = Math.round(pl.start * 10);
    // the shot: the shooter at his spot
    if (pl.shot && now >= pl.shot.t - 3 && now <= pl.shot.t + 0.4) return { x: pl.shot.x, y: pl.shot.y, d };
    if (pl.got == null || (pl.entry === "dump" && pl.dumped && pl.setAt == null)) return { x: this.puck[0], y: this.puck[1], d };
    const k = now - pl.got;
    const [x0, y0] = pl.g0;
    // picked up already in the zone (a rebound, a puck that came off the boards): straight into the set play, never back out
    if (pl.setAt == null && x0 * d > RINK.blueLine + 4) pl.setAt = pl.got;
    // the entry is paced to be done a few seconds before the shot (up to flat out)
    const avail = pl.shot ? pl.shot.t - 3.5 - pl.got : Infinity;
    const pace = (dist: number, easy: number) => Math.max(dist / 29, Math.min(dist / easy, Math.max(0.5, avail)));
    if (pl.setAt == null) {
      if (pl.entry === "rush" || pl.entry === "carry") {
        // up ice and over the blue line, into the middle (a rush) or down a lane (a carry-in)
        const x1 = (pl.entry === "rush" ? 72 : RINK.blueLine + 12) * d, y1 = pl.entry === "rush" ? (hash(seed) - 0.5) * 16 : (y0 >= 0 ? 1 : -1) * 20;
        const T = Math.max(0.8, pace(Math.hypot(x1 - x0, y1 - y0), pl.entry === "rush" ? 25 : 20));
        if (k < T) { const f = k / T; return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, d }; }
        pl.setAt = pl.got + T;
      } else if (pl.entry === "dump") {
        // carried to the red line, then fired in
        const x1 = 3 * d, T = Math.max(0.6, pace(Math.abs(x1 - x0), 20));
        if (k < T && (x1 - x0) * d > 0) { const f = k / T; return { x: x0 + (x1 - x0) * f, y: y0 * (1 - 0.3 * f), d }; }
        return { x: this.puck[0], y: this.puck[1], d, dump: true };
      } else pl.setAt = pl.got;
    }
    // set play: the puck works round the zone, easing from one spot to the next every few seconds (the carrier skates a curve, not a dart)
    // the half-wall, down low, the points, the other wall, behind the net, the high slot: a cycle round the zone
    const spots = [[66, 36], [86, 30], [34, 24], [34, -20], [64, -36], [88, -28], [95, -6], [58, 4]];
    const DWELL = 3.2, EASE = 1.4;
    const at = (now - (pl.setAt ?? now)) / DWELL + hash(seed + 5) * 7;
    const i = Math.floor(at) % spots.length, prev = (i + spots.length - 1) % spots.length;
    const f = Math.min(1, ((at - Math.floor(at)) * DWELL) / EASE), e = f * f * (3 - 2 * f);
    const sgn = hash(seed + 9) < 0.5 ? 1 : -1;
    const sx = spots[prev][0] + (spots[i][0] - spots[prev][0]) * e, sy = spots[prev][1] + (spots[i][1] - spots[prev][1]) * e;
    return { x: sx * d, y: sy * sgn, d };
  }

  private step(now: number) {
    const st = this.stop;
    const a = st ? null : this.anchor(now);
    const pl = this.plan;
    const holding = pl && this.has && this.has.side === pl.team ? this.has : undefined;
    const targets = new Map<Ent, [number, number]>();
    const rush = new Set<Ent>(); // going flat out (a hit, a loose puck): no easing into the spot

    if (pl && a) {
      const att = pl.team, def = att === "home" ? "away" : "home";
      const d = a.d;
      const net: [number, number] = [RINK.goalLine * d, 0]; // the net being attacked
      const side = Math.sign(a.y) || 1;
      const inZone = a.x * d > RINK.blueLine;
      // attackers
      const attackers = this.onIce[att].map((id) => this.ent(id)!).filter((p) => p && p.on && !p.leaving);
      const slots: [number, number][] = inZone
        ? [[33 * d, 22], [33 * d, -22], [84 * d, -3 * side], [64 * d, -20 * side]] // the defence on the points (just inside the blue line), the net front, the weak-side circle
        : [[a.x - 22 * d, 12], [a.x - 22 * d, -12], [a.x + 4 * d, 26 * (side || 1)], [a.x + 2 * d, -24 * (side || 1)]];
      const free = [...slots];
      // onside: nobody else crosses the blue line ahead of the puck
      const puckIn = this.puck[0] * d > RINK.blueLine;
      const onside = (t: [number, number]): [number, number] => (puckIn || t[0] * d < RINK.blueLine - 4 ? t : [(RINK.blueLine - 4) * d, t[1]]);
      for (const p of attackers) {
        if (p === holding) { targets.set(p, [a.x, a.y]); continue; }
        const kind = this.roles[p.role].kind;
        // defencemen take the point slots, forwards the rest
        const pool = kind === "D" ? free.slice(0, 2) : free.slice(2);
        const pick = (pool.length ? pool : free).sort((u, v) => Math.hypot(u[0] - p.x, u[1] - p.y) - Math.hypot(v[0] - p.x, v[1] - p.y))[0];
        if (pick) { free.splice(free.indexOf(pick), 1); targets.set(p, onside(pick)); }
        else targets.set(p, onside([a.x - 30 * d, (hash(p.role) - 0.5) * 30])); // a spare man trails the play
      }
      if (pl.shot && now >= pl.shot.t - 3 && now <= pl.shot.t) { const sh = this.ent(pl.shot.id); if (sh && sh.on && !sh.leaving && sh.side === att) targets.set(sh, [pl.shot.x, pl.shot.y]); }
      // defenders: goal-side of a man each (the nearest to their net first)
      const marks = attackers.map((p) => targets.get(p) ?? [p.x, p.y]).sort((u, v) => Math.hypot(u[0] - net[0], u[1]) - Math.hypot(v[0] - net[0], v[1]));
      const defenders = this.onIce[def].map((id) => this.ent(id)!).filter((p) => p && p.on && !p.leaving);
      const taken = new Set<number>();
      for (const p of defenders) {
        let best = -1, bd = Infinity;
        marks.forEach((m, i) => { if (taken.has(i)) return; const dist = Math.hypot(m[0] - p.x, m[1] - p.y); if (dist < bd) { bd = dist; best = i; } });
        if (best < 0) { targets.set(p, [net[0] - 12 * d, 0]); continue; }
        taken.add(best);
        const m = marks[best];
        targets.set(p, [m[0] + (net[0] - m[0]) * 0.22, m[1] + (0 - m[1]) * 0.22]);
      }
      // a loose puck (or a pass on its way): their man goes for it, and the nearest opponent comes to fight him for it
      const shotInAir = !!this.flight?.shot;
      // the shot's coming: the shooter heads for his spot, and the man nearest a loose puck gets it to him
      const shotSoon = !!pl.shot && now >= pl.shot.t - 3.2 && now < pl.shot.t;
      if (!this.has && shotSoon && pl.chaser === pl.shot!.id) {
        const tgt0 = this.flight ? [this.flight.to[0], this.flight.to[1]] : [this.puck[0], this.puck[1]];
        const mate = attackers.filter((p) => this.roles[p.role].kind !== "G" && this.roles[p.role].id !== pl.shot!.id).sort((u, v) => Math.hypot(u.x - tgt0[0], u.y - tgt0[1]) - Math.hypot(v.x - tgt0[0], v.y - tgt0[1]))[0];
        if (mate) pl.chaser = this.roles[mate.role].id;
      }
      if (!this.has && !shotInAir) {
        const ch = pl.chaser != null ? this.ent(pl.chaser) : undefined;
        const pv = this.loose ?? { vx: 0, vy: 0 };
        const tgt = this.flight ? this.flight.next ?? [this.flight.to[0], this.flight.to[1]] : [this.puck[0], this.puck[1]];
        const lead = (p: Ent): [number, number] => { const t = Math.min(1.2, Math.hypot(p.x - tgt[0], p.y - tgt[1]) / 28); return inRink(tgt[0] + pv.vx * t * 0.6, tgt[1] + pv.vy * t * 0.6, 1.5); };
        if (ch && ch.on && !ch.leaving) { targets.set(ch, lead(ch)); rush.add(ch); }
        const opp = defenders.filter((p) => this.roles[p.role].kind !== "G").sort((u, v) => Math.hypot(u.x - tgt[0], u.y - tgt[1]) - Math.hypot(v.x - tgt[0], v.y - tgt[1]))[0];
        if (opp && Math.hypot(opp.x - tgt[0], opp.y - tgt[1]) < 40) { targets.set(opp, lead(opp)); rush.add(opp); }
      }
      // a takeaway: the taker skates in on the carrier
      if (this.has && this.has.side !== att && pl.taker != null) {
        const tk = this.ent(pl.taker);
        if (tk && tk.on) { targets.set(tk, [this.has.x, this.has.y]); rush.add(tk); targets.set(this.has, [this.has.x, this.has.y]); }
      }
    }
    // goalies: square to the puck at the top of the crease
    for (const side of ["home", "away"] as const) {
      const g = this.goalie[side];
      if (g == null) continue;
      const p = this.ent(g)!;
      const d = this.dir(side, this.period);
      const nx = -RINK.goalLine * d;
      const ang = Math.atan2(this.puck[1], this.puck[0] - nx);
      const depth = 3.5;
      targets.set(p, [nx + Math.cos(ang) * depth, clamp(Math.sin(ang) * depth, -3.5, 3.5)]);
      if (Math.sign(Math.cos(ang)) !== Math.sign(d) && Math.abs(Math.cos(ang)) > 0.05) targets.set(p, [nx + d * 1.5, 0]);
    }
    // officials: the referees along the boards near play, the linesmen on the blue lines
    const px = this.puck[0];
    const ad = a?.d ?? 1;
    const off = [[clamp(px + 12 * ad, -82, 82), -39], [clamp(px - 45 * ad, -60, 60), 39], [clamp(px - 25 * ad, -27, 27), -41], [clamp(px - 50 * ad, -27, 27), 41]];
    for (let i = 0; i < 4; i++) targets.set(this.ents[i], off[i] as [number, number]);
    // a stoppage: coast to a stop (a goal's scorers celebrate), then everyone to his place for the faceoff
    const easy = new Set<Ent>(); // skating to a place they've seconds to reach: at the pace the time left calls for
    if (st) {
      if (now < st.form) {
        for (const p of this.ents) if (p.side !== "ref" && this.roles[p.role].kind !== "G") targets.delete(p);
        if (st.cause === "goal" && st.scorer != null) {
          const sc = this.ent(st.scorer);
          if (sc && sc.side !== "ref") {
            const side = sc.side;
            const spot: [number, number] = [clamp(sc.x + Math.sign(sc.x || 1) * 6, -RINK.goalLine + 6, RINK.goalLine - 6), clamp(sc.y + (sc.y >= 0 ? 10 : -10), -RINK.halfWidth + 4, RINK.halfWidth - 4)];
            targets.set(sc, spot);
            let k = 0;
            for (const id of this.onIce[side]) { const p = this.ent(id); if (p && p !== sc && p.on && !p.leaving) { const ang = (k++ / 4) * Math.PI * 2; targets.set(p, [spot[0] + Math.cos(ang) * 3, spot[1] + Math.sin(ang) * 3]); } }
          }
        }
      } else {
        for (const [p, tg] of this.formation(st)) { targets.set(p, tg); easy.add(p); }
        // the centres crouch over the dot for the last couple of seconds
        if (now > st.drop - 2.2) for (const p of this.centres) { const tg = targets.get(p)!; if (Math.hypot(tg[0] - p.x, tg[1] - p.y) < 3) this.acts.set(this.roles[p.role].id, { act: Act.Faceoff, until: st.drop + 0.2 }); }
      }
      // the linesman fetches the puck and skates it to the dot; his partner and the referees go to their places
      const L = this.ents[st.linesman];
      if (now >= st.start + 1.2 && !this.flight) {
        if (!st.fetched) {
          targets.set(L, inRink(this.puck[0], this.puck[1], 2)); rush.add(L);
          if (Math.hypot(L.x - this.puck[0], L.y - this.puck[1]) < 3) { st.fetched = true; this.loose = null; }
        } else { targets.set(L, [st.fx, st.fy + (st.fy >= 0 ? -3 : 3)]); if (Math.hypot(L.x - st.fx, L.y - st.fy) > 12) rush.add(L); else easy.add(L); }
      } else targets.delete(L);
      const other = this.ents[st.linesman === 2 ? 3 : 2];
      targets.set(other, [clamp(Math.sign(st.fx || 1) * RINK.blueLine, -27, 27), st.fy >= 0 ? -40 : 40]); easy.add(other);
      targets.set(this.ents[0], [clamp(st.fx + 18 * Math.sign(st.fx || 1), -82, 82), -39]); easy.add(this.ents[0]);
      targets.set(this.ents[1], [clamp(st.fx - 30 * Math.sign(st.fx || 1), -60, 60), 39]); easy.add(this.ents[1]);
    }
    // the shooter winds up just before the puck leaves his stick; a blocker steps into the lane
    const next = this.launches[0];
    if (next && next.at - now > 0) {
      const id = next.e.type === "goal" ? next.e.scorer : next.e.shooter;
      const wind = Math.abs(next.e.x ?? 60) < 60 ? 0.42 : 0.28; // a slap shot from the point takes longer to load
      if (next.at - now <= wind && this.acts.get(id)?.act !== Act.Shoot) this.acts.set(id, { act: Act.Shoot, until: next.at + 0.35 });
      if (next.e.type === "shot" && next.e.result === "block" && next.at - now <= 1.2) {
        const b = this.blockerFor(next.e), sh = this.ent(id);
        if (b && sh) {
          const d = this.dir(this.sideOf(next.e.team), this.period);
          const lane = inRink(sh.x + (RINK.goalLine * d - sh.x) * 0.3, sh.y * 0.7, 2);
          targets.set(b, lane); rush.add(b);
          if (next.at - now < 0.5) this.acts.set(this.roles[b.role].id, { act: Act.Save, until: next.at + 0.5 });
        }
      }
    }
    // hits: the hitter goes and gets his man (if he's anywhere near), and knocks him off his line
    if (st) for (const h of this.hitQ) { if (!h.done && h.at < st.drop + 2) h.at = st.drop + 2 + hash(h.by) * 4; }
    if (!st) {
      for (const h of this.hitQ) {
        if (h.done) continue;
        if (now > h.at + 1.5) { h.done = true; this.tally.hits++; continue; }
        if (now < h.at - 2.5) continue;
        const H = this.ent(h.by), V = this.ent(h.on);
        if (!H || !V || !H.on || !V.on || H.leaving || V.leaving) { h.done = true; continue; }
        const dist = Math.hypot(V.x - H.x, V.y - H.y);
        if (dist > 65) { if (now >= h.at) { h.done = true; this.tally.hits++; } continue; }
        targets.set(H, [V.x + V.vx * 0.2, V.y + V.vy * 0.2]); rush.add(H);
        if (now >= h.at - 0.9 && V !== this.has) targets.set(V, [V.x + V.vx * 0.15, V.y + V.vy * 0.15]);
        if (dist < 3.4) {
          // contact: he's knocked away, the hitter stops short
          const ux = (V.x - H.x) / (dist || 1), uy = (V.y - H.y) / (dist || 1);
          V.vx += ux * 10; V.vy += uy * 10;
          const vs = Math.hypot(V.vx, V.vy); if (vs > 30) { V.vx *= 30 / vs; V.vy *= 30 / vs; }
          H.vx *= 0.35; H.vy *= 0.35;
          this.acts.set(h.by, { act: Act.Check, until: now + 0.5 });
          h.done = true; this.tally.hits++; this.tally.landed++;
          if (this.has === V && pl && V.side !== pl.team) { /* he keeps it: the engine says the possession goes on */ }
        }
      }
      if (this.hitQ.length > 40) this.hitQ = this.hitQ.filter((h) => !h.done);
    }
    // onside: nobody of theirs but the man with the puck crosses the blue line ahead of it (whatever else he's up to)
    if (pl && a) {
      const d = a.d;
      if (this.puck[0] * d <= RINK.blueLine + 3) { // until it's clearly in (a carrier stickhandling along the line doesn't count)
        for (const id of this.onIce[pl.team]) {
          const p = this.ent(id); const tg = p ? targets.get(p) : undefined;
          if (!p || !tg || p === this.has || tg[0] * d < RINK.blueLine - 6) continue;
          if (!this.has && this.puck[0] * d > RINK.blueLine && pl.chaser === this.roles[p.role].id) continue; // going for a puck that's in: that's fine
          if (pl.shot && now >= pl.shot.t - 3 && this.roles[p.role].id === pl.shot.id) continue; // the shooter, on his way to his spot (the puck's coming to him)
          targets.set(p, [(RINK.blueLine - 6) * d, tg[1]]);
        }
      }
    }
    // leaving for the bench or the box
    for (const p of this.ents) {
      if (!p.on || !p.leaving || p.side === "ref") continue;
      if (pl && pl.taker != null && pl.got == null && this.roles[p.role].id === pl.taker) continue; // he takes the puck first
      const dest = p.leaving === "bench" ? BENCH[p.side] : BOX[p.side];
      targets.set(p, dest);
      if (Math.hypot(dest[0] - p.x, dest[1] - p.y) < 2.5) { p.on = false; p.leaving = null; }
    }

    // move everyone toward their target: a top speed, a limit on acceleration, slowing on arrival
    const frozen = now < this.faceoffUntil;
    for (const p of this.ents) {
      if (!p.on) continue;
      const tg = targets.get(p);
      let dvx = 0, dvy = 0;
      let acc = p.vmax > 20 ? 20 : 12;
      if (st && !tg) acc = 7; // coasting to a stop after the whistle
      if (tg && !frozen) {
        const dx = tg[0] - p.x, dy = tg[1] - p.y;
        const dist = Math.hypot(dx, dy);
        // at a stoppage they skate to their places at the pace the time left calls for (a goalie a long way off hurries)
        const cap = st && easy.has(p) ? clamp((dist / Math.max(0.6, st.drop - 1.2 - now)) * 1.3, 5, Math.max(p.vmax, 24)) : p.side === "ref" && rush.has(p) ? 28 : p.vmax;
        const want = rush.has(p) ? Math.min(cap, Math.max(dist * 3, 8)) : Math.min(cap, Math.sqrt(2 * acc * 0.8 * dist), dist * 3); // brake in time to stop at the spot (unless going flat out)
        dvx = (dist > 0.01 ? (dx / dist) * want : 0) - p.vx;
        dvy = (dist > 0.01 ? (dy / dist) * want : 0) - p.vy;
      } else { dvx = -p.vx; dvy = -p.vy; }
      const dv = Math.hypot(dvx, dvy), lim = acc * DT;
      if (dv > lim) { dvx *= lim / dv; dvy *= lim / dv; }
      p.vx += dvx; p.vy += dvy;
      p.x += p.vx * DT; p.y += p.vy * DT;
      if (!p.leaving && p.side !== "ref") [p.x, p.y] = inRink(p.x, p.y, 1.5);
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 3) p.h = (Math.atan2(p.vy, p.vx) * 180) / Math.PI;
      else p.h = (Math.atan2(this.puck[1] - p.y, this.puck[0] - p.x) * 180) / Math.PI;
      const role = this.roles[p.role];
      const special = role.id >= 0 ? this.acts.get(role.id) : undefined;
      p.act = p.leaving === "box" ? Act.Box : p.leaving === "bench" ? Act.Bench : special && special.until >= now ? special.act : sp > 6 ? Act.Skate : Act.Glide;
    }

    // the puck: carried, passed, shot, loose (at a stoppage, in the linesman's hand on his way to the dot)
    this.movePuck(now, a?.dump ?? false);
    if (st && !this.flight && st.fetched) {
      const L = this.ents[st.linesman];
      const hand = inRink(L.x + 0.8, L.y, 0.3);
      if (now > st.drop - 0.35) {
        st.toss ??= [this.puck[0], this.puck[1]];
        const k = clamp(1 - (st.drop - now) / 0.35, 0, 1);
        this.puck = [st.toss[0] + (st.fx - st.toss[0]) * k, st.toss[1] + (st.fy - st.toss[1]) * k, Math.max(0, 3.2 * (1 - k))];
      } else this.puck = [hand[0], hand[1], 3.2];
    }
  }

  /** Who blocks a shot: the man the engine names if he's out there, else the defender nearest the shooter. */
  private blockerFor(e: Extract<GameEvent, { type: "shot" }>): Ent | undefined {
    const named = e.blocker != null ? this.ent(e.blocker) : undefined;
    if (named && named.on && !named.leaving) return named;
    const def = this.sideOf(e.team) === "home" ? "away" : "home";
    const sh = this.ent(e.shooter);
    return this.onIce[def].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving).sort((u, v) => (sh ? Math.hypot(u.x - sh.x, u.y - sh.y) - Math.hypot(v.x - sh.x, v.y - sh.y) : 0))[0];
  }

  /** The puck is loose with this velocity (feet a second). */
  private letGo(vx: number, vy: number) { this.has = null; this.loose = { vx, vy }; }

  /** A shot leaves the stick: where it goes, and what happens to it there. */
  private shoot(now: number, l: (typeof this.launches)[number]) {
    const e = l.e;
    const side = this.sideOf(e.team), d = this.dir(side, e.period);
    const id = e.type === "goal" ? e.scorer : e.shooter;
    const result = e.type === "goal" ? ("goal" as const) : e.result;
    const shooter = this.ent(id);
    if (shooter) this.acts.set(id, { act: Act.Shoot, until: now + 0.35 });
    // off his stick if he has it, else from wherever the puck is (a one-timer, a loose puck whacked at)
    const nearStick = shooter && Math.hypot(shooter.x - this.puck[0], shooter.y - this.puck[1]) < 6;
    const from: [number, number] = nearStick && shooter ? [shooter.x + Math.cos((shooter.h * Math.PI) / 180) * 1.5, shooter.y + Math.sin((shooter.h * Math.PI) / 180) * 1.5] : [this.puck[0], this.puck[1]];
    this.has = null; this.loose = null;
    const g = this.goalie[side === "home" ? "away" : "home"];
    const ge = g != null ? this.ent(g) : undefined;
    const seed = Math.round(now * 10) + id;
    let to: [number, number, number];
    let then: { vx: number; vy: number } | undefined, hold: number | undefined, next: [number, number] | undefined;
    if (result === "goal") { to = [90.5 * d, (hash(seed) - 0.5) * 4.5, 0.3 + hash(seed + 1) * 3]; hold = now + 1.2; }
    else if (result === "save") {
      to = ge ? [ge.x, ge.y, 1 + hash(seed) * 2] : [88 * d, 0, 1];
      if (ge) this.acts.set(this.roles[ge.role].id, { act: Act.Save, until: now + 0.6 });
      if (l.whistle === "frozen") hold = now + 1.2; // covered
      else {
        // a rebound: to the man who takes the rebound shot, else kicked out into the slot or to the corner
        const reb = this.launches[0];
        if (reb && reb.e.rebound && reb.at - now < 1.2) {
          const rd = this.dir(this.sideOf(reb.e.team), reb.e.period);
          next = inRink((reb.e.x ?? 80) * rd, (reb.e.y ?? 0) * rd, 2);
        } else {
          const ang = Math.PI + (hash(seed + 2) - 0.5) * 2.4; // out, away from the net, either side
          const sp = 18 + hash(seed + 3) * 22;
          then = { vx: Math.cos(ang) * sp * d, vy: Math.sin(ang) * sp };
        }
        this.tally.rebounds++;
      }
    } else if (result === "miss") {
      const yw = (hash(seed) < 0.5 ? 1 : -1) * (4 + hash(seed + 2) * 9);
      if (l.whistle === "out") to = [(RINK.halfLength - 1) * d, yw, 6]; // over the glass
      else {
        // wide: it carries on to the end boards and rims round behind the net
        to = [(RINK.goalLine + 3) * d, yw, hash(seed + 3) * 2];
        const dx = to[0] - from[0], dy = to[1] - from[1], dist = Math.hypot(dx, dy) || 1;
        then = { vx: (dx / dist) * 60, vy: (dy / dist) * 60 };
        this.tally.rims++;
      }
    } else {
      // blocked: off the man in the lane
      const b = e.type === "shot" ? this.blockerFor(e) : undefined;
      to = b ? [b.x - Math.cos((b.h * Math.PI) / 180) * -0.5, b.y, 0.6] : [from[0] + (89 * d - from[0]) * 0.25, from[1] * 0.75, 0.2];
      const ang = (hash(seed + 4) - 0.5) * 3.4;
      then = { vx: -Math.cos(ang) * 22 * d, vy: Math.sin(ang) * 22 };
      this.tally.blocks++;
    }
    const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
    this.flight = { from, to, t0: now, t1: now + Math.max(0.12, dist / 130), shot: true, ...(hold != null ? { hold } : {}), ...(then ? { then } : {}), ...(next ? { next } : {}) };
    this.flightEnd = this.flight.hold ?? this.flight.t1;
  }

  private movePuck(now: number, dump: boolean) {
    const pl = this.plan;
    this.carry = -1;
    if (this.flight) {
      const f = this.flight;
      if (now <= f.t1) {
        const k = (now - f.t0) / (f.t1 - f.t0);
        this.puck = [f.from[0] + (f.to[0] - f.from[0]) * k, f.from[1] + (f.to[1] - f.from[1]) * k, f.to[2] * Math.sin(Math.PI * Math.min(1, k)) * 0.6 + f.to[2] * k * 0.4];
        return;
      }
      this.puck = [f.to[0], f.to[1], f.to[2]];
      if (f.hold != null && now < f.hold) return; // covered by the goalie, in the net, over the glass
      this.flight = null;
      if (this.puck[2] > 3) this.puck = [...inRink(this.puck[0], this.puck[1], 3), 0]; // out of play: a new puck at the boards
      this.puck[2] = 0;
      if (f.next) {
        // kicked out to the rebound
        const dist = Math.hypot(f.next[0] - this.puck[0], f.next[1] - this.puck[1]);
        this.flight = { from: [this.puck[0], this.puck[1]], to: [f.next[0], f.next[1], 0], t0: now, t1: now + Math.max(0.15, dist / 60) };
        return;
      }
      this.loose = f.then ? { ...f.then } : { vx: 0, vy: 0 };
      return;
    }
    const launch = this.launches.length && now >= this.launches[0].at - 1e-9 ? this.launches.shift()! : null;
    if (launch) { this.shoot(now, launch); return; }
    if (pl && this.has && this.has.side === pl.team && pl.got != null) {
      // a dump-in: fired into the corner, round the boards
      if (dump && pl.entry === "dump" && !pl.dumped) {
        const d = this.dir(pl.team, this.period);
        const ty = (this.puck[1] >= 0 ? -1 : 1) * (hash(pl.start) < 0.5 ? 1 : -1) * 32, tx = (RINK.halfLength - 6) * d;
        const dist = Math.hypot(tx - this.puck[0], ty - this.puck[1]) || 1;
        this.acts.set(this.roles[this.has.role].id, { act: Act.Pass, until: now + 0.3 });
        this.letGo(((tx - this.puck[0]) / dist) * 75, ((ty - this.puck[1]) / dist) * 75);
        pl.dumped = true;
        // the forechecker nearest where it'll end up goes after it
        const fw = this.onIce[pl.team].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind === "F");
        const goTo = fw.sort((u, v) => Math.hypot(u.x - tx, u.y - ty) - Math.hypot(v.x - tx, v.y - ty))[0];
        pl.chaser = goTo ? this.roles[goTo.role].id : pl.chaser;
        this.tally.dumps++;
      } else {
        // bearing down on the blue line he keeps it (a drop pass there leaves him offside): passes wait till he's in
        const d = this.dir(pl.team, this.period);
        const nearLine = this.puck[0] * d > RINK.blueLine - 16 && this.puck[0] * d < RINK.blueLine + 2 && this.has.vx * d > 4;
        // the shot's coming and someone else has it: it goes to the shooter
        if (!nearLine && pl.shot && now >= pl.shot.t - 3 && now < pl.shot.t - 0.5 && this.roles[this.has.role].id !== pl.shot.id && !(pl.entry === "dump" && pl.setAt == null)) {
          const sh = this.ent(pl.shot.id);
          if (sh && sh.on && !sh.leaving) pl.touches.splice(pl.ti, 0, { t: now, id: pl.shot.id });
        }
        // passes: to the next man meant to have it (aimed where he'll be)
        while (!nearLine && pl.ti < pl.touches.length && pl.touches[pl.ti].t <= now) {
          const tc = pl.touches[pl.ti];
          const tgt = this.ent(tc.id);
          // in the zone, never a pass back out to a man still outside the line (it'd put the rest offside): it waits for him to come in
          if (tgt && tgt.on && this.puck[0] * d > RINK.blueLine && tgt.x * d < RINK.blueLine + 2 && now - tc.t < 2) break;
          pl.ti++;
          if (!tgt || !tgt.on || tgt.leaving || tgt === this.has || (pl.entry === "dump" && pl.setAt == null)) continue;
          const dist0 = Math.hypot(tgt.x - this.puck[0], tgt.y - this.puck[1]);
          const T = Math.max(0.15, dist0 / 90);
          const to = inRink(tgt.x + tgt.vx * T, tgt.y + tgt.vy * T, 2);
          this.acts.set(this.roles[this.has.role].id, { act: Act.Pass, until: now + 0.3 });
          this.has = null;
          const dx = to[0] - this.puck[0], dy = to[1] - this.puck[1], dist = Math.hypot(dx, dy) || 1;
          this.flight = { from: [this.puck[0], this.puck[1]], to: [to[0], to[1], 0], t0: now, t1: now + T, then: { vx: (dx / dist) * 12, vy: (dy / dist) * 12 } };
          pl.chaser = tc.id;
          return;
        }
      }
    } else if (pl) {
      while (pl.ti < pl.touches.length && pl.touches[pl.ti].t <= now) pl.ti++; // the touches that came up while nobody of theirs had it
    }
    // a takeaway: the taker lifts it off the carrier's stick (or the carrier gives it up if he never gets there)
    if (pl && this.has && this.has.side !== pl.team) {
      const tk = pl.taker != null ? this.ent(pl.taker) : undefined;
      if (tk && tk.on && Math.hypot(tk.x - this.has.x, tk.y - this.has.y) < 3.2) {
        this.acts.set(pl.taker!, { act: Act.Check, until: now + 0.4 });
        this.has = tk; pl.got = now; pl.g0 = [this.puck[0], this.puck[1]]; if (pl.entry === "zone") pl.setAt = now;
        this.tally.steals++;
      } else if (!tk || !tk.on || now > pl.start + 3) {
        const c = pl.chaser != null ? this.ent(pl.chaser) : undefined;
        const dx = (c?.x ?? 0) - this.puck[0], dy = (c?.y ?? 0) - this.puck[1], dist = Math.hypot(dx, dy) || 1;
        this.letGo((dx / dist) * 35, (dy / dist) * 35);
      }
    }
    if (this.has && (this.has.leaving || !this.has.on)) {
      const mates = pl ? this.onIce[pl.team].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G") : [];
      const m = mates.sort((u, v) => Math.hypot(u.x - this.puck[0], u.y - this.puck[1]) - Math.hypot(v.x - this.puck[0], v.y - this.puck[1]))[0];
      const dx = (m?.x ?? this.puck[0]) - this.puck[0], dy = (m?.y ?? this.puck[1]) - this.puck[1], dist = Math.hypot(dx, dy) || 1;
      this.letGo((dx / dist) * Math.min(35, dist * 2), (dy / dist) * Math.min(35, dist * 2));
      if (pl && m) pl.chaser = this.roles[m.role].id;
    }
    if (this.has) {
      const r = (this.has.h * Math.PI) / 180;
      this.puck = [this.has.x + Math.cos(r) * 1.6, this.has.y + Math.sin(r) * 1.6, 0];
      [this.puck[0], this.puck[1]] = inRink(this.puck[0], this.puck[1], 0.3);
      this.carry = this.has.role;
      return;
    }
    // loose: it slides, slows, and comes off the boards (round the corners)
    if (this.loose) {
      const L = this.loose;
      let sp = Math.hypot(L.vx, L.vy);
      if (sp > 0) { const nsp = Math.max(0, sp - 9 * DT); L.vx *= nsp / sp; L.vy *= nsp / sp; sp = nsp; }
      let x = this.puck[0] + L.vx * DT, y = this.puck[1] + L.vy * DT;
      const [cx, cy] = inRink(x, y, 0.2);
      if (cx !== x || cy !== y) {
        // the boards: the normal from where it went to where it's kept
        let nx = cx - x, ny = cy - y; const n = Math.hypot(nx, ny) || 1; nx /= n; ny /= n;
        const vn = L.vx * nx + L.vy * ny;
        if (vn < 0) { L.vx -= 1.55 * vn * nx; L.vy -= 1.55 * vn * ny; L.vx *= 0.9; L.vy *= 0.9; }
        x = cx; y = cy;
      }
      this.puck = [x, y, 0];
    }
    // the man going for it gets it (in a dump-in, after a battle along the boards with the man who came to fight him for it)
    if (pl && !this.stop) {
      const psp = this.loose ? Math.hypot(this.loose.vx, this.loose.vy) : 0;
      const mine = this.onIce[pl.team].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G");
      const ch = pl.chaser != null ? this.ent(pl.chaser) : undefined;
      const reach = (p: Ent) => Math.hypot(p.x - this.puck[0], p.y - this.puck[1]) < 2.4 && psp < 55;
      const tk = pl.taker != null && pl.got == null && now < pl.start + 3 ? this.ent(pl.taker) : undefined; // a takeaway: it's his to pick up
      const by = tk ? (reach(tk) ? tk : undefined) : ch && mine.includes(ch) && reach(ch) ? ch : mine.find(reach);
      if (by) {
        const fight = pl.entry === "dump" && pl.dumped && pl.setAt == null
          ? this.onIce[pl.team === "home" ? "away" : "home"].map((id) => this.ent(id)).find((q) => q && q.on && this.roles[q.role].kind !== "G" && Math.hypot(q.x - this.puck[0], q.y - this.puck[1]) < 5)
          : undefined;
        if (fight && this.battle < 1.2) {
          // they lean on each other along the boards, sticks in, before he comes out with it
          if (this.battle === 0) this.tally.battles++;
          this.battle += DT;
          this.acts.set(this.roles[by.role].id, { act: Act.Check, until: now + 0.25 });
          this.acts.set(this.roles[fight.role].id, { act: Act.Check, until: now + 0.25 });
          if (this.loose) { this.loose.vx *= 0.5; this.loose.vy *= 0.5; }
          return;
        }
        this.battle = 0;
        this.has = by; this.loose = null;
        if (pl.taker != null && this.roles[by.role].id === pl.taker && pl.got == null) this.tally.steals++; // picked off
        if (pl.got == null) { pl.got = now; pl.g0 = [this.puck[0], this.puck[1]]; if (pl.entry === "zone") pl.setAt = now; }
        if (pl.entry === "dump" && pl.dumped && pl.setAt == null) pl.setAt = now;
        this.carry = by.role;
      }
    }
  }
}

/** The whole game at once (for checks and short games). */
export function choreograph(s: ChoreoSetup): { roles: Role[]; frames: Frame[] } {
  const c = new Choreographer(s);
  const frames = c.advanceTo(c.length + 1);
  return { roles: c.roles, frames };
}
