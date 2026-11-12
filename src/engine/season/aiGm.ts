/**
 * AI general managers: clubs that trade with a purpose, all year.
 *
 *  - Every club has a plan: contending, on the bubble, or rebuilding (from the
 *    standings in season, from the roster's strength and age otherwise), and
 *    needs: a weak starting goalie, a thin position group, cap trouble.
 *  - Value is in the eye of the club: rebuilders prize youth and picks and
 *    discount veterans; contenders pay for proven players now.
 *  - Four kinds of deal:
 *      goalie: a club with a weak starter buys a surplus goalie (from a club
 *              with three good ones) with picks, prospects or spare players;
 *      sell:   a rebuilding club moves a veteran to a contender that needs his
 *              position, for picks and prospects (from about a month in);
 *      cap:    a club against the cap moves a big contract to a club with
 *              room, attaching a pick to make it worth their while;
 *      swap:   a forward for a defenceman between clubs with opposite needs.
 *  - Every deal fits both caps, no club trades its best player in a hockey
 *    deal, and nobody is left with fewer than two goalies.
 */
import type { LeaguePlayer } from "../roster.ts";
import { valueOfPlayer, pickValue, type DraftPickAsset } from "../trades.ts";
import { groupOf, groupStrength, type Group } from "./offers.ts";
import type { TeamRecord } from "./types.ts";
import { Rng } from "../sim/rng.ts";
import { makeAiTrade, type LeagueTransaction } from "./aiTrades.ts";

export type Plan = "contender" | "bubble" | "rebuilding";
export type DealKind = "goalie" | "sell" | "cap" | "swap";
export interface Club { tri: string; roster: LeaguePlayer[]; capUsed: number; room: number; plan: Plan; starter: LeaguePlayer | null; goalies: LeaguePlayer[]; needs: Record<Group, number>; top: Set<number> }
export interface GmContext {
  players: LeaguePlayer[];
  teams: string[]; // AI clubs only
  names: Record<string, string>;
  capUsed: (tri: string) => number;
  cap: number;
  year: number;
  phase: "season" | "offseason";
  day: number;
  records?: Record<string, TeamRecord>;
  picks: DraftPickAsset[];
  pickOwner: (id: string, orig: string) => string;
  minors: ReadonlySet<number>;
}
export interface GmDeal extends LeagueTransaction { kind: DealKind; moves: { id: number; to: string }[]; pickMoves: { id: string; to: string }[] }

/** A starter below this, and a club that isn't rebuilding goes shopping. */
export const WEAK_STARTER = 79;
const age = (p: LeaguePlayer) => p.age ?? 27;
const hit = (p: LeaguePlayer) => p.contract?.capHit ?? 0;

/** Every AI club's plan and needs. */
export function clubs(ctx: GmContext): Map<string, Club> {
  const by = new Map<string, LeaguePlayer[]>();
  for (const p of ctx.players) if (ctx.teams.includes(p.team)) (by.get(p.team) ?? by.set(p.team, []).get(p.team)!).push(p);
  const league: Record<Group, number> = { F: 0, D: 0, G: 0 };
  for (const g of ["F", "D", "G"] as Group[]) league[g] = ctx.teams.reduce((s, t) => s + groupStrength(by.get(t) ?? [], g), 0) / ctx.teams.length;
  // plan: the standings once they mean something, else the roster
  const strength = (r: LeaguePlayer[]) => groupStrength(r, "F") * 0.5 + groupStrength(r, "D") * 0.3 + groupStrength(r, "G") * 0.2;
  const recs = ctx.records;
  const useStandings = ctx.phase === "season" && !!recs && ctx.teams.every((t) => (recs[t]?.gp ?? 0) >= 15);
  const order = [...ctx.teams].sort((a, b) => useStandings ? recs![b].pts / recs![b].gp - recs![a].pts / recs![a].gp : strength(by.get(b) ?? []) - strength(by.get(a) ?? []));
  const out = new Map<string, Club>();
  for (const tri of ctx.teams) {
    const roster = by.get(tri) ?? [];
    const rank = order.indexOf(tri);
    const goalies = roster.filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall);
    const plan: Plan = rank < 10 ? "contender" : rank >= ctx.teams.length - 8 ? "rebuilding" : "bubble";
    const needs = { F: league.F - groupStrength(roster, "F"), D: league.D - groupStrength(roster, "D"), G: league.G - groupStrength(roster, "G") };
    const capUsed = ctx.capUsed(tri);
    out.set(tri, { tri, roster, capUsed, room: ctx.cap - capUsed, plan, starter: goalies[0] ?? null, goalies, needs, top: new Set([...roster].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 1).map((p) => p.id)) });
  }
  return out;
}

