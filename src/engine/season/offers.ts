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
  retained?: { id: number; pct: number; by: string }; // salary one side keeps on a player in the deal
  expires?: number; // deadline day: the hour the offer comes off the table
  kind?: "sell" | "cap" | "goalie"; // a call from the other club's plan (see pitches.ts): they're selling, need cap room, or need a goalie
}

/**
 * How a club prices a player and whether he'll go: his value with his contract counted (what he's
 * paid beyond his worth to the end of it, and the part of this season he'll miss hurt), and his
 * no-move or no-trade clause. Every trade screen uses the same terms (ui/tradeOffice.tradeTerms).
 */
export interface TradeTerms {
  worth: (p: LeaguePlayer) => number;
  block: (p: LeaguePlayer, to: string) => string | null;
}

export interface OfferContext {
  terms?: TradeTerms; // without them, plain player value and no clauses (the engine checks)
  you: string;
  players: LeaguePlayer[]; // whole composed league
  aiTeams: string[];
  teamNames: Record<string, string>;
  picks: DraftPickAsset[]; // tradable picks this year
  pickOwner: (id: string, orig: string) => string;
  capUsed: (tri: string) => number; // current cap total incl. dead cap & buried relief
  capAfter?: (partner: string, youSend: LeaguePlayer[], youReceive: LeaguePlayer[]) => { you: number; partner: number }; // both caps once a deal is done
  cap: number; // this season's upper limit
  records?: Record<string, TeamRecord>; // standings, during the season
  year: number;
  phase: "season" | "offseason";
  day: number;
}

/** A player's trade value under the context's terms. */
export const worthOf = (ctx: Pick<OfferContext, "terms">, p: LeaguePlayer) => (ctx.terms ? ctx.terms.worth(p) : valueOfPlayer(p));
/** Why a player won't go to `to` (his clause), or null. */
export const blockOf = (ctx: Pick<OfferContext, "terms">, p: LeaguePlayer, to: string) => ctx.terms?.block(p, to) ?? null;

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
 * Why a team is asking about one specific player of yours:
 *  - "request": he's asked out, so offers come in at a discount;
 *  - "block": you put him on the trade block; fair offers;
 *  - "shop": you asked what a particular team would give; fair offers.
 */
export type OfferMode = "request" | "block" | "shop";

/**
 * Try to build one offer. `targetId` forces the player they're after (with
 * `opts.mode` saying why); otherwise a random AI team targets its biggest
 * positional need. `opts.from` forces which team makes the offer.
 */
export function makeOffer(ctx: OfferContext, rng: Rng, targetId?: number, opts: { mode?: OfferMode; from?: string } = {}): TradeOffer | null {
  const mode: OfferMode = opts.mode ?? "request";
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

  const from = opts.from ?? ctx.aiTeams[rng.int(0, ctx.aiTeams.length - 1)];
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
    reason = mode === "request" ? `The ${name} heard ${target.name} wants out and made a call.`
      : mode === "block" ? `The ${name} saw ${target.name} on your trade block.`
      : `What the ${name} would give for ${target.name}.`;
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
  if (blockOf(ctx, target, from)) return null; // he won't waive his clause to go there
  const V = worthOf(ctx, target);
  if (V < 3) return null;

  // --- what they'll give: roughly fair, a little in their favour, less for a player who's asked out ---
  const TOL = 3;
  const discount = targetId != null && mode === "request";
  const hi = Math.min(discount ? 0.95 : 1.05, (V + TOL - 0.5) / V);
  const lo = discount ? 0.78 : mode === "shop" ? 0.92 : 0.88;
  const give = V * (lo + rng.next() * Math.max(0, hi - lo));

  const theirTop3 = new Set([...theirs].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 3).map((p) => p.id));
  const theirGoalies = theirs.filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall);
  const keepGoalies = new Set(theirGoalies.slice(0, 2).map((p) => p.id));
  const assets: Asset[] = [];
  for (const p of theirs) {
    if (theirTop3.has(p.id) || keepGoalies.has(p.id) || blockOf(ctx, p, ctx.you)) continue;
    const v = worthOf(ctx, p);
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
    assets.push({ kind: "pick", pick: pk, v: pickValue(pk.round, pk.slot) });
  }
  const pkg = buildPackage(assets, give);
  if (!pkg) return null;

  const youReceive = pkg.flatMap((a) => (a.kind === "player" ? [a.p] : []));
  const recvPicks = pkg.flatMap((a) => (a.kind === "pick" ? [a.pick.id] : []));
  const recvValue = pkg.reduce((s, a) => s + a.v, 0);

  // --- the AI must actually agree, and the deal must be cap-legal for both ---
  const verdict = evaluateTrade({
    youSend: [target], youReceive, youSendValue: V, youReceiveValue: recvValue,
    yourCapBefore: ctx.capUsed(ctx.you), partnerCapBefore: ctx.capUsed(from), cap: ctx.cap, capAfter: ctx.capAfter?.(from, [target], youReceive),
  });
  if (!verdict.accept || !verdict.yourCapLegal) return null;

  return {
    id: `${ctx.year}-${ctx.phase}-${ctx.day}-${from}-${target.id}`,
    from, youSend: [target.id], youReceive: youReceive.map((p) => p.id), sendPicks: [], recvPicks,
    reason, year: ctx.year, phase: ctx.phase, day: ctx.day,
  };
}

