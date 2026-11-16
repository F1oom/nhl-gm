/**
 * The trade market as each club sees it, through the season.
 *
 *  - Plans: contenders pay for players who help now and spend their picks
 *    freely; rebuilders prize youth and picks and discount veterans.
 *  - The deadline: in the last month before it, demand builds. A contender
 *    pays a growing premium for a player who helps now (a rental most of
 *    all), is slower to give one up, and parts with picks more easily; a
 *    seller knows the market's hot and asks a little more for its veterans.
 *  - Brokers: a third club with cap room and a free retention slot will take
 *    a quarter of a contract for a pick, so a deal fits a buyer's cap (the
 *    NHL's three-way "double retention" trades). Each club may keep up to half
 *    of a contract, and no more than three at a time.
 */
import type { LeaguePlayer } from "./roster.ts";
import { valueOfPlayer, pickValue } from "./trades.ts";

export type Plan = "contender" | "bubble" | "rebuilding";
export const DEMAND_DAYS = 30;
export const BROKER_SHARE = 0.25;

/** How hot the deadline market is (0 a month or more out, 1 on deadline day, 0 after it). */
export function deadlineDemand(day: number, deadline: number): number {
  if (day > deadline) return 0;
  const d = deadline - day;
  return d >= DEMAND_DAYS ? 0 : 1 - d / DEMAND_DAYS;
}

const ageOf = (p: LeaguePlayer) => p.age ?? 27;
/** A player who makes a club better this spring. */
export const helpsNow = (p: LeaguePlayer) => p.overall >= 76 && ageOf(p) >= 23;
const expiring = (p: LeaguePlayer) => (p.contract?.yearsRemaining ?? 9) <= 1;

/** What a player is worth to a club with this plan, taking him in ("in") or giving him up ("out"). */
export function marketValue(plan: Plan, p: LeaguePlayer, demand: number, side: "in" | "out"): number {
  let v = valueOfPlayer(p);
  if (plan === "rebuilding") v *= ageOf(p) <= 23 ? 1.2 : ageOf(p) >= 30 ? 0.7 : 1;
  else if (plan === "contender") v *= ageOf(p) >= 30 ? 1.1 : ageOf(p) <= 21 ? 0.85 : 1;
  if (helpsNow(p) && demand > 0) {
    if (side === "in") v *= 1 + demand * (plan === "contender" ? 0.35 : plan === "bubble" ? 0.15 : 0) * (expiring(p) ? 1.15 : 1);
    else v *= 1 + demand * (plan === "contender" ? 0.25 : plan === "rebuilding" ? (expiring(p) ? 0.1 : 0.05) : 0.1);
  }
  return v;
}

/** What a draft pick is worth to a club with this plan (contenders spend theirs more freely as the deadline nears). */
export function pickMarket(plan: Plan, round: number, demand: number): number {
  return pickValue(round) * (plan === "rebuilding" ? 1.3 : plan === "contender" ? 0.8 * (1 - 0.15 * demand) : 1);
}

/** What retaining salary costs the club that keeps it, in trade value: a dollar a season kept, for the seasons it's kept. */
export function retentionCost(kept: number, yearsLeft: number): number {
  return (kept / 1_000_000) * 1.5 * Math.min(3, Math.max(1, yearsLeft));
}

export interface BrokerCandidate { tri: string; room: number; slots: number; plan: Plan }
/** The third club that takes a quarter of a contract for a pick: one with a free retention slot and room for it, a rebuilder first. */
export function findBroker(cands: BrokerCandidate[], capHit: number, yearsLeft: number, exclude: string[]): { tri: string; kept: number; price: number } | null {
  const kept = Math.round((capHit * BROKER_SHARE) / 2_500) * 2_500;
  const ok = cands.filter((c) => !exclude.includes(c.tri) && c.slots > 0 && c.room >= kept);
  if (!ok.length || kept <= 0) return null;
  const best = ok.sort((a, b) => (a.plan === "rebuilding" ? 0 : 1) - (b.plan === "rebuilding" ? 0 : 1) || b.room - a.room)[0];
  return { tri: best.tri, kept, price: retentionCost(kept, yearsLeft) };
}
