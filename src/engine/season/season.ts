/**
 * Season orchestration: holds the schedule, standings, and accumulating player
 * stats, and sims games through the match engine. SimTeams are built once and
 * reused for every game (lineups only change on GM actions).
 */
import type { TeamId } from "../types.ts";
import { buildSimTeam, type LeaguePlayer, type LeagueTeam } from "../roster.ts";
import { simulateGame, type SimTeam } from "../sim/engine.ts";
import type { TeamBox, SimResult } from "../sim/events.ts";
import type { ScheduledGame, TeamRecord, SeasonPlayerStat, Phase, GameResult } from "./types.ts";
import { createRecords, applyResult } from "./standings.ts";
import { generateSchedule } from "./schedule.ts";
import { createPlayoffs, type Playoffs } from "./playoffs.ts";
import { rollGameInjuries, makeInjury, type Injury, type InjuryCandidate } from "./injuries.ts";
import { injuryWeight, aggravationChance, remaining, typeOf, type Medical, type Rushed } from "../medical.ts";
import { Rng } from "../sim/rng.ts";
import type { Lineup } from "../types.ts";
import { BACKUP_SHARE, type Tactics } from "../tactics.ts";
import { compactBox, type CompactBox } from "./boxscore.ts";
import { noteGame, type GameNote, type Streak } from "./gameNotes.ts";
import { teamsForGame, afterGame, type PlanGame } from "./matchday.ts";
import type { GamePlan } from "../tactics.ts";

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
  /** Players out for other reasons (holdouts, suspensions, an unsigned RFA): refreshed before every sim, not saved. */
  out?: Set<number>;
  track?: TeamId; // the team whose box scores are kept (yours)
  boxes: Record<string, CompactBox>; // "R<gameId>" regular season, "P<round>-<series>-<game>" playoffs
  playoffStats: Record<number, SeasonPlayerStat>; // kept apart from the regular season
  intensity?: Record<string, number>; // rivalry games by club pair ("A-B", sorted): >1 is chippier (set by the session, not saved)
  notes?: GameNote[]; // every game since the news last read them (not saved)
  streaks?: Record<number, Streak>; // every player's running streaks (saved)
  familiarity?: Record<string, number>; // your club's familiarity with each system, "style/forecheck" -> 0..100 (saved)
  planLog?: PlanGame[]; // your games and the plan you ran in each (saved)
  injuryLog?: Injury[]; // every injury this season, healed or not (saved)
  rushed?: Record<number, Rushed>; // players rushed back from an injury, playing hurt (saved)
  injuryWeight?: Map<number, number>; // each player's age and durability, for who gets hurt (set by the session, not saved)
  medical?: Record<TeamId, Medical>; // each club's medical staff (set by the session, not saved)
}

/** How chippy a game between two clubs is (1 = normal). */
export const gameIntensity = (season: Season, a: string, b: string) => season.intensity?.[a < b ? `${a}-${b}` : `${b}-${a}`] ?? 1;

/** Players who start the season hurt (real IR / LTIR when the data was pulled). */
function openingInjuries(players: LeaguePlayer[], totalDays: number): Record<number, Injury> {
  const out: Record<number, Injury> = {};
  for (const p of players) {
    if (!p.injury) continue;
    const h = (Math.imul(p.id, 2654435761) >>> 0) % 1000 / 1000;
    const days = p.injury === "OUT" ? totalDays + 1 : p.injury === "LTIR" ? 30 + Math.round(h * 60) : 6 + Math.round(h * 20);
    out[p.id] = {
      playerId: p.id, name: p.name, team: p.team, pos: p.pos, type: "undisclosed",
      severity: p.injury === "OUT" ? "season-ending" : p.injury === "LTIR" ? "long-term" : "injured reserve",
      day: 0, returnDay: days,
    };
  }
  return out;
}

