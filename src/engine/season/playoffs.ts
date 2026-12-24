/**
 * Stanley Cup playoffs: NHL bracket (division-based), best-of-7 series with
 * 2-2-1-1-1 home ice to the higher seed, run from the regular-season standings
 * to a champion.
 */
import { teamsForGame, afterGame } from "./matchday.ts";
import type { TeamId } from "../types.ts";
import { simulateGame, PLAYOFF_OT, type SimTeam } from "../sim/engine.ts";
import { compactBox } from "./boxscore.ts";
import { coachLines } from "../roster.ts";
import type { GameResult } from "./types.ts";
import { conferenceField, compareRecords } from "./standings.ts";
import { accumulate, gameIntensity, onBox, playerSafety, playHeld, type Season } from "./season.ts";
import { noteGame } from "./gameNotes.ts";
import type { SimResult } from "../sim/events.ts";

export interface Series {
  high: TeamId;
  low: TeamId;
  highWins: number;
  lowWins: number;
  games: GameResult[];
  winner?: TeamId;
  label: string;
}

export interface Playoffs {
  rounds: Series[][];
  roundNames: string[];
  currentRound: number;
  champion?: TeamId;
}

const ROUND_NAMES = ["First Round", "Second Round", "Conference Finals", "Stanley Cup Final"];

export function createPlayoffs(season: Season): Playoffs {
  const east = conferenceField(season.teams, season.records, "Eastern");
  const west = conferenceField(season.teams, season.records, "Western");
  const round1: Series[] = [...east, ...west].map((m) => newSeries(m.high, m.low, m.label));
  return { rounds: [round1], roundNames: ROUND_NAMES, currentRound: 0 };
}

function newSeries(a: TeamId, b: TeamId, label: string): Series {
  return { high: a, low: b, highWins: 0, lowWins: 0, games: [], label };
}

/** Who hosts game `g` of a series (from 0): 2-2-1-1-1 to the higher seed. */
export const homeOf = (s: Series, g: number): TeamId => [s.high, s.high, s.low, s.low, s.high, s.low, s.high][g];

/** A club's playoff games, oldest first, and the next one of a series it's still in. */
export interface PlayoffGame { round: number; game: number; homeTri: TeamId; awayTri: TeamId; result?: GameResult }
export function playoffGamesOf(season: Season, tri: TeamId): { played: (PlayoffGame & { key: string /* its box score's */ })[]; next: PlayoffGame | null } {
  const played: (PlayoffGame & { key: string })[] = [];
  let next: PlayoffGame | null = null;
  season.playoffs?.rounds.forEach((round, r) => {
    const s = round.find((x) => x.high === tri || x.low === tri);
    if (!s) return;
    const at = (g: number, result?: GameResult): PlayoffGame => { const homeTri = homeOf(s, g); return { round: r, game: g + 1, homeTri, awayTri: homeTri === s.high ? s.low : s.high, result }; };
    s.games.forEach((res, g) => played.push({ ...at(g, res), key: `P${r}-${round.indexOf(s)}-${g}` }));
    if (!s.winner) next = at(s.games.length);
  });
  return { played, next };
}

/** Sim every series in the current round, then build the next round (or crown a champion). */
export function simPlayoffRound(season: Season): Series[] {
  const po = season.playoffs;
  if (!po || po.champion) return [];
  const round = po.rounds[po.currentRound];
  round.forEach((s, i) => { if (!s.winner) simSeries(season, s, po.currentRound, i); });
  advanceRound(season);
  return round;
}

/**
 * One playoff night: every unfinished series in the current round plays its
 * next game. When the round is decided, the next one is drawn (or the Cup is
 * won). `capture` sees each game's full result, keyed like the box scores.
 */
export function simPlayoffDay(season: Season, capture?: (key: string, res: SimResult, homeTri: TeamId, awayTri: TeamId) => void) {
  const po = season.playoffs;
  if (!po || po.champion) return;
  const ri = po.currentRound;
  // your game tonight was started live and left: the other series have played theirs, so only yours is left (B-70)
  const begun = po.rounds[ri].findIndex((s, i) => !s.winner && (season.liveTries?.[`p${ri}-${i}-${s.games.length}`] ?? 0) > 0);
  po.rounds[ri].forEach((s, i) => {
    if (s.winner || (begun >= 0 && i !== begun)) return;
    const g = s.games.length;
    const played = simSeriesGame(season, s, ri, i);
    if (played && capture) capture(`P${ri}-${i}-${g}`, played.res, played.home, played.away);
  });
  advanceRound(season);
}

/** If the current round is decided, draw the next round or crown the champion. */
function advanceRound(season: Season) {
  const po = season.playoffs;
  if (!po || po.champion) return;
  const round = po.rounds[po.currentRound];
  if (round.some((s) => !s.winner)) return;
  const winners = round.map((s) => s.winner!);
  if (winners.length === 1) {
    po.champion = winners[0];
    season.phase = "complete";
    return;
  }
  const next: Series[] = [];
  for (let i = 0; i < winners.length; i += 2) {
    const [hi, lo] = [winners[i], winners[i + 1]].sort((x, y) => compareRecords(season.records[x], season.records[y]));
    next.push(newSeries(hi, lo, `${ROUND_NAMES[po.currentRound + 1] ?? "Round"}`));
  }
  po.rounds.push(next);
  po.currentRound++;
}

