/**
 * Development arcs: careers that don't all follow one curve.
 *
 *  - Every player has an arc, fixed for his career and hidden until scouts
 *    read it: most are steady, but some bloom late, some peak early, a few are
 *    ageless and a few fade fast.
 *  - The aging curve depends on the position, as in the real league:
 *    defencemen peak about a year after forwards, goalies about two.
 *  - Each summer can bring a turn: a breakout, a stall (two in a row and the
 *    potential drops), a regression, a late bloom, a bounce-back, defying age or
 *    hitting the wall. Production, ice time and a veteran mentor on his line
 *    tilt the odds.
 *  - During the season a young player tearing it up can break out on the spot,
 *    and a veteran who's lost it can hit the wall.
 */
import type { Position } from "./types.ts";
import type { Rng } from "./sim/rng.ts";
import { nhlPace } from "./pipeline.ts";
import { skaterOffense } from "./playerPower.ts";
import type { LeaguePlayer } from "./roster.ts";

/** Points a game his rating predicts (a playmaker outscores a shutdown man of the same rating). */
export function expectedPpg(p: Pick<LeaguePlayer, "overall" | "pos" | "skater">): number {
  const off = p.skater ? skaterOffense(p.skater) : p.overall;
  return nhlPace(p.overall + (off - p.overall) * 0.5, p.pos);
}
/** Save percentage a goalie's rating predicts. */
export const expectedSv = (overall: number) => 0.895 + (overall - 80) * 0.0015;

/** Production against expectation (1 = as expected); null when he barely played. */
export function performance(p: Pick<LeaguePlayer, "overall" | "pos" | "skater">, s: { gp: number; p: number; saves?: number; shotsAgainst?: number }, minGp = 25): number | null {
  if (s.gp < minGp) return null;
  if (p.pos === "G") {
    if (!s.shotsAgainst) return null;
    return 1 + ((s.saves! / s.shotsAgainst) - expectedSv(p.overall)) / 0.01 * 0.15;
  }
  return s.p / s.gp / Math.max(0.05, expectedPpg(p));
}

export type Arc = "steady" | "lateBloomer" | "earlyPeak" | "ageless" | "fastFader";
export type ArcKind = "breakout" | "lateBloom" | "stall" | "bust" | "regression" | "bounceBack" | "defyingAge" | "hitTheWall" | "midBreakout" | "midWall";

export const ARC_LABEL: Record<Arc, string> = {
  steady: "Steady developer", lateBloomer: "Late bloomer", earlyPeak: "Early peaker", ageless: "Ages slowly", fastFader: "Fast fader",
};
export const ARC_NOTE: Record<Arc, string> = {
  steady: "Should follow a normal curve: growth into his mid-twenties, a plateau, then a gradual decline.",
  lateBloomer: "Scouts expect him to keep improving into his late twenties, and his potential may rise.",
  earlyPeak: "Likely to peak early and start to slip sooner than most.",
  ageless: "Built to last: expect him to hold his game well into his thirties.",
  fastFader: "When the decline comes, it could come quickly.",
};
export const KIND_LABEL: Record<ArcKind, string> = {
  breakout: "Breakout", lateBloom: "Late bloom", stall: "Stalled", bust: "Potential lowered", regression: "Regressed", bounceBack: "Bounced back",
  defyingAge: "Defying age", hitTheWall: "Hit the wall", midBreakout: "Mid-season breakout", midWall: "Hit the wall",
};
export const GOOD_KINDS: ArcKind[] = ["breakout", "lateBloom", "bounceBack", "defyingAge", "midBreakout"];

/** A player's arc: fixed for his career (from his id). */
export function arcOf(id: number): Arc {
  const h = ((Math.imul(id, 2654435761) >>> 0) % 1000) / 1000;
  if (h < 0.12) return "lateBloomer";
  if (h < 0.22) return "earlyPeak";
  if (h < 0.30) return "ageless";
  if (h < 0.40) return "fastFader";
  return "steady";
}

/**
 * The curve by position, as in the real league: forwards grow into their
 * mid-twenties and decline from 31; defencemen grow a year longer and decline
 * a year later; goalies grow more slowly, for longer, and last longest. The
 * arc moves the windows.
 */
export function curveWindows(pos: Position, arc: Arc): { growthEnd: number; declineStart: number } {
  let growthEnd = pos === "G" ? 29 : pos === "D" ? 28 : 27;
  let declineStart = pos === "G" ? 33 : pos === "D" ? 32 : 31;
  if (arc === "lateBloomer") growthEnd += 2;
  if (arc === "earlyPeak") { growthEnd -= 2; declineStart -= 2; }
  if (arc === "ageless") declineStart += 3;
  if (arc === "fastFader") declineStart -= 2;
  return { growthEnd, declineStart };
}

