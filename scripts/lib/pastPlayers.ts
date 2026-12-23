/** Every player any career can have: the league's, and those only in an earlier one (data/leagueData.ts). */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../src/data/generated");
export function withPast<P extends { id: number }>(players: P[]): P[] {
  const out = [...players], ids = new Set(players.map((p) => p.id));
  for (const f of readdirSync(DIR).filter((f) => /^league-\d{4}-\d\d\.json$/.test(f)).sort().reverse()) {
    for (const p of (JSON.parse(readFileSync(resolve(DIR, f), "utf8")) as { players: P[] }).players) if (!ids.has(p.id)) { ids.add(p.id); out.push(p); }
  }
  return out;
}
