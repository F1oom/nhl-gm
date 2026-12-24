/** Season-level data model: standings, schedule, accumulated player stats. */
import type { TeamId, Position } from "../types.ts";
import type { OnIce, SkaterAdv } from "../sim/events.ts";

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
  adv?: SkaterAdv; // skater: on-ice at 5-on-5, own attempts and xG (current season only; older seasons have none)
  xga?: number; // goalie: expected goals against (goals saved above expected = xga - ga)
  net?: number[]; // goalie: shots on goal faced (0-4) and goals (5-9) by spot on the net
  pd?: number; // penalties drawn
  fights?: number;
  hits?: number;
  blocks?: number; // blocked shots
  so?: [number, number]; // shootouts: attempts and goals (a goalie: attempts faced and goals let in)
}

/** A club's season at 5-on-5, plus its expected goals for and against at every strength. */
export interface TeamAdv extends OnIce {
  gp: number; xg: number; xgAgainst: number;
  g?: number; gAgainst?: number; // goals for and against on the attempts the xG counts (no empty nets or shootouts)
  zf?: number[]; za?: number[]; // unblocked attempts (0-7) and goals (8-15) by zone, for and against (every strength, no empty nets)
}

export type Phase = "regular" | "playoffs" | "complete";
