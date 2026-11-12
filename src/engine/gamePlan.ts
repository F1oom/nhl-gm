/**
 * Game plans: getting a club ready for one opponent.
 *
 *  - Matchup edges. An aggressive forecheck pays off against a defence that
 *    can't move the puck (and gets burned by one that can); a trap pays off
 *    against fast forwards and does little against slow ones. Each edge is
 *    -1..1 from the opponent's dressed lineup, scaled to the league's spread.
 *  - Your plan for that opponent: a different style or forecheck, and line
 *    matching (a line and pair to shadow their top line).
 *  - Familiarity: a system (style + forecheck) the players haven't run costs
 *    rating until they learn it. Every game in a system teaches it; the
 *    others fade slowly.
 *  - AI clubs counter-plan: they forecheck hard against a defence that can't
 *    move the puck, and trap fast clubs that are better than them.
 */
import type { TeamId } from "./types.ts";
import type { SimTeam, SimAgg } from "./sim/engine.ts";
import { systemKey, type Tactics, type GamePlan } from "./tactics.ts";

// league spread (2026-27 rosters): top-6 D puck-moving 81 ± 2.1 (76..86), top-9 F skating 79 ± 3 (73..86)
const PUCK_MOVING_MID = 81, PUCK_MOVING_SCALE = 3.5;
const SKATING_MID = 79, SKATING_SCALE = 4;
/** Rating points lost running a system the players have never run (scales with what's left to learn). */
export const UNFAMILIAR_COST = 1.5;
export const LEARN_PER_GAME = 12;
export const FORGET_PER_GAME = 1;

const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function dressed(t: SimTeam): { F: SimAgg[]; D: SimAgg[] } {
  const get = (id: number | null) => (id != null ? t.players.get(id) : undefined);
  const F = t.lineup.forwardLines.slice(0, 3).flat().map(get).filter((p): p is SimAgg => !!p && !p.isGoalie);
  const D = t.lineup.defensePairs.flat().map(get).filter((p): p is SimAgg => !!p && !p.isGoalie);
  return { F, D };
}

/** How the opponent's defence moves the puck: passing, puck handling and skating of the dressed six. */
export function puckMoving(opp: SimTeam): number {
  return avg(dressed(opp).D.map((p) => (p.passing + p.puckHandling + p.skating) / 3));
}
/** How fast the opponent's top nine forwards are. */
export function forwardSpeed(opp: SimTeam): number {
  return avg(dressed(opp).F.map((p) => p.skating));
}

/** -1..1: how well an aggressive forecheck and a trap suit this opponent. */
export function matchupEdges(opp: SimTeam): { forecheck: number; trap: number } {
  return {
    forecheck: clamp1((PUCK_MOVING_MID - puckMoving(opp)) / PUCK_MOVING_SCALE),
    trap: clamp1((forwardSpeed(opp) - SKATING_MID) / SKATING_SCALE),
  };
}

/** Rating points (0 or negative) for a system at this familiarity. */
export const familiarityAdj = (f: number) => -UNFAMILIAR_COST * (1 - Math.max(0, Math.min(100, f)) / 100);

/** One game in `key`: that system is learned, the others fade. Mutates and returns `fam`. */
export function learnSystem(fam: Record<string, number>, key: string): Record<string, number> {
  for (const k of Object.keys(fam)) if (k !== key) fam[k] = Math.max(0, fam[k] - FORGET_PER_GAME);
  fam[key] = Math.min(100, (fam[key] ?? 0) + LEARN_PER_GAME);
  return fam;
}

/** Skater quality of a club's dressed lineup, for "are we the better team?". */
function quality(t: SimTeam): number {
  const { F, D } = dressed(t);
  return avg([...F, ...D].map((p) => (p.offense + p.defense) / 2));
}

/** An AI club's tactics for one opponent. */
export function aiCounter(team: SimTeam, opp: SimTeam): Tactics {
  const e = matchupEdges(opp);
  let { style, forecheck } = team.tactics;
  if (e.forecheck >= 0.5) forecheck = "aggressive";
  else if (e.forecheck <= -0.6 && forecheck === "aggressive") forecheck = "normal";
  if (e.trap >= 0.6 && style !== "defensive" && quality(team) < quality(opp)) style = "defensive";
  return { ...team.tactics, style, forecheck };
}

/** The club as it takes the ice against `opp`: plan applied, edges and familiarity set. */
export function teamForGame(team: SimTeam, opp: SimTeam, home: boolean): SimTeam {
  const plan: GamePlan | undefined = team.plans?.[opp.id as TeamId];
  let tactics = team.tactics;
  if (plan) tactics = { ...tactics, ...(plan.style ? { style: plan.style } : {}), ...(plan.forecheck ? { forecheck: plan.forecheck } : {}) };
  else if (team.smartPlans) tactics = aiCounter(team, opp);
  const sh = plan?.shadow;
  const shadow = sh && (sh.fwd != null || sh.def != null) ? { fwd: sh.fwd, def: sh.def, lastChange: home } : undefined;
  const systemAdj = team.familiarity ? familiarityAdj(team.familiarity[systemKey(tactics)] ?? 0) : 0;
  return { ...team, tactics, shadow, edge: matchupEdges(opp), systemAdj };
}

/** Plain-language scouting notes on the two matchups. */
export function edgeNotes(e: { forecheck: number; trap: number }): { forecheck: string; trap: string } {
  const fc = e.forecheck >= 0.5 ? "Their defence struggles to move the puck: an aggressive forecheck should force turnovers."
    : e.forecheck <= -0.5 ? "Their defence moves the puck well: an aggressive forecheck risks getting caught up ice."
    : "Their defence moves the puck about as well as most: the forecheck is a wash.";
  const tr = e.trap >= 0.5 ? "Their forwards are fast: a defensive trap would take away their speed through the neutral zone."
    : e.trap <= -0.5 ? "Their forwards aren't quick: a trap won't take much away from them."
    : "Their forwards have average speed: a trap helps a little.";
  return { forecheck: fc, trap: tr };
}
