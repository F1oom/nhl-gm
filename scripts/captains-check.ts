/** Each club's captain and alternates as the game sees them on a new save, and whether captains are leaders. */
import { readFileSync } from "node:fs";
import { useGm, captaincyFor } from "../src/ui/store.ts";
import { allPlayers, TEAMS } from "../src/ui/league.ts";
import { traitsOf } from "../src/engine/personality.ts";
import { captainRespect, respectLabel } from "../src/engine/chemistry.ts";

const cap = JSON.parse(readFileSync("src/data/generated/contracts.raw.json", "utf8")) as { players: { name: string; team: string; letter: string | null }[] };
const s = useGm.getState();
const players = allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired });
let mismatches = 0, captainsNotLeaders = 0;
for (const t of TEAMS) {
  const roster = players.filter((p) => p.team === t.tri);
  const c = captaincyFor(s, t.tri, roster);
  const name = (id: number | null) => roster.find((p) => p.id === id)?.name ?? "none";
  const game = { C: c.captain == null ? [] : [name(c.captain)], A: c.alternates.map(name).sort() };
  const real = { C: cap.players.filter((p) => p.team === t.tri && p.letter === "C").map((p) => p.name), A: cap.players.filter((p) => p.team === t.tri && p.letter === "A").map((p) => p.name).sort() };
  const same = JSON.stringify(game) === JSON.stringify(real);
  if (!same) mismatches++;
  const capt = roster.find((p) => p.id === c.captain);
  if (capt && !traitsOf(capt).includes("leader")) captainsNotLeaders++;
  const resp = capt ? respectLabel(captainRespect(capt, roster).score).toLowerCase() : "";
  console.log(`${same ? "ok" : "!!"} ${t.tri}: C ${game.C[0] ?? "none"}${resp ? ` (${resp})` : ""} | A ${game.A.join(", ") || "none"}${same ? "" : `  (CapWages: C ${real.C.join(", ") || "none"} | A ${real.A.join(", ")})`}`);
}
console.log(`\nclubs where the game's letters differ from CapWages: ${mismatches}; captains without the leader trait: ${captainsNotLeaders}`);
