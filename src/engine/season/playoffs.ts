/**
 * Stanley Cup playoffs: NHL bracket (division-based), best-of-7 series with
 * 2-2-1-1-1 home ice to the higher seed, run from the regular-season standings
 * to a champion.
 */
import type { TeamId } from "../types.ts";
import { simulateGame, PLAYOFF_OT } from "../sim/engine.ts";
import { compactBox } from "./boxscore.ts";
import type { GameResult } from "./types.ts";
import { conferenceField, compareRecords } from "./standings.ts";
import { accumulate, gameIntensity, type Season } from "./season.ts";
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
  po.rounds[ri].forEach((s, i) => {
    if (s.winner) return;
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

/** Play the next game of a best-of-7 (2-2-1-1-1 home ice to the higher seed). */
function simSeriesGame(season: Season, s: Series, roundIdx: number, seriesIdx: number): { res: SimResult; home: TeamId; away: TeamId } | undefined {
  if (s.winner) return;
  const homeOrder: TeamId[] = [s.high, s.high, s.low, s.low, s.high, s.low, s.high];
  // Season-ending injuries (return day beyond the schedule) carry into the playoffs.
  const hurt = new Set<number>();
  for (const id in season.injuries) if (season.injuries[id].returnDay > season.totalDays) hurt.add(Number(id));
  for (const id of season.out ?? []) hurt.add(id); // holdouts don't play in the playoffs either
  const g = s.games.length;
  const homeTri = homeOrder[g];
  const awayTri = homeTri === s.high ? s.low : s.high;
  const seed = (Math.imul(season.seed ^ 0x51ed, 2654435761) + roundIdx * 100003 + seriesIdx * 1009 + g * 17) >>> 0;
  // playoff overtime: 20-minute 5-on-5 periods until somebody scores
  const res = simulateGame(season.simTeams.get(homeTri)!, season.simTeams.get(awayTri)!, seed, hurt, gameIntensity(season, homeTri, awayTri), PLAYOFF_OT);
  if (season.track && (homeTri === season.track || awayTri === season.track)) season.boxes[`P${roundIdx}-${seriesIdx}-${g}`] = compactBox(res);
  noteGame(season, res, season.totalDays, true);
  accumulate(season.playoffStats, res.home, homeTri);
  accumulate(season.playoffStats, res.away, awayTri);
  s.games.push({ homeGoals: res.final.home, awayGoals: res.final.away, winner: res.winner, endedIn: res.endedIn });
  if (res.winner === s.high) s.highWins++; else s.lowWins++;
  if (s.highWins === 4 || s.lowWins === 4) s.winner = s.highWins === 4 ? s.high : s.low;
  return { res, home: homeTri, away: awayTri };
}
