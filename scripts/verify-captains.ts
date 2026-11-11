/**
 * Cross-checks each club's captain: CapWages's letters (contracts.raw.json)
 * against the "captain" field of each team's Wikipedia infobox. Read-only.
 *
 * Run:  node --import tsx scripts/verify-captains.ts
 */
import { readFileSync } from "node:fs";

const raw = JSON.parse(readFileSync("src/data/generated/league.raw.json", "utf8")) as { teams: { tricode: string; fullName: string }[] };
const cap = JSON.parse(readFileSync("src/data/generated/contracts.raw.json", "utf8")) as { players: { name: string; team: string; letter: string | null }[] };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");

const TITLE: Record<string, string> = { UTA: "Utah Mammoth", MTL: "Montreal Canadiens", STL: "St. Louis Blues" };
let agree = 0;
const report: string[] = [];
for (const t of raw.teams) {
  const title = TITLE[t.tricode] ?? t.fullName;
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(title)}&prop=wikitext&section=0&format=json&redirects=1`;
  let j: any = null;
  for (let a = 1; a <= 6 && !j; a++) {
    const res = await fetch(url, { headers: { "user-agent": "nhl-gm-personal-build/1.0" } });
    const body = await res.text();
    try { j = JSON.parse(body); } catch { await sleep(4000 * a); }
  }
  const text: string = j?.parse?.wikitext?.["*"] ?? "";
  const m = text.match(/\|\s*captain\s*=\s*([^\n|]*(?:\[\[[^\]]*\]\][^\n|]*)*)/i);
  let wiki = m ? m[1].replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/<[^>]*>|\{\{[^}]*\}\}|'''/g, "").trim() : "";
  if (/^(none|vacant)/i.test(wiki)) wiki = "none";
  const cw = cap.players.filter((p) => p.team === t.tricode && p.letter === "C").map((p) => p.name);
  const same = (wiki === "none" && cw.length === 0) || cw.some((n) => norm(wiki).includes(norm(n)) || norm(n).includes(norm(wiki)));
  if (same) agree++;
  report.push(`${same ? "  ok " : "  !! "} ${t.tricode}: CapWages ${cw.join(", ") || "none"} | Wikipedia ${wiki || "(not found)"}`);
  await sleep(1500);
}
console.log(`captains agree for ${agree}/${raw.teams.length} clubs`);
report.forEach((r) => console.log(r));
