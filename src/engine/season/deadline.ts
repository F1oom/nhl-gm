/**
 * Trade deadline.
 *
 * Three-quarters of the way through the season, the league makes its moves:
 * teams in a playoff spot (buyers) acquire veterans and pending free agents
 * (rentals) from teams out of the race (sellers), who cash them in for draft
 * picks. The user's own trade window closes at the deadline and reopens in the
 * offseason. These AI deals change the league's rosters for keeps.
 */
import { yearsSigned } from "../contracts.ts";
import type { LeaguePlayer } from "../roster.ts";
import type { TeamRecord } from "./types.ts";
import { valueOfPlayer } from "../trades.ts";
import { Rng } from "../sim/rng.ts";

/** The deadline falls at this fraction of the regular-season schedule. */
export const DEADLINE_FRACTION = 0.75;

export interface DeadlinePick { id: string; round: number; originalTeam: string }

export interface DeadlineDeal {
  playerId: number;
  playerName: string;
  pos: string;
  overall: number;
  fromTeam: string;
  toTeam: string;
  pickLabel: string; // draft pick going back the other way
  pickId: string | null;
}

const ROUND_LABEL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];

/** A seller's movable rental: a good veteran or a player on an expiring deal. */
function isChip(p: LeaguePlayer): boolean {
  if (p.pos === "G") return false; // don't move goalies at the deadline
  if (p.overall < 72) return false; // only players worth acquiring
  const expiring = !!p.contract && p.contract.expiryStatus === "UFA" && yearsSigned(p.contract) <= 2;
  return expiring || (p.age ?? 27) >= 29;
}

export function generateDeadlineTrades(
  players: LeaguePlayer[],
  records: Record<string, TeamRecord>,
  aiTeams: string[],
  picks: DeadlinePick[],
  pickOwner: (id: string, orig: string) => string,
  year: number,
  rng: Rng,
  maxDeals = 9,
): DeadlineDeal[] {
  // Rank by points percentage; the top half are buyers, the bottom half sellers.
  const ranked = [...aiTeams].sort((a, b) => {
    const pa = records[a] ? records[a].pts / Math.max(1, records[a].gp) : 0;
    const pb = records[b] ? records[b].pts / Math.max(1, records[b].gp) : 0;
    return pb - pa;
  });
  const half = Math.floor(ranked.length / 2);
  const buyers = ranked.slice(0, half);
  const sellers = rng.shuffle(ranked.slice(half));
  if (!buyers.length || !sellers.length) return [];

  const byTeam = new Map<string, LeaguePlayer[]>();
  for (const p of players) {
    if (!p.team) continue;
    (byTeam.get(p.team) ?? byTeam.set(p.team, []).get(p.team)!).push(p);
  }

  const deals: DeadlineDeal[] = [];
  const usedPicks = new Set<string>();

  for (const seller of sellers) {
    if (deals.length >= maxDeals) break;
    const chips = (byTeam.get(seller) ?? []).filter(isChip).sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a));
    if (!chips.length) continue;
    const chip = chips[0];
    const buyer = buyers[rng.int(0, buyers.length - 1)];

    // The buyer sends a mid-round pick; better rentals cost a higher pick.
    const round = chip.overall >= 85 ? 1 : chip.overall >= 80 ? 2 : chip.overall >= 76 ? 3 : 4;
    const pick = picks.find((p) => p.round === round && pickOwner(p.id, p.originalTeam) === buyer && !usedPicks.has(p.id));
    if (pick) usedPicks.add(pick.id);

    deals.push({
      playerId: chip.id,
      playerName: chip.name,
      pos: chip.pos,
      overall: chip.overall,
      fromTeam: seller,
      toTeam: buyer,
      pickLabel: `${year + 1} ${ROUND_LABEL[round - 1]}`,
      pickId: pick?.id ?? null,
    });
  }
  return deals;
}
