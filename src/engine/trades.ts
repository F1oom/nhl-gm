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
  slot?: number; // where in the round its club would pick today, 1 being first (ui/pickOutlook)
  away?: number; // drafts after the next one: 0 (or left out) is the next draft, up to PICK_YEARS_AHEAD
  top?: number; // a protected first: its club keeps it if it lands this high (10: top-10 protected), and gives a later one
}

/** How far past the next draft picks can be traded: in 2026-27, the 2027 draft's and 2028 to 2030's. */
export const PICK_YEARS_AHEAD = 3;

/** Every pick on the market: the next draft's (`year`) and the ones after it, sooner ones first. */
export function picksAhead(teamTris: string[], year: number, slots?: ReadonlyMap<string, number>): DraftPickAsset[] {
  return Array.from({ length: PICK_YEARS_AHEAD + 1 }, (_, away) => generatePicks(teamTris, year + away, slots).map((p) => ({ ...p, away }))).flat();
}

/** One future draft (rounds 1–7) per team; `slots` says where each club is likely to pick. */
export function generatePicks(teamTris: string[], year = 2027, slots?: ReadonlyMap<string, number>): DraftPickAsset[] {
  const picks: DraftPickAsset[] = [];
  for (const tri of teamTris) {
    for (let r = 1; r <= 7; r++) picks.push({ id: `${tri}-${year}-R${r}`, year, round: r, originalTeam: tri, ...(slots?.has(tri) ? { slot: slots.get(tri) } : {}) });
  }
  return picks;
}

// a later year's pick: worth less for the wait, and today's standings say less and less about where it'll fall
const WAIT = [1, 0.88, 0.77, 0.68], SLOT_TRUST = [1, 0.55, 0.3, 0.15];
const yearsAway = (away: number) => Math.max(0, Math.min(PICK_YEARS_AHEAD, away));
/** How strongly a club's plan colours what it makes of a pick: a rebuild today may be over in three years. */
const PLAN_TRUST = [1, 0.8, 0.6, 0.45];
/** What a club with this plan makes of a pick, against its usual value: rebuilders prize them, contenders spend them (more freely as the deadline nears). */
export function planPickFactor(plan: "contender" | "bubble" | "rebuilding", away = 0, demand = 0): number {
  const f = plan === "rebuilding" ? 1.3 : plan === "contender" ? 0.8 * (1 - 0.15 * demand) : 1;
  return 1 + (f - 1) * PLAN_TRUST[yearsAway(away)];
}
// the last round general managers bring up themselves, by how far off the draft is: as in the NHL, a pick three years out is only moved when someone asks for it
const ROUNDS_IN_PLAY = [7, 3, 1, 0];
/** A club that has given up this many of its own coming firsts won't offer another. */
const FIRSTS_GONE = 2;
/** The picks of `tri`'s that general managers build deals from, down to `lastRound`. (In the Trade Centre you can ask for, and offer, any of them.) */
export function picksInPlay(picks: DraftPickAsset[], ownerOf: (id: string, orig: string) => string, tri: string, lastRound: number): DraftPickAsset[] {
  const gone = picks.filter((pk) => pk.round === 1 && pk.originalTeam === tri && ownerOf(pk.id, tri) !== tri).length;
  return picks.filter((pk) => pk.round <= Math.min(lastRound, ROUNDS_IN_PLAY[yearsAway(pk.away ?? 0)]) && ownerOf(pk.id, pk.originalTeam) === tri
    && !(pk.round === 1 && pk.originalTeam === tri && gone >= FIRSTS_GONE));
}

const PICK_VALUE: Record<number, number> = { 1: 34, 2: 17, 3: 9, 4: 5.5, 5: 3.5, 6: 2.2, 7: 1.3 };
/**
 * A pick's value, by its round and (when it's known) where in the round it should fall. A first-rounder swings
 * the most: the first overall is worth over twice the last of the round. An average slot is worth the round's value.
 * `away`: how many drafts after the next one it's for.
 */
export function pickValue(round: number, slot?: number, away = 0, top = 0): number {
  if (top > 0 && round === 1) return protectedValue(slot, away, top);
  const k = yearsAway(away), v = (PICK_VALUE[round] ?? 1) * WAIT[k];
  if (slot == null) return v;
  const x = Math.max(0, Math.min(1, (32 - slot) / 31)); // 1 for the first pick of the round, 0 for the last
  return v * (1 + ((round === 1 ? 0.7 + 0.95 * x * x : 0.87 + 0.26 * x) - 1) * SLOT_TRUST[k]);
}
/** How far off a guess at where a first will land can be, in spots, by how many drafts away it is. */
const SLOT_SPREAD = [5, 8, 9, 9.5];
/**
 * A protected first: what it's worth over every spot it could land. Inside the protection you wait for that
 * club's next first instead, so a protected pick from a bad club loses the most.
 */
function protectedValue(slot: number | undefined, away: number, top: number): number {
  const k = yearsAway(away), mid = 16.5 + ((slot ?? 16.5) - 16.5) * SLOT_TRUST[k];
  let all = 0, over = 0, chance = 0, weight = 0;
  for (let spot = 1; spot <= 32; spot++) {
    const w = Math.exp(-(((spot - mid) / SLOT_SPREAD[k]) ** 2) / 2), v = w * pickValue(1, spot);
    weight += w; all += v;
    if (spot > top) over += v; else chance += w;
  }
  const later = pickValue(1, slot, away + 1) * (k === PICK_YEARS_AHEAD ? 0.9 : 1);
  return pickValue(1, slot, away) * (over / all) + (chance / weight) * later;
}
/** A pick's value. */
export const worthOfPick = (pk: Pick<DraftPickAsset, "round" | "slot" | "away" | "top">): number => pickValue(pk.round, pk.slot, pk.away, pk.top);

/** The first-rounder a club gives instead when it keeps a protected one: its next that it still has, up to three drafts on. */
export function firstInstead(owners: Record<string, string>, club: string, year: number): string | null {
  for (let y = year + 1; y <= year + PICK_YEARS_AHEAD; y++) { const id = `${club}-${y}-R1`; if ((owners[id] ?? club) === club) return id; }
  return null;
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
