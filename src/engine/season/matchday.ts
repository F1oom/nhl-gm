/**
 * Matchday: both clubs as they take the ice for one game (game plans, AI
 * counters, matchup edges, familiarity), and afterwards your club's system
 * learning and a log of how each plan went.
 */
import type { TeamId } from "../types.ts";
import type { SimTeam } from "../sim/engine.ts";
import type { SimResult } from "../sim/events.ts";
import { teamForGame, learnSystem } from "../gamePlan.ts";
import { systemKey } from "../tactics.ts";
import type { Season } from "./season.ts";

/** One of your games and the plan you ran in it. */
export interface PlanGame {
  key: string; // box key: "R<gameId>" or "P<round>-<series>-<game>"
  opp: TeamId;
  home: boolean;
  sys: string; // "style/forecheck"
  plan: boolean; // a game plan for this opponent was in force
  shadow: boolean; // line matching was on
  gf: number;
  ga: number;
  res: "W" | "L" | "OTL";
}

function ready(season: Season, t: SimTeam, opp: SimTeam, home: boolean): SimTeam {
  if (t.id === season.track) t = { ...t, familiarity: (season.familiarity ??= { [systemKey(t.tactics)]: 100 }) };
  return teamForGame(t, opp, home);
}

/** Home and away, ready for tonight. */
export function teamsForGame(season: Season, home: SimTeam, away: SimTeam): [SimTeam, SimTeam] {
  return [ready(season, home, away, true), ready(season, away, home, false)];
}

/** After the game: your club learns the system it ran, and the game goes in the plan log. */
export function afterGame(season: Season, home: SimTeam, away: SimTeam, res: SimResult, key: string, playoff: boolean) {
  const mine = home.id === season.track ? home : away.id === season.track ? away : null;
  if (!mine) return;
  const opp = mine === home ? away : home;
  const sys = systemKey(mine.tactics);
  learnSystem((season.familiarity ??= {}), sys);
  const gf = mine === home ? res.final.home : res.final.away;
  const ga = mine === home ? res.final.away : res.final.home;
  const won = res.winner === mine.id;
  (season.planLog ??= []).push({
    key, opp: opp.id, home: mine === home, sys, plan: !!mine.plans?.[opp.id], shadow: !!mine.shadow, gf, ga,
    res: won ? "W" : !playoff && res.endedIn !== "REG" ? "OTL" : "L",
  });
}
