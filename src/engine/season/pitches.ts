/**
 * Calls that come from an AI club's plan, not just a hole in its lineup:
 *
 *  - sell:   a rebuilding club, seeing you contend, offers you a veteran at a
 *            position you need, for your picks and young players (rebuilders
 *            let veterans go a little cheap; they want the future);
 *  - cap:    a club against the cap offers you a contract and a sweetener
 *            pick for your cap room, and asks nothing back;
 *  - goalie: a contender with a weak starter asks about your spare goalie.
 *
 * Every pitch is one the AI would agree to and that fits both caps.
 */
import type { LeaguePlayer } from "../roster.ts";
import { valueOfPlayer, pickValue, evaluateTrade, type DraftPickAsset } from "../trades.ts";
import { groupOf, groupStrength, makeOffer, worthOf, blockOf, type Group, type OfferContext, type TradeOffer } from "./offers.ts";
import { clubs, WEAK_STARTER, type Club } from "./aiGm.ts";
import { Rng } from "../sim/rng.ts";

export type PitchKind = "sell" | "cap" | "goalie";
const WORDS: Record<Group, string> = { F: "a forward", D: "a defenceman", G: "a goalie" };
const age = (p: LeaguePlayer) => p.age ?? 27;
const hit = (p: LeaguePlayer) => p.contract?.capHit ?? 0;

function planCtx(ctx: OfferContext) {
  return clubs({
    players: ctx.players, teams: [...ctx.aiTeams, ctx.you], names: ctx.teamNames, capUsed: ctx.capUsed, cap: ctx.cap, year: ctx.year, phase: ctx.phase, day: ctx.day,
    records: ctx.records, picks: ctx.picks, pickOwner: ctx.pickOwner, minors: new Set(),
  });
}

/** Your picks and young players outside your top six, cheapest first. */
function yourAssets(ctx: OfferContext, you: Club, to: string): ({ kind: "player"; p: LeaguePlayer; v: number } | { kind: "pick"; pick: DraftPickAsset; v: number })[] {
  const keep = new Set([...you.roster].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 6).map((p) => p.id));
  const out: ({ kind: "player"; p: LeaguePlayer; v: number } | { kind: "pick"; pick: DraftPickAsset; v: number })[] = [];
  for (const pk of ctx.picks) if (pk.round <= 4 && ctx.pickOwner(pk.id, pk.originalTeam) === ctx.you) out.push({ kind: "pick", pick: pk, v: pickValue(pk.round, pk.slot) });
  for (const p of you.roster) if (!keep.has(p.id) && p.pos !== "G" && age(p) <= 23 && worthOf(ctx, p) >= 2 && !blockOf(ctx, p, to)) out.push({ kind: "player", p, v: worthOf(ctx, p) });
  return out;
}

/** A rebuilding club offers you a veteran at a position you need. */
export function sellPitch(ctx: OfferContext, rng: Rng, cs = planCtx(ctx)): TradeOffer | null {
  if (ctx.phase === "season" && ctx.day < 25) return null;
  const you = cs.get(ctx.you);
  if (!you || you.plan === "rebuilding") return null; // they call clubs trying to win
  const need = (["F", "D", "G"] as Group[]).filter((g) => g !== "G").sort((a, b) => you.needs[b] - you.needs[a])[0];
  const sellers = [...cs.values()].filter((c) => c.tri !== ctx.you && c.plan === "rebuilding");
  if (!sellers.length) return null;
  const seller = sellers[rng.int(0, sellers.length - 1)];
  const vets = seller.roster.filter((p) => groupOf(p) === need && age(p) >= 28 && worthOf(ctx, p) >= 10 && p.contract && !seller.top.has(p.id) && !blockOf(ctx, p, ctx.you));
  if (!vets.length) return null;
  const vet = vets[rng.int(0, vets.length - 1)];
  // would he help? better than your weakest regular at his position
  const mine = you.roster.filter((p) => groupOf(p) === need).sort((a, b) => b.overall - a.overall).slice(0, need === "F" ? 9 : 6);
  if (mine.length && vet.overall <= (mine[mine.length - 1]?.overall ?? 0)) return null;
  const V = worthOf(ctx, vet);
  const ask = V * (0.8 + rng.next() * 0.12); // rebuilders let veterans go a little cheap
  const assets = yourAssets(ctx, you, seller.tri).sort((a, b) => a.v - b.v);
  const pkg: typeof assets = [];
  let sum = 0;
  for (const a of [...assets].sort((x, y) => y.v - x.v)) { if (sum >= ask) break; if (sum + a.v > ask * 1.25 && pkg.length) continue; pkg.push(a); sum += a.v; if (pkg.length >= 3) break; }
  if (sum < ask * 0.95) return null;
  const sendPlayers = pkg.flatMap((a) => (a.kind === "player" ? [a.p] : []));
  const v = evaluateTrade({ youSend: sendPlayers, youReceive: [vet], youSendValue: sum, youReceiveValue: V * 0.8, yourCapBefore: ctx.capUsed(ctx.you), partnerCapBefore: ctx.capUsed(seller.tri), cap: ctx.cap });
  if (!v.accept || !v.yourCapLegal) return null;
  const name = ctx.teamNames[seller.tri] ?? seller.tri;
  return {
    id: `${ctx.year}-${ctx.phase}-${ctx.day}-sell-${seller.tri}-${vet.id}`, from: seller.tri, kind: "sell",
    youSend: sendPlayers.map((p) => p.id), youReceive: [vet.id], sendPicks: pkg.flatMap((a) => (a.kind === "pick" ? [a.pick.id] : [])), recvPicks: [],
    reason: `The ${name} are rebuilding and are shopping ${vet.name} (${age(vet)}). You're short ${need === "F" ? "up front" : "on the blue line"}, and they'll take picks and prospects.`,
    year: ctx.year, phase: ctx.phase, day: ctx.day,
  };
}

