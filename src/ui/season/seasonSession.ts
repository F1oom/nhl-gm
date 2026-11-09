/**
 * The season in progress lives here, at module scope, rather than inside the
 * Season page — so you can leave to adjust lines, tactics or make a trade and
 * come back to the same season. (It still resets on a full page reload.)
 */
import leagueData from "../../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../../engine/roster.ts";
import { createSeason, refreshSimTeams, type Season } from "../../engine/season/season.ts";
import { useGm } from "../store.ts";
import { effectivePlayers } from "../league.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };

let current: { epoch: number; season: Season } | null = null;

function currentPlayers() {
  const gm = useGm.getState();
  return effectivePlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired });
}

function make(seed: number, year: number): Season {
  const gm = useGm.getState();
  return createSeason(currentPlayers(), LEAGUE.teams, year, seed, gm.lineups, gm.tactics);
}

/** The season for this epoch, creating it on first use. */
export function getSeason(epoch: number, year: number): Season {
  if (!current || current.epoch !== epoch) current = { epoch, season: make(year * 1000 + 1, year) };
  return current.season;
}

/** Throw away the current season and start a fresh one with a random seed. */
export function newSeason(epoch: number, year: number): Season {
  current = { epoch, season: make(Math.floor(Math.random() * 1e6), year) };
  return current.season;
}

/** The season in progress, if any (read-only peek for other pages). */
export function peekSeason(): Season | null {
  return current?.season ?? null;
}

/** Apply the latest rosters, lineups and tactics before simming more games. */
export function syncSeason(season: Season) {
  const gm = useGm.getState();
  refreshSimTeams(season, currentPlayers(), gm.lineups, gm.tactics);
}
