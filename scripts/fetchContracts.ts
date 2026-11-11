/**
 * Pulls every club's organization and contracts from CapWages and writes them
 * to src/data/generated/contracts.raw.json: for each player under contract,
 * his team, roster status (NHL, IR, LTIR, minors), and his real contract
 * (2026-27 cap hit, years left including any signed extension, expiry status,
 * clause, entry-level or not).
 *
 * CapWages pages embed their data as Next.js JSON, so one request per team.
 * Cap data is public record; this is for a personal build.
 *
 * Run:  node --import tsx scripts/fetchContracts.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const SEASON = "2026-27";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const raw = JSON.parse(readFileSync(resolve(DIR, "league.raw.json"), "utf8")) as { teams: { tricode: string; fullName: string }[] };

const slug = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\./g, "").replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
const money = (s: string | undefined) => (s ? Number(s.replace(/[^0-9]/g, "")) || 0 : 0);

export interface CapPlayer {
  name: string; // "First Last"
  last: string;
  first: string;
  born: string; // as CapWages prints it, e.g. "Sep. 2, 1995"
  pos: string;
  team: string;
  status: string; // NHL, IR, LTIR, Minor, ...
  group: string; // roster group it was listed under
  sweater: number | null;
  capHit: number; // 2026-27
  years: number; // seasons left from 2026-27, including a signed extension
  expiry: "UFA" | "RFA" | null;
  clause: "NMC" | "NTC" | "none";
  entryLevel: boolean;
  nextCapHit: number | null; // 2027-28 cap hit if it differs (extension)
  letter: "C" | "A" | null; // captain / alternate
}

function parseContract(contracts: any[]): Omit<CapPlayer, "name" | "last" | "first" | "born" | "pos" | "team" | "status" | "group" | "sweater" | "letter"> | null {
  const seasons: { season: string; capHit: number; clause: string; type: string; expiry: string }[] = [];
  for (const c of contracts ?? []) for (const d of c.details ?? []) seasons.push({ season: d.season, capHit: money(d.capHit), clause: d.clause ?? "", type: c.type ?? "", expiry: c.expiryStatus ?? "" });
  const now = seasons.find((s) => s.season === SEASON);
  if (!now) return null;
  const ahead = [...new Set(seasons.filter((s) => s.season >= SEASON).map((s) => s.season))].sort();
  const last = seasons.filter((s) => s.season === ahead[ahead.length - 1])[0];
  const next = seasons.find((s) => s.season === "2027-28");
  const clause = /NMC/.test(now.clause) ? "NMC" : /NTC/.test(now.clause) ? "NTC" : "none";
  return {
    capHit: now.capHit,
    years: ahead.length,
    expiry: last?.expiry === "UFA" || last?.expiry === "RFA" ? last.expiry : null,
    clause,
    entryLevel: /Entry-Level/i.test(now.type),
    nextCapHit: next && next.capHit !== now.capHit ? next.capHit : null,
  };
}

const out: CapPlayer[] = [];
const summaries: Record<string, unknown> = {};
for (const t of raw.teams) {
  const url = `https://capwages.com/teams/${slug(t.fullName)}`;
  let html = "";
  for (let attempt = 1; attempt <= 4 && !html; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
    if (res.ok) html = await res.text(); else await sleep(2000 * attempt);
  }
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`no data for ${t.tricode} (${url})`);
  const pp = JSON.parse(m[1]).props.pageProps;
  if (pp.teamMetadata?.tricode !== t.tricode) throw new Error(`${url} is ${pp.teamMetadata?.tricode}, expected ${t.tricode}`);
  summaries[t.tricode] = { capHit: pp.teamSummary?.capHit?.total, ltir: pp.teamSummary?.ltir, roster: pp.teamSummary?.roster, contracts: pp.teamSummary?.totalContracts };
  const seen = new Set<string>();
  for (const section of ["roster", "inactive", "non-roster"]) { // inactive: suspended players and the like
    for (const [group, list] of Object.entries(pp.data?.[section] ?? {})) {
      for (const p of list as any[]) {
        if (seen.has(p.slug)) continue;
        const c = parseContract(p.contracts);
        if (!c) continue; // no 2026-27 contract (unsigned rights, PTO, etc.)
        seen.add(p.slug);
        const [last, first] = String(p.name).split(", ");
        out.push({
          name: `${first ?? ""} ${last}`.trim(), last, first: first ?? "", born: p.born ?? "", pos: p.pos ?? "",
          team: t.tricode, status: section === "inactive" ? "Inactive" : p.status ?? (section === "non-roster" ? "Minor" : "NHL"), group,
          sweater: typeof p.sweaterNumber === "number" ? p.sweaterNumber : null, ...c,
          letter: /"?C"?/.test(p.note ?? "") && /C/.test(p.note ?? "") ? "C" : /A/.test(p.note ?? "") ? "A" : null,
        });
      }
    }
  }
  console.log(`${t.tricode}: ${out.filter((p) => p.team === t.tricode).length} contracts`);
  await sleep(600);
}
writeFileSync(resolve(DIR, "contracts.raw.json"), JSON.stringify({ fetchedAt: new Date().toISOString(), season: SEASON, summaries, players: out }, null, 1));
console.log(`wrote ${out.length} contracts`);
