/**
 * Builds src/data/generated/prospects.json from prospects.raw.json: every
 * club's real pipeline, each player rated from where he was drafted and how
 * he's produced (league-adjusted, from his last two seasons), with his current
 * league and club, rights deadline or entry-level contract, and last season's
 * lines.
 *
 * Run:  node --import tsx scripts/buildProspects.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { leagueCode, leagueOf, draftPrior, ovrFromLine, ageIn, ageDec31, type ProspectLine } from "../src/engine/pipeline.ts";
import type { RawProspect } from "./fetchProspects.ts";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const raw = JSON.parse(readFileSync(resolve(DIR, "prospects.raw.json"), "utf8")) as { players: RawProspect[] };
/** Some of the API's names come back double-encoded (UTF-8 read as Windows-1252): "DjurgÃ¥rdens" for "Djurgårdens". */
const CP1252: Record<string, number> = { "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f };
function fix(s: string): string {
  if (!/[ÃÂÄÅÐÑ]./.test(s)) return s;
  const bytes = [...s].map((ch) => CP1252[ch] ?? ch.charCodeAt(0));
  if (bytes.some((b) => b > 0xff)) return s;
  const out = Buffer.from(bytes).toString("utf8");
  return out.includes("�") ? s : out;
}
for (const r of raw.players) { r.name = fix(r.name); for (const l of r.lines) l.club = fix(l.club); }

/** NHL API birth countries (ISO 3166 alpha-3) to IIHF codes. */
const IIHF: Record<string, string> = { CHE: "SUI", DEU: "GER", LVA: "LAT", DNK: "DEN", SVN: "SLO", NLD: "NED", GBR: "GBR", AUT: "AUT", BLR: "BLR", UKR: "UKR", KAZ: "KAZ", FRA: "FRA", NOR: "NOR", ITA: "ITA", POL: "POL", HUN: "HUN", JPN: "JPN", AUS: "AUS" };
const nationOf = (c: string | null) => (c ? IIHF[c] ?? c : "CAN");
const INTL = /WJC|International|WJ18|U18|U17|Hlinka|Olympic|WC-|Champions|Spengler|Cup/i;
const SEASON = 2026;

const out = [];
const skipped: Record<string, number> = {};
const skip = (why: string) => { skipped[why] = (skipped[why] ?? 0) + 1; };
for (const r of raw.players) {
  if (!r.born || !r.nhlId) { skip("no NHL id or birth date"); continue; }
  const club = r.lines.filter((l) => !INTL.test(l.league));
  const now = club.filter((l) => l.season === "2026-27").sort((a, b) => b.gp - a.gp)[0] ?? club.filter((l) => l.season === "2025-26").sort((a, b) => b.gp - a.gp)[0];
  if (!now) { skip("no recent season"); continue; }
  let league = leagueCode(now.league);
  if (league === "NHL") league = "AHL"; // called up since the data was pulled: a pro in the minors here
  const age = ageIn(r.born, SEASON);
  const pos = (r.pos === "G" ? "G" : r.pos === "D" ? "D" : r.pos) as "C" | "LW" | "RW" | "D" | "G";

  // rating: the draft-slot prior, pulled toward what his scoring says (more so with more games)
  const prior = draftPrior(r.draft?.overall ?? null, age);
  let num = 0, den = 0;
  for (const l of club) {
    const o = ovrFromLine(l, pos);
    if (o == null) continue;
    const w = l.gp * (l.season === "2026-27" ? 1.2 : 1);
    num += o * w; den += w;
  }
  const statOvr = den ? num / den : null;
  const w = statOvr == null ? 0 : 0.55 * den / (den + 30);
  const ovr = Math.round(Math.max(42, Math.min(80, prior.ovr * (1 - w) + (statOvr ?? prior.ovr) * w)));
  const pot = Math.round(Math.max(ovr + 2, Math.min(94, prior.pot + (ovr - prior.ovr) * 0.6)));

  const lastSeason: ProspectLine[] = r.lines.filter((l) => l.season === "2025-26" && l.gp > 0)
    .map((l) => ({ ...l, league: INTL.test(l.league) ? l.league : leagueCode(l.league) }));
  const status = r.kind === "reserve" ? "unsigned" : (r.contract?.status === "Minor" || league === "AHL" || league === "ECHL") ? "ahl" : "signed";
  const ncaaYear = leagueOf(league).kind === "NCAA" ? Math.max(1, Math.min(4, ageDec31(r.born, SEASON) - 18)) : undefined;
  out.push({
    id: r.nhlId, name: r.name, pos, shoots: r.shoots === "R" ? "R" : "L", born: r.born, nation: nationOf(r.country), team: r.team,
    draft: r.draft, league, club: now.club, ovr, pot, status, mustSignBy: r.kind === "reserve" ? r.mustSignBy : null,
    ...(r.contract && status !== "unsigned" ? { contract: { capHit: r.contract.capHit, years: Math.max(1, r.contract.years) } } : {}),
    ...(ncaaYear ? { ncaaYear } : {}),
    history: lastSeason,
  });
}
// one entry per player (a pick traded twice can be listed by two clubs' pages)
const seen = new Set<number>();
const players = out.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
writeFileSync(resolve(DIR, "prospects.json"), JSON.stringify({ season: SEASON, players }));
const by = (k: string) => players.filter((p) => p.status === k).length;
console.log(`${players.length} prospects (${by("unsigned")} unsigned, ${by("signed")} signed in junior or Europe, ${by("ahl")} in the minors); skipped`, skipped);
const leagues: Record<string, number> = {};
for (const p of players) leagues[p.league] = (leagues[p.league] ?? 0) + 1;
console.log(Object.entries(leagues).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
const top = [...players].sort((a, b) => b.ovr - a.ovr).slice(0, 12);
for (const p of top) console.log(`  ${p.ovr}/${p.pot} ${p.name} (${p.team}, ${p.pos}, ${p.league} ${p.club}, #${p.draft?.overall ?? "-"} ${p.draft?.year ?? ""})`);
