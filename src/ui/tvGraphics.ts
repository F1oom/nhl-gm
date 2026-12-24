/**
 * What the 3D view's broadcast graphics say, and when (drawn by Broadcast.tsx). One big graphic is up at a time:
 *
 *  - the pre-game show: the lineups and the matchup to watch (pregame.ts);
 *  - the start of the game: the two clubs, their records and who's in goal;
 *  - a goal: the scorer as the crowd celebrates, then, after the replay, the assists with him;
 *  - penalties: who, for what and how long (a fight's or a scrum's once it's been broken up);
 *  - a goal under review: whether it counts, and what a failed challenge costs;
 *  - a period break and the end: goals by period, and shots;
 *  - a penalty shot and a shootout: who's shooting on whom, then how it went (nothing while he's on his way in);
 *  - a timeout: whose;
 *  - the Cup won: the final, the champions, and the name of each man who has it over his head.
 *
 * Times are on the show's clock (useMatchPlayback), so a pause holds a graphic and 1× (real time) gives each one its seconds.
 * Faster than that, the stoppages go by quickly: a goal's graphic then stays as long as play is held on it, and
 * past 4× only the goals, the shootout, a coached game's intermissions and the final are shown.
 */
import type { GameEvent } from "../engine/sim/events.ts";
import type { ShootoutView, Stoppage } from "./useMatchPlayback.ts";
import { DEAD, PS, SHOOTOUT } from "../engine/choreo/choreo.ts";
import { CUP } from "../engine/choreo/cup.ts";
import { REVIEW_LABEL } from "../engine/sim/review.ts";
import { pregameGraphic, type PregameGraphic, type PregameShow } from "./pregame.ts";
import type { StadiumForUnity } from "../engine/stadiums.ts";

export type GoalEvent = Extract<GameEvent, { type: "goal" }>;
export type PenaltyEvent = Extract<GameEvent, { type: "penalty" }>;

/** What the score bar shows. */
export interface ScoreBug { period: number; remaining: number; shots: { home: number; away: number }; pp: { tri: string; left: number } | null; so?: ShootoutView | null; skaters: { home: number; away: number }; done: boolean }

/** A replay sent to Unity: when it runs on the show's clock, and what the graphic says. */
export interface Sent { from: number; to: number; title: string; line: string; tri?: string; goal?: GoalEvent }

/** The season up to tonight, for a game that counts: each club's record, and the players' totals before it. */
export interface SeasonSoFar { playoffs: boolean; venue?: string /* where it's played, when that isn't the home club's arena */; outdoor?: StadiumForUnity; records: Record<string, string>; captains?: Record<string, number>; players: Record<number, { g: number; a: number }>; goalies: Record<number, string> }

export type Graphic =
  | { kind: "matchup"; key: string }
  | { kind: "goal"; key: string; goal: GoalEvent; assists: boolean }
  | { kind: "penalties"; key: string; pens: PenaltyEvent[] }
  | { kind: "board"; key: string; after: number; final: boolean }
  | { kind: "shot"; key: string; title: string; team: string; shooter: number; line: string; text?: string }
  | { kind: "pregame"; key: string; g: Exclude<PregameGraphic, { kind: "matchup" }> }
  | { kind: "words"; key: string; title: string; team?: string; text: string; line?: string };

export interface Moment {
  show: number; speed: number; period: number; clock: number; done: boolean;
  revealed: readonly GameEvent[]; stoppage: Stoppage | null; stopAt: number; // when play stopped, on the show's clock
  goal: GoalEvent | null; // play is held on it now
  last: { goal: GoalEvent; at: number } | null; // the last goal, and when it counted
  introAt: number | null; // when the picture first came up for this game (null: joined part-way)
  sent: readonly Sent[]; so: ShootoutView | null;
  pregame?: { show: PregameShow; at: number /* seconds into it */ } | null; // the show before the game
  cup?: { winner: string; at: number /* seconds since the horn */; hands: readonly number[] } | null; // the Cup's just been won: whose hands it goes to
  home: string; away: string; short: (tri: string) => string; full?: (tri: string) => string; name: (id: number) => string;
}

export const periodName = (p: number) => (p === 1 ? "1st" : p === 2 ? "2nd" : p === 3 ? "3rd" : p === 4 ? "OT" : `${p - 3}OT`);
export const mmss = (s: number) => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };
/** "1st period", "overtime", "2nd overtime". */
export const periodWords = (p: number) => (p <= 3 ? `${periodName(p)} period` : p === 4 ? "overtime" : `${p - 3 === 2 ? "2nd" : p - 3 === 3 ? "3rd" : `${p - 3}th`} overtime`);

