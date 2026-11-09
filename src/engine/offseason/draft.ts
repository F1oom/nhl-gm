/**
 * Draft order and AI drafting.
 *
 * Order follows the NHL convention — worst regular-season record picks first —
 * with a simple lottery that lets one of the bottom few teams jump to first
 * overall. The same order repeats each of the 7 rounds. AI teams take the best
 * prospect available by projected value (rating weighted by upside).
 */
import type { LeaguePlayer } from "../roster.ts";
import { playerTradeValue } from "../trades.ts";
import { Rng } from "../sim/rng.ts";

export interface DraftPickMade {
  overall: number; // 1..224
  round: number;
  team: string;
  playerId: number;
  playerName: string;
}

/** @param worstFirst team tris ordered by record, worst → best. */
export function buildDraftOrder(worstFirst: string[], rng: Rng, rounds = 7): string[] {
  const round1 = [...worstFirst];
  // Lottery: one of the bottom 3 can win the first overall pick.
  const winner = rng.int(0, Math.min(2, round1.length - 1));
  if (winner > 0) {
    const [team] = round1.splice(winner, 1);
    round1.unshift(team);
  }
  const order: string[] = [];
  for (let r = 0; r < rounds; r++) order.push(...round1);
  return order;
}

/** Projected draft value of a prospect — upside matters as much as current rating. */
export function prospectValue(p: LeaguePlayer): number {
  return playerTradeValue(p.overall, p.age ?? 18, p.potential ?? p.overall);
}

/** Best available by a team's own valuation (defaults to true projected value). */
export function aiSelect(available: LeaguePlayer[], valueOf: (p: LeaguePlayer) => number = prospectValue): LeaguePlayer {
  let best = available[0];
  let bestV = valueOf(best);
  for (let i = 1; i < available.length; i++) {
    const v = valueOf(available[i]);
    if (v > bestV) { best = available[i]; bestV = v; }
  }
  return best;
}
