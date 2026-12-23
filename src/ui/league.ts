/** Shared access to the league data, composed with GM changes (trades, development, draft). */
import leagueData from "../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../engine/roster.ts";
import type { SkaterAttributes, GoalieAttributes, Contract } from "../engine/types.ts";
import { potentialFor } from "../engine/ratings.ts";
import nhlGames from "../data/generated/nhlgp.json";

export const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
// The bundled ceilings were built when every player's peak was 25; lift them to the
// position's peak (ratings.ts potentialFor) until the data is rebuilt. Ages are whole
// years in the bundle, so take the middle of the year.
for (const p of LEAGUE.players) {
  if (p.age != null) p.potential = Math.max(p.potential ?? p.overall, potentialFor(p.overall, p.age + 0.5, p.pos));
}
/** From 30 on a player has no growth left: his ceiling is where he is. */
export const NO_GROWTH_AGE = 30;
const DATA_SEASON = 2026; // the season the bundled league describes (its end year is DATA_SEASON + 1)
const lastNhl = (id: number) => Math.max(0, ...((nhlGames as unknown as Record<string, [number, number][]>)[id] ?? []).filter(([, gp]) => gp > 0).map(([y]) => y));
for (const p of LEAGUE.players) {
  // the CBA's longest deal is eight years (a few extensions in the data count the season before they start)
  if (p.contract) { p.contract.yearsRemaining = Math.min(8, p.contract.yearsRemaining); p.contract.yearsTotal = Math.min(8, Math.max(p.contract.yearsTotal, p.contract.yearsRemaining)); }
  if (p.contract?.extension) p.contract.extension.years = Math.min(8, p.contract.extension.years);
  if ((p.age ?? 0) >= NO_GROWTH_AGE) p.potential = Math.min(p.potential ?? p.overall, p.overall);
  // a veteran who hasn't played in the NHL for three seasons (a career-ending injury, in all but name) isn't rated on his old form
  const last = lastNhl(p.id);
  if ((p.age ?? 0) >= 30 && last > 0 && last <= DATA_SEASON - 3 && p.overall > 70) {
    const d = 70 - p.overall;
    p.overall = 70; p.potential = 70;
    if (p.skater) p.skater = bump(p.skater as unknown as Record<string, number>, d) as unknown as SkaterAttributes;
    if (p.goalie) p.goalie = bump(p.goalie as unknown as Record<string, number>, d) as unknown as GoalieAttributes;
  }
}
export const TEAMS = [...LEAGUE.teams].sort((a, b) => a.name.localeCompare(b.name));

const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
export const playerById = (id: number) => byId.get(id);
export const teamByTri = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri);

/**
 * Surnames for a set of players seen together (a roster, tonight's two clubs):
 * where two share one, each gets his first initial, so the Tkachuks read as
 * M. Tkachuk and B. Tkachuk.
 */
export function shortNames(players: { id: number; name: string }[]): Map<number, string> {
  const last = (n: string) => n.split(" ").slice(1).join(" ") || n;
  const count = new Map<string, number>();
  for (const p of players) count.set(last(p.name), (count.get(last(p.name)) ?? 0) + 1);
  return new Map(players.map((p) => { const l = last(p.name); return [p.id, (count.get(l) ?? 0) > 1 ? `${p.name[0]}. ${l}` : l]; }));
}

export function lastName(id: number): string {
  const p = byId.get(id);
  if (!p) return `#${id}`;
  return p.name.split(" ").slice(1).join(" ") || p.name;
}

// --- composing the live player pool ---------------------------------------

export interface PlayerMod { ageDelta: number; ovrDelta: number; attr?: Record<string, number>; potDelta?: number; ir?: "IR" | null /* this season: on injured reserve since; null: back from where he opened it */ }
export interface PlayerPool {
  rosters: Record<number, string>;
  playerMods: Record<number, PlayerMod>;
  prospects: LeaguePlayer[];
  contracts?: Record<number, Contract>; // offseason re-signings & free-agent deals
  retired?: number[]; // players who have hung them up — out of the league
  ltir?: Record<number, { relief: number }>; // players on long-term injured reserve: cap relief
}

function clampAttr(x: number) { return Math.max(30, Math.min(99, Math.round(x))); }
function bump(attrs: Record<string, number>, delta: number): Record<string, number> {
  if (!delta) return attrs;
  const out: Record<string, number> = {};
  for (const k in attrs) out[k] = clampAttr(attrs[k] + delta);
  return out;
}

/** Training focus: per-attribute changes on top of the across-the-board one. */
function shape(attrs: Record<string, number>, extra: Record<string, number> | undefined): Record<string, number> {
  if (!extra) return attrs;
  const out = { ...attrs };
  for (const k in extra) if (k in out) out[k] = clampAttr(out[k] + extra[k]);
  return out;
}

function applyMods(p: LeaguePlayer, mod: PlayerMod | undefined, team: string, contract: Contract | undefined): LeaguePlayer {
  if (!mod && !contract && team === p.team) return p;
  const np: LeaguePlayer = { ...p, team };
  if (mod) {
    np.age = (p.age ?? 27) + mod.ageDelta;
    if (mod.ageDelta > 0) { delete np.injury; delete np.startsInMinors; } // opening-day status belongs to the first season only
    np.overall = clampAttr(p.overall + mod.ovrDelta);
    if (mod.potDelta || mod.ovrDelta) np.potential = Math.max(np.overall, clampAttr((p.potential ?? p.overall) + (mod.potDelta ?? 0)));
    if ((np.age ?? 0) >= NO_GROWTH_AGE) np.potential = np.overall; // past growing: a veteran in decline doesn't keep his old ceiling
    if (p.skater) np.skater = shape(bump(p.skater as unknown as Record<string, number>, mod.ovrDelta), mod.attr) as unknown as SkaterAttributes;
    if (p.goalie) np.goalie = shape(bump(p.goalie as unknown as Record<string, number>, mod.ovrDelta), mod.attr) as unknown as GoalieAttributes;
  }
  if (mod?.ir) np.injury = mod.ir;
  else if (mod?.ir === null) delete np.injury;
  if (contract) np.contract = contract;
  return np;
}

/** The whole league's players, with trades, development, drafted prospects, and contracts applied. */
export function allPlayers(g: PlayerPool): LeaguePlayer[] {
  const mods = g.playerMods ?? {};
  const rosters = g.rosters ?? {};
  const contracts = g.contracts ?? {};
  const retired = g.retired && g.retired.length ? new Set(g.retired) : null;
  const base = LEAGUE.players.map((p) => applyMods(p, mods[p.id], rosters[p.id] ?? p.team, contracts[p.id]));
  const pros = (g.prospects ?? []).map((p) => applyMods(p, mods[p.id], rosters[p.id] ?? p.team, contracts[p.id]));
  let all = pros.length ? [...base, ...pros] : base;
  const ltir = g.ltir;
  if (ltir && Object.keys(ltir).length) all = all.map((p) => (ltir[p.id] ? { ...p, ltirRelief: ltir[p.id].relief } : p));
  return retired ? all.filter((p) => !retired.has(p.id)) : all;
}

export function effectivePlayers(g: PlayerPool): LeaguePlayer[] {
  return allPlayers(g);
}

export function rosterOf(tri: string, g: PlayerPool): LeaguePlayer[] {
  return allPlayers(g).filter((p) => p.team === tri);
}
