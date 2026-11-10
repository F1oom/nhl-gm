/**
 * Draft order and AI drafting.
 *
 * Order follows the NHL: the 16 teams that missed the playoffs pick first,
 * worst record first, with a lottery for the top two picks (see runLottery);
 * then playoff teams by how far they went, the champion last. Later rounds
 * follow the order before the lottery. AI teams take the best prospect
 * available by projected value (rating weighted by upside).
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

/** The NHL's lottery odds (%) for the 16 non-playoff teams, worst record first. */
export const LOTTERY_ODDS = [18.5, 13.5, 11.5, 9.5, 8.5, 7.5, 6.5, 6.0, 5.0, 3.5, 3.0, 2.5, 2.0, 1.5, 0.5, 0.5];
/** No team can move up more than this many spots in the lottery. */
export const MAX_JUMP = 10;
/** How many picks are drawn. */
export const LOTTERY_DRAWS = 2;

export interface LotteryDraw { pick: number; winner: string; fromSlot: number; jumpCapped: boolean }
export interface Lottery {
  field: string[]; // lottery teams, worst record first (their slot before the draw)
  odds: number[]; // % chance at the first pick, by slot
  draws: LotteryDraw[]; // the balls drawn, first pick first
  order: string[]; // the lottery teams' first-round order after the draw
}

/**
 * The NHL draft lottery: two draws, weighted by the odds, for the first two
 * picks. A team can win only once and can move up at most MAX_JUMP spots —
 * if a team further back wins, it moves up 10 and the pick goes to the
 * best-placed team left. Everyone else keeps their order behind the winners.
 */
export function runLottery(field: string[], rng: Rng): Lottery {
  const odds = field.map((_, i) => LOTTERY_ODDS[i] ?? 0);
  const placed = new Map<number, string>(); // pick index -> team
  const used = new Set<string>();
  const draws: LotteryDraw[] = [];
  for (let pick = 0; pick < Math.min(LOTTERY_DRAWS, field.length); pick++) {
    const pool = field.map((t, i) => ({ t, i })).filter((x) => !used.has(x.t));
    const w = pool.map((x) => odds[x.i]);
    const won = pool[rng.weightedIndex(w)];
    used.add(won.t);
    const capped = won.i - pick > MAX_JUMP;
    if (capped) {
      // the winner moves up 10; the pick itself falls to the best-placed team left
      const to = field.find((t) => !used.has(t))!;
      used.add(to);
      placed.set(pick, to);
      placed.set(won.i - MAX_JUMP, won.t);
    } else placed.set(pick, won.t);
    draws.push({ pick: pick + 1, winner: won.t, fromSlot: won.i + 1, jumpCapped: capped });
  }
  const rest = field.filter((t) => ![...placed.values()].includes(t));
  const order: string[] = [];
  for (let i = 0; i < field.length; i++) order.push(placed.get(i) ?? rest.shift()!);
  return { field, odds, draws, order };
}

/**
 * The draft's base order from the season: non-playoff teams worst first, then
 * playoff teams by the round they went out in (worst record first within a
 * round), the runner-up second-last and the champion last.
 */
export function baseDraftOrder(worstFirst: string[], playoffs?: { rounds: { high: string; low: string; winner?: string }[][]; champion?: string }): { order: string[]; lotteryTeams: number } {
  if (!playoffs) return { order: worstFirst, lotteryTeams: Math.min(16, worstFirst.length) };
  const outIn = new Map<string, number>(); // team -> round it lost in (0-based); champion = rounds
  playoffs.rounds.forEach((round, r) => round.forEach((s) => {
    if (s.winner) outIn.set(s.winner === s.high ? s.low : s.high, r);
  }));
  if (playoffs.champion) outIn.set(playoffs.champion, playoffs.rounds.length);
  const missed = worstFirst.filter((t) => !outIn.has(t));
  const made = worstFirst.filter((t) => outIn.has(t)).sort((a, b) => outIn.get(a)! - outIn.get(b)! || worstFirst.indexOf(a) - worstFirst.indexOf(b));
  return { order: [...missed, ...made], lotteryTeams: missed.length };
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