export function createSeason(
  players: LeaguePlayer[], teams: LeagueTeam[], year = 2026, seed = 2026,
  ctx: SimContext = {},
): Season {
  const simTeams = buildSimTeams(players, teams, ctx);
  const schedule = generateSchedule(teams, seed, year);
  const totalDays = schedule.length ? schedule[schedule.length - 1].day + 1 : 0;
  return {
    year, seed, teams, simTeams, schedule,
    records: createRecords(teams),
    playerStats: {},
    nextGame: 0,
    totalDays,
    phase: "regular",
    injuries: openingInjuries(players, totalDays),
    boxes: {},
    playoffStats: {},
  };
}

/** What the GM layer feeds the sim: custom lineups, tactics, who's in the minors, morale. */
export interface SimContext {
  lineups?: Record<TeamId, Lineup>;
  tactics?: Record<TeamId, Tactics>;
  minors?: ReadonlySet<number>;
  ratingAdj?: ReadonlyMap<number, number>;
  specialTeams?: Record<TeamId, number>; // coaching on the power play / penalty kill
  injuryRisk?: Record<TeamId, number>; // training load
  plans?: Record<TeamId, Record<TeamId, GamePlan>>; // game plans by club, then opponent
  smart?: ReadonlySet<TeamId>; // clubs that counter-plan against each opponent (the AI)
}

export function buildSimTeams(players: LeaguePlayer[], teams: LeagueTeam[], ctx: SimContext = {}): Map<TeamId, SimTeam> {
  const simTeams = new Map<TeamId, SimTeam>();
  for (const t of teams) {
    const team = buildSimTeam(players, t, ctx.lineups?.[t.tri], ctx.tactics?.[t.tri], ctx.minors, ctx.ratingAdj);
    team.specialTeams = ctx.specialTeams?.[t.tri];
    team.injuryRisk = ctx.injuryRisk?.[t.tri];
    team.plans = ctx.plans?.[t.tri];
    team.smartPlans = ctx.smart?.has(t.tri);
    simTeams.set(t.tri, team);
  }
  return simTeams;
}

/**
 * Re-sync a season in progress with the current rosters, lineups and tactics,
 * so trades, signings and coaching changes take effect from the next game.
 */
export function refreshSimTeams(season: Season, players: LeaguePlayer[], ctx: SimContext = {}) {
  season.simTeams = buildSimTeams(players, season.teams, ctx);
}

/**
 * Who starts in net tonight: usually the starter, sometimes the backup
 * (more often under a lighter workload). Returns the team with the goalies
 * swapped when the backup gets the start.
 */
export function goalieForGame(team: SimTeam, rng: Rng, hurt: ReadonlySet<number>): SimTeam {
  const { starter, backup } = team.lineup;
  if (starter == null || backup == null || hurt.has(backup)) return team;
  if (!rng.chance(BACKUP_SHARE[team.tactics.goalieWorkload])) return team;
  return { ...team, lineup: { ...team.lineup, starter: backup, backup: starter } };
}

/** Players currently sidelined — injured and not yet past their return day. */
export function injuredSet(season: Season, day: number): Set<number> {
  const ids = new Set<number>();
  for (const id in season.injuries) if (season.injuries[id].returnDay > day) ids.add(Number(id));
  for (const id of season.out ?? []) ids.add(id);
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

/** Everything a scheduled game needs before the opening faceoff: both clubs ready, the seed, who's hurt, how chippy it is. */
export interface GameSetup { home: SimTeam; away: SimTeam; seed: number; hurt: Set<number>; intensity: number }
export function prepareGame(season: Season, game: ScheduledGame): GameSetup {
  const hurt = injuredSet(season, game.day);
  const gRng = new Rng((gameSeed(season, game.id) ^ 0x60a1e5) >>> 0);
  const [home, away] = teamsForGame(season, goalieForGame(season.simTeams.get(game.homeTri)!, gRng, hurt), goalieForGame(season.simTeams.get(game.awayTri)!, gRng, hurt));
  return { home, away, seed: gameSeed(season, game.id), hurt, intensity: gameIntensity(season, game.homeTri, game.awayTri) };
}

/** Sim a single scheduled game: updates its result, standings, and player stats. Returns the full result (events included). */
export function simScheduledGame(season: Season, game: ScheduledGame): SimResult | undefined {
  if (game.result) return;
  const setup = prepareGame(season, game);
  const res = simulateGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity);
  recordGame(season, game, setup, res);
  return res;
}

