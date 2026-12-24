/**
 * What the commentary calls, and when: one booth for both views. It reads the game as the playback reveals it (never what's
 * still to come), picks the moments worth a word, and a line for each from the script (commentaryLines.ts). The 2D rink
 * writes the line out (Captions.tsx); the 3D view says it (commentaryVoice.ts), if there's a clip of it.
 *
 *  - a goal is called once it's in the net, a save once the puck gets there, a period once the puck's dropped;
 *  - a bigger call cuts a smaller one off, and a smaller one is let go if it would be old news by the time there's room;
 *  - the line that fits and was used longest ago is the one that's used, so they come round as seldom as they can.
 */
import type { GameEvent } from "../engine/sim/events.ts";
import { boxAt } from "../engine/sim/penaltyBox.ts";
import { shotDistance } from "../engine/sim/shotLoc.ts";
import { SCRIPT, lineId, type Moment, type Needs } from "./commentaryLines.ts";

type Of<T extends GameEvent["type"]> = Extract<GameEvent, { type: T }>;
/** Whom a line's about: players by id, clubs by their letters. */
export interface Who { scorer?: number; shooter?: number; goalie?: number; offender?: number; other?: number; club?: string; opp?: string }
/** A moment to call: which lines would fit it, and what's true of it. */
export interface Call { moments: Moment[]; needs: Needs[]; /** only lines that suit a man on his own */ one?: boolean; who: Who; score: [home: number, away: number]; big: number; keep: number; /** show seconds to wait first (the puck's on its way) */ wait: number; /** wait for the puck to be dropped */ drop?: true }
/** A line on the air. */
export interface OnAir { id: string; moment: Moment; say: string; text: string; club?: string; big: number; from: number; until: number }

/** How big a call is: the bigger cuts the smaller off. `keep` is how long, in seconds, it's worth waiting for room. */
const BIG = { save: 1, talk: 2, penalty: 3, period: 4, goal: 6, cup: 7 } as const;
const HOLD: Record<number, number> = { 1: 0.5, 2: 4, 3: 3, 4: 6, 6: 6, 7: 20 };
/** Show seconds from a shot leaving the stick to the save. */
const FLIGHT = 0.5;
const LATE = 1080, LAST_FIVE = 900;

export interface Clubs { home: string; away: string }

/** Reads a game's events as they're revealed, and says what's worth calling. No clock and no chance in it: the same game gives the same calls. */
export class Caller {
  private seen = 0; private score: [number, number] = [0, 0]; private goals = new Map<number, number>();
  private periodFrom = 0; private leadFrom = 0; private lastShot: { clock: number; saved: boolean; team: string } | null = null; private penAt = -1; private shootout = false; private otWon = false;
  constructor(private clubs: Clubs, private from = 0 /* the game clock a game was picked up at: what's before it was called at the time */) {}
  /** Whether this is still the game it's been reading. */
  follows(revealed: readonly GameEvent[]) { return revealed.length >= this.seen; }
  get count() { return this.seen; }

  /** The calls for whatever's new; `cup`: whoever wins this one wins the Cup, and this is who won it. */
  read(revealed: readonly GameEvent[], cup?: string | null): Call[] {
    const out: Call[] = [];
    for (; this.seen < revealed.length; this.seen++) { const e = revealed[this.seen], c = this.one(e, revealed, cup); if (!(this.from > 0 && e.clock <= this.from)) out.push(...c); }
    return out;
  }
  /** Overtime's over and settled nothing. */
  shootoutNext(): Call { return this.call(["so"], BIG.period); }
  private other(t: string) { return t === this.clubs.home ? this.clubs.away : this.clubs.home; }
  private call(moments: Moment[], big: number, who: Who = {}, more: Partial<Call> = {}): Call { return { moments, needs: [], who, score: [...this.score], big, keep: HOLD[big], wait: 0, ...more }; }

