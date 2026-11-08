/** Shared access to the league data, composed with GM changes (trades, development, draft). */
import leagueData from "../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../engine/roster.ts";
import type { SkaterAttributes, GoalieAttributes } from "../engine/types.ts";

export const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
export const TEAMS = [...LEAGUE.teams].sort((a, b) => a.name.localeCompare(b.name));

const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
export const playerById = (id: number) => byId.get(id);
export const teamByTri = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri);

export function lastName(id: number): string {
  const p = byId.get(id);
  if (!p) return `#${id}`;
  return p.name.split(" ").slice(1).join(" ") || p.name;
}

// --- composing the live player pool ---------------------------------------

export interface PlayerMod { ageDelta: number; ovrDelta: number }
export interface PlayerPool {
  rosters: Record<number, string>;
  playerMods: Record<number, PlayerMod>;
  prospects: LeaguePlayer[];
}

const clampAttr = (x: number) => Math.max(30, Math.min(99, Math.round(x)));
function bump(attrs: Record<string, number>, delta: number): Record<string, number> {
  if (!delta) return attrs;
  const out: Record<string, number> = {};
  for (const k in attrs) out[k] = clampAttr(attrs[k] + delta);
  return out;
}

function applyMods(p: LeaguePlayer, mod: PlayerMod | undefined, team: string): LeaguePlayer {
  if (!mod && team === p.team) return p;
  const np: LeaguePlayer = { ...p, team };
  if (mod) {
    np.age = (p.age ?? 27) + mod.ageDelta;
    np.overall = clampAttr(p.overall + mod.ovrDelta);
    if (p.skater) np.skater = bump(p.skater as unknown as Record<string, number>, mod.ovrDelta) as unknown as SkaterAttributes;
    if (p.goalie) np.goalie = bump(p.goalie as unknown as Record<string, number>, mod.ovrDelta) as unknown as GoalieAttributes;
  }
  return np;
}

/** The whole league's players, with trades, development, and drafted prospects applied. */
export function allPlayers(g: PlayerPool): LeaguePlayer[] {
  const mods = g.playerMods ?? {};
  const rosters = g.rosters ?? {};
  const base = LEAGUE.players.map((p) => applyMods(p, mods[p.id], rosters[p.id] ?? p.team));
  const pros = (g.prospects ?? []).map((p) => applyMods(p, mods[p.id], rosters[p.id] ?? p.team));
  return pros.length ? [...base, ...pros] : base;
}

export function effectivePlayers(g: PlayerPool): LeaguePlayer[] {
  return allPlayers(g);
}

export function rosterOf(tri: string, g: PlayerPool): LeaguePlayer[] {
  return allPlayers(g).filter((p) => p.team === tri);
}