/** The summer's change from the curve alone (before ice time, coaching and training). */
export function curveDelta(overall: number, age: number, potential: number, pos: Position, arc: Arc): number {
  const { growthEnd, declineStart } = curveWindows(pos, arc);
  const room = potential - overall;
  if (age <= growthEnd) {
    if (room <= 0) return 0;
    const rate = pos === "G" ? (age <= 22 ? 2 : 1) : age <= 20 ? 3 : age <= 23 ? 2 : 1; // goalies come along slowly
    return Math.min(room, rate);
  }
  if (age < declineStart) return 0; // prime plateau
  const past = age - declineStart;
  return past <= 2 ? -1 : past <= 4 ? -2 : -3;
}

export interface SummerInput {
  age: number; // age during the season just ended
  pos: Position;
  overall: number;
  potential: number;
  arc: Arc;
  d: number; // the summer's change so far (curve, ice time, coaching, training)
  perf: number | null; // production against what his rating predicts (1 = as expected), null if he barely played
  lastD: number | null; // last summer's change
  stalledLast: boolean; // a young player who didn't grow last summer
  benched: boolean; // spent the year in the minors or the press box
  mentor: boolean; // played on a line with a veteran star
}
export interface SummerTurn { d: number; pot: number; kind?: ArcKind }

/** One summer's turn of the arc: at most one event, otherwise the curve stands. */
export function summerTurn(x: SummerInput, rng: Rng): SummerTurn {
  const room = x.potential - x.overall;
  const perf = x.perf ?? 1;
  // league spread of production against expectation: median 0.91, 10th percentile 0.49, 90th 1.44
  const hot = x.perf !== null && perf >= 1.45 ? 0.12 : x.perf !== null && perf >= 1.2 ? 0.05 : 0;
  const cold = x.perf !== null && perf < 0.5 ? 0.08 : 0;
  // late bloomers' potentials creep up through their early twenties
  const creep = x.arc === "lateBloomer" && x.age >= 21 && x.age <= 27 && rng.chance(0.35) ? rng.int(1, 2) : 0;
  const out = (d: number, pot: number, kind?: ArcKind): SummerTurn => ({ d, pot: pot + creep, kind });

  if (x.age <= 24 && room >= 2 && rng.chance(0.09 + hot + (x.mentor ? 0.04 : 0) + (x.arc === "lateBloomer" && x.age >= 22 ? 0.04 : 0) - (x.benched ? 0.03 : 0)))
    return out(Math.min(room + 2, x.d + rng.int(2, 3)), rng.int(1, 3), "breakout");
  if (x.age >= 25 && x.age <= 28 && rng.chance((x.arc === "lateBloomer" ? 0.12 : 0.02) + (hot ? 0.05 : 0)))
    return out(Math.max(x.d, 0) + 2, 2, "lateBloom");
  if (x.age <= 25 && x.d > 0 && rng.chance(0.07 + cold + (x.benched ? 0.04 : 0))) {
    if (x.stalledLast) return out(0, -rng.int(2, 4), "bust");
    return out(0, 0, "stall");
  }
  if (x.age <= 26 && rng.chance(0.03 + cold * 0.5)) return out(-rng.int(1, 2), 0, "regression");
  if (x.age >= 26 && x.age <= 32 && x.lastD !== null && x.lastD <= -2 && rng.chance(0.3)) return out(Math.max(x.d, 0) + 1, 0, "bounceBack");
  if (x.age >= 32 && x.d < 0 && rng.chance((x.arc === "ageless" ? 0.3 : 0.05) + (hot ? 0.08 : 0))) return out(rng.chance(0.4) ? 1 : 0, 0, "defyingAge");
  if (x.age >= 31 && rng.chance((x.arc === "fastFader" ? 0.15 : 0.025) + (x.age >= 34 ? 0.03 : 0) + cold * 0.6)) return out(Math.max(-5, x.d - rng.int(2, 3)), 0, "hitTheWall");
  return out(x.d, 0);
}

export interface MidInput { age: number; pos: Position; overall: number; potential: number; arc: Arc; gp: number; perf: number | null }

