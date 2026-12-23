/**
 * Trade valuation and AI decision-making.
 *
 * Every player and draft pick gets a trade value (a single number on a shared
 * scale). AI teams accept a proposal only when they come out roughly even or
 * ahead on value AND the deal keeps them cap-legal — the same logic a real GM
 * uses. Values weight rating heavily (convex, so stars are worth far more than
 * the sum of role players), reward young high-potential players, and fade with
 * age.
 */
import type { LeaguePlayer } from "./roster.ts";


export interface DraftPickAsset {
  id: string; // e.g. "EDM-2027-R1"
  year: number;
  round: number;
  originalTeam: string;
  slot?: number; // where in the round it's likely to fall, 1 being first (ui/pickOutlook)
}

/** One future draft (rounds 1–7) per team; `slots` says where each club is likely to pick. */
export function generatePicks(teamTris: string[], year = 2027, slots?: ReadonlyMap<string, number>): DraftPickAsset[] {
  const picks: DraftPickAsset[] = [];
  for (const tri of teamTris) {
    for (let r = 1; r <= 7; r++) picks.push({ id: `${tri}-${year}-R${r}`, year, round: r, originalTeam: tri, ...(slots?.has(tri) ? { slot: slots.get(tri) } : {}) });
  }
  return picks;
}

const PICK_VALUE: Record<number, number> = { 1: 34, 2: 17, 3: 9, 4: 5.5, 5: 3.5, 6: 2.2, 7: 1.3 };
/**
 * A pick's value, by its round and (when it's known) where in the round it should fall. A first-rounder swings
 * the most: the first overall is worth over twice the last of the round. An average slot is worth the round's value.
 */
export function pickValue(round: number, slot?: number): number {
  const v = PICK_VALUE[round] ?? 1;
  if (slot == null) return v;
  const x = Math.max(0, Math.min(1, (32 - slot) / 31)); // 1 for the first pick of the round, 0 for the last
  return v * (round === 1 ? 0.7 + 0.95 * x * x : 0.87 + 0.26 * x);
}

/** Trade value of a player (shared scale with pick values). */
export function playerTradeValue(overall: number, age: number, potential = overall): number {
  let v = Math.pow(Math.max(0, overall - 55), 1.9) / 6; // convex in rating
  if (potential > overall) {
    const youngBonus = age <= 20 ? 1 : age <= 23 ? 0.6 : age <= 25 ? 0.3 : 0.1;
    v += (potential - overall) * youngBonus * 4; // prospect upside
  }
  const ageMult = age <= 22 ? 1.1 : age <= 27 ? 1 : age <= 30 ? 0.85 : age <= 33 ? 0.6 : 0.4;
  return Math.round(v * ageMult * 10) / 10;
}

export function valueOfPlayer(p: LeaguePlayer): number {
  return playerTradeValue(p.overall, p.age ?? 27, p.potential ?? p.overall);
}

export function teamCapUsed(roster: LeaguePlayer[]): number {
  return roster.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
}

export interface TradeVerdict {
  accept: boolean;
  reason: string;
  partnerValueDelta: number; // >0 means the AI team gains value
  partnerCapAfter: number;
  yourCapAfter: number;
  yourCapLegal: boolean;
}

export interface TradeSides {
  youReceive: LeaguePlayer[];
  youSend: LeaguePlayer[];
  youReceiveValue: number; // includes pick values
  youSendValue: number;
  yourCapBefore: number;
  partnerCapBefore: number;
  cap: number; // this season's upper limit
  tolerance?: number; // how far below even the partner will go (difficulty.ts); 3 when left out
  // each side's cap once the deal is done, counted the way the game will count it (LTIR at nothing, a minor-leaguer
  // at his buried charge, and whoever comes up to fill the roster); without it, the raw cap hits are added and taken away
  capAfter?: { you: number; partner: number };
}

/** The AI partner's view of the proposal. */
export function evaluateTrade(t: TradeSides): TradeVerdict {
  // From the partner's side: they receive what you send, give what you receive.
  const partnerValueDelta = t.youSendValue - t.youReceiveValue;
  const capInHits = t.youSend.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
  const capOutHits = t.youReceive.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
  const partnerCapAfter = t.capAfter?.partner ?? t.partnerCapBefore + capInHits - capOutHits;
  const yourCapAfter = t.capAfter?.you ?? t.yourCapBefore + capOutHits - capInHits;
  // A team may stay over the cap only if a trade doesn't make it worse.
  const yourCapLegal = yourCapAfter <= t.cap || yourCapAfter <= t.yourCapBefore;

  const partnerCapOk = partnerCapAfter <= t.cap || partnerCapAfter <= t.partnerCapBefore;
  const TOL = t.tolerance ?? 3; // AI tolerates a small value loss for a fair deal (more or less with the difficulty)

  let accept = true;
  let reason = "This works for us — deal.";
  if (!partnerCapOk) { accept = false; reason = "We can't fit that under the cap."; }
  else if (partnerValueDelta < -TOL) {
    accept = false;
    reason = partnerValueDelta < Math.min(-15, -TOL - 12) ? "That's nowhere close — we'd be giving up far too much."
      : "We'd need more coming back to make that worth it.";
  }
  return { accept, reason, partnerValueDelta, partnerCapAfter, yourCapAfter, yourCapLegal };
}
