/**
 * Season orchestration: holds the schedule, standings, and accumulating player
 * stats, and sims games through the match engine. SimTeams are built once and
 * reused for every game (lineups only change on GM actions).
 */
import type { TeamId } from "../types.ts";
import { buildSimTeam, type LeaguePlayer, type LeagueTeam } from "../roster.ts";
import { simulateGame, type SimTeam } from "../sim/engine.ts";
import type { TeamBox } from "../sim/events.ts";
import type { ScheduledGame, TeamRecord, SeasonPlayerStat, Phase, GameResult } from "./types.ts";
import { createRecords, applyResult } from "./standings.ts";
import { generateSchedule } from "./schedule.ts";
import { createPlayoffs, type Playoffs } from "./playoffs.ts";
import { rollGameInjuries, type Injury, type InjuryCandidate } from "./injuries.ts";
import { Rng } from "../sim/rng.ts";

export interface Season {
  year: number;
  seed: number;
  teams: LeagueTeam[];
  simTeams: Map<TeamId, SimTeam>;
  schedule: ScheduledGame[];
  records: Record<TeamId, TeamRecord>;
  playerStats: Record<number, SeasonPlayerStat>;
  nextGame: number;
  totalDays: number;
  phase: Phase;
  playoffs?: Playoffs;
  injuries: Record<number, Injury>;
}

export function createSeason(
  players: LeaguePlayer[], teams: LeagueTeam[], year = 2026, seed = 2026,
  overrides?: Record<TeamId, import("../types.ts").Lineup>,
): Season {
  const simTeams = new Map<TeamId, SimTeam>();
  for (const t of teams) simTeams.set(t.tri, buildSimTeam(players, t, overrides?.[t.tri]));
  const schedule = generateSchedule(teams, seed);
  return {
    year, seed, teams, simTeams, schedule,
    records: createRecords(teams),
    playerStats: {},
    nextGame: 0,
    totalDays: schedule.length ? schedule[schedule.length - 1].day + 1 : 0,
    phase: "regular",
    injuries: {},
  };
}

/** Players currently sidelined — injured and not yet past their return day. */
export function injuredSet(season: Season, day: number): Set<number> {
  const ids = new Set<number>();
  for (const id in season.injuries) if (season.injuries[id].returnDay > day) ids.add(Number(id));
  return ids;
}

/** All injuries still active as of the current day, soonest to return first. */
export function activeInjuries(season: Season): Injury[] {
  const day = currentDay(season);
  return Object.values(season.injuries).filter((i) => i.returnDay > day).sort((a, b) => a.returnDay - b.returnDay);
}

export function gameSeed(season: Season, gameId: number): number {
  return (Math.imul(season.seed ^ 0x9e3779b9, 0x85ebca6b) + gameId * 2654435761) >>> 0;
}

/** Sim a single scheduled game: updates its result, standings, and player stats. */
export function simScheduledGame(season: Season, game: ScheduledGame) {
  if (game.result) return;
  const home = season.simTeams.get(game.homeTri)!;
  const away = season.simTeams.get(game.awayTri)!;
  const hurt = injuredSet(season, game.day);
  const res = simulateGame(home, away, gameSeed(season, game.id), hurt);
  const result: GameResult = {
    homeGoals: res.final.home, awayGoals: res.final.away,
    winner: res.winner, endedIn: res.endedIn,
  };
  game.result = result;
  applyResult(season.records, game.homeTri, game.awayTri, result);
  accumulate(season.playerStats, res.home, game.homeTri);
  accumulate(season.playerStats, res.away, game.awayTri);

  // New injuries from this game (regular season only — no one wants a playoff
  // run derailed by the dice; injuries carry over as records regardless).
  if (season.phase === "regular") {
    const candidates: InjuryCandidate[] = [];
    for (const sk of res.home.skaters) if (sk.toiSeconds > 0) candidates.push({ id: sk.id, name: sk.name, team: game.homeTri, pos: sk.pos });
    for (const sk of res.away.skaters) if (sk.toiSeconds > 0) candidates.push({ id: sk.id, name: sk.name, team: game.awayTri, pos: sk.pos });
    for (const g of res.home.goalies) if (g.toiSeconds > 0) candidates.push({ id: g.id, name: g.name, team: game.homeTri, pos: "G" });
    for (const g of res.away.goalies) if (g.toiSeconds > 0) candidates.push({ id: g.id, name: g.name, team: game.awayTri, pos: "G" });
    const injRng = new Rng((gameSeed(season, game.id) ^ 0x51515151) >>> 0);
    for (const inj of rollGameInjuries(candidates, game.day, injRng, hurt)) season.injuries[inj.playerId] = inj;
  }
}

/** Sim every game on the current day; returns those games. Transitions to playoffs when the season ends. */
export function simDay(season: Season): ScheduledGame[] {
  if (season.phase !== "regular") return [];
  const played: ScheduledGame[] = [];
  const day = season.schedule[season.nextGame]?.day;
  if (day === undefined) return played;
  while (season.nextGame < season.schedule.length && season.schedule[season.nextGame].day === day) {
    const g = season.schedule[season.nextGame];
    simScheduledGame(season, g);
    played.push(g);
    season.nextGame++;
  }
  if (season.nextGame >= season.schedule.length) {
    season.phase = "playoffs";
    season.playoffs = createPlayoffs(season);
  }
  return played;
}

export function currentDay(season: Season): number {
  return season.schedule[season.nextGame]?.day ?? season.totalDays;
}

/** Sim the rest of the regular season at once. */
export function simRegularSeason(season: Season) {
  while (season.phase === "regular") simDay(season);
}

function statFor(stats: Record<number, SeasonPlayerStat>, id: number, name: string, team: TeamId, pos: any): SeasonPlayerStat {
  let s = stats[id];
  if (!s) {
    s = { id, name, team, pos, gp: 0, g: 0, a: 0, p: 0, sh: 0, pim: 0, pm: 0, gWins: 0, gLosses: 0, gOtl: 0, saves: 0, shotsAgainst: 0, ga: 0, shutouts: 0 };
    stats[id] = s;
  }
  return s;
}

function accumulate(stats: Record<number, SeasonPlayerStat>, box: TeamBox, team: TeamId) {
  for (const sk of box.skaters) {
    const s = statFor(stats, sk.id, sk.name, team, sk.pos);
    s.gp++; s.g += sk.goals; s.a += sk.assists; s.p += sk.points; s.sh += sk.shots; s.pim += sk.pim; s.pm += sk.plusMinus;
  }
  for (const g of box.goalies) {
    const s = statFor(stats, g.id, g.name, team, "G");
    s.gp++; s.saves += g.saves; s.shotsAgainst += g.shotsAgainst; s.ga += g.goalsAgainst;
    if (g.decision === "W") s.gWins++; else if (g.decision === "OTL") s.gOtl++; else if (g.decision === "L") s.gLosses++;
    if (g.goalsAgainst === 0 && g.decision === "W") s.shutouts++;
  }
}
