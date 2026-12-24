/**
 * Season orchestration: holds the schedule, standings, and accumulating player
 * stats, and sims games through the match engine. SimTeams are built once and
 * reused for every game (lineups only change on GM actions).
 */
import type { TeamId } from "../types.ts";
import { buildSimTeam, coachLines, type LeaguePlayer, type LeagueTeam } from "../roster.ts";
import { simulateGame, type SimTeam, type GameConditions } from "../sim/engine.ts";
import { conditionsFor, marqueeFor, weatherFor, type MarqueeGame } from "../marquee.ts";
import { emptyOnIce, addOnIce, type TeamBox, type SimResult, type OnIce } from "../sim/events.ts";
import type { ScheduledGame, TeamRecord, SeasonPlayerStat, Phase, GameResult, TeamAdv } from "./types.ts";
import { createRecords, applyResult } from "./standings.ts";
import { generateSchedule } from "./schedule.ts";
import { unitKey } from "../lineChem.ts";
import { createPlayoffs, type Playoffs } from "./playoffs.ts";
import { reviewGame, serveGames, suspendedIds, type Suspension } from "./safety.ts";
import { rollGameInjuries, makeInjury, type Injury, type InjuryCandidate } from "./injuries.ts";
import { injuryWeight, aggravationChance, remaining, typeOf, INJURY_TYPES, type Medical, type Rushed } from "../medical.ts";
import { Rng } from "../sim/rng.ts";
import type { Lineup } from "../types.ts";
import { BACKUP_SHARE, type Tactics } from "../tactics.ts";
import { compactBox, type CompactBox } from "./boxscore.ts";
import { readyForTonight, goalieCall, noteStarts, type GoalieCall } from "./rest.ts";
import { noteGame, type GameNote, type Streak } from "./gameNotes.ts";
import { teamsForGame, afterGame, type PlanGame } from "./matchday.ts";
import type { GamePlan } from "../tactics.ts";

export interface Season {
  /** 2: dates that share out back-to-backs (seasons saved before keep their original dates). */
  nights?: 2;
  starts?: Record<number, number[]>; // each goalie's last dozen regular-season start days
  startCount?: Record<number, number>; // each goalie's regular-season starts
  goalieRun?: Record<TeamId, [number, number]>; // each club's goalie on a run of starts: [id, how many]
  goalieCall?: { game: number; id: number }; // your pick in goal for a coming game
  year: number;
  seed: number;
  liveTries?: Record<string, number>; // live games started, by game: a game restarted after a reload gets a new seed (saved)
  held?: { key: string; play: () => SimResult }; // your live game left partway: whatever sims it next plays it out from there (set for one sim, not saved)
  marquee?: MarqueeGame[]; // the season's outdoor games and Global Series (saved; seasons saved before them have none)
  marqueeFrom?: number; // a season already under way when they came in: only games from this night on moved for them (saved)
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
  suspensions?: Suspension[]; // the Department of Player Safety's rulings this season, suspensions and fines (saved)
  rushed?: Record<number, Rushed>; // players rushed back from an injury, playing hurt (saved)
  teamAdv?: Record<TeamId, TeamAdv>; // every club at 5-on-5, and its expected goals (regular season, saved)
  unitAdv?: Record<string, OnIce>; // every club's forward lines and defence pairs together at 5-on-5 ("F:ids" / "D:ids"; regular season, saved)
  injuryWeight?: Map<number, number>; // each player's age and durability, for who gets hurt (set by the session, not saved)
  medical?: Record<TeamId, Medical>; // each club's medical staff (set by the session, not saved)
}

/** A club takes about this many hits a game. */
const HITS_PER_GAME = 20.5;
/** Injury risk from the pounding a club took: a little higher after a physical game, a little lower after a quiet one (about 1 on average). */
const hitRisk = (taken: number) => 0.8 + 0.2 * (taken / HITS_PER_GAME);
/** How much likelier each hit he took makes a player the one hurt. */
const HIT_WEIGHT = 0.08;
/** The chance a dangerous major hurts the player on the end of it. */
const DIRTY_HIT_INJURY = 0.3;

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
  ctx: SimContext = {}, legacyNights = false, marquee?: MarqueeGame[], marqueeFrom?: number,
): Season {
  const simTeams = buildSimTeams(players, teams, ctx);
  const schedule = generateSchedule(teams, seed, year, legacyNights, marquee, marqueeFrom);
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
    ...(legacyNights ? {} : { nights: 2 as const }),
    ...(marquee?.length && (!legacyNights || marqueeFrom != null) ? { marquee, ...(marqueeFrom != null ? { marqueeFrom } : {}) } : {}),
  };
}

