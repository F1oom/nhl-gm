/**
 * The trade market right now, for the Trade Centre: each AI club's plan
 * (contending, on the bubble, rebuilding: engine/season/aiGm), how hot the
 * deadline market is, and the clubs that could broker a deal by retaining
 * salary (engine/tradeMarket).
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { clubs } from "../engine/season/aiGm.ts";
import { deadlineDemand, contractBurden, clauseBlock, type BrokerCandidate, type Plan } from "../engine/tradeMarket.ts";
import { valueOfPlayer } from "../engine/trades.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import type { TradeTerms } from "../engine/season/offers.ts";
import { generatePicks } from "../engine/trades.ts";
import { pickSlots } from "./pickOutlook.ts";
import { minorsSet } from "../engine/minors.ts";
import { useGm, capUsedFor, currentCap, retainedCount, tradablePickYear, capYear } from "./store.ts";
import { allPlayers, LEAGUE } from "./league.ts";
import { deadlineDay } from "./deskOffice.ts";

type Gm = ReturnType<typeof useGm.getState>;
export interface Market { plans: Map<string, Plan>; demand: number; daysLeft: number | null; brokers: BrokerCandidate[] }

export function marketNow(gm: Gm, season: Season | null): Market {
  const players = allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
  const teams = LEAGUE.teams.map((t) => t.tri).filter((t) => t !== gm.teamTri);
  const cap = currentCap(gm);
  const inSeason = !!season && season.year === gm.seasonYear && season.phase === "regular" && !gm.draft && !gm.fa;
  const day = inSeason ? currentDay(season!) : 0;
  const cs = clubs({
    players, teams, cap, year: gm.seasonYear, phase: inSeason ? "season" : "offseason", day, records: inSeason ? season!.records : undefined,
    names: Object.fromEntries(LEAGUE.teams.map((t) => [t.tri, t.short])),
    capUsed: (tri) => capUsedFor(tri, players, gm.assignments, gm.teamTri, gm.deadCap),
    picks: generatePicks(LEAGUE.teams.map((t) => t.tri), tradablePickYear(gm), pickSlots(gm, inSeason ? season!.records : undefined)),
    pickOwner: (id, orig) => gm.pickOwners[id] ?? orig,
    minors: minorsSet(players, {}, null),
  });
  const dl = inSeason ? deadlineDay(season!.year) : null;
  const open = inSeason && !gm.tradeDeadline.passed;
  return {
    plans: new Map([...cs.values()].map((c) => [c.tri, c.plan])),
    demand: open && dl != null ? deadlineDemand(day, dl) : 0,
    daysLeft: open && dl != null ? dl - day : null,
    brokers: [...cs.values()].map((c) => ({ tri: c.tri, room: c.room, slots: 3 - retainedCount(gm.deadCap[c.tri]), plan: c.plan })),
  };
}

/** Trade terms with the parts the Trade Centre shows on their own. */
export interface FullTerms extends TradeTerms {
  year: number; // the cap year contracts are priced from
  miss: (p: LeaguePlayer) => number; // share of this season he'll miss hurt
}

/**
 * The terms every trade screen prices players by (the Trade Centre, AI offers, the trade block,
 * asking prices, pitches): value plus contract cost (engine/tradeMarket.contractBurden), with the
 * time he'll miss hurt as dead money, no-move and no-trade clauses (clauseBlock),
 * and none of your players whose contract has run out.
 * `offseasonWire`: a trade made on the offseason side of the calendar, with no games left this season.
 */
export function tradeTerms(gm: Gm, season: Season | null, market?: Market, offseasonWire = false): FullTerms {
  const year = capYear(gm);
  const live = season && season.year === gm.seasonYear && season.phase === "regular" && !gm.draft && !gm.fa && !offseasonWire ? season : null;
  const miss = (p: LeaguePlayer) => {
    if (live) {
      const today = currentDay(live), left = Math.max(1, live.totalDays - today);
      const inj = live.injuries[p.id];
      return inj && inj.returnDay > today ? Math.min(1, (inj.returnDay - today) / left) : 0;
    }
    // before the first season opens: real injured reserve (as season.ts turns it into time out)
    return p.injury === "OUT" ? 1 : p.injury === "LTIR" ? 0.35 : p.injury === "IR" ? 0.1 : 0;
  };
  // built only when first needed: the daily offer refresh often asks nothing (the market is the slow part)
  let contenders: string[] | null = null;
  const all = LEAGUE.teams.map((t) => t.tri);
  const worthMemo = new Map<number, number>();
  return {
    year, miss,
    worth: (p) => {
      let v = worthMemo.get(p.id);
      if (v === undefined) worthMemo.set(p.id, (v = valueOfPlayer(p) + contractBurden(p, year, miss(p))));
      return v;
    },
    block: (p, to) => {
      // his deal ran out this summer and you haven't settled it: there's no contract to send
      if (to !== gm.teamTri && gm.fa?.yourExpiring.includes(p.id)) return `${p.name}’s contract has run out, so you can’t trade him. Re-sign him first.`;
      if ((p.contract?.clause ?? "none") === "none") return null;
      contenders ??= [...(market ?? marketNow(gm, season)).plans].filter(([, pl]) => pl === "contender").map(([t]) => t);
      return clauseBlock(p, to, contenders, all, gm.holdouts?.[p.id]?.approved, gm.teamTri);
    },
  };
}

export const PLAN_WORDS: Record<Plan, string> = { contender: "contending", bubble: "on the bubble", rebuilding: "rebuilding" };