/** Make several offers, retrying a few times each (not every team can build a fair package). */
export function makeOffers(ctx: OfferContext, rng: Rng, count: number, targetId?: number, mode: OfferMode = "request"): TradeOffer[] {
  const out: TradeOffer[] = [];
  for (let i = 0; i < count; i++) {
    for (let tries = 0; tries < 8; tries++) {
      const o = makeOffer(ctx, rng, targetId, { mode });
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

/** The best package each AI team would offer right now for one of your players, best first. */
export function shopPlayer(ctx: OfferContext, playerId: number, seed: number): TradeOffer[] {
  const out: TradeOffer[] = [];
  ctx.aiTeams.forEach((tri, i) => {
    // a few tries per team: keep the richest package it can put together
    let best: TradeOffer | null = null, bestV = -1;
    for (let t = 0; t < 4; t++) {
      const o = makeOffer(ctx, new Rng((seed + i * 7919 + t * 104729) >>> 0), playerId, { mode: "shop", from: tri });
      if (!o) continue;
      const v = offerValue(ctx, o).recv;
      if (v > bestV) { best = o; bestV = v; }
    }
    if (best) out.push(best);
  });
  return out.sort((a, b) => offerValue(ctx, b).recv - offerValue(ctx, a).recv);
}

/** Total trade value moving each way in an offer, from your side. */
export function offerValue(ctx: Pick<OfferContext, "players" | "terms" | "picks">, o: TradeOffer): { send: number; recv: number } {
  const byId = new Map(ctx.players.map((p) => [p.id, p]));
  const slots = new Map(ctx.picks.map((p) => [p.id, p.slot]));
  const pv = (id: string) => pickValue(Number(id.split("-R")[1]), slots.get(id));
  return {
    send: o.youSend.reduce((s, id) => s + (byId.get(id) ? worthOf(ctx, byId.get(id)!) : 0), 0) + o.sendPicks.reduce((s, id) => s + pv(id), 0),
    recv: o.youReceive.reduce((s, id) => s + (byId.get(id) ? worthOf(ctx, byId.get(id)!) : 0), 0) + o.recvPicks.reduce((s, id) => s + pv(id), 0),
  };
}

export interface AskingPrice { offer: TradeOffer | null; reason: string }

/**
 * What an AI team wants from you for one of its players: a package from your
 * roster and picks worth a premium over his value (more for one of its top
 * three), that fits both caps. Returns why not when no such package exists.
 */
export function askingPrice(ctx: OfferContext, targetId: number): AskingPrice {
  const target = ctx.players.find((p) => p.id === targetId);
  if (!target || !target.team || target.team === ctx.you) return { offer: null, reason: "Not available." };
  const from = target.team;
  const name = ctx.teamNames[from] ?? from;
  const theirs = ctx.players.filter((p) => p.team === from);
  const mine = ctx.players.filter((p) => p.team === ctx.you);
  const clause = blockOf(ctx, target, ctx.you);
  if (clause) return { offer: null, reason: clause };
  const V = worthOf(ctx, target);
  if (V < 1) return { offer: null, reason: `The ${name} would give ${target.name} away: his contract costs more than he's worth. Build the deal in the Trade Centre.` };
  const top3 = new Set([...theirs].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 3).map((p) => p.id));
  if (target.pos === "G" && theirs.filter((p) => p.pos === "G").length <= 2) {
    return { offer: null, reason: `The ${name} won't move a goalie without a replacement.` };
  }

  // your tradable assets: skaters and spare goalies, plus picks in the first four rounds
  const myGoalies = mine.filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall);
  const keepG = new Set(myGoalies.slice(0, 2).map((p) => p.id));
  const assets: Asset[] = [];
  for (const p of mine) {
    if (keepG.has(p.id) || blockOf(ctx, p, from)) continue;
    const v = worthOf(ctx, p);
    if (v >= 1) assets.push({ kind: "player", p, v });
  }
  for (const pk of ctx.picks) {
    if (pk.round <= 4 && ctx.pickOwner(pk.id, pk.originalTeam) === ctx.you) assets.push({ kind: "pick", pick: pk, v: pickValue(pk.round, pk.slot) });
  }

  const premiums = top3.has(target.id) ? [1.25, 1.35] : [1.1, 1.18, 1.26];
  for (const prem of premiums) {
    const pkg = buildPackage(assets, V * prem);
    if (!pkg) continue;
    const sendValue = pkg.reduce((s, a) => s + a.v, 0);
    if (sendValue < V * 1.03) continue; // they want to come out ahead
    const youSend = pkg.flatMap((a) => (a.kind === "player" ? [a.p] : []));
    const sendPicks = pkg.flatMap((a) => (a.kind === "pick" ? [a.pick.id] : []));
    const verdict = evaluateTrade({
      youSend, youReceive: [target], youSendValue: sendValue, youReceiveValue: V,
      yourCapBefore: ctx.capUsed(ctx.you), partnerCapBefore: ctx.capUsed(from), cap: ctx.cap, capAfter: ctx.capAfter?.(from, youSend, [target]),
    });
    if (!verdict.accept || !verdict.yourCapLegal) continue;
    return {
      reason: top3.has(target.id) ? `He's one of their core players, so the ${name} want a big return.` : `The ${name} would move him for this.`,
      offer: {
        id: `ask-${ctx.year}-${ctx.phase}-${ctx.day}-${target.id}`,
        from, youSend: youSend.map((p) => p.id), sendPicks, youReceive: [target.id], recvPicks: [],
        reason: `Asking price for ${target.name}`, year: ctx.year, phase: ctx.phase, day: ctx.day,
      },
    };
  }
  return { offer: null, reason: `You don't have a package the ${name} would take that also fits both caps.` };
}
