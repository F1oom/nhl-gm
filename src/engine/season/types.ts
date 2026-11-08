/** Season-level data model: standings, schedule, accumulated player stats. */
import type { TeamId, Position } from "../types.ts";

export interface TeamRecord {
  tri: TeamId;
  gp: number;
  w: number;
  l: number;
  otl: number; // overtime/shootout losses (1 point)
  pts: number;
  gf: number;
  ga: number;
  streak: number; // +n win streak / -n losing streak
}

export interface GameResult {
  homeGoals: number;
  awayGoals: number;
  winner: TeamId;
  endedIn: "REG" | "OT" | "SO";
}

export interface ScheduledGame {
  id: number;
  day: number;
  homeTri: TeamId;
  awayTri: TeamId;
  result?: GameResult;
}

export interface SeasonPlayerStat {
  id: number;
  name: string;
  team: TeamId;
  pos: Position;
  gp: number;
  g: number;
  a: number;
  p: number;
  sh: number;
  pim: number;
  pm: number;
  // goalie
  gWins: number;
  gLosses: number;
  gOtl: number;
  saves: number;
  shotsAgainst: number;
  ga: number;
  shutouts: number;
}

export type Phase = "regular" | "playoffs" | "complete";