  private one(e: GameEvent, all: readonly GameEvent[], cup?: string | null): Call[] {
    const [h, a] = this.score, margin = Math.abs(h - a), into = e.clock - this.periodFrom;
    switch (e.type) {
      case "goal": return this.goal(e, into);
      case "shot": {
        const last = this.lastShot; this.lastShot = { clock: e.clock, saved: e.result === "save", team: e.team };
        if (e.result !== "save" || (e.danger !== "high" && !e.penaltyShot)) return [];
        const late = margin <= 1 && ((e.period === 3 && into >= LAST_FIVE) || e.period > 3);
        const m: Moment[] = ["save"]; if (e.rebound) m.push("save.rebound"); if (e.rush) m.push("save.rush"); if (late) m.push("save.late");
        const needs: Needs[] = []; if (margin <= 1) needs.push("tight"); if (e.x != null && shotDistance({ x: e.x, y: e.y ?? 0 }) <= 15) needs.push("close");
        if (e.rebound && last?.saved && last.team === e.team && e.clock - last.clock < 8) needs.push("again");
        return [this.call(e.penaltyShot ? ["save"] : m, e.penaltyShot ? BIG.period : BIG.save, { shooter: e.shooter, goalie: e.goalie, club: this.other(e.team), opp: e.team }, { needs, one: e.penaltyShot, wait: FLIGHT })];
      }
      case "penalty": {
        if (e.kind === "misconduct" || e.kind === "instigator" || e.kind === "awarded") return [];
        if (this.penAt === e.clock) return []; // several at one whistle: one call
        const who: Who = { offender: e.offender, other: e.with, club: e.team, opp: this.other(e.team) };
        if (e.kind === "fight") { this.penAt = e.clock; return [this.call(["fight"], BIG.penalty, who)]; }
        if (e.kind === "ps") { this.penAt = e.clock; return [this.call(["ps"], BIG.period, who)]; }
        const same = all.filter((x): x is Of<"penalty"> => x.type === "penalty" && x.clock === e.clock);
        if (e.offsetting || same.some((x) => x.kind === "fight" || x.team !== e.team) || e.kind === "bench") return []; // (nobody's power play, or nobody's penalty: the play-by-play has it)
        this.penAt = e.clock;
        const box = boxAt(all, e.clock).filter((p) => p.counts), mine = box.filter((p) => p.team === e.team).length, short = mine > box.length - mine;
        if (e.kind === "major" || e.kind === "double") return short ? [this.call(["penalty.big"], BIG.penalty, who)] : [this.call(["penalty"], BIG.penalty, who)];
        return [this.call(["penalty"], BIG.penalty, who, { needs: [...(e.minutes === 2 ? ["minor" as const] : []), ...(short ? ["short" as const] : [])] })];
      }
      case "periodStart":
        this.periodFrom = e.clock; this.lastShot = null;
        return [this.call([e.period === 1 ? "p1" : e.period === 2 ? "p2" : e.period === 3 ? "p3" : "ot"], BIG.talk, {}, { drop: true })];
      case "periodEnd": {
        if (e.period === 1) return [this.call(["end1"], BIG.period)];
        if (e.period === 2) return [this.call(["end2"], BIG.period)];
        return e.period === 3 && margin === 0 ? [this.call(["end3.tied"], BIG.period)] : [];
      }
      case "shootout":
        this.shootout = true;
        return [e.scored ? this.call(["goal"], BIG.period, { scorer: e.shooter, goalie: e.goalie, club: e.team, opp: this.other(e.team) }, { one: true })
          : this.call(["save"], BIG.period, { shooter: e.shooter, goalie: e.goalie, club: this.other(e.team), opp: e.team }, { one: true })];
      case "gameEnd": {
        const who: Who = { club: e.winner, opp: this.other(e.winner) };
        if (cup) return [this.call(["cup"], BIG.cup, { club: cup, opp: this.other(cup) }, this.otWon ? { big: BIG.goal, keep: HOLD[BIG.cup] } : {})]; // (after the overtime winner's own line, not over it)
        if (this.shootout) return [this.call(["so.win"], BIG.goal, who)];
        if (this.otWon) return [];
        return [this.call([margin === 1 && e.clock - this.leadFrom >= 120 ? "final.close" : "final"], BIG.goal, who)];
      }
    }
    return [];
  }

