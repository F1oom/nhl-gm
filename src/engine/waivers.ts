/**
 * Waivers. During the season a veteran can't simply be sent to the minors: he
 * goes on waivers first, and for a day (two for AI moves) any other team can
 * claim him, contract and all. If several teams claim him, the one lowest in
 * the standings gets him. A player who clears can go up and down freely for
 * the rest of the season.
 *
 * Exempt: players 21 and under, and young players who aren't established yet
 * (24 and under, fewer than 80 NHL games, rated under 74).
 */
import type { LeaguePlayer } from "./roster.ts";

export interface WaiverEntry {
  playerId: number;
  from: string; // team that placed him
  year: number;
  placed: number; // season day
  resolves: number; // season day claims are settled
  userClaim: boolean; // you've put in a claim
}

export interface WaiverResult {
  playerId: number;
  name: string;
  from: string;
  to: string | null; // claiming team, or null if he cleared
  year: number;
  day: number;
  userClaimed: boolean;
}

export const USER_WAIVER_DAYS = 1;
export const AI_WAIVER_DAYS = 2;

export function waiverExempt(p: Pick<LeaguePlayer, "age" | "overall">, careerGames: number): boolean {
  const age = p.age ?? 27;
  if (age <= 21) return true;
  return age <= 24 && careerGames < 80 && p.overall < 74;
}

const groupOf = (p: LeaguePlayer) => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");

/**
 * How likely an AI club is to claim a player: only if he's better than the
 * worst player it dresses at his position, it has the cap room and a contract
 * spot, with big contracts a harder sell.
 */
export function claimChance(p: LeaguePlayer, nhlRoster: LeaguePlayer[], capRoom: number, contracts: number, contractLimit: number): number {
  const capHit = p.contract?.capHit ?? 0;
  if (capHit > capRoom || contracts >= contractLimit) return 0;
  const same = nhlRoster.filter((x) => groupOf(x) === groupOf(p)).sort((a, b) => a.overall - b.overall);
  const worst = same[0]?.overall ?? 0;
  const margin = p.overall - worst;
  if (margin < 2) return 0;
  let chance = Math.min(0.85, 0.15 + margin * 0.1);
  if (capHit > 3e6) chance *= 0.5;
  if ((p.age ?? 27) >= 33) chance *= 0.6;
  return chance;
}

/** Who gets him: the claiming team lowest in the standings (by points percentage). */
export function claimWinner(claimants: string[], pointsPct: (tri: string) => number): string | null {
  if (!claimants.length) return null;
  return [...claimants].sort((a, b) => pointsPct(a) - pointsPct(b))[0];
}

/**
 * The player an AI club would put on waivers to send down: a non-exempt
 * veteran it's already keeping in the minors, who hasn't cleared this season.
 */
export function aiWaiverCandidate(minors: LeaguePlayer[], exempt: (p: LeaguePlayer) => boolean, cleared: (id: number) => boolean): LeaguePlayer | null {
  const pool = minors.filter((p) => !exempt(p) && !cleared(p.id) && p.overall >= 55 && p.pos !== "G");
  if (!pool.length) return null;
  return pool.sort((a, b) => b.overall - a.overall)[0];
}