/** What a player is worth to this club. */
export function perceived(c: Club, p: LeaguePlayer): number {
  const v = valueOfPlayer(p);
  if (c.plan === "rebuilding") return v * (age(p) <= 23 ? 1.2 : age(p) >= 30 ? 0.7 : 1);
  if (c.plan === "contender") return v * (age(p) >= 30 ? 1.1 : age(p) <= 21 ? 0.85 : 1);
  return v;
}
const pickWorth = (c: Club, round: number) => pickValue(round) * (c.plan === "rebuilding" ? 1.3 : c.plan === "contender" ? 0.8 : 1);

type Asset = { kind: "player"; p: LeaguePlayer } | { kind: "pick"; pick: DraftPickAsset };

/** What a club can offer: its picks (rounds 1-4), its young players outside the lineup, and spare players at a position. */
function assetsOf(ctx: GmContext, c: Club, spare?: Group): Asset[] {
  const out: Asset[] = [];
  for (const pk of ctx.picks) if (pk.round <= 4 && ctx.pickOwner(pk.id, pk.originalTeam) === c.tri) out.push({ kind: "pick", pick: pk });
  const keep = new Set([...c.roster].sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 4).map((p) => p.id));
  for (const p of c.roster) {
    if (keep.has(p.id) || p.pos === "G") continue;
    if ((age(p) <= 23 && ctx.minors.has(p.id)) || (spare && groupOf(p) === spare && valueOfPlayer(p) >= 5)) out.push({ kind: "player", p });
  }
  return out;
}

/** A package from the buyer worth about `target` to the seller, cheapest to the buyer first. */
function pack(assets: Asset[], buyer: Club, seller: Club, target: number): Asset[] | null {
  const toSeller = (a: Asset) => (a.kind === "pick" ? pickWorth(seller, a.pick.round) : perceived(seller, a.p));
  const toBuyer = (a: Asset) => (a.kind === "pick" ? pickWorth(buyer, a.pick.round) : perceived(buyer, a.p));
  const sorted = [...assets].sort((a, b) => toBuyer(a) / Math.max(0.1, toSeller(a)) - toBuyer(b) / Math.max(0.1, toSeller(b)) || toSeller(b) - toSeller(a));
  const out: Asset[] = [];
  let sum = 0;
  for (const a of sorted) {
    if (sum >= target * 0.95) break;
    if (sum + toSeller(a) > target * 1.25 && out.length) continue;
    out.push(a); sum += toSeller(a);
    if (out.length >= 4) break;
  }
  return sum >= target * 0.95 ? out : null;
}

const capFits = (c: Club, out: number, inn: number, cap: number) => { const after = c.capUsed - out + inn; return after <= cap || after <= c.capUsed; };
const salaryOf = (xs: Asset[]) => xs.reduce((s, a) => s + (a.kind === "player" ? hit(a.p) : 0), 0);
const words = (ctx: GmContext, xs: Asset[]) => xs.map((a) => (a.kind === "pick" ? `a ${a.pick.year} ${["1st", "2nd", "3rd", "4th"][a.pick.round - 1]}${a.pick.originalTeam !== ctx.pickOwner(a.pick.id, a.pick.originalTeam) ? "" : ""}` : a.p.name)).join(" and ");

function deal(ctx: GmContext, kind: DealKind, a: string, aGives: Asset[], b: string, bGives: Asset[], text: string): GmDeal {
  const pa = aGives.find((x) => x.kind === "player"), pb = bGives.find((x) => x.kind === "player");
  return {
    year: ctx.year, phase: ctx.phase, day: ctx.day, teams: [a, b], players: [pa?.kind === "player" ? pa.p.id : -1, pb?.kind === "player" ? pb.p.id : -1], text, kind,
    moves: [...aGives.flatMap((x) => (x.kind === "player" ? [{ id: x.p.id, to: b }] : [])), ...bGives.flatMap((x) => (x.kind === "player" ? [{ id: x.p.id, to: a }] : []))],
    pickMoves: [...aGives.flatMap((x) => (x.kind === "pick" ? [{ id: x.pick.id, to: b }] : [])), ...bGives.flatMap((x) => (x.kind === "pick" ? [{ id: x.pick.id, to: a }] : []))],
  };
}

