/**
 * Pulls every club's real prospect pipeline and writes it to
 * src/data/generated/prospects.raw.json:
 *
 *  - From CapWages (one page per club): the reserve list (every unsigned draft
 *    pick the club holds, with the date he must be signed by) and the signed
 *    entry-level players under contract outside the NHL roster.
 *  - From the NHL API: each player's id (search by name, matched on birth
 *    date), shooting hand, birth country, draft details, and his last two
 *    seasons by league (junior, college, Europe, AHL), including the World Juniors.
 *
 * Players already in the league data (rated.json) are skipped.
 * Public record; for a personal build.
 *
 * Run:  node --import tsx scripts/fetchProspects.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const raw = JSON.parse(readFileSync(resolve(DIR, "league.raw.json"), "utf8")) as { teams: { tricode: string; fullName: string }[] };
const rated = JSON.parse(readFileSync(resolve(DIR, "rated.json"), "utf8")) as { id: number; name: string }[];
const inLeague = new Set(rated.map((p) => p.id));

const slug = (name: string) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\./g, "").replace(/[^a-z]+/g, "_").replace(/^_|_$/g, "");
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");
const money = (s: string | undefined) => (s ? Number(s.replace(/[^0-9]/g, "")) || 0 : 0);
const MON: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
/** "Feb. 4, 2006" → "2006-02-04" */
function iso(s: string | undefined): string | null {
  const m = s?.match(/([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),\s*(\d{4})/);
  return m ? `${m[3]}-${MON[m[1].toLowerCase()]}-${m[2].padStart(2, "0")}` : null;
}

async function getJSON(url: string): Promise<any> {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "nhl-gm-sim" } });
      if (r.ok) return await r.json();
      if (r.status === 404) return null;
    } catch { /* retry */ }
    await sleep(1500 * attempt);
  }
  return null;
}

export interface ProspectLine { season: string; league: string; club: string; gp: number; g: number; a: number; p: number; svp?: number | null; gaa?: number | null }
export interface RawProspect {
  kind: "reserve" | "elc";
  team: string;
  name: string;
  born: string | null;
  pos: string; // C, LW, RW, D, G
  mustSignBy: string | null; // ISO date; null = no deadline listed
  draft: { year: number; round: number; overall: number; by: string } | null;
  contract?: { capHit: number; years: number; expiry: string | null; status: string };
  nhlId: number | null;
  shoots: string | null;
  country: string | null;
  lines: ProspectLine[];
}

const posOf = (p: string) => (p === "LD" || p === "RD" || p === "D" ? "D" : p === "G" ? "G" : p === "LW" || p === "RW" || p === "C" ? p : p.startsWith("L") ? "LW" : p.startsWith("R") ? "RW" : "C");
const flip = (n: string) => { const [last, first] = n.split(",").map((x) => x.trim()); return first ? `${first} ${last}` : n; };

// 1. CapWages: reserve lists and signed entry-level players outside the NHL roster
const list: RawProspect[] = [];
for (const t of raw.teams) {
  const url = `https://capwages.com/teams/${slug(t.fullName)}`;
  let html = "";
  for (let attempt = 1; attempt <= 4 && !html; attempt++) {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
    if (res.ok) html = await res.text(); else await sleep(2000 * attempt);
  }
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`no data for ${t.tricode}`);
  const pp = JSON.parse(m[1]).props.pageProps;
  for (const r of pp.reserves ?? []) {
    list.push({ kind: "reserve", team: t.tricode, name: flip(r.name), born: iso(r.born), pos: posOf(r.pos), mustSignBy: iso(r.mustSignBy), draft: r.draftYear ? { year: r.draftYear, round: r.round, overall: r.overall, by: r.draftedBy } : null, nhlId: null, shoots: null, country: null, lines: [] });
  }
  for (const group of Object.values(pp.data?.["non-roster"] ?? {})) {
    for (const p of group as any[]) {
      const c = (p.contracts ?? []).find((x: any) => (x.details ?? []).some((d: any) => d.season === "2026-27"));
      if (!c || !/Entry-Level/i.test(c.type ?? "")) continue;
      const seasons = (c.details ?? []).filter((d: any) => d.season >= "2026-27");
      list.push({ kind: "elc", team: t.tricode, name: flip(p.name), born: iso(p.born), pos: posOf(p.pos), mustSignBy: null, draft: null, contract: { capHit: money(seasons[0]?.capHit), years: seasons.length, expiry: c.expiryStatus ?? null, status: p.status ?? "Minor" }, nhlId: null, shoots: p.shootsCatches ?? null, country: null, lines: [] });
    }
  }
  process.stdout.write(`${t.tricode} `);
  await sleep(400);
}
console.log(`\n${list.length} pipeline players from CapWages`);

// 2. NHL API: find each player's id by name and birth date, then his bio, draft and last two seasons
let found = 0;
for (const p of list) {
  const hits = (await getJSON(`https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=20&q=${encodeURIComponent(p.name)}`)) ?? [];
  let cand = (hits as any[]).filter((h) => fold(h.name) === fold(p.name));
  if (!cand.length) {
    const last = p.name.split(" ").slice(1).join(" ");
    const more = (await getJSON(`https://search.d3.nhle.com/api/v1/search/player?culture=en-us&limit=40&q=${encodeURIComponent(last)}`)) ?? [];
    cand = (more as any[]);
  }
  for (const h of cand.slice(0, 6)) {
    const d = await getJSON(`https://api-web.nhle.com/v1/player/${h.playerId}/landing`);
    await sleep(120);
    if (!d) continue;
    const dob = d.birthDate as string | undefined;
    const draftOk = p.draft && d.draftDetails && d.draftDetails.year === p.draft.year && d.draftDetails.overallPick === p.draft.overall;
    if (!(dob && p.born && dob === p.born) && !draftOk) continue;
    p.nhlId = Number(h.playerId);
    p.born ??= dob ?? null;
    p.shoots = d.shootsCatches ?? p.shoots;
    if (d.position) p.pos = posOf(d.position === "L" ? "LW" : d.position === "R" ? "RW" : d.position); // the NHL's own position (CapWages gets a few wrong)
    p.country = d.birthCountry ?? null;
    if (!p.draft && d.draftDetails) p.draft = { year: d.draftDetails.year, round: d.draftDetails.round, overall: d.draftDetails.overallPick, by: d.draftDetails.teamAbbrev };
    const lines: ProspectLine[] = [];
    for (const s of d.seasonTotals ?? []) {
      if (s.gameTypeId !== 2 || s.season < 20252026) continue;
      lines.push({ season: `${String(s.season).slice(0, 4)}-${String(s.season).slice(6)}`, league: s.leagueAbbrev, club: s.teamName?.default ?? "", gp: s.gamesPlayed ?? 0, g: s.goals ?? 0, a: s.assists ?? 0, p: s.points ?? 0, svp: s.savePctg ?? null, gaa: s.goalsAgainstAvg ?? null });
    }
    p.lines = lines;
    found++;
    break;
  }
  await sleep(120);
  if ((found % 50) === 0) process.stdout.write(`${found} `);
}
const out = list.filter((p) => !(p.nhlId && inLeague.has(p.nhlId)));
console.log(`\nmatched ${found} of ${list.length}; ${list.length - out.length} already in the league data; writing ${out.length}`);
writeFileSync(resolve(DIR, "prospects.raw.json"), JSON.stringify({ fetchedAt: new Date().toISOString(), players: out }, null, 0));
