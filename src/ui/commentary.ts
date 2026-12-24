/**
 * What the commentary calls, and when: one booth for both views. It reads the game as the playback reveals it (never what's
 * still to come), picks the moments worth a word, and a line for each from the script (commentaryLines.ts). The 2D rink
 * writes the line out (Captions.tsx); the 3D view says it (commentaryVoice.ts), if there's a clip of it.
 *
 *  - a goal is called once it's in the net, a save once the puck gets there, a period once the puck's dropped;
 *  - a bigger call cuts a smaller one off, and a smaller one is let go if it would be old news by the time there's room;
 *  - the line that fits and was used longest ago is the one that's used, so they come round as seldom as they can.
 *
 * There are two in the booth. The other one (commentaryTalk.ts) adds a word after some of the calls, and the two of them
 * chat while play's stopped: about how the game's going, or the season it's part of. Any call that matters cuts them off.
 */
import type { GameEvent } from "../engine/sim/events.ts";
import { boxAt } from "../engine/sim/penaltyBox.ts";
import { shotDistance } from "../engine/sim/shotLoc.ts";
import { SCRIPT, lineId, type Moment, type Line, type Needs } from "./commentaryLines.ts";
import { CHATS, REACTIONS, chatId, reactId, type Subject, type Turn } from "./commentaryTalk.ts";
import type { Topic } from "./leagueTalk.ts";

type Of<T extends GameEvent["type"]> = Extract<GameEvent, { type: T }>;
/** Whom a line's about: players by id, clubs by their letters. */
export interface Who { scorer?: number; shooter?: number; goalie?: number; offender?: number; other?: number; passer?: number; club?: string; opp?: string; n?: number }
/** A moment to call: which lines would fit it, and what's true of it. */
export interface Call { moments: Moment[]; needs: Needs[]; /** only lines that suit a man on his own */ one?: boolean; who: Who; score: [home: number, away: number]; big: number; keep: number; /** show seconds to wait first (the puck's on its way) */ wait: number; /** wait for the puck to be dropped */ drop?: true; /** how likely the other one is to add a word */ react?: number }
/** A line on the air, and whose: the one calling the play, or the other one talking. */
export interface OnAir { id: string; by: Turn["by"]; moment?: Moment; say: string; text: string; club?: string; big: number; from: number; until: number }

/** How big a call is: the bigger cuts the smaller off. `keep` is how long, in seconds, it's worth waiting for room. */
const BIG = { save: 1, talk: 2, penalty: 3, period: 4, goal: 6, cup: 7 } as const;
const HOLD: Record<number, number> = { 1: 0.5, 2: 4, 3: 3, 4: 6, 6: 6, 7: 20 };
/** How big talk is: a word after a big call, or after a small one, and a chat. On paper a save doesn't cut a chat off (it'd be a question with no answer); out loud it does. */
const AFTER = { big: 2, small: 1 } as const, CHAT = { written: 2, aloud: 0.5 } as const;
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
        return [this.call(e.penaltyShot ? ["save"] : m, e.penaltyShot ? BIG.period : BIG.save, { shooter: e.shooter, goalie: e.goalie, club: this.other(e.team), opp: e.team }, { needs, one: e.penaltyShot, wait: FLIGHT, react: e.penaltyShot ? 0 : 0.35 })];
      }
      case "penalty": {
        if (e.kind === "misconduct" || e.kind === "instigator" || e.kind === "awarded") return [];
        if (this.penAt === e.clock) return []; // several at one whistle: one call
        const who: Who = { offender: e.offender, other: e.with, club: e.team, opp: this.other(e.team) };
        if (e.kind === "fight") { this.penAt = e.clock; return [this.call(["fight"], BIG.penalty, who, { react: 1 })]; }
        if (e.kind === "ps") { this.penAt = e.clock; return [this.call(["ps"], BIG.period, who)]; }
        const same = all.filter((x): x is Of<"penalty"> => x.type === "penalty" && x.clock === e.clock);
        if (e.offsetting || same.some((x) => x.kind === "fight" || x.team !== e.team) || e.kind === "bench") return []; // (nobody's power play, or nobody's penalty: the play-by-play has it)
        this.penAt = e.clock;
        const box = boxAt(all, e.clock).filter((p) => p.counts), mine = box.filter((p) => p.team === e.team).length, short = mine > box.length - mine;
        if (e.kind === "major" || e.kind === "double") return short ? [this.call(["penalty.big"], BIG.penalty, who, { react: 1 })] : [this.call(["penalty"], BIG.penalty, who)];
        return [this.call(["penalty"], BIG.penalty, who, { needs: [...(e.minutes === 2 ? ["minor" as const] : []), ...(short ? ["short" as const] : []), ...(margin <= 1 ? ["tight" as const] : [])], react: 0.5 })];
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
        if (cup) return [this.call(["cup"], BIG.cup, { club: cup, opp: this.other(cup) }, { react: 1, ...(this.otWon ? { big: BIG.goal, keep: HOLD[BIG.cup] } : {}) })]; // (after the overtime winner's own line, not over it)
        if (this.shootout) return [this.call(["so.win"], BIG.goal, who, { react: 1 })];
        if (this.otWon) return [];
        return [this.call([margin === 1 && e.clock - this.leadFrom >= 120 ? "final.close" : "final"], BIG.goal, who, { react: 1, needs: onGoal(all, e.winner) > onGoal(all, this.other(e.winner)) ? ["better"] : [] })];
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
    const who: Who = { scorer: g.scorer, goalie: g.goalie, passer: g.assists[0], club: g.team, opp: this.other(g.team) };
    const ties = mine + 1 === theirs, leads = mine === theirs, tipped = g.shotType === "tip" || g.shotType === "deflected" || g.shotType === "wrap";
    const needs: Needs[] = []; if (!tipped) needs.push("clean"); if (g.x != null && shotDistance({ x: g.x, y: g.y ?? 0 }) <= 15) needs.push("close");
    if (!tipped && g.danger === "low") needs.push("soft"); if (g.danger === "high") needs.push("prime"); needs.push(g.assists.length ? "set" : "solo"); if (mine + 1 - theirs >= 3) needs.push("far");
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
    const one = !!g.penaltyShot && g.period <= 3, out = [this.call(one ? ["goal"] : m, BIG.goal, who, { needs, one, react: one ? 0 : 1 })];
    if (n === 3) out.push(this.call(["hat"], BIG.period, who, { keep: 12, react: 1 }));
    return out;
  }
}

