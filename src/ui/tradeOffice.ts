/**
 * The trade market right now, for the Trade Center: each AI club's plan
 * (contending, on the bubble, rebuilding: engine/season/aiGm), how hot the
 * deadline market is, and the clubs that could broker a deal by retaining
 * salary (engine/tradeMarket).
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { clubs } from "../engine/season/aiGm.ts";
import { deadlineDemand, type BrokerCandidate, type Plan } from "../engine/tradeMarket.ts";
import { generatePicks } from "../engine/trades.ts";
import { minorsSet } from "../engine/minors.ts";
import { useGm, capUsedFor, currentCap, retainedCount, tradablePickYear } from "./store.ts";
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
    picks: generatePicks(LEAGUE.teams.map((t) => t.tri), tradablePickYear(gm)),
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

export const PLAN_WORDS: Record<Plan, string> = { contender: "contending", bubble: "on the bubble", rebuilding: "rebuilding" };
