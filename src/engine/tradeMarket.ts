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
import { marketAav } from "./offseason/freeagency.ts";
import { approvedList } from "./agents.ts";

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
const expiring = (p: LeaguePlayer) => (p.contract?.yearsRemaining ?? 9) <= 1 && !p.contract?.extension; // (signed on for more: not a rental)

/**
 * What his contract costs a club beyond what he's worth, in trade value (a
 * negative number, or 0): season by season to the end of the deal, his cap hit
 * against what he'd command on the open market at the rating he's likely to
 * have by then, nothing this season for the part he'll miss hurt. Only
 * overpayment counts (a bargain is already in his rating's value); later
 * seasons weigh a little less. A dollar a season is worth what retaining
 * salary costs (retentionCost), so dead money needs a sweetener to move.
 */
export function contractBurden(p: LeaguePlayer, year: number, missFrac = 0): number {
  const c = p.contract;
  if (!c || c.unsigned || c.yearsRemaining <= 0 || (c.entryLevel && !c.extension)) return 0;
  let ovr = p.overall, age = ageOf(p), sum = 0;
  const pot = p.potential ?? ovr;
  const ext = c.extension, own = c.entryLevel ? 0 : c.yearsRemaining; // (an entry-level deal costs nothing to take on; the extension after it can)
  for (let y = 0; y < Math.min(9, c.yearsRemaining + (ext?.years ?? 0)); y++) {
    const worth = marketAav(Math.round(ovr), age, year + y) * (y === 0 ? 1 - Math.min(1, Math.max(0, missFrac)) : 1);
    const hit = y < c.yearsRemaining ? (y < own ? c.capHit : 0) : ext!.capHit; // the extension he's signed, once this deal ends
    const over = hit - worth;
    if (over > 0) sum += (over / 1_000_000) * 1.5 * Math.pow(0.85, y);
    age++;
    ovr += age <= 24 ? Math.min(2, Math.max(0, (pot - ovr) / 3)) : age <= 29 ? 0 : age <= 32 ? -1 : age <= 35 ? -2 : -4;
  }
  return -Math.round(sum * 10) / 10;
}

/** What a player is worth to a club with this plan, taking him in ("in") or giving him up ("out"); with `terms`, his contract counts too. */
export function marketValue(plan: Plan, p: LeaguePlayer, demand: number, side: "in" | "out", terms?: { year: number; miss?: number }): number {
  let v = valueOfPlayer(p);
  if (plan === "rebuilding") v *= ageOf(p) <= 23 ? 1.2 : ageOf(p) >= 30 ? 0.7 : 1;
  else if (plan === "contender") v *= ageOf(p) >= 30 ? 1.1 : ageOf(p) <= 21 ? 0.85 : 1;
  if (helpsNow(p) && demand > 0) {
    if (side === "in") v *= 1 + demand * (plan === "contender" ? 0.35 : plan === "bubble" ? 0.15 : 0) * (expiring(p) ? 1.15 : 1);
    else v *= 1 + demand * (plan === "contender" ? 0.25 : plan === "rebuilding" ? (expiring(p) ? 0.1 : 0.05) : 0.1);
  }
  return terms ? v + contractBurden(p, terms.year, terms.miss ?? 0) : v;
}

/**
 * Why a player's clause blocks a trade to `to`, or null: a no-move or no-trade
 * clause means he has to agree, and he agrees only to the clubs on his list
 * (mostly contenders). `approved` overrides the list (a holdout's own demands); `you` is your club, to say it right.
 */
export function clauseBlock(p: LeaguePlayer, to: string, contenders: string[], all: string[], approved?: string[], you?: string | null): string | null {
  const clause = p.contract?.clause ?? "none";
  if (clause === "none") return null;
  const ok = approved ?? approvedList(p.id, clause, contenders, all, p.team);
  if (ok.includes(to)) return null;
  return `${p.name} won’t waive his ${clause === "NMC" ? "no-move" : "no-trade"} clause to ${to === you ? "join you" : "go there"}.`;
}

/** What a draft pick is worth to a club with this plan (contenders spend theirs more freely as the deadline nears). */
/**
 * What a club makes of several players for fewer (beta review B-40): quantity doesn't buy quality. The best
 * `fullCount` pieces (as many as it sends back) count in full; each one past that is a roster spot to clear
 * and a lesser player, worth less and less. A piece that costs more than it's worth always counts in full.
 */
export const DEPTH_WEIGHTS = [0.7, 0.5, 0.35, 0.25];
export function packageWorth(values: number[], fullCount: number): number {
  const good = values.filter((v) => v > 0).sort((a, b) => b - a), bad = values.filter((v) => v <= 0);
  const keep = Math.max(1, fullCount);
  return good.reduce((s, v, i) => s + v * (i < keep ? 1 : DEPTH_WEIGHTS[Math.min(i - keep, DEPTH_WEIGHTS.length - 1)]), 0) + bad.reduce((s, v) => s + v, 0);
}

export function pickMarket(plan: Plan, round: number, demand: number, slot?: number): number {
  return pickValue(round, slot) * (plan === "rebuilding" ? 1.3 : plan === "contender" ? 0.8 * (1 - 0.15 * demand) : 1);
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
