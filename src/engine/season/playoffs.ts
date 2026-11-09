/**
 * Stanley Cup playoffs: NHL bracket (division-based), best-of-7 series with
 * 2-2-1-1-1 home ice to the higher seed, run from the regular-season standings
 * to a champion.
 */
import type { TeamId } from "../types.ts";
import { simulateGame } from "../sim/engine.ts";
import type { GameResult } from "./types.ts";
import { conferenceField, compareRecords } from "./standings.ts";
import type { Season } from "./season.ts";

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

  const winners = round.map((s) => s.winner!);
  if (winners.length === 1) {
    po.champion = winners[0];
    season.phase = "complete";
    return round;
  }
  const next: Series[] = [];
  for (let i = 0; i < winners.length; i += 2) {
    const [hi, lo] = [winners[i], winners[i + 1]].sort((x, y) => compareRecords(season.records[x], season.records[y]));
    next.push(newSeries(hi, lo, `${ROUND_NAMES[po.currentRound + 1] ?? "Round"}`));
  }
  po.rounds.push(next);
  po.currentRound++;
  return round;
}

export function simPlayoffs(season: Season) {
  while (season.playoffs && !season.playoffs.champion) simPlayoffRound(season);
}

function simSeries(season: Season, s: Series, roundIdx: number, seriesIdx: number) {
  // best-of-7, 2-2-1-1-1 home ice to the higher seed
  const homeOrder: TeamId[] = [s.high, s.high, s.low, s.low, s.high, s.low, s.high];
  // Season-ending injuries (return day beyond the schedule) carry into the playoffs.
  const hurt = new Set<number>();
  for (const id in season.injuries) if (season.injuries[id].returnDay > season.totalDays) hurt.add(Number(id));
  let g = 0;
  while (s.highWins < 4 && s.lowWins < 4) {
    const homeTri = homeOrder[g];
    const awayTri = homeTri === s.high ? s.low : s.high;
    const seed = (Math.imul(season.seed ^ 0x51ed, 2654435761) + roundIdx * 100003 + seriesIdx * 1009 + g * 17) >>> 0;
    const res = simulateGame(season.simTeams.get(homeTri)!, season.simTeams.get(awayTri)!, seed, hurt);
    s.games.push({ homeGoals: res.final.home, awayGoals: res.final.away, winner: res.winner, endedIn: res.endedIn });
    if (res.winner === s.high) s.highWins++; else s.lowWins++;
    g++;
  }
  s.winner = s.highWins === 4 ? s.high : s.low;
}
