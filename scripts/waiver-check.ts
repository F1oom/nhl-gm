/**
 * Exercises the waiver wire headlessly: runs the store's daily processing over
 * a season's worth of days with neutral standings, then puts one of your
 * veterans on waivers and claims an AI player, and reports what happened.
 *
 * Run:  node --import tsx scripts/waiver-check.ts
 */
import { useGm, needsWaivers, capUsedFor, currentCap } from "../src/ui/store.ts";
import { allPlayers } from "../src/ui/league.ts";
import type { TeamRecord } from "../src/engine/season/types.ts";
import leagueData from "../src/data/generated/league.json";

const teams = (leagueData as { teams: { tri: string }[] }).teams.map((t) => t.tri);
const records: Record<string, TeamRecord> = {};
teams.forEach((t, i) => { records[t] = { tri: t, gp: 40, w: 10 + i, l: 30 - i, otl: 0, pts: 2 * (10 + i), gf: 0, ga: 0, streak: 0 }; });

const g = useGm.getState();
g.setTeam("TOR");
const pool = () => { const s = useGm.getState(); return allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired }); };

for (let day = 1; day <= 160; day++) useGm.getState().processWaivers({ day, records });
const s1 = useGm.getState();
const claimed = s1.waiverLog.filter((r) => r.to).length;
console.log(`AI waivers over 160 days: ${s1.waiverLog.length} settled (${claimed} claimed, ${s1.waiverLog.length - claimed} cleared), ${s1.waivers.length} still on the wire`);
console.log("examples:", s1.waiverLog.slice(0, 6).map((r) => `${r.name} ${r.from} -> ${r.to ?? "cleared"}`).join("; "));

// your veteran on waivers
const mine = pool().filter((p) => p.team === "TOR").sort((a, b) => a.overall - b.overall);
const vet = mine.find((p) => needsWaivers(useGm.getState(), p))!;
console.log(`\nWaiving ${vet.name} (${vet.pos}, ${vet.overall}, age ${vet.age})`);
useGm.getState().waivePlayer(vet.id, 161);
useGm.getState().processWaivers({ day: 162, records });
const r = useGm.getState().waiverLog.at(-1)!;
console.log(` -> ${r.to ? `claimed by ${r.to}` : "cleared; assignment " + useGm.getState().assignments[vet.id]}`);
console.log(` needs waivers again this season? ${needsWaivers(useGm.getState(), vet)}`);

// claim an AI player, as the club with the most cap room
const room = (t: string) => { const s = useGm.getState(); return currentCap(s) - capUsedFor(t, pool(), s.assignments, s.teamTri, s.deadCap); };
const roomiest = teams.filter((t) => t !== "SJS").sort((a, b) => room(b) - room(a))[0];
useGm.getState().setTeam(roomiest);
console.log(`
Now running ${roomiest} (${(room(roomiest) / 1e6).toFixed(2)}M in cap room)`);
useGm.setState({ waivers: [], waiverClock: { year: useGm.getState().seasonYear, day: 162 } });
const target = pool().filter((p) => p.team === "SJS").sort((a, b) => a.overall - b.overall)[0];
useGm.setState({ waivers: [{ playerId: target.id, from: "SJS", year: useGm.getState().seasonYear, placed: 162, resolves: 163, userClaim: false }] });
const err = useGm.getState().claimWaiver(target.id);
console.log(`\nClaiming ${target.name} (${target.overall}) from SJS: ${err ?? "claim in"}`);
useGm.getState().processWaivers({ day: 163, records });
const r2 = useGm.getState().waiverLog.at(-1)!;
const nowTeam = pool().find((p) => p.id === target.id)?.team;
console.log(` -> ${r2.to ?? "cleared"}; he now plays for ${nowTeam}; pinned: ${useGm.getState().assignments[target.id] ?? "no"}`);