/** "of the 1st", or just "in" for overtime (the title says that): after a goal's time. */
export const ofPeriod = (p: number) => (p <= 3 ? `of the ${periodName(p)}` : p === 4 ? "in" : `of the ${periodWords(p)}`);

/** The replay running now. */
export const replayNow = (sent: readonly Sent[], show: number) => sent.find((x) => show >= x.from && show < x.to);

/** The penalties called at this stoppage. */
export const pensNow = (revealed: readonly GameEvent[], clock: number): PenaltyEvent[] => {
  const out: PenaltyEvent[] = [];
  for (let j = revealed.length - 1; j >= 0 && revealed[j].clock >= clock; j--) { const e = revealed[j]; if (e.type === "penalty") out.unshift(e); }
  return out;
};

/** A video review at this stoppage, as a graphic: the goal taken back, or a coach's challenge that failed and what it cost. */
export function reviewNow(m: Pick<Moment, "revealed" | "clock" | "short" | "name">): Extract<Graphic, { kind: "words" }> | null {
  for (let j = m.revealed.length - 1; j >= 0 && m.revealed[j].clock >= m.clock; j--) {
    const e = m.revealed[j];
    if (e.type !== "review") continue;
    const by = e.by === "league" ? "The league" : m.short(e.team), key = `review-${e.clock}`, what = REVIEW_LABEL[e.kind];
    if (e.overturned) return { kind: "words", key, title: "No goal", team: e.team, text: e.by === "league" ? "Taken back on a league review" : `${by} win the challenge`, line: `${what.charAt(0).toUpperCase()}${what.slice(1)}. ${m.name(e.scorer)}’s goal doesn’t count` };
    const pen = pensNow(m.revealed, m.clock).find((p) => p.kind === "bench" && p.team === e.team);
    return { kind: "words", key, title: "The goal stands", team: e.team, text: `${by} lose the challenge`, line: `Reviewed for ${what}${pen ? `. Delay of game, ${pen.minutes} minutes` : ""}` };
  }
  return null;
}

