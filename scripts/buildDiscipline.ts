/**
 * Real discipline for every player in the league: his penalty minutes per
 * game over the last three NHL regular seasons (careers.json), and EA NHL 27's
 * aggression and fighting ratings (ea.raw.json). The match engine turns them
 * into how often he takes penalties and how willing he is to drop the gloves
 * (src/engine/sim/discipline.ts).
 *
 * Writes src/data/generated/discipline.json: { id: [PIM per game x100, NHL games, EA fighting, EA aggression] }
 * (a missing EA rating is -1).
 *
 * Run:  node --import tsx scripts/buildDiscipline.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { withPast } from "./lib/pastPlayers.ts";
import { normalizeName } from "../src/engine/ratings.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const read = (f: string) => JSON.parse(readFileSync(resolve(DIR, f), "utf8"));
const league = read("league.json") as { teams: { tri: string; name: string; city?: string }[]; players: { id: number; name: string; team: string | null; pos: string }[] };
const raw = read("league.raw.json") as { teams: { tricode: string; fullName: string }[]; players: { id: number; firstName: string; lastName: string; teamTricode: string }[] };
const extra = read("extra.raw.json").players as { id: number; firstName: string; lastName: string; teamTricode: string }[];
const careers = read("careers.json") as { players: Record<string, { rows: (string | number | null)[][] }> };
const ea = read("ea.raw.json") as { players: { firstName: string; lastName: string; position: string; teamLabel?: string; stats: Record<string, number> }[] };

const SEASONS = new Set([2024, 2025, 2026]); // 2023-24 to 2025-26 (careers.json labels a season by the year it ends)
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
const eaBy = new Map<string, typeof ea.players>();
for (const p of ea.players) { const k = normalizeName(p.firstName, p.lastName); (eaBy.get(k) ?? eaBy.set(k, []).get(k)!).push(p); }
const names = new Map<number, { first: string; last: string; tri: string }>();
for (const p of [...raw.players, ...extra]) names.set(p.id, { first: p.firstName, last: p.lastName, tri: p.teamTricode });
const fullName = new Map(raw.teams.map((t) => [t.tricode, norm(t.fullName)]));
const group = (pos: string) => (pos === "G" ? "G" : pos === "D" ? "D" : "F");
const eaGroup = (label: string) => (label === "G" || label === "Goalie" ? "G" : /D/.test(label) ? "D" : "F");

function eaFor(p: { id: number; name: string; team: string | null; pos: string }) {
  const n = names.get(p.id);
  const [first, ...rest] = p.name.split(" ");
  const cands = eaBy.get(n ? normalizeName(n.first, n.last) : normalizeName(first, rest.join(" ")));
  if (!cands?.length) return null;
  if (cands.length === 1) return cands[0];
  const team = fullName.get(n?.tri ?? p.team ?? "") ?? "";
  const byTeam = cands.filter((c) => norm(c.teamLabel ?? "") === team);
  if (byTeam.length === 1) return byTeam[0];
  const pool = byTeam.length ? byTeam : cands;
  return pool.find((c) => eaGroup(c.position) === group(p.pos)) ?? pool[0];
}

const out: Record<number, [number, number, number, number]> = {};
let withNhl = 0, withEa = 0;
for (const p of withPast(league.players)) {
  if (p.pos === "G") continue;
  let gp = 0, pim = 0;
  for (const r of careers.players[p.id]?.rows ?? []) {
    if (r[1] !== "NHL" || r[3] !== 2 || !SEASONS.has(r[0] as number)) continue;
    gp += (r[4] as number) ?? 0; pim += (r[8] as number) ?? 0;
  }
  const e = eaFor(p);
  if (gp) withNhl++;
  if (e) withEa++;
  if (!gp && !e) continue;
  out[p.id] = [gp ? Math.round((100 * pim) / gp) : 0, gp, e?.stats.fightingSkill ?? -1, e?.stats.aggression ?? -1];
}
writeFileSync(resolve(DIR, "discipline.json"), JSON.stringify(out));
console.log(`discipline.json: ${Object.keys(out).length} skaters (${withNhl} with NHL games since 2023-24, ${withEa} matched to EA)`);

// the league's most penalized and its fighters, to eyeball
const named = (id: string) => league.players.find((p) => p.id === Number(id))?.name;
const rows = Object.entries(out);
console.log("most PIM per game (100+ games):", rows.filter(([, v]) => v[1] >= 100).sort((a, b) => b[1][0] - a[1][0]).slice(0, 12).map(([id, v]) => `${named(id)} ${(v[0] / 100).toFixed(2)}`).join(", "));
console.log("EA fighting 85+:", rows.filter(([, v]) => v[2] >= 85).sort((a, b) => b[1][2] - a[1][2]).slice(0, 20).map(([id, v]) => `${named(id)} ${v[2]}/${v[3]}`).join(", "));