/** A scheduled game is over (simmed, or coached live): result, standings, stats, injuries. */
export function recordGame(season: Season, game: ScheduledGame, setup: GameSetup, res: SimResult) {
  if (game.result) return;
  const { home, away, hurt } = setup;
  if (season.track && (game.homeTri === season.track || game.awayTri === season.track)) season.boxes[`R${game.id}`] = compactBox(res);
  afterGame(season, home, away, res, `R${game.id}`, false);
  noteGame(season, res, game.day, false);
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
    for (const sk of res.home.skaters) if (sk.toiSeconds > 0) candidates.push({ id: sk.id, name: sk.name, team: game.homeTri, pos: sk.pos, toi: sk.toiSeconds });
    for (const sk of res.away.skaters) if (sk.toiSeconds > 0) candidates.push({ id: sk.id, name: sk.name, team: game.awayTri, pos: sk.pos, toi: sk.toiSeconds });
    for (const g of res.home.goalies) if (g.toiSeconds > 0) candidates.push({ id: g.id, name: g.name, team: game.homeTri, pos: "G", toi: g.toiSeconds * 0.35 });
    for (const g of res.away.goalies) if (g.toiSeconds > 0) candidates.push({ id: g.id, name: g.name, team: game.awayTri, pos: "G", toi: g.toiSeconds * 0.35 });
    const injRng = new Rng((gameSeed(season, game.id) ^ 0x51515151) >>> 0);
    const prior = (id: number) => (season.injuryLog ?? []).filter((i) => i.playerId === id).map((i) => i.type);
    const fresh = rollGameInjuries(candidates, game.day, injRng, hurt, {
      risk: (t) => season.simTeams.get(t)?.injuryRisk ?? 1,
      medical: (t) => season.medical?.[t],
      prior,
      weight: (c) => injuryWeight({ toi: c.toi ?? 900, age: 27, durability: 1, hurtBefore: prior(c.id).length > 0 }) * (season.injuryWeight?.get(c.id) ?? 1),
    });
    // playing hurt: a rushed-back player can aggravate his injury
    for (const c of candidates) {
      const r = season.rushed?.[c.id];
      if (!r || fresh.some((i) => i.playerId === c.id)) continue;
      if (game.day >= r.until) { delete season.rushed![c.id]; continue; }
      if (injRng.chance(aggravationChance(r, game.day, season.medical?.[c.team]?.aggravation ?? 1))) {
        const t = typeOf(r.type);
        const inj = makeInjury(c, game.day, injRng, season.medical?.[c.team], [], t, 1 + remaining(r, game.day));
        fresh.push({ ...inj, aggravated: true });
        delete season.rushed![c.id];
      }
    }
    for (const inj of fresh) { season.injuries[inj.playerId] = inj; (season.injuryLog ??= []).push(inj); }
  }
}

/**
 * Sim every game on the current day; returns those games. Transitions to playoffs
 * when the season ends. `capture` sees each game's full result (used to watch a game).
 */
export function simDay(season: Season, capture?: (game: ScheduledGame, res: SimResult) => void): ScheduledGame[] {
  if (season.phase !== "regular") return [];
  const played: ScheduledGame[] = [];
  const day = season.schedule[season.nextGame]?.day;
  if (day === undefined) return played;
  while (season.nextGame < season.schedule.length && season.schedule[season.nextGame].day === day) {
    const g = season.schedule[season.nextGame];
    const res = simScheduledGame(season, g);
    if (res && capture) capture(g, res);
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

export function accumulate(stats: Record<number, SeasonPlayerStat>, box: TeamBox, team: TeamId) {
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