  private goal(g: Of<"goal">, into: number): Call[] {
    const home = g.team === this.clubs.home, [h, a] = this.score, mine = home ? h : a, theirs = home ? a : h;
    this.score = home ? [h + 1, a] : [h, a + 1]; this.lastShot = null;
    const n = (this.goals.get(g.scorer) ?? 0) + 1; this.goals.set(g.scorer, n);
    if (mine === theirs || mine + 1 === theirs) this.leadFrom = g.clock; // (who leads has changed)
    if (g.awarded) return []; // (nobody shot it)
    const who: Who = { scorer: g.scorer, goalie: g.goalie, club: g.team, opp: this.other(g.team) };
    const ties = mine + 1 === theirs, leads = mine === theirs, tipped = g.shotType === "tip" || g.shotType === "deflected" || g.shotType === "wrap";
    const needs: Needs[] = []; if (!tipped) needs.push("clean"); if (g.x != null && shotDistance({ x: g.x, y: g.y ?? 0 }) <= 15) needs.push("close");
    let m: Moment[];
    if (g.period > 3) { m = ["goal.ot"]; this.otWon = true; }
    else if (g.emptyNet) m = ["goal.empty"];
    else if (g.period === 3 && into >= LATE && (ties || leads)) m = ["goal.late"];
    else if (g.strength === "PK") m = ["goal.sh"];
    else {
      m = ["goal"];
      if (leads) m.push(mine === 0 ? "goal.open" : "goal.lead"); else if (ties) m.push("goal.tie");
      if (g.strength === "PP") m.push("goal.pp"); if (g.rebound) m.push("goal.rebound"); if (g.rush) m.push("goal.rush");
      if (g.shotType === "slap") m.push("goal.slap"); if (g.shotType === "tip" || g.shotType === "deflected") m.push("goal.tip");
    }
    const one = !!g.penaltyShot && g.period <= 3, out = [this.call(one ? ["goal"] : m, BIG.goal, who, { needs, one })];
    if (n === 3) out.push(this.call(["hat"], BIG.period, who, { keep: 12 }));
    return out;
  }
}

/** Whether there's time to say it at this speed: a voice always talks at its own, so the faster the game the less it says. */
export function sayable(c: Call, speed: number): boolean {
  if (speed <= 2) return true;
  if (speed <= 4) return c.big >= BIG.penalty;
  return c.big >= BIG.goal || c.moments[0] === "hat" || c.moments[0].startsWith("end"); // goals, and how a period or the game ends
}

/** The lines used, and when: kept from game to game while the page is open. */
const used = new Map<string, number>(); let turn = 0;

/** A line for a call: of those that fit, one of the longest unused, and sooner one about this very goal than one for any. */
export function pickLine(c: Call, rnd: () => number = Math.random, last = used, can: (id: string) => boolean = () => true): { id: string; moment: Moment; i: number } | null {
  const fit = c.moments.flatMap((moment) => SCRIPT[moment].lines.map((line, i) => ({ id: lineId(moment, i), moment, i, line }))).filter(({ id, line }) => {
    if (!can(id)) return false;
    const n = line.needs ?? [];
    return c.one ? n.includes("one") : n.every((x) => x === "one" || c.needs.includes(x));
  });
  if (!fit.length) return null;
  const plain = c.moments[0], age = (x: { id: string }) => last.get(x.id) ?? -1;
  // (the plain ones wait a little longer for their turn, and what's never been used goes first)
  const order = fit.map((x) => ({ x, k: age(x) + (x.moment === plain && c.moments.length > 1 ? 2 : 0) + rnd() * 1.5 })).sort((p, q) => p.k - q.k);
  const got = order[0].x; last.set(got.id, turn++);
  return { id: got.id, moment: got.moment, i: got.i };
}

