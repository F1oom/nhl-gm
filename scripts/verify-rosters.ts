/**
 * Checks the game's rosters against the NHL's live rosters, team by team:
 * players the game has on the wrong team, missing players, and players the
 * game has that the NHL no longer lists. Read-only.
 *
 * Run:  node --import tsx scripts/verify-rosters.ts
 */
import { readFileSync } from "node:fs";

const L = JSON.parse(readFileSync("src/data/generated/league.json", "utf8")) as { teams: { tri: string }[]; players: { id: number; name: string; team: string }[] };
const API = "https://api-web.nhle.com/v1";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function roster(tri: string): Promise<{ id: number; name: string }[]> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const res = await fetch(`${API}/roster/${tri}/current`);
    if (res.ok) {
      const j = await res.json();
      return [...j.forwards, ...j.defensemen, ...j.goalies].map((p: any) => ({ id: p.id, name: `${p.firstName.default} ${p.lastName.default}` }));
    }
    await sleep(5000 * attempt);
  }
  throw new Error(`could not fetch ${tri}`);
}

const live = new Map<number, { name: string; team: string }>();
for (const t of L.teams) {
  for (const p of await roster(t.tri)) live.set(p.id, { name: p.name, team: t.tri });
  await sleep(900);
}
const game = new Map(L.players.map((p) => [p.id, p]));
const wrongTeam = L.players.filter((p) => live.has(p.id) && live.get(p.id)!.team !== p.team);
const notListed = L.players.filter((p) => !live.has(p.id));
const missing = [...live].filter(([id]) => !game.has(id));
console.log(`live NHL rosters: ${live.size} players; game: ${L.players.length}`);
console.log(`on the wrong team: ${wrongTeam.length}`);
for (const p of wrongTeam) console.log(`  ${p.name}: game ${p.team}, NHL ${live.get(p.id)!.team}`);
console.log(`in the game but not on any NHL roster now: ${notListed.length}`);
for (const p of notListed) console.log(`  ${p.name} (${p.team})`);
console.log(`on an NHL roster but missing from the game: ${missing.length}`);
for (const [, p] of missing) console.log(`  ${p.name} (${p.team})`);
