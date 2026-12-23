/**
 * A roster update is for new careers: a career goes on with the league it started with, a new one gets today's,
 * and the records kept by player cover both.
 *
 * Run:  node --import tsx scripts/leaguedate-check.ts
 */
import { readFileSync } from "node:fs";
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { dateFor, chooseLeague, LATEST } = await import("../src/data/leagueData.ts");
let failed = 0;
const check = (ok: boolean, msg: string) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) failed++; };
const save = (state: object) => JSON.stringify({ state: { seasonYear: 2026, rosters: {}, history: [], ...state }, version: 0 });
const read = (f: string) => JSON.parse(readFileSync(`src/data/generated/${f}`, "utf8"));

check(dateFor(null, null) === LATEST && dateFor(save({ teamTri: null }), null) === LATEST, "no career yet: today's league");
const old = save({ teamTri: "DET", pickOwners: {} });
check(dateFor(old, null) === "2026-11-10" && dateFor(save({ teamTri: null, seasonYear: 2031 }), null) === "2026-11-10" && dateFor(save({ teamTri: null }), "{}") === "2026-11-10", "a career from before, with a club or between jobs: November's");
check(dateFor(save({ teamTri: "DET", leagueDate: LATEST }), "{}") === LATEST && dateFor(save({ teamTri: "DET", leagueDate: "2026-11-10" }), null) === "2026-11-10", "a dated career: its own");
check(read("picks.json").asOf === LATEST, "the picks are from the same day");

mem.set("nhl-gm-v1", old);
await chooseLeague(old, null);
const { useGm } = await import("../src/ui/store.ts");
const { LEAGUE, allPlayers } = await import("../src/ui/league.ts");
const { ensurePipeline } = await import("../src/ui/prospectOffice.ts");
const G = () => useGm.getState();
await useGm.persist.rehydrate();
const larkin = LEAGUE.players.find((p) => p.name === "Dylan Larkin")!, now = read("league.json") as typeof LEAGUE;
check(G().teamTri === "DET" && larkin.team === "DET" && now.players.find((p) => p.id === larkin.id)!.team === "MTL", "a Detroit career from November still has Dylan Larkin; a new one finds him in Montréal");
check(G().leagueDate === "2026-11-10" && !Object.keys(G().pickOwners).length, "it says which league it has from now on, and its picks stay as they were");
ensurePipeline();
const ids = [...allPlayers(G()).map((p) => p.id), ...Object.keys(G().pipeline.players).map(Number)];
check(new Set(ids).size === ids.length, "nobody is in it twice");
const all = [...LEAGUE.players, ...now.players], careers = read("careers.json").players, nations = read("nations.json");
check(all.every((p) => careers[p.id] && nations[p.id]), `everyone in either league has his career and country on file (${new Set(all.map((p) => p.id)).size} players)`);
check(LEAGUE.teams.map((t) => t.tri).join() === now.teams.map((t) => t.tri).join(), "both list the clubs in the same order");
G().resetFranchise();
check(dateFor(mem.get("nhl-gm-v1")!, null) === LATEST && Object.keys(G().pickOwners).length > 100, "starting over after being let go gets today's league and picks");
console.log(failed ? `${failed} FAILED` : "all checks passed");
process.exit(failed ? 1 : 0);