/** A club with a weak starter buys a surplus goalie. */
export function goalieDeal(ctx: GmContext, cs: Map<string, Club>, rng: Rng): GmDeal | null {
  const needy = [...cs.values()].filter((c) => c.plan !== "rebuilding" && (c.starter?.overall ?? 0) < WEAK_STARTER);
  if (!needy.length) return null;
  const buyer = needy[rng.int(0, needy.length - 1)];
  const want = (buyer.starter?.overall ?? 0) + 4;
  const offers = [...cs.values()].filter((s) => s.tri !== buyer.tri && s.goalies.length >= 3).flatMap((s) => s.goalies.slice(1).filter((g) => g.overall >= Math.max(want, 76)).map((g) => ({ s, g })));
  if (!offers.length) return null;
  // the best upgrade the buyer can afford: down the list until a package works
  const assets = assetsOf(ctx, buyer, buyer.needs.F < buyer.needs.D ? "F" : "D");
  for (const { s: seller, g } of offers.sort((x, y) => y.g.overall - x.g.overall)) {
    const gave = pack(assets, buyer, seller, perceived(seller, g));
    if (!gave) continue;
    // a starter is worth more to a club that needs one than his trade value
    const cost = gave.reduce((s, a) => s + (a.kind === "pick" ? pickWorth(buyer, a.pick.round) : perceived(buyer, a.p)), 0);
    if (cost > perceived(buyer, g) * 1.4) continue;
    if (!capFits(buyer, salaryOf(gave), hit(g), ctx.cap) || !capFits(seller, hit(g), salaryOf(gave), ctx.cap)) continue;
    return deal(ctx, "goalie", seller.tri, [{ kind: "player", p: g }], buyer.tri, gave, `${ctx.names[buyer.tri]} land goalie ${g.name} from the ${ctx.names[seller.tri]} for ${words(ctx, gave)}`);
  }
  return null;
}

/** A rebuilding club sells a veteran to a contender that needs his position. */
export function sellDeal(ctx: GmContext, cs: Map<string, Club>, rng: Rng): GmDeal | null {
  if (ctx.phase === "season" && ctx.day < 25) return null;
  const sellers = [...cs.values()].filter((c) => c.plan === "rebuilding");
  if (!sellers.length) return null;
  const seller = sellers[rng.int(0, sellers.length - 1)];
  const vets = seller.roster.filter((p) => age(p) >= 28 && p.pos !== "G" && valueOfPlayer(p) >= 12 && p.contract).sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a));
  if (!vets.length) return null;
  const vet = vets[rng.int(0, Math.min(2, vets.length - 1))];
  const g = groupOf(vet);
  const buyers = [...cs.values()].filter((c) => c.plan === "contender" && c.needs[g] > -1);
  if (!buyers.length) return null;
  const buyer = buyers.sort((a, b) => b.needs[g] - a.needs[g])[0];
  const price = perceived(seller, vet);
  const gave = pack(assetsOf(ctx, buyer).filter((a) => a.kind === "pick" || age(a.p) <= 23), buyer, seller, price);
  if (!gave) return null;
  const cost = gave.reduce((s, a) => s + (a.kind === "pick" ? pickWorth(buyer, a.pick.round) : perceived(buyer, a.p)), 0);
  if (cost > perceived(buyer, vet) * 1.15) return null;
  if (!capFits(buyer, salaryOf(gave), hit(vet), ctx.cap)) return null;
  return deal(ctx, "sell", seller.tri, [{ kind: "player", p: vet }], buyer.tri, gave, `Rebuilding ${ctx.names[seller.tri]} send ${vet.name} to the ${ctx.names[buyer.tri]} for ${words(ctx, gave)}`);
}