/** The big graphic that's up now, if any. */
export function graphicNow(m: Moment): Graphic | null {
  const { show, speed, stoppage: s, sent } = m, live = speed <= 1;
  const goalUp = (goal: GoalEvent, assists: boolean): Graphic => ({ kind: "goal", key: `goal-${goal.clock}-${assists}`, goal, assists });

  if (show < 0) {
    const p = m.pregame && pregameGraphic(m.pregame.show, m.pregame.at);
    return !p ? null : p.g.kind === "matchup" ? { kind: "matchup", key: p.key } : { kind: "pregame", key: p.key, g: p.g };
  }
  if (m.so && !m.done) {
    const so = m.so, c = so.current;
    if (so.phase === "intro") return { kind: "words", key: "so-intro", title: "Shootout", text: `${m.short(m.away)} and ${m.short(m.home)}` };
    if (so.phase === "outro") return { kind: "words", key: "so-outro", title: "Shootout", team: so.winner, text: `${m.short(so.winner ?? m.home)} win it` };
    if (c && c.scored == null && c.at > SHOOTOUT.go + 0.6) return null; // he's on his way: nothing over it
    if (c && c.scored != null && c.at > SHOOTOUT.release + 5) return null;
    if (c) return { kind: "shot", key: `so-${c.round}-${c.team}-${c.scored ?? "n"}`, title: `Shootout, round ${c.round}`, team: c.team, shooter: c.shooter, line: c.scored == null ? `On ${m.name(c.goalie)}` : c.scored ? "Scores" : `Stopped by ${m.name(c.goalie)}` };
    return null;
  }
  if (m.cup) {
    const { winner: team, at, hands } = m.cup, laps = CUP.laps;
    if (m.goal) return goalUp(m.goal, true); // (won in overtime)
    if (at < 1) return null;
    const champions = (key: string): Graphic => ({ kind: "words", key, title: "Stanley Cup champions", team, text: m.full?.(team) ?? m.short(team) });
    if (at < 8.5) return { kind: "board", key: "final", after: m.period, final: true };
    if (at >= 9.5 && at < CUP.line - 0.5) return champions("cup-won");
    const has = (k: number, title: string, line: string): Graphic | null => (hands[k] == null ? null : { kind: "shot", key: `cup-${k}`, title, team, shooter: hands[k], line });
    if (at >= CUP.lift + 1.4 && at < laps[0] + 3) return has(0, "Stanley Cup champions", "First to lift it");
    if (at >= laps[1] + 1.2 && at < laps[1] + 6.5) return has(1, "The Stanley Cup", `Handed on by ${m.name(hands[0])}`);
    if (at >= laps[2] + 1.2 && at < laps[2] + 6.5) return has(2, "The Stanley Cup", `Handed on by ${m.name(hands[1])}`);
    return at >= CUP.posed + 1 ? champions("cup-photo") : null;
  }
  if (replayNow(sent, show)) return null; // its own label says what it is

  // a goal: the scorer until the replay, then the assists with him until the faceoff
  const l = m.last;
  if (live && l && s && (s.cause === "goal" || s.cause === "penaltyShot")) {
    const r = sent.find((x) => x.goal === l.goal), d = show - l.at;
    if (d >= 0.5 && d < 4.9) return goalUp(l.goal, false);
    const failed = reviewNow(m); // a challenge that failed: the assists make room for it
    if (r && show >= r.to + 0.5 && show < r.to + (failed ? 3.7 : 7.2)) return goalUp(l.goal, true);
    if (failed && r && show >= r.to + 3.7) return failed;
    if (m.done && (d < 0.5 || (r && show < r.to + 0.5))) return null; // an overtime winner: the final waits for its replay
  } else if (m.goal) return goalUp(m.goal, true);
  if (m.done) return { kind: "board", key: "final", after: m.period, final: true };

  if (s?.cause === "penaltyShot" && s.ps) {
    // the foul, then who's going in on whom, then how it went
    const ps = s.ps, t = show - ps.start, by = { kind: "shot", title: "Penalty shot", team: s.team ?? m.home, shooter: ps.shooter } as const;
    if (t < PS.go - 1) return { ...by, key: "ps-foul", line: `Hauled down by ${m.name(ps.fouler)}, ${ps.infraction.toLowerCase()}` };
    if (t >= PS.go + 0.8 && t < PS.release) return null; // (nothing over the attempt)
    if (t < PS.release) return { ...by, key: "ps-on", line: `On ${m.name(ps.goalie)}` };
    if (t < PS.release + (ps.scored ? 0.6 : 5)) return { ...by, key: "ps-done", line: ps.scored ? "Scores" : `Stopped by ${m.name(ps.goalie)}` };
    return null;
  }
  // a game you're coaching waits at the intermission: the board, at any speed
  const board = (after: number): Graphic => ({ kind: "board", key: `after-${after}`, after, final: false });
  if (!s) {
    for (let j = m.revealed.length - 1; j >= 0; j--) { const e = m.revealed[j]; if (e.type === "periodEnd") return board(e.period); if (e.type !== "coach" && e.type !== "note" && e.type !== "lineChange") break; }
  }
  if (speed > 6) return null;

  // the start of the game: as the clubs line up, and gone by the opening faceoff
  if (m.introAt != null && m.introAt < DEAD.period - 3 && show < DEAD.period - 0.3 && m.period === 1 && s?.cause === "period" && show >= m.introAt + 0.4 && show < m.introAt + 8.4 * Math.max(1, speed)) return { kind: "matchup", key: "matchup" };

  // a period break: once the highlights have run
  if (s?.cause === "period" && m.period > 1) {
    if (sent.some((x) => x.from > show && x.from < show + 2.5)) return null; // more highlights to come
    const from = Math.max(m.stopAt + 0.4, ...sent.filter((x) => x.from >= m.stopAt && x.to <= show).map((x) => x.to + 0.4));
    return show >= from && (!live || show < from + 7.2) ? board(m.period - 1) : null;
  }
  if (!s) return null;

  // a goal under review (at 1× a goal that stands has had its turn, above)
  const review = speed <= 6 && !(live && s.cause === "goal") ? reviewNow(m) : null;
  if (review && show >= m.stopAt + 0.7 && (!live || show < m.stopAt + 8.7)) return review;

  // penalties
  if (s.cause !== "goal") {
    const pens = pensNow(m.revealed, m.clock), since = show - m.stopAt, from = s.cause === "fight" ? 34 : s.cause === "scrum" ? 11 : 0.7;
    if (pens.length && since >= from && (!live || since < from + 8)) return { kind: "penalties", key: `pen-${m.clock}`, pens };
  }
  // a timeout, once anything else has had its turn
  if (s.timeout && show >= s.timeout.from && (!live || show < s.timeout.from + 9)) return { kind: "words", key: `timeout-${m.clock}`, title: "Timeout", team: s.timeout.team, text: `${m.short(s.timeout.team)} take their timeout`, line: "Each club gets one a game" };
  return null;
}

