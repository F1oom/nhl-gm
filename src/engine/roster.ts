/**
 * Bridges the app's league bundle to the match engine: given the flat player
 * list and a team tri-code, builds an auto-lineup and a sim-ready SimTeam.
 */
import { EXTRA_UNITS, type ExtraUnit } from "./types.ts";
import type { Position, Handedness, SkaterAttributes, GoalieAttributes, Lineup, Contract } from "./types.ts";
import { buildAutoLineup, type RosterPlayer } from "./lineup.ts";
import { makeSimTeam, type SimTeam, type SimRosterPlayer } from "./sim/engine.ts";
import type { Tactics } from "./tactics.ts";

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
  injury?: "IR" | "LTIR" | "OUT"; // hurt when the season opens (real injured reserve; OUT = season-ending)
  startsInMinors?: boolean; // assigned to the minors when the data was pulled (first season only)
  letter?: "C" | "A"; // his real captaincy letter (also shapes his personality)
  letterTeam?: string; // the club he wears it for: the letter doesn't follow him in a trade
  ltirRelief?: number; // on long-term injured reserve this season: this much of his cap hit is relieved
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

/**
 * `minors` (league-wide ids in the minors) keeps those players off the NHL
 * lineup; they're carried only as emergency call-ups.
 */
export function buildSimTeam(
  players: LeaguePlayer[], team: LeagueTeam, override?: Lineup, tactics?: Tactics,
  minors?: ReadonlySet<number>, ratingAdj?: ReadonlyMap<number, number>,
): SimTeam {
  const all: SimRosterPlayer[] = players
    .filter((p) => p.team === team.tri)
    .map((p) => ({
      id: p.id, name: p.name, pos: p.pos, shoots: p.shoots,
      skater: p.skater ?? undefined, goalie: p.goalie ?? undefined,
    }));
  const reserveIds = new Set(minors ? all.filter((p) => minors.has(p.id)).map((p) => p.id) : []);
  const roster = reserveIds.size ? all.filter((p) => !reserveIds.has(p.id)) : all;

  const overallById = new Map(players.map((p) => [p.id, p.overall]));
  const forLineup: RosterPlayer[] = roster.map((p) => ({
    id: p.id, pos: p.pos, overall: overallById.get(p.id) ?? 50,
    shoots: p.shoots, skater: p.skater, goalie: p.goalie,
  }));

  const auto = buildAutoLineup(forLineup);
  const custom = sanitizeLineup(override, roster);
  // older custom lineups have no second units: borrow the auto lineup's
  const lineup = custom ? withCoachUnits(custom, auto) : auto;
  const sim = makeSimTeam(team.tri, team.name, all, lineup, tactics, reserveIds, ratingAdj);
  return custom ? sim : { ...sim, coachFrom: forLineup };
}

/**
 * The coach's lineup on game night: with someone hurt or suspended, the lines
 * are rebuilt from the healthy players, so the best move up and the extra
 * dresses at the bottom (not in the star's spot on the top line). A lineup you
 * saved is yours: it's left alone, and depth fills the holes as you set them.
 */
export function coachLines(team: SimTeam, out: ReadonlySet<number>): SimTeam {
  if (!team.coachFrom || !out.size) return team;
  const l = team.lineup;
  const dressed = [...l.forwardLines.flat(), ...l.defensePairs.flat()];
  if (!dressed.some((id) => id != null && out.has(id))) return team;
  const lineup = buildAutoLineup(team.coachFrom.filter((p) => !out.has(p.id)));
  return { ...team, lineup: { ...lineup, starter: l.starter, backup: l.backup } };
}

/** A saved lineup with the coach's units in any it doesn't have yet (older saves predate the second and odd-man units). */
export function withCoachUnits(l: Lineup, auto: Lineup): Lineup {
  const pick = (k: "powerPlay2" | "penaltyKill2" | ExtraUnit) => (l[k]?.length ? l[k] : auto[k]);
  return { ...l, powerPlay2: pick("powerPlay2"), penaltyKill2: pick("penaltyKill2"), ...Object.fromEntries(EXTRA_UNITS.map((k) => [k, pick(k)])) };
}

/** Build a team's default auto-lineup (used to seed the lineup editor). */
export function autoLineupFor(players: LeaguePlayer[], tri: string, minors?: ReadonlySet<number>): Lineup {
  const roster = players.filter((p) => p.team === tri && !minors?.has(p.id));
  const forLineup: RosterPlayer[] = roster.map((p) => ({
    id: p.id, pos: p.pos, overall: p.overall, shoots: p.shoots,
    skater: p.skater ?? undefined, goalie: p.goalie ?? undefined,
  }));
  return buildAutoLineup(forLineup);
}

/**
 * A saved custom lineup can go stale (a player traded, released or retired).
 * Drop ids no longer on the roster — the engine fills empty slots from depth.
 */
function sanitizeLineup(l: Lineup | undefined, roster: SimRosterPlayer[]): Lineup | undefined {
  if (!l) return undefined;
  const on = new Set(roster.map((p) => p.id));
  const k = (id: number | null) => (id != null && on.has(id) ? id : null);
  const goalies = roster.filter((p) => p.pos === "G").map((p) => p.id);
  const starter = k(l.starter) ?? goalies.find((g) => g !== l.backup) ?? null;
  return {
    forwardLines: l.forwardLines.map((ln) => ln.map(k)) as Lineup["forwardLines"],
    defensePairs: l.defensePairs.map((pr) => pr.map(k)) as Lineup["defensePairs"],
    starter,
    backup: k(l.backup) ?? goalies.find((g) => g !== starter) ?? null,
    powerPlay1: l.powerPlay1.filter((id) => on.has(id)),
    penaltyKill1: l.penaltyKill1.filter((id) => on.has(id)),
    powerPlay2: l.powerPlay2?.filter((id) => on.has(id)),
    penaltyKill2: l.penaltyKill2?.filter((id) => on.has(id)),
    penaltyKill3: l.penaltyKill3?.filter((id) => on.has(id)),
    fourOnFour: l.fourOnFour?.filter((id) => on.has(id)),
    fourOnThree: l.fourOnThree?.filter((id) => on.has(id)),
    overtime1: l.overtime1?.filter((id) => on.has(id)),
    overtime2: l.overtime2?.filter((id) => on.has(id)),
    shootout: l.shootout?.filter((id) => on.has(id)),
  };
}