/** Whether there's time to say it at this speed: a voice always talks at its own, so the faster the game the less it says. */
export function sayable(c: Call, speed: number): boolean {
  if (speed <= 2) return true;
  if (speed <= 4) return c.big >= BIG.penalty;
  return c.big >= BIG.goal || c.moments[0] === "hat" || c.moments[0].startsWith("end"); // goals, and how a period or the game ends
}

/** Shots on goal so far. */
const onGoal = (all: readonly GameEvent[], team: string) => all.filter((e) => (e.type === "goal" || (e.type === "shot" && e.result === "save")) && e.team === team).length;

/** What there is to talk about in a game as it stands, from what's been shown of it. */
export function subjects(all: readonly GameEvent[], clubs: Clubs, league: readonly Topic[] = []): Topic[] {
  const out: Topic[] = [], tris = [clubs.home, clubs.away], other = (t: string) => (t === clubs.home ? clubs.away : clubs.home);
  const add = (subject: Subject, club?: string, more: Who = {}) => out.push({ subject, who: { ...(club ? { club, opp: other(club) } : {}), ...more } });
  const goals: Record<string, number> = { [clubs.home]: 0, [clubs.away]: 0 }, sog = { ...goals }, down = { ...goals }, by = new Map<number, number>(), stopped = new Map<number, { n: number; team: string }>(), here = new Set<number>(), inNet: Record<string, number> = {};
  let from = 0, period = 1, clock = 0, between = 0, minors = 0, hits = 0, pair = -1;
  for (const e of all) {
    clock = e.clock;
    if (e.type === "periodStart") { from = e.clock; period = e.period; } else if (e.type === "periodEnd") between = e.period; else if (e.type === "faceoff") between = 0;
    else if (e.type === "hit") hits++; else if (e.type === "penalty") { if (!e.kind) minors++; } else if (e.type === "lineChange") for (const id of e.ids ?? []) here.add(id);
    else if (e.type === "shot" && e.result === "save") { sog[e.team]++; const g = stopped.get(e.goalie) ?? { n: 0, team: other(e.team) }; g.n++; stopped.set(e.goalie, g); inNet[g.team] = e.goalie; }
    else if (e.type === "goal") { goals[e.team]++; sog[e.team]++; const o = other(e.team), n = (by.get(e.scorer) ?? 0) + 1; down[o] = Math.max(down[o], goals[e.team] - goals[o]); by.set(e.scorer, n); if (n === 2) pair = e.scorer; }
  }
  if (period > 3) return out; // (overtime: nobody's chatting)
  if (between === 3) { add("breakOt"); return out; }
  if (between === 1) add("break1"); if (between === 2) add("break2");
  const [h, a] = tris.map((t) => goals[t]), margin = Math.abs(h - a), ahead = h > a ? clubs.home : clubs.away, into = clock - from, later = period > 1 || between > 0;
  if (h + a === 0) { if (!later && into < 480) add("start"); if (later || into >= 720) add("scoreless"); }
  else if (later && margin === 0) add("even");
  if (period === 3 && margin === 1 && into < LAST_FIVE) add("close");
  if (period === 3 && margin === 1 && into >= LAST_FIVE && into < 1020) add("late", ahead);
  if (later && margin === 2) add("two", ahead);
  if (later && margin >= 3) add("far", ahead);
  for (const t of tris) {
    const o = other(t);
    if (down[t] >= 2 && goals[t] >= goals[o]) add("back", t);
    if (later && sog[t] - sog[o] >= 12 && goals[t] <= goals[o] && inNet[o] != null) add("shots", t, { goalie: inNet[o] });
    const g = inNet[t] != null ? stopped.get(inNet[t]) : undefined; if (g && g.n >= 24 && goals[o] - goals[t] < 3) add("goalie", t, { goalie: inNet[t], n: g.n });
  }
  if ((between === 1 || (period === 2 && into < 300)) && sog[tris[0]] + sog[tris[1]] <= 15) add("quiet");
  if (h + a >= 7) add("goals");
  if (minors >= 7) add("box");
  if (hits >= 28 && hits / clock > 46 / 3600) add("hits");
  if (pair >= 0 && by.get(pair) === 2) add("pair", undefined, { scorer: pair });
  return [...out, ...league.filter((x) => x.subject !== "leader" || here.has(x.who.scorer!))]; // (he's dressed tonight)
}

