/**
 * Scouting. Draft prospects' true ratings are hidden; what you see is a
 * scouting report — a range for current rating and potential — whose accuracy
 * depends on how much scouting you've put into that player.
 *
 *  - Every prospect starts unscouted: a wide range around a biased estimate.
 *  - Each scouting step (costs one assignment from the class budget) narrows
 *    the range and pulls the estimate toward the truth; a full report reveals it.
 *  - The public "consensus" ranking is itself built from noisy reports, so
 *    it gets some players wrong — that's where scouting finds steals.
 *  - AI teams draft off their own imperfect boards, too.
 *
 * Everything is deterministic per prospect, so reports never "re-roll".
 */
import type { LeaguePlayer } from "../roster.ts";

export const SCOUT_BUDGET = 40; // scouting assignments per draft class
export const MAX_SCOUT_LEVEL = 3; // 3 = full report (true ratings)

const HALF_OVR = [6, 4, 2, 0];
const HALF_POT = [10, 6, 3, 0];
/**
 * How wide your reports' ranges are against normal (difficulty.ts). Set once for the whole game
 * when the setting changes, so every report agrees: the draft board, the database, trade talks.
 */
let FOG = 1;
export function setScoutFog(f: number): void { FOG = f; }
export const scoutFogNow = () => FOG;

export const SCOUT_LEVEL_LABEL = ["Unscouted", "Scouted", "Detailed", "Full report"];

/** Deterministic value in [-1, 1] from an id and a salt. */
function unit(id: number, salt: number): number {
  let h = (id ^ Math.imul(salt, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return (h / 0xffffffff) * 2 - 1;
}

export interface ScoutReport {
  level: number;
  ovr: number; ovrLo: number; ovrHi: number;
  pot: number; potLo: number; potHi: number;
  exact: boolean;
}

/** Your scouting report on a prospect at the given level. The truth always lies inside the range. */
export function scoutReport(p: LeaguePlayer, level: number): ScoutReport {
  const lv = Math.max(0, Math.min(MAX_SCOUT_LEVEL, level));
  const trueOvr = p.overall, truePot = p.potential ?? p.overall;
  const hO = Math.round(HALF_OVR[lv] * FOG), hP = Math.round(HALF_POT[lv] * FOG);
  // the same underlying misread at every level, shrinking as you scout more
  const ovr = Math.round(trueOvr + unit(p.id, 11) * hO * 0.8);
  const pot = Math.max(ovr, Math.round(truePot + unit(p.id, 23) * hP * 0.8));
  return {
    level: lv, ovr, pot,
    ovrLo: ovr - hO, ovrHi: ovr + hO,
    potLo: Math.max(ovr - hO, pot - hP), potHi: Math.min(99, pot + hP),
    exact: lv >= MAX_SCOUT_LEVEL,
  };
}

/**
 * How a draft room ranks a prospect (beta review B-47): by the player he projects to become (his potential, valued as a
 * finished player), more surely the further along he already is. A 71/98 forward goes ahead of a 51/95 one, and well ahead
 * of a 48/90 goalie: goalies take longer and are harder to project, so few go in the top five. (Trade value, which rewards
 * the gap between today and the ceiling, is a different question: what he's worth to a club already holding him.)
 */
export function draftValue(ovr: number, pot: number, pos?: string): number {
  const ceiling = Math.pow(Math.max(0, Math.max(ovr, pot) - 55), 1.9) / 6;
  const ready = Math.min(1, Math.max(0, (ovr - 35) / 40)); // how far along: an 18-year-old at 71 is close
  return Math.round(ceiling * (0.55 + 0.45 * ready) * (pos === "G" ? 0.8 : 1) * 10) / 10;
}

/** Draft value as a team perceives it from a report's point estimates. */
export function perceivedValue(p: LeaguePlayer, r: { ovr: number; pot: number }): number {
  return draftValue(r.ovr, r.pot, p.pos);
}

/** The public consensus board: independent, moderately noisy reads on everyone. */
export function consensusValue(p: LeaguePlayer): number {
  const ovr = p.overall + unit(p.id, 101) * 3;
  const pot = (p.potential ?? p.overall) + unit(p.id, 103) * 5;
  return draftValue(ovr, Math.max(ovr, pot), p.pos);
}

/** How an AI team values a prospect — its own scouts' misread of his potential. */
export function aiPerceivedValue(p: LeaguePlayer, team: string): number {
  let salt = 0;
  for (let i = 0; i < team.length; i++) salt = salt * 31 + team.charCodeAt(i);
  const ovr = p.overall + unit(p.id, salt) * 2;
  const pot = (p.potential ?? p.overall) + unit(p.id, salt + 7) * 5;
  return draftValue(ovr, Math.max(ovr, pot), p.pos);
}