/** A club against the cap offers you a contract and a pick for your room. */
export function capPitch(ctx: OfferContext, rng: Rng, cs = planCtx(ctx)): TradeOffer | null {
  const room = ctx.cap - ctx.capUsed(ctx.you);
  const tight = [...cs.values()].filter((c) => c.tri !== ctx.you && c.room < (ctx.phase === "offseason" ? 0 : 750_000));
  if (!tight.length) return null;
  const from = tight[rng.int(0, tight.length - 1)];
  const dump = from.roster.filter((p) => hit(p) >= 2_500_000 && hit(p) <= room - 250_000 && !from.top.has(p.id) && p.pos !== "G" && !blockOf(ctx, p, ctx.you)).sort((a, b) => valueOfPlayer(a) / hit(a) - valueOfPlayer(b) / hit(b))[0];
  if (!dump) return null;
  // a pick worth the cost of carrying him
  const burden = Math.max(0, (hit(dump) / 1_000_000) * 1.5 - valueOfPlayer(dump) * 0.6, ctx.terms ? -worthOf(ctx, dump) : 0);
  const picks = ctx.picks.filter((pk) => pk.round <= 4 && ctx.pickOwner(pk.id, pk.originalTeam) === from.tri).sort((a, b) => b.round - a.round);
  const sweetener = picks.find((pk) => pickValue(pk.round, pk.slot) >= burden);
  if (!sweetener && burden > 0.5) return null;
  const name = ctx.teamNames[from.tri] ?? from.tri;
  return {
    id: `${ctx.year}-${ctx.phase}-${ctx.day}-cap-${from.tri}-${dump.id}`, from: from.tri, kind: "cap",
    youSend: [], youReceive: [dump.id], sendPicks: [], recvPicks: sweetener ? [sweetener.id] : [],
    reason: `The ${name} are up against the cap and need ${dump.name}'s $${(hit(dump) / 1e6).toFixed(2)}M off the books.${sweetener ? " They'll pay you a pick to take him." : ""} You'd give nothing back.`,
    year: ctx.year, phase: ctx.phase, day: ctx.day,
  };
}

/** A contender with a weak starter asks about your spare goalie. */
export function goaliePitch(ctx: OfferContext, rng: Rng, cs = planCtx(ctx)): TradeOffer | null {
  const you = cs.get(ctx.you);
  if (!you || you.goalies.length < 3) return null;
  const spare = you.goalies[1]; // your starter stays
  const buyers = [...cs.values()].filter((c) => c.tri !== ctx.you && c.plan !== "rebuilding" && (c.starter?.overall ?? 0) < WEAK_STARTER && spare.overall >= (c.starter?.overall ?? 0) + 4);
  if (!buyers.length) return null;
  const buyer = buyers[rng.int(0, buyers.length - 1)];
  const o = makeOffer(ctx, rng, spare.id, { mode: "shop", from: buyer.tri });
  if (!o) return null;
  const name = ctx.teamNames[buyer.tri] ?? buyer.tri;
  return { ...o, id: `${o.id}-goalie`, kind: "goalie", reason: `The ${name} need a starter (theirs is ${buyer.starter?.name ?? "nobody"}, rated ${buyer.starter?.overall ?? "–"}) and you have three goalies. They want ${spare.name}.` };
}

/** One pitch, of whichever kind fits the league right now. */
export function makePitch(ctx: OfferContext, rng: Rng): TradeOffer | null {
  const cs = planCtx(ctx);
  const order: PitchKind[] = rng.chance(0.5) ? ["sell", "cap", "goalie"] : rng.chance(0.5) ? ["cap", "goalie", "sell"] : ["goalie", "sell", "cap"];
  for (let tries = 0; tries < 4; tries++) {
    for (const k of order) {
      const p = k === "sell" ? sellPitch(ctx, rng, cs) : k === "cap" ? capPitch(ctx, rng, cs) : goaliePitch(ctx, rng, cs);
      if (p) return p;
    }
  }
  return null;
}
void groupStrength; void WORDS;
