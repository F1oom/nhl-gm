/**
 * Bridges the app's league bundle to the match engine: given the flat player
 * list and a team tri-code, builds an auto-lineup and a sim-ready SimTeam.
 */
import type { Position, Handedness, SkaterAttributes, GoalieAttributes, Lineup, Contract } from "./types.ts";
import { buildAutoLineup, type RosterPlayer } from "./lineup.ts";
import { makeSimTeam, type SimTeam, type SimRosterPlayer } from "./sim/engine.ts";

export interface LeaguePlayer {
  id: number;
  name: string;
  team: string;
  pos: Position;
  shoots?: Handedness;
  jersey?: number | null;
  age?: number;
  birthDate?: string;
  overall: number;
  potential?: number;
  source?: string;
  contract?: Contract;
  skater?: SkaterAttributes | null;
  goalie?: GoalieAttributes | null;
}

export interface LeagueTeam {
  tri: string;
  name: string;
  short: string;
  conference: string;
  division: string;
}

export function buildSimTeam(players: LeaguePlayer[], team: LeagueTeam, override?: Lineup): SimTeam {
  const roster: SimRosterPlayer[] = players
    .filter((p) => p.team === team.tri)
    .map((p) => ({
      id: p.id, name: p.name, pos: p.pos, shoots: p.shoots,
      skater: p.skater ?? undefined, goalie: p.goalie ?? undefined,
    }));

  const overallById = new Map(players.map((p) => [p.id, p.overall]));
  const forLineup: RosterPlayer[] = roster.map((p) => ({
    id: p.id, pos: p.pos, overall: overallById.get(p.id) ?? 50,
    shoots: p.shoots, skater: p.skater, goalie: p.goalie,
  }));

  return makeSimTeam(team.tri, team.name, roster, override ?? buildAutoLineup(forLineup));
}

/** Build a team's default auto-lineup (used to seed the lineup editor). */
export function autoLineupFor(players: LeaguePlayer[], tri: string): Lineup {
  const roster = players.filter((p) => p.team === tri);
  const forLineup: RosterPlayer[] = roster.map((p) => ({
    id: p.id, pos: p.pos, overall: p.overall, shoots: p.shoots,
    skater: p.skater ?? undefined, goalie: p.goalie ?? undefined,
  }));
  return buildAutoLineup(forLineup);
}
