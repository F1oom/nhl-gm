/**
 * Trades between AI clubs, year-round. A team deals from its deepest position
 * to fill its biggest hole, with a partner whose needs run the other way —
 * a forward-rich club short on defense swaps with a defense-rich club short up
 * front. Values are close to even and the deal must fit both caps.
 * (Goalies aren't swapped here, so no club is ever left without a netminder.)
 */
import type { LeaguePlayer } from "../roster.ts";
import { valueOfPlayer } from "../trades.ts";
import { groupStrength, biggestNeed, groupOf, type Group } from "./offers.ts";
import { Rng } from "../sim/rng.ts";

export interface LeagueTransaction {
  year: number;
  phase: "season" | "offseason";
  day: number;
  teams: [string, string];
  players: [number, number]; // [A gives, B gives]
  text: string;
}

export interface AiTradeContext {
  players: LeaguePlayer[];
  teams: string[]; // AI clubs only
  teamNames: Record<string, string>;
  capUsed: (tri: string) => number;
  cap: number;
  year: number;
  phase: "season" | "offseason";
  day: number;
}

const GROUP_LABEL: Record<Group, string> = { F: "forward", D: "defenseman", G: "goalie" };

export function makeAiTrade(ctx: AiTradeContext, rng: Rng): LeagueTransaction | null {
  const byTeam = new Map<string, LeaguePlayer[]>();
  for (const p of ctx.players) {
    if (!ctx.teams.includes(p.team)) continue;
    let arr = byTeam.get(p.team);
    if (!arr) byTeam.set(p.team, (arr = []));
    arr.push(p);
  }
  const league: Record<Group, number> = { F: 0, D: 0, G: 0 };
  for (const g of ["F", "D", "G"] as Group[]) league[g] = ctx.teams.reduce((s, t) => s + groupStrength(byTeam.get(t) ?? [], g), 0) / ctx.teams.length;
  const edge = (r: LeaguePlayer[], g: Group) => groupStrength(r, g) - league[g];

  const a = ctx.teams[rng.int(0, ctx.teams.length - 1)];
  const ra = byTeam.get(a) ?? [];
  const needA = biggestNeed(ra, league);
  if (needA === "G") return null;
  const surplusA: Group = needA === "F" ? "D" : "F";
  if (edge(ra, surplusA) < 0) return null; // nothing to spare

  // partners who need what A has, and have what A needs
  const partners = ctx.teams.filter((t) => t !== a && biggestNeed(byTeam.get(t) ?? [], league) === surplusA && edge(byTeam.get(t) ?? [], needA) > -1);
  if (!partners.length) return null;
  const b = partners[rng.int(0, partners.length - 1)];
  const rb = byTeam.get(b) ?? [];

  const top3 = (r: LeaguePlayer[]) => new Set([...r].sort((x, y) => valueOfPlayer(y) - valueOfPlayer(x)).slice(0, 3).map((p) => p.id));
  const keepA = top3(ra), keepB = top3(rb);
  const givesA = ra.filter((p) => groupOf(p) === surplusA && !keepA.has(p.id) && valueOfPlayer(p) >= 6);
  if (!givesA.length) return null;
  const pa = rng.weightedPick(givesA, (p) => Math.sqrt(valueOfPlayer(p)));
  const va = valueOfPlayer(pa);
  const matches = rb.filter((p) => groupOf(p) === needA && !keepB.has(p.id))
    .map((p) => ({ p, v: valueOfPlayer(p) }))
    .filter(({ v }) => v >= va * 0.85 && v <= va * 1.15)
    .sort((x, y) => Math.abs(x.v - va) - Math.abs(y.v - va));
  if (!matches.length) return null;
  const pb = matches[0].p;

  // both caps must work (or not get worse)
  const ca = pa.contract?.capHit ?? 0, cb = pb.contract?.capHit ?? 0;
  const aBefore = ctx.capUsed(a), bBefore = ctx.capUsed(b);
  const aAfter = aBefore - ca + cb, bAfter = bBefore - cb + ca;
  if ((aAfter > ctx.cap && aAfter > aBefore) || (bAfter > ctx.cap && bAfter > bBefore)) return null;

  const nm = (t: string) => ctx.teamNames[t] ?? t;
  return {
    year: ctx.year, phase: ctx.phase, day: ctx.day,
    teams: [a, b], players: [pa.id, pb.id],
    text: `${nm(a)} trade ${GROUP_LABEL[surplusA]} ${pa.name} to ${nm(b)} for ${GROUP_LABEL[needA]} ${pb.name}`,
  };
}

/** Several AI–AI trades, each team dealing at most once per batch. */
export function makeAiTrades(ctx: AiTradeContext, rng: Rng, count: number): LeagueTransaction[] {
  const out: LeagueTransaction[] = [];
  let players = ctx.players;
  for (let i = 0; i < count; i++) {
    for (let tries = 0; tries < 10; tries++) {
      const busy = new Set(out.flatMap((t) => t.teams));
      const t = makeAiTrade({ ...ctx, players, teams: ctx.teams.filter((x) => !busy.has(x)) }, rng);
      if (!t) continue;
      out.push(t);
      // apply it so the next trade sees the new rosters
      players = players.map((p) => (p.id === t.players[0] ? { ...p, team: t.teams[1] } : p.id === t.players[1] ? { ...p, team: t.teams[0] } : p));
      break;
    }
  }
  return out;
}