export interface Names { player: (id: number) => string; club: (tri: string) => string; home: string; away: string }
const CLUB_WORDS = new Set(["club", "opp", "home", "away", "standing"]);

/** A caption with its names in. */
export function fill(cap: string, c: Pick<Call, "who" | "score">, n: Names): string {
  const { who } = c, [h, a] = c.score, home = who.club === n.home, my = home ? h : a, their = home ? a : h;
  const standing = h === a ? (h === 0 ? "No score" : `Tied, ${h} to ${a}`) : `${Math.max(h, a)} to ${Math.min(h, a)} for ${n.club(h > a ? n.home : n.away)}`;
  const words: Record<string, string> = {
    scorer: who.scorer != null ? n.player(who.scorer) : "", shooter: who.shooter != null ? n.player(who.shooter) : "", goalie: who.goalie != null ? n.player(who.goalie) : "",
    offender: who.offender != null ? n.player(who.offender) : "", other: who.other != null ? n.player(who.other) : "his man",
    club: who.club ? n.club(who.club) : "", opp: who.opp ? n.club(who.opp) : "", home: n.club(n.home), away: n.club(n.away), score: `${my} to ${their}`, standing,
  };
  // (a sentence starts with a capital; a man called van Riemsdyk keeps his own way of writing it)
  return cap.replace(/\{(\w+)\}/g, (_, k: string, at: number) => { const w = words[k] ?? ""; return CLUB_WORDS.has(k) && (at === 0 || /[.!?]\s+$/.test(cap.slice(0, at))) ? w.charAt(0).toUpperCase() + w.slice(1) : w; });
}

/** How long a caption stays up, in seconds: long enough to read twice. */
export const readFor = (text: string, big: number) => Math.min(6, Math.max(big >= BIG.goal ? 3.4 : 2.2, 1 + text.length * 0.042));

/** Who's on the air. Times are in real seconds that stand still while the game's paused. */
export class Booth {
  on: OnAir | null = null; private queue: { c: Call; at: number }[] = [];
  constructor(private names: Names, private lasts: (line: { id: string; text: string }, big: number) => number = (l, big) => readFor(l.text, big), private rnd: () => number = Math.random, private last?: Map<string, number>, private can?: (id: string) => boolean) {}

  add(calls: readonly Call[], now: number) { for (const c of calls) this.queue.push({ c, at: now }); }
  clear() { this.on = null; this.queue = []; }

  /** Move on to `now`, and say who's on. */
  step(now: number): OnAir | null {
    if (this.on && now >= this.on.until) this.on = null;
    this.queue = this.queue.filter((q) => now - q.at <= q.c.keep);
    if (!this.queue.length) return this.on;
    // the biggest waiting: the first of them if there are two (of two saves, the last)
    const top = Math.max(...this.queue.map((q) => q.c.big)), tops = this.queue.filter((q) => q.c.big === top), next = top === BIG.save ? tops[tops.length - 1] : tops[0];
    if (this.on && !(next.c.big > this.on.big)) return this.on;
    this.queue = this.queue.filter((q) => q !== next && !(q.at <= next.at && q.c.big < BIG.talk));
    const got = pickLine(next.c, this.rnd, this.last, this.can); if (!got) return this.on;
    const line = SCRIPT[got.moment].lines[got.i], text = fill(line.cap, next.c, this.names);
    this.on = { id: got.id, moment: got.moment, say: line.say, text, club: next.c.who.club, big: next.c.big, from: now, until: now + this.lasts({ id: got.id, text }, next.c.big) };
    return this.on;
  }
}