/** The least time between chats: in real seconds, and on the show's clock. */
const QUIET = { real: 25, show: 150 } as const;

/** Decides when the two of them get talking, and about what: once a game on any subject, and seldom enough that it's welcome. */
export class Talker {
  private done = new Set<Subject>(); private real = -Infinity; private show = -Infinity;
  constructor(private clubs: Clubs, private league: readonly Topic[] = [], private rnd: () => number = Math.random, private last = used, private can: (id: string) => boolean = () => true) {}
  next(all: readonly GameEvent[], now: number, show: number): Chat | null {
    if (now - this.real < QUIET.real || (show - this.show < QUIET.show && show >= this.show)) return null;
    const fit = subjects(all, this.clubs, this.league).filter((t) => !this.done.has(t.subject)).flatMap((t) => CHATS[t.subject].chats.map((turns, i) => ({ t, turns, id: chatId(t.subject, i) }))).filter((x) => this.can(x.id));
    if (!fit.length) { this.real = now - QUIET.real + 2; return null; } // (nothing to say: look again in a little while)
    // the longest unused, but the last minutes won't keep
    const key = (x: (typeof fit)[number]) => (this.last.get(x.id) ?? -1) - (x.t.subject === "late" ? 1e6 : 0) + this.rnd();
    const got = fit.map((x) => ({ x, k: key(x) })).sort((p, q) => p.k - q.k)[0].x;
    this.last.set(got.id, turn++); this.done.add(got.t.subject); this.real = now; this.show = show;
    return { id: got.id, turns: got.turns, who: got.t.who };
  }
}
export interface Chat { id: string; turns: readonly Turn[]; who: Who }

/** The lines used, and when: kept from game to game while the page is open. */
const used = new Map<string, number>(); let turn = 0;