/** A club against the cap moves a big contract, with a pick to sweeten it. */
export function capDeal(ctx: GmContext, cs: Map<string, Club>, rng: Rng): GmDeal | null {
  const tight = [...cs.values()].filter((c) => c.room < (ctx.phase === "offseason" ? 0 : 500_000));
  if (!tight.length) return null;
  const from = tight[rng.int(0, tight.length - 1)];
  // the worst value for the money: a big cap hit, not one of their top players
  const dump = from.roster.filter((p) => hit(p) >= 3_000_000 && !from.top.has(p.id) && p.pos !== "G").sort((a, b) => valueOfPlayer(a) / hit(a) - valueOfPlayer(b) / hit(b))[0];
  if (!dump) return null;
  const takers = [...cs.values()].filter((c) => c.tri !== from.tri && c.room >= hit(dump) + 500_000).sort((a, b) => b.room - a.room);
  if (!takers.length) return null;
  const to = takers[rng.int(0, Math.min(2, takers.length - 1))];
  // the taker wants the burden covered: a pick worth the cost of the space
  const burden = Math.max(0, hit(dump) / 1_000_000 * 1.5 - perceived(to, dump) * 0.6);
  const picks = assetsOf(ctx, from).filter((a): a is { kind: "pick"; pick: DraftPickAsset } => a.kind === "pick").sort((a, b) => b.pick.round - a.pick.round);
  const sweetener = picks.find((a) => pickWorth(to, a.pick.round) >= burden) ?? (burden <= 0.5 ? null : undefined);
  if (sweetener === undefined) return null;
  const give: Asset[] = [{ kind: "player", p: dump }, ...(sweetener ? [sweetener] : [])];
  return deal(ctx, "cap", from.tri, give, to.tri, [], `Up against the cap, the ${ctx.names[from.tri]} move ${dump.name} ($${(hit(dump) / 1e6).toFixed(2)}M) to the ${ctx.names[to.tri]}${sweetener ? ` with ${words(ctx, [sweetener])}` : ""}`);
}

/** One deal, of whichever kind the league needs most right now. */
export function makeGmTrade(ctx: GmContext, rng: Rng): GmDeal | null {
  const cs = clubs(ctx);
  const kinds: [DealKind, number][] = [["goalie", [...cs.values()].some((c) => c.plan !== "rebuilding" && (c.starter?.overall ?? 0) < WEAK_STARTER) ? 3 : 0], ["sell", 2], ["cap", [...cs.values()].some((c) => c.room < 500_000) ? 2 : 0], ["swap", 1.5]];
  for (let tries = 0; tries < 6; tries++) {
    const kind = rng.weightedPick(kinds.filter(([, w]) => w > 0), ([, w]) => w)[0];
    const d = kind === "goalie" ? goalieDeal(ctx, cs, rng) : kind === "sell" ? sellDeal(ctx, cs, rng) : kind === "cap" ? capDeal(ctx, cs, rng) : swapDeal(ctx, rng);
    if (d) return d;
  }
  return null;
}

function swapDeal(ctx: GmContext, rng: Rng): GmDeal | null {
  const t = makeAiTrade({ players: ctx.players, teams: ctx.teams, teamNames: ctx.names, capUsed: ctx.capUsed, cap: ctx.cap, year: ctx.year, phase: ctx.phase, day: ctx.day }, rng);
  if (!t) return null;
  return { ...t, kind: "swap", moves: [{ id: t.players[0], to: t.teams[1] }, { id: t.players[1], to: t.teams[0] }], pickMoves: [] };
}

/** Several deals, each club dealing at most once per batch; each sees the rosters after the last. */
export function makeGmTrades(ctx: GmContext, rng: Rng, count: number): GmDeal[] {
  const out: GmDeal[] = [];
  let players = ctx.players;
  const owner = new Map<string, string>();
  for (let i = 0; i < count; i++) {
    const busy = new Set(out.flatMap((t) => t.teams));
    const teams = ctx.teams.filter((x) => !busy.has(x));
    if (teams.length < 2) break;
    const moved = new Map(out.flatMap((d) => d.moves.map((m) => [m.id, m.to] as const)));
    const capUsed = (tri: string) => ctx.capUsed(tri) + out.reduce((s, d) => s + d.moves.reduce((x, m) => { const p = ctx.players.find((q) => q.id === m.id); const h = p?.contract?.capHit ?? 0; return x + (m.to === tri ? h : (p?.team === tri ? -h : 0)); }, 0), 0);
    const d = makeGmTrade({ ...ctx, players, teams, capUsed, pickOwner: (id, orig) => owner.get(id) ?? ctx.pickOwner(id, orig) }, rng);
    if (!d) continue;
    out.push(d);
    for (const m of d.pickMoves) owner.set(m.id, m.to);
    players = players.map((p) => (moved.has(p.id) || d.moves.some((m) => m.id === p.id) ? { ...p, team: d.moves.find((m) => m.id === p.id)?.to ?? moved.get(p.id)! } : p));
  }
  return out;
}
