/**
 * AI trade offers. Other GMs call you: a team with a hole in its lineup goes
 * after one of your players at that position, and a player who has asked out
 * draws interest from around the league (at a discount — everyone knows you
 * want to move him). Contenders pay with picks and prospects for proven
 * players; rebuilding clubs offer veterans.
 *
 * Every offer is one the AI would actually agree to (it comes out roughly even
 * or ahead on value) and that's cap-legal for both sides — so accepting it
 * always goes through.
 */
import type { LeaguePlayer } from "../roster.ts";
import { valueOfPlayer, pickValue, evaluateTrade, type DraftPickAsset } from "../trades.ts";
import type { TeamRecord } from "./types.ts";
import { Rng } from "../sim/rng.ts";

export interface TradeOffer {
  id: string;
  from: string; // the AI team making the offer
  youSend: number[];
  youReceive: number[];
  sendPicks: string[];
  recvPicks: string[];
  reason: string;
  year: number;
  phase: "season" | "offseason";
  day: number; // season day it was made (0 in the offseason)
}

export interface OfferContext {
  you: string;
  players: LeaguePlayer[]; // whole composed league
  aiTeams: string[];
  teamNames: Record<string, string>;
  picks: DraftPickAsset[]; // tradable picks this year
  pickOwner: (id: string, orig: string) => string;
  capUsed: (tri: string) => number; // current cap total incl. dead cap & buried relief
  cap: number; // this season's upper limit
  records?: Record<string, TeamRecord>; // standings, during the season
  year: number;
  phase: "season" | "offseason";
  day: number;
}

export type Group = "F" | "D" | "G";
export const groupOf = (p: LeaguePlayer): Group => (p.pos === "G" ? "G" : p.pos === "D" ? "D" : "F");
const GROUP_DEPTH: Record<Group, number> = { F: 6, D: 4, G: 1 };
const GROUP_WORDS: Record<Group, string> = { F: "up front", D: "on the blue line", G: "in goal" };

/** Average overall of a team's top-N at a position group. */
export function groupStrength(roster: LeaguePlayer[], g: Group): number {
  const top = roster.filter((p) => groupOf(p) === g).sort((a, b) => b.overall - a.overall).slice(0, GROUP_DEPTH[g]);
  return top.length ? top.reduce((s, p) => s + p.overall, 0) / GROUP_DEPTH[g] : 0;
}

/** The position group where a team is weakest relative to the league. */
export function biggestNeed(roster: LeaguePlayer[], league: Record<Group, number>): Group {
  let best: Group = "F", gap = -Infinity;
  for (const g of ["F", "D", "G"] as Group[]) {
    const d = league[g] - groupStrength(roster, g);
    if (d > gap) { gap = d; best = g; }
  }
  return best;
}

type Asset = { kind: "player"; p: LeaguePlayer; v: number } | { kind: "pick"; pick: DraftPickAsset; v: number };

/** Assemble assets worth about `target` from a pool, closest-first, up to 3 pieces. */
function buildPackage(pool: Asset[], target: number): Asset[] | null {
  const chosen: Asset[] = [];
  let left = target;
  const avail = [...pool];
  for (let i = 0; i < 3 && left > target * 0.1; i++) {
    let bestIdx = -1, bestErr = Infinity;
    for (let j = 0; j < avail.length; j++) {
      const v = avail[j].v;
      if (v > left * 1.15 + 1) continue; // don't overshoot
      const err = Math.abs(left - v);
      if (err < bestErr) { bestErr = err; bestIdx = j; }
    }
    if (bestIdx < 0) break;
    const [a] = avail.splice(bestIdx, 1);
    chosen.push(a);
    left -= a.v;
  }
  const total = chosen.reduce((s, a) => s + a.v, 0);
  return chosen.length && total >= target * 0.85 && total <= target * 1.15 + 1 ? chosen : null;
}

/**
 * Try to build one offer. `targetId` forces the player they're after (a trade
 * request); otherwise a random AI team targets its biggest positional need.
 */