export function simPlayoffs(season: Season) {
  while (season.playoffs && !season.playoffs.champion) simPlayoffRound(season);
}

function simSeries(season: Season, s: Series, roundIdx: number, seriesIdx: number) {
  while (!s.winner) simSeriesGame(season, s, roundIdx, seriesIdx);
}

/** The next game of a best-of-7, ready to play (2-2-1-1-1 home ice to the higher seed). */
export interface SeriesGameSetup { s: Series; roundIdx: number; seriesIdx: number; g: number; homeTri: TeamId; awayTri: TeamId; home: SimTeam; away: SimTeam; seed: number; hurt: Set<number>; intensity: number }
export function prepareSeriesGame(season: Season, s: Series, roundIdx: number, seriesIdx: number): SeriesGameSetup {
  // Season-ending injuries (return day beyond the schedule) carry into the playoffs.
  const hurt = new Set<number>();
  for (const id in season.injuries) if (season.injuries[id].returnDay > season.totalDays) hurt.add(Number(id));
  for (const id of season.out ?? []) hurt.add(id); // holdouts don't play in the playoffs either
  for (const s of season.suspensions ?? []) if (s.left > 0) hurt.add(s.playerId); // nor the suspended, until they've sat
  const g = s.games.length;
  const homeTri = homeOf(s, g);
  const awayTri = homeTri === s.high ? s.low : s.high;
  const seed = (Math.imul(season.seed ^ 0x51ed, 2654435761) + roundIdx * 100003 + seriesIdx * 1009 + g * 17) >>> 0;
  const [home, away] = teamsForGame(season, coachLines(season.simTeams.get(homeTri)!, hurt), coachLines(season.simTeams.get(awayTri)!, hurt));
  return { s, roundIdx, seriesIdx, g, homeTri, awayTri, home, away, seed, hurt, intensity: gameIntensity(season, homeTri, awayTri) };
}

/** Play the next game of a best-of-7. */
function simSeriesGame(season: Season, s: Series, roundIdx: number, seriesIdx: number): { res: SimResult; home: TeamId; away: TeamId } | undefined {
  if (s.winner) return;
  const setup = prepareSeriesGame(season, s, roundIdx, seriesIdx);
  if (season.held?.key === `p${roundIdx}-${seriesIdx}-${setup.g}`) return { res: playHeld(season), home: setup.homeTri, away: setup.awayTri };
  // playoff overtime: 20-minute 5-on-5 periods until somebody scores
  const res = simulateGame(setup.home, setup.away, setup.seed, setup.hurt, setup.intensity, PLAYOFF_OT);
  recordSeriesGame(season, setup, res);
  return { res, home: setup.homeTri, away: setup.awayTri };
}

/** A playoff game is over (simmed, or coached live): the series, stats and box. */
export function recordSeriesGame(season: Season, setup: SeriesGameSetup, res: SimResult) {
  const { s, roundIdx, seriesIdx, g, homeTri, awayTri, home, away } = setup;
  if (s.winner || s.games.length !== g) return;
  if (season.track && (homeTri === season.track || awayTri === season.track)) { season.boxes[`P${roundIdx}-${seriesIdx}-${g}`] = compactBox(res); onBox.tell?.(season, `P${roundIdx}-${seriesIdx}-${g}`, res); }
  afterGame(season, home, away, res, `P${roundIdx}-${seriesIdx}-${g}`, true);
  noteGame(season, res, season.totalDays, true);
  accumulate(season.playoffStats, res.home, homeTri);
  accumulate(season.playoffStats, res.away, awayTri);
  playerSafety(season, homeTri, awayTri, res, season.totalDays, setup.seed);
  s.games.push({ homeGoals: res.final.home, awayGoals: res.final.away, winner: res.winner, endedIn: res.endedIn });
  if (res.winner === s.high) s.highWins++; else s.lowWins++;
  if (s.highWins === 4 || s.lowWins === 4) s.winner = s.highWins === 4 ? s.high : s.low;
}

/** Tonight's playoff games, all but `tri`'s (its game is being coached live). */
export function simPlayoffNightExcept(season: Season, tri: TeamId, playOthers = true): SeriesGameSetup | null {
  const po = season.playoffs;
  if (!po || po.champion) return null;
  const ri = po.currentRound;
  let mine: SeriesGameSetup | null = null;
  po.rounds[ri].forEach((s, i) => {
    if (s.winner) return;
    if (s.high === tri || s.low === tri) mine = prepareSeriesGame(season, s, ri, i);
    else if (playOthers) simSeriesGame(season, s, ri, i); // (not again when your game is restarted after a reload: they've played tonight)
  });
  return mine;
}

/** After a live playoff game: draw the next round if this one is done. */
export function finishPlayoffNight(season: Season) { advanceRound(season); }