/** A line for a call: of those that fit, one of the longest unused, and sooner one about this very goal than one for any. */
export function pickLine(c: Call, rnd: () => number = Math.random, last = used, can: (id: string) => boolean = () => true, script: Partial<Record<Moment, { lines: Line[] }>> = SCRIPT): { id: string; moment: Moment; i: number } | null {
  const name = script === REACTIONS ? reactId : (id: string) => id;
  const fit = c.moments.flatMap((moment) => (script[moment]?.lines ?? []).map((line, i) => ({ id: name(lineId(moment, i)), moment, i, line }))).filter(({ id, line }) => {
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
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const CLUB_WORDS = new Set(["club", "opp", "home", "away", "standing"]);

/** A caption with its names in. */
export function fill(cap: string, c: Pick<Call, "who" | "score">, n: Names): string {
  const { who } = c, [h, a] = c.score, home = who.club === n.home, my = home ? h : a, their = home ? a : h;
  const standing = h === a ? (h === 0 ? "No score" : `Tied, ${h} to ${a}`) : `${Math.max(h, a)} to ${Math.min(h, a)} for ${n.club(h > a ? n.home : n.away)}`;
  const words: Record<string, string> = {
    scorer: who.scorer != null ? n.player(who.scorer) : "", shooter: who.shooter != null ? n.player(who.shooter) : "", goalie: who.goalie != null ? n.player(who.goalie) : "",
    offender: who.offender != null ? n.player(who.offender) : "", other: who.other != null ? n.player(who.other) : "his man",
    passer: who.passer != null ? n.player(who.passer) : "", n: who.n != null ? NUMBERS[who.n] ?? String(who.n) : "",
    club: who.club ? n.club(who.club) : "", opp: who.opp ? n.club(who.opp) : "", home: n.club(n.home), away: n.club(n.away), score: `${my} to ${their}`, standing,
  };
  // (a sentence starts with a capital; a man called van Riemsdyk keeps his own way of writing it)
  return cap.replace(/\{(\w+)\}/g, (_, k: string, at: number) => { const w = words[k] ?? ""; return CLUB_WORDS.has(k) && (at === 0 || /[.!?]\s+$/.test(cap.slice(0, at))) ? w.charAt(0).toUpperCase() + w.slice(1) : w; });
}

/** How long a caption stays up, in seconds: long enough to read twice. */
export const readFor = (text: string, big: number) => Math.min(6, Math.max(big >= BIG.goal ? 3.4 : 2.2, 1 + text.length * 0.042));

/** Who's on the air. Times are in real seconds that stand still while the game's paused. */
export class Booth {
  on: OnAir | null = null; private queue: { c: Call; at: number }[] = []; private rest: Omit<OnAir, "from" | "until">[] = []; // what follows from what's on: the other one's word on it, or the rest of a chat
  constructor(private names: Names, private lasts: (line: { id: string; text: string }, big: number) => number = (l, big) => readFor(l.text, big), private rnd: () => number = Math.random, private last?: Map<string, number>, private can?: (id: string) => boolean) {}

  add(calls: readonly Call[], now: number) { for (const c of calls) this.queue.push({ c, at: now }); }
  clear() { this.on = null; this.queue = []; this.rest = []; }
  private put(x: Omit<OnAir, "from" | "until">, now: number) { return (this.on = { ...x, from: now, until: now + this.lasts({ id: x.id, text: x.text }, x.big) }); }
  /** The two of them start a chat. Out loud it's one clip; written, a turn at a time. */
  chat(c: Chat, score: Call["score"], now: number, aloud = false): OnAir {
    const turns = c.turns.map((t, i) => ({ id: aloud ? c.id : `${c.id}.${i + 1}`, by: t.by, say: t.say, text: fill(t.cap, { who: c.who, score }, this.names), club: t.by === "call" && /\{(club|opp)\}/.test(t.cap) ? (t.cap.includes("{club}") ? c.who.club : c.who.opp) : undefined, big: aloud ? CHAT.aloud : CHAT.written }));
    this.rest = aloud ? [] : turns.slice(1); return this.put(turns[0], now);
  }

  /** Move on to `now`, and say who's on. */
  step(now: number): OnAir | null {
    if (this.on && now >= this.on.until) this.on = null;
    this.queue = this.queue.filter((q) => now - q.at <= q.c.keep);
    if (!this.on && this.rest.length && !this.queue.some((q) => q.c.big > this.rest[0].big)) return this.put(this.rest.shift()!, now);
    if (!this.queue.length) return this.on;
    // the biggest waiting: the first of them if there are two (of two saves, the last)
    const top = Math.max(...this.queue.map((q) => q.c.big)), tops = this.queue.filter((q) => q.c.big === top), next = top === BIG.save ? tops[tops.length - 1] : tops[0];
    if (this.on && !(next.c.big > this.on.big)) return this.on;
    this.queue = this.queue.filter((q) => q !== next && !(q.at <= next.at && q.c.big < BIG.talk));
    const got = pickLine(next.c, this.rnd, this.last, this.can); if (!got) return this.on;
    const line = SCRIPT[got.moment].lines[got.i], text = fill(line.cap, next.c, this.names);
    const word = next.c.react && this.rnd() < next.c.react ? pickLine(next.c, this.rnd, this.last, this.can, REACTIONS) : null, more = word && REACTIONS[word.moment]!.lines[word.i];
    this.rest = more ? [{ id: word.id, by: "talk", moment: word.moment, say: more.say, text: fill(more.cap, next.c, this.names), big: next.c.big >= BIG.period ? AFTER.big : AFTER.small }] : [];
    return this.put({ id: got.id, by: "call", moment: got.moment, say: line.say, text, club: next.c.who.club, big: next.c.big }, now);
  }
}