/** The marquee event a scheduled game is, if any. */
export const marqueeOf = (season: Season, game: ScheduledGame) => marqueeFor(season.marquee, game.day, game.homeTri, game.awayTri);
/** An outdoor game's ice and what to note as it goes (nothing for an ordinary game). */
export function gameConditions(season: Season, game: ScheduledGame): GameConditions | undefined {
  const m = marqueeOf(season, game);
  return m ? conditionsFor(m, weatherFor(m, season.seed)) : undefined;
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
  lineChem?: (kind: "F" | "D", ids: number[]) => number; // a unit's chemistry, in rating points (see lineChem.ts)
}

export function buildSimTeams(players: LeaguePlayer[], teams: LeagueTeam[], ctx: SimContext = {}): Map<TeamId, SimTeam> {
  const simTeams = new Map<TeamId, SimTeam>();
  for (const t of teams) {
    const team = buildSimTeam(players, t, ctx.lineups?.[t.tri], ctx.tactics?.[t.tri], ctx.minors, ctx.ratingAdj);
    team.specialTeams = ctx.specialTeams?.[t.tri];
    team.injuryRisk = ctx.injuryRisk?.[t.tri];
    team.plans = ctx.plans?.[t.tri];
    team.smartPlans = ctx.smart?.has(t.tri);
    if (ctx.lineChem) {
      const m = new Map<string, number>();
      for (const [kind, units] of [["F", team.lineup.forwardLines], ["D", team.lineup.defensePairs]] as const) {
        for (const u of units) {
          const ids = u.filter((x): x is number => x != null);
          if (ids.length === (kind === "F" ? 3 : 2)) m.set(unitKey(kind, ids), ctx.lineChem(kind, ids));
        }
      }
      team.unitChem = m;
    }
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
  for (const id of suspendedIds(season.suspensions)) ids.add(id);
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
export interface GameSetup { home: SimTeam; away: SimTeam; seed: number; hurt: Set<number>; intensity: number; cond?: GameConditions }
export function prepareGame(season: Season, game: ScheduledGame): GameSetup {
  const hurt = injuredSet(season, game.day);
  const gRng = new Rng((gameSeed(season, game.id) ^ 0x60a1e5) >>> 0);
  const [home, away] = teamsForGame(season, readyForTonight(season, coachLines(season.simTeams.get(game.homeTri)!, hurt), game, hurt, gRng), readyForTonight(season, coachLines(season.simTeams.get(game.awayTri)!, hurt), game, hurt, gRng));
  return { home, away, seed: gameSeed(season, game.id), hurt, intensity: gameIntensity(season, game.homeTri, game.awayTri), cond: gameConditions(season, game) };
}

/** Who each club will start in goal tonight, and why (the same call the game will make, if nothing changes before then). */
export function tonightsGoalies(season: Season, game: ScheduledGame): { home: GoalieCall | null; away: GoalieCall | null } {
  const hurt = injuredSet(season, game.day);
  const gRng = new Rng((gameSeed(season, game.id) ^ 0x60a1e5) >>> 0);
  const h = season.simTeams.get(game.homeTri), a = season.simTeams.get(game.awayTri);
  const home = h ? goalieCall(season, h, game, hurt, gRng) : null;
  const away = a ? goalieCall(season, a, game, hurt, gRng) : null;
  return { home, away };
}

/** Sim a single scheduled game: updates its result, standings, and player stats. Returns the full result (events included). */
export function simScheduledGame(season: Season, game: ScheduledGame): SimResult | undefined {
  if (game.result) return;
  if (season.held?.key === `g${game.id}`) return playHeld(season);
  const setup = prepareGame(season, game);
  const res = simulateGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity, undefined, setup.cond);
  recordGame(season, game, setup, res);
  return res;
}

/** Play out (and record) your live game left partway. */
export function playHeld(season: Season): SimResult {
  const held = season.held!;
  delete season.held;
  return held.play();
}

/** Told of each of the tracked club's games as its box score's kept, with everything that happened in it (the app keeps the tape: ui/tapes.ts). */
export const onBox: { tell: ((season: Season, key: string, res: SimResult) => void) | null } = { tell: null };

/** A scheduled game is over (simmed, or coached live): result, standings, stats, injuries. */
export function recordGame(season: Season, game: ScheduledGame, setup: GameSetup, res: SimResult) {
  if (game.result) return;
  const { home, away, hurt } = setup;
  if (season.track && (game.homeTri === season.track || game.awayTri === season.track)) { season.boxes[`R${game.id}`] = compactBox(res); onBox.tell?.(season, `R${game.id}`, res); }
  afterGame(season, home, away, res, `R${game.id}`, false);
  noteGame(season, res, game.day, false);
  noteStarts(season, home, away, game.day);
  if (season.goalieCall?.game === game.id) delete season.goalieCall;
  const result: GameResult = {
    homeGoals: res.final.home, awayGoals: res.final.away,
    winner: res.winner, endedIn: res.endedIn,
  };
  game.result = result;
  applyResult(season.records, game.homeTri, game.awayTri, result);
  accumulate(season.playerStats, res.home, game.homeTri);
  accumulate(season.playerStats, res.away, game.awayTri);
  accumulateShootout(season.playerStats, res);
  playerSafety(season, game.homeTri, game.awayTri, res, game.day, gameSeed(season, game.id));
  accumulateTeamAdv(season, game.homeTri, res.home, res.away);
  accumulateTeamAdv(season, game.awayTri, res.away, res.home);
  // every club's lines and pairs together (their chemistry grows from it)
  for (const box of [res.home, res.away]) {
    const into = (season.unitAdv ??= {});
    for (const [k, o] of Object.entries(box.units ?? {})) { addOnIce((into[k] ??= emptyOnIce()), o); roundXg(into[k]); }
  }

  // New injuries from this game (regular season only — no one wants a playoff
  // run derailed by the dice; injuries carry over as records regardless).
  if (season.phase === "regular") {
    const candidates: InjuryCandidate[] = [];
    // the hits a player took (a big one counts double) make him likelier to be hurt, and a club that took a pounding likelier to lose someone
    const pounded = (sk: { taken?: number; bigTaken?: number }) => (sk.taken ?? 0) + (sk.bigTaken ?? 0);
    for (const sk of res.home.skaters) if (sk.toiSeconds > 0) candidates.push({ id: sk.id, name: sk.name, team: game.homeTri, pos: sk.pos, toi: sk.toiSeconds, hits: pounded(sk) });
    for (const sk of res.away.skaters) if (sk.toiSeconds > 0) candidates.push({ id: sk.id, name: sk.name, team: game.awayTri, pos: sk.pos, toi: sk.toiSeconds, hits: pounded(sk) });
    const taken: Record<string, number> = { [game.homeTri]: res.away.hits, [game.awayTri]: res.home.hits };
    for (const g of res.home.goalies) if (g.toiSeconds > 0) candidates.push({ id: g.id, name: g.name, team: game.homeTri, pos: "G", toi: g.toiSeconds * 0.35 });
    for (const g of res.away.goalies) if (g.toiSeconds > 0) candidates.push({ id: g.id, name: g.name, team: game.awayTri, pos: "G", toi: g.toiSeconds * 0.35 });
    const injRng = new Rng((gameSeed(season, game.id) ^ 0x51515151) >>> 0);
    const prior = (id: number) => (season.injuryLog ?? []).filter((i) => i.playerId === id).map((i) => i.type);
    const fresh = rollGameInjuries(candidates, game.day, injRng, hurt, {
      risk: (t) => (season.simTeams.get(t)?.injuryRisk ?? 1) * hitRisk(taken[t] ?? HITS_PER_GAME),
      medical: (t) => season.medical?.[t],
      prior,
      weight: (c) => injuryWeight({ toi: c.toi ?? 900, age: 27, durability: 1, hurtBefore: prior(c.id).length > 0 }) * (season.injuryWeight?.get(c.id) ?? 1) * (1 + HIT_WEIGHT * (c.hits ?? 0)),
    });
    // a dangerous major (boarding, charging, an elbow, a check to the head) can hurt the player on the end of it
    for (const e of res.events) {
      if (e.type !== "penalty" || e.kind !== "major" || e.drawnBy == null) continue;
      const c = candidates.find((x) => x.id === e.drawnBy);
      if (!c || hurt.has(c.id) || fresh.some((i) => i.playerId === c.id) || !injRng.chance(DIRTY_HIT_INJURY)) continue;
      const kind = INJURY_TYPES.find((t) => t.label === (e.infraction === "Illegal check to the head" || e.infraction === "Elbowing" || injRng.chance(0.35) ? "concussion" : injRng.chance(0.5) ? "shoulder separation" : "upper-body injury"));
      fresh.push(makeInjury(c, game.day, injRng, season.medical?.[c.team], prior(c.id), kind));
    }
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

/** After a game: the suspended on both clubs have one fewer to sit, and the Department of Player Safety rules on its majors. */
export function playerSafety(season: Season, homeTri: TeamId, awayTri: TeamId, res: SimResult, day: number, seed: number) {
  const h = season.simTeams.get(homeTri), a = season.simTeams.get(awayTri);
  serveGames(season.suspensions, (id) => !!h?.players.has(id) || !!a?.players.has(id));
  const rulings = reviewGame(res, day, seed, season.suspensions ?? [], season.year);
  if (rulings.length) (season.suspensions ??= []).push(...rulings);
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

const r3 = (x: number) => Math.round(x * 1000) / 1000;
function roundXg(o: OnIce) { o.xgf = r3(o.xgf); o.xga = r3(o.xga); }

/** A club's game into its season advanced stats. */
function accumulateTeamAdv(season: Season, tri: TeamId, box: TeamBox, opp: TeamBox) {
  if (!box.adv) return;
  const t = ((season.teamAdv ??= {})[tri] ??= { ...emptyOnIce(), gp: 0, xg: 0, xgAgainst: 0 });
  addOnIce(t, box.adv); roundXg(t);
  t.gp++; t.xg = r3(t.xg + (box.xg ?? 0)); t.xgAgainst = r3(t.xgAgainst + (opp.xg ?? 0));
  t.g = (t.g ?? 0) + (box.xgGoals ?? 0); t.gAgainst = (t.gAgainst ?? 0) + (opp.xgGoals ?? 0);
  // where its shots came from, and where it gave them up
  for (const sk of box.skaters) if (sk.adv?.z) t.zf = addZones(t.zf, sk.adv.z);
  for (const sk of opp.skaters) if (sk.adv?.z) t.za = addZones(t.za, sk.adv.z);
}

/** Add one game's attempts and goals by zone (16 numbers) into a running total. */
export function addZones(into: number[] | undefined, z: number[]): number[] {
  const out = into ?? new Array(16).fill(0);
  for (let i = 0; i < 16; i++) out[i] += z[i] ?? 0;
  return out;
}

/** A game's shootout into the season's totals: each shooter's attempts and goals, and each goalie's. */
export function accumulateShootout(stats: Record<number, SeasonPlayerStat>, res: SimResult) {
  for (const e of res.events) {
    if (e.type !== "shootout") continue;
    for (const id of [e.shooter, e.goalie]) { const s = stats[id]; if (!s) continue; const t = (s.so ??= [0, 0]); t[0]++; if (e.scored) t[1]++; }
  }
}

export function accumulate(stats: Record<number, SeasonPlayerStat>, box: TeamBox, team: TeamId) {
  for (const sk of box.skaters) {
    const s = statFor(stats, sk.id, sk.name, team, sk.pos);
    s.team = team; // (traded during the season: he's listed with the club he plays for now)
    s.gp++; s.g += sk.goals; s.a += sk.assists; s.p += sk.points; s.sh += sk.shots; s.pim += sk.pim; s.pm += sk.plusMinus;
    if (sk.pd) s.pd = (s.pd ?? 0) + sk.pd;
    if (sk.hits) s.hits = (s.hits ?? 0) + sk.hits;
    if (sk.blocks) s.blocks = (s.blocks ?? 0) + sk.blocks;
    if (sk.fights) s.fights = (s.fights ?? 0) + sk.fights;
    if (sk.adv) {
      const a = (s.adv ??= { ...emptyOnIce(), icf: 0, ixg: 0, ig: 0 });
      addOnIce(a, sk.adv); roundXg(a);
      a.icf += sk.adv.icf; a.ixg = r3(a.ixg + sk.adv.ixg); a.ig = (a.ig ?? 0) + (sk.adv.ig ?? 0);
      if (sk.adv.z?.some((v) => v)) a.z = addZones(a.z, sk.adv.z);
      if (sk.adv.t?.some((v) => v)) { const t = (a.t ??= new Array(sk.adv.t.length).fill(0)); sk.adv.t.forEach((v, i) => { t[i] = (t[i] ?? 0) + v; }); }
    }
  }
  for (const g of box.goalies) {
    const s = statFor(stats, g.id, g.name, team, "G");
    s.team = team;
    s.gp++; s.saves += g.saves; s.shotsAgainst += g.shotsAgainst; s.ga += g.goalsAgainst;
    if (g.xga != null) s.xga = r3((s.xga ?? 0) + g.xga);
    if (g.net?.some((v) => v)) { const n = (s.net ??= new Array(10).fill(0)); g.net.forEach((v, i) => { n[i] = (n[i] ?? 0) + v; }); }
    if (g.decision === "W") s.gWins++; else if (g.decision === "OTL") s.gOtl++; else if (g.decision === "L") s.gLosses++;
    if (g.goalsAgainst === 0 && g.decision === "W") s.shutouts++;
  }
}