export function makeOffer(ctx: OfferContext, rng: Rng, targetId?: number): TradeOffer | null {
  const byTeam = new Map<string, LeaguePlayer[]>();
  for (const p of ctx.players) {
    if (!p.team) continue;
    let arr = byTeam.get(p.team);
    if (!arr) byTeam.set(p.team, (arr = []));
    arr.push(p);
  }
  const mine = byTeam.get(ctx.you) ?? [];
  if (!mine.length || !ctx.aiTeams.length) return null;

  const league: Record<Group, number> = { F: 0, D: 0, G: 0 };
  for (const g of ["F", "D", "G"] as Group[]) {
    league[g] = ctx.aiTeams.reduce((s, t) => s + groupStrength(byTeam.get(t) ?? [], g), 0) / ctx.aiTeams.length;
  }

  const from = ctx.aiTeams[rng.int(0, ctx.aiTeams.length - 1)];
  const theirs = byTeam.get(from) ?? [];
  const rec = ctx.records?.[from];
  const ptsPct = rec && rec.gp >= 10 ? rec.pts / (2 * rec.gp) : null;
  const contender = ptsPct != null && ptsPct >= 0.56;
  const rebuilding = ptsPct != null && ptsPct < 0.45;

  // --- who they want ---
  let target: LeaguePlayer | undefined;
  let reason: string;
  const name = ctx.teamNames[from] ?? from;
  if (targetId != null) {
    target = mine.find((p) => p.id === targetId);
    if (!target) return null;
    reason = `The ${name} heard ${target.name} wants out and made a call.`;
  } else {
    const need = biggestNeed(theirs, league);
    const franchise = [...mine].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a))[0]?.id;
    let cands = mine.filter((p) => groupOf(p) === need && p.id !== franchise && valueOfPlayer(p) >= 6);
    if (contender) cands = cands.filter((p) => (p.age ?? 27) >= 24); // win-now: proven players
    if (rebuilding) cands = cands.filter((p) => (p.age ?? 27) <= 25); // the future
    if (!cands.length) return null;
    target = rng.weightedPick(cands, (p) => Math.sqrt(valueOfPlayer(p)));
    reason = contender ? `The ${name} are contending and want help ${GROUP_WORDS[need]}.`
      : rebuilding ? `The ${name} are rebuilding and like ${target.name}'s future.`
      : `The ${name} are looking for help ${GROUP_WORDS[need]}.`;
  }
  const V = valueOfPlayer(target);
  if (V < 3) return null;

  // --- what they'll give: roughly fair, a little in their favour, less for a player who's asked out ---
  const TOL = 3;
  const hi = Math.min(targetId != null ? 0.95 : 1.05, (V + TOL - 0.5) / V);
  const lo = targetId != null ? 0.78 : 0.88;
  const give = V * (lo + rng.next() * Math.max(0, hi - lo));

  const theirTop3 = new Set([...theirs].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 3).map((p) => p.id));
  const theirGoalies = theirs.filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall);
  const keepGoalies = new Set(theirGoalies.slice(0, 2).map((p) => p.id));
  const assets: Asset[] = [];
  for (const p of theirs) {
    if (theirTop3.has(p.id) || keepGoalies.has(p.id)) continue;
    const v = valueOfPlayer(p);
    if (v < 1) continue;
    // contenders deal futures, rebuilders deal veterans
    const young = (p.age ?? 27) <= 23;
    if (contender && !young && rng.chance(0.5)) continue;
    if (rebuilding && young && rng.chance(0.7)) continue;
    assets.push({ kind: "player", p, v });
  }
  for (const pk of ctx.picks) {
    if (pk.round > 4 || ctx.pickOwner(pk.id, pk.originalTeam) !== from) continue;
    if (rebuilding && pk.round <= 2) continue; // rebuilders hoard high picks
    assets.push({ kind: "pick", pick: pk, v: pickValue(pk.round) });
  }
  const pkg = buildPackage(assets, give);
  if (!pkg) return null;

  const youReceive = pkg.flatMap((a) => (a.kind === "player" ? [a.p] : []));
  const recvPicks = pkg.flatMap((a) => (a.kind === "pick" ? [a.pick.id] : []));
  const recvValue = pkg.reduce((s, a) => s + a.v, 0);

  // --- the AI must actually agree, and the deal must be cap-legal for both ---
  const verdict = evaluateTrade({
    youSend: [target], youReceive, youSendValue: V, youReceiveValue: recvValue,
    yourCapBefore: ctx.capUsed(ctx.you), partnerCapBefore: ctx.capUsed(from), cap: ctx.cap,
  });
  if (!verdict.accept || !verdict.yourCapLegal) return null;

  return {
    id: `${ctx.year}-${ctx.phase}-${ctx.day}-${from}-${target.id}`,
    from, youSend: [target.id], youReceive: youReceive.map((p) => p.id), sendPicks: [], recvPicks,
    reason, year: ctx.year, phase: ctx.phase, day: ctx.day,
  };
}

/** Make several offers, retrying a few times each (not every team can build a fair package). */
export function makeOffers(ctx: OfferContext, rng: Rng, count: number, targetId?: number): TradeOffer[] {
  const out: TradeOffer[] = [];
  for (let i = 0; i < count; i++) {
    for (let tries = 0; tries < 8; tries++) {
      const o = makeOffer(ctx, rng, targetId);
      if (o && !out.some((x) => x.from === o.from || x.youSend[0] === o.youSend[0])) { out.push(o); break; }
    }
  }
  return out;
}

/** True if every player and pick in the offer is still where the offer assumes. */
export function offerStillValid(o: TradeOffer, teamOf: (id: number) => string | undefined, pickOwner: (id: string) => string, you: string): boolean {
  return o.youSend.every((id) => teamOf(id) === you)
    && o.youReceive.every((id) => teamOf(id) === o.from)
    && o.sendPicks.every((id) => pickOwner(id) === you)
    && o.recvPicks.every((id) => pickOwner(id) === o.from);
}