/** A mid-season turn: a young player tearing it up breaks out now; a veteran who's lost it hits the wall. */
export function midseasonTurn(x: MidInput, rng: Rng): SummerTurn | null {
  if (x.gp < 20 || x.perf === null) return null;
  const room = x.potential - x.overall;
  if (x.age <= 23 && room >= 2 && x.perf >= 1.7 && rng.chance(x.arc === "lateBloomer" ? 0.2 : 0.3)) return { d: 2, pot: 1, kind: "midBreakout" };
  if (x.age >= 33 && x.perf <= 0.4 && rng.chance(x.arc === "fastFader" ? 0.45 : x.arc === "ageless" ? 0.08 : 0.2)) return { d: -2, pot: 0, kind: "midWall" };
  return null;
}

/** One development event, for the log, the news and the player card. */
export interface ArcEvent { id: number; name: string; team: string; pos: Position; age: number; year: number; when: string; kind: ArcKind; d: number; pot: number; ovr: number; note?: string; ahl?: string }

const art = (pos: Position) => (pos === "G" ? "goalie" : pos === "D" ? "defenceman" : pos === "C" ? "centre" : "winger");

/**
 * Rating points AHL players are lifted by in the AHL game sim (so production is judged on the same
 * scale): skaters and goalies apart. AHL rosters are almost all invented players, built like real
 * NHL players of their rating (prospects.ts), so this pair sets the AHL's scoring and save
 * percentage (about 3 goals a team a game, .905).
 */
export const AHL_LIFT = 17;
export const AHL_GOALIE_LIFT = 23;

/** AHL production against what his rating predicts there (1 = as expected); null when he barely played. */
export function ahlPerformance(p: Pick<LeaguePlayer, "overall" | "pos" | "skater">, s: { gp: number; p: number; saves?: number; shotsAgainst?: number }, minGp = 25): number | null {
  const lift = (a: object | null | undefined) => (a ? Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Math.min(99, (v as number) + AHL_LIFT)])) : a);
  return performance({ ...p, overall: Math.min(99, p.overall + (p.pos === "G" ? AHL_GOALIE_LIFT : AHL_LIFT)), skater: lift(p.skater) as never }, s, minGp);
}

/** A news story about a development turn. */
export function arcStory(e: ArcEvent, club: string): { title: string; body: string } {
  const who = `the ${e.age}-year-old ${art(e.pos)}`;
  switch (e.kind) {
    case "breakout": return { title: `${e.name} breaks out`, body: `${club}'s ${e.name} came to camp a different player. ${cap(who)} jumps ${e.d} to ${e.ovr}${e.pot > 0 ? ", and scouts have raised his potential" : ""}.${e.note ? ` ${e.note}` : ""}` };
    case "midBreakout": if (e.ahl) return { title: `${e.name} is tearing up the AHL`, body: `${cap(who)} is dominating for the ${e.ahl}, ${club}'s affiliate, and his rating climbs to ${e.ovr}. A call-up can't be far off.` };
      return { title: `${e.name} is figuring it out`, body: `Twenty-plus games in, ${who} is playing well above his billing for ${club}. Coaches say the game has slowed down for him: his rating climbs to ${e.ovr}.` };
    case "lateBloom": return { title: `A late bloom for ${e.name}`, body: `Few saw it coming: at ${e.age}, ${e.name} has taken another step for ${club}, up to ${e.ovr}. Some players just take longer.` };
    case "stall": return { title: `${e.name}'s development stalls`, body: `${cap(who)} didn't take the step ${club} hoped for this summer and holds at ${e.ovr}.${e.note ? ` ${e.note}` : ""}` };
    case "bust": return { title: `Questions about ${e.name}'s potential`, body: `A second summer without progress for ${club}'s ${e.name}. Scouts have lowered their projection for ${who}.` };
    case "regression": return { title: `A step back for ${e.name}`, body: `${cap(who)} went the wrong way this summer, slipping to ${e.ovr}. ${club} will want to know why.` };
    case "bounceBack": return { title: `${e.name} bounces back`, body: `After a rough year, ${e.name} has his game back. ${club}'s ${art(e.pos)} climbs to ${e.ovr}.` };
    case "defyingAge": return { title: `${e.name} is defying age`, body: `At ${e.age}, ${e.name} shows no sign of slowing down for ${club}. The decline everyone expected hasn't come.` };
    case "hitTheWall": return { title: `${e.name} hits the wall`, body: `The years have caught up with ${club}'s ${e.name}. ${cap(who)} drops ${-e.d} to ${e.ovr} over the summer.` };
    case "midWall": return { title: `${e.name} is struggling`, body: `${club}'s ${e.name} has looked a step slow all season. At ${e.age}, the decline may have arrived: his rating slips to ${e.ovr}.` };
  }
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