/** The score bar's tab while play is dead: why. */
export function whistleNow(m: Moment): string | null {
  const s = m.stoppage;
  if (!s || m.speed > 16 || replayNow(m.sent, m.show)) return null;
  if (s.timeout && m.show >= s.timeout.from) return `Timeout, ${m.short(s.timeout.team)}`;
  const who = s.team ? `, ${m.short(s.team)}` : "";
  switch (s.cause) {
    case "fight": return "Fight";
    case "scrum": return "Scrum at the net";
    case "frozen": return "Goalie covers the puck";
    case "icing": return `Icing${who}`;
    case "offside": return `Offside${who}`;
    case "out": return "Puck out of play";
    case "penalty": return `Penalty${who}`;
    case "period": return m.period === 1 ? "Opening faceoff" : m.period <= 3 ? `Start of the ${periodName(m.period)}` : `Start of ${periodWords(m.period)}`;
    case "pregame": return "Before the game";
    case "goal": case "shootout": case "penaltyShot": case "cup": return null; // the big graphic says it
  }
  for (let j = m.revealed.length - 1; j >= 0 && m.revealed[j].clock >= m.clock; j--) { const e = m.revealed[j]; if (e.type === "review" && e.overturned) return `No goal: ${REVIEW_LABEL[e.kind]}`; }
  return "Whistle";
}

/** Manpower, under the score bar: which club has the edge and what to call it (null: even). */
export function manpower(b: ScoreBug, home: string, away: string): { tri: string; text: string; left?: number } | null {
  const { home: h, away: a } = b.skaters, up = Math.max(h, a), down = Math.min(h, a);
  if (b.done || b.so) return null;
  if (b.pp) {
    const mine = b.pp.tri === home ? h : a, theirs = b.pp.tri === home ? a : h;
    return { tri: b.pp.tri, text: mine > theirs && !(mine === 5 && theirs === 4) ? `${mine} on ${theirs}` : "Power play", left: b.pp.left };
  }
  if (up === 6 && down < 6) return { tri: h === 6 ? home : away, text: "Empty net" };
  return null;
}

/** What a penalty was, on its line. */
export function penaltyLine(e: PenaltyEvent): string {
  const inf = e.infraction.charAt(0).toUpperCase() + e.infraction.slice(1).toLowerCase();
  switch (e.kind) {
    case "fight": return "Fighting, 5 minutes";
    case "major": return `${inf}, 5 minutes and a game misconduct`;
    case "double": return `${inf}, double minor, 4 minutes`;
    case "bench": return `Serves the bench minor, ${inf.toLowerCase()}`;
    case "misconduct": return "10-minute misconduct";
    case "instigator": return "Instigating, 2 minutes";
    case "ps": return `${inf}, penalty shot`;
    case "awarded": return `${inf}, goal awarded`;
  }
  return `${inf}, ${e.minutes} minutes`;
}

/** The penalties by player, in the order called: a fighter with an instigator minor has one line. */
export function penaltyRows(pens: readonly PenaltyEvent[]): { id: number; team: string; line: string }[] {
  const rows = new Map<number, { id: number; team: string; line: string }>();
  for (const p of pens) {
    const r = rows.get(p.offender), line = penaltyLine(p);
    if (r) r.line += `; ${line.charAt(0).toLowerCase()}${line.slice(1)}`; else rows.set(p.offender, { id: p.offender, team: p.team, line });
  }
  return [...rows.values()];
}

/** A player's goals (or assists) with this one: tonight, and for the season when the game counts. */
export function tally(revealed: readonly GameEvent[], goal: GoalEvent, id: number, what: "g" | "a", season?: SeasonSoFar): { tonight: number; season?: number } {
  let tonight = 0;
  for (const e of revealed) { if (e.type === "goal" && (what === "g" ? e.scorer === id : e.assists.includes(id))) tonight++; if (e === goal) break; }
  return { tonight, season: season ? (season.players[id]?.[what] ?? 0) + tonight : undefined };
}

/** What kind of goal it was, over the scorer's name. */
export function goalTitle(g: GoalEvent, tonight: number): string {
  if (g.awarded) return "Goal, awarded";
  if (g.period > 3) return "Overtime winner";
  if (tonight === 3) return "Goal, and a hat trick";
  if (g.penaltyShot) return "Goal on a penalty shot";
  const at = [g.strength === "PP" ? "power-play" : g.strength === "PK" ? "short-handed" : "", g.emptyNet ? "empty-net" : ""].filter(Boolean);
  return at.length ? `${at.join(", ").replace(/^./, (c) => c.toUpperCase())} goal` : "Goal";
}

/** Goals by period for the board: a shootout's deciding goal in a column of its own. */
export function byPeriod(revealed: readonly GameEvent[], home: string, after: number, so: ShootoutView | null): { cols: string[]; home: number[]; away: number[] } {
  const n = Math.min(Math.max(1, after), so ? 4 : 99), cols = Array.from({ length: n }, (_, i) => periodName(i + 1)), h = cols.map(() => 0), a = cols.map(() => 0);
  for (const e of revealed) if (e.type === "goal" && e.period <= n) (e.team === home ? h : a)[e.period - 1]++;
  if (so) { cols.push("SO"); h.push(so.winner === home ? 1 : 0); a.push(so.winner && so.winner !== home ? 1 : 0); }
  return { cols, home: h, away: a };
}
