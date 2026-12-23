/**
 * Legacy data for the Hall of Fame and retired numbers:
 *
 *  - every player's real NHL career in brief (regular-season and playoff
 *    totals, goalie wins and shutouts, trophies, Stanley Cups) and his games
 *    and points with each club, from the cached NHL player pages
 *    (.cache/careers-raw.json, written by fetchCareers.ts);
 *  - every club's real retired numbers, from Wikipedia's "List of National
 *    Hockey League retired numbers" (cached at .cache/retired.wiki).
 *
 * Writes src/data/generated/legacy.json.
 * Run:  node --import tsx scripts/buildLegacy.ts
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { withPast } from "./lib/pastPlayers.ts";
import { RETIREES } from "./retirees.ts";

const DIR = "src/data/generated";
const league = JSON.parse(readFileSync(`${DIR}/league.json`, "utf8")) as { teams: { tri: string; name: string }[]; players: { id: number }[] };
const raw = JSON.parse(readFileSync(".cache/careers-raw.json", "utf8")) as Record<string, any>;
const FIRST_GAME_SEASON = 20262027;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const TRI = new Map(league.teams.map((t) => [norm(t.name), t.tri]));
// older names of today's clubs (the Coyotes and Thrashers franchises are inactive or moved on without their history)
TRI.set(norm("Utah Hockey Club"), "UTA");
TRI.set(norm("Mighty Ducks of Anaheim"), "ANA");
const triOf = (name?: string) => (name ? TRI.get(norm(name)) : undefined);

const AWARD: Record<string, string> = {
  "Hart Memorial Trophy": "hart", "James Norris Memorial Trophy": "norris", "Vezina Trophy": "vezina", "Conn Smythe Trophy": "connSmythe",
  "Art Ross Trophy": "artRoss", "Maurice “Rocket” Richard Trophy": "rocket", "Calder Memorial Trophy": "calder", "Ted Lindsay Award": "lindsay",
  "Frank J. Selke Trophy": "selke", "Lady Byng Memorial Trophy": "ladyByng", "William M. Jennings Trophy": "jennings",
  "Bill Masterton Memorial Trophy": "masterton", "King Clancy Memorial Trophy": "clancy", "Mark Messier NHL Leadership Award": "messier",
};

// [gp, g, a, w, so] regular season; [gp, p] playoffs; awards; cups; per club [gp, points or wins]
interface Legacy { r: [number, number, number, number, number]; po: [number, number]; aw: Record<string, number>; cups: number; clubs: Record<string, [number, number, number]> }
const players: Record<string, Legacy> = {};
// today's players, and recent real retirees for the Hall of Fame ballot (scripts/retirees.ts)
for (const p of [...withPast(league.players), ...RETIREES.map(([id]) => ({ id }))]) {
  const c = raw[p.id];
  if (!c) continue;
  const L: Legacy = { r: [0, 0, 0, 0, 0], po: [0, 0], aw: {}, cups: 0, clubs: {} };
  for (const s of c.seasonTotals as any[]) {
    if (s.leagueAbbrev !== "NHL" || s.season >= FIRST_GAME_SEASON) continue;
    const gp = s.gamesPlayed ?? 0;
    if (s.gameTypeId === 2) {
      L.r[0] += gp; L.r[1] += s.goals ?? 0; L.r[2] += s.assists ?? 0; L.r[3] += s.wins ?? 0; L.r[4] += s.shutouts ?? 0;
      const tri = triOf(s.teamName?.default);
      if (tri) { const cl = (L.clubs[tri] ??= [0, 0, 0]); cl[0] += gp; cl[1] += s.wins != null ? s.wins : (s.goals ?? 0) + (s.assists ?? 0); cl[2] = Math.max(cl[2], Math.floor(s.season / 10000) + 1); }
    } else if (s.gameTypeId === 3) { L.po[0] += gp; L.po[1] += (s.goals ?? 0) + (s.assists ?? 0); }
  }
  for (const a of c.awards ?? []) {
    const n = (a.seasons ?? []).filter((x: any) => x.seasonId < FIRST_GAME_SEASON).length;
    if (!n) continue;
    if (a.trophy?.default === "Stanley Cup") L.cups += n;
    else if (AWARD[a.trophy?.default]) L.aw[AWARD[a.trophy.default]] = n;
  }
  if (L.r[0] || L.po[0]) players[p.id] = L;
}

// ---- real retired numbers -----------------------------------------------
interface Retired { tri: string; number: number; name: string; year: number; hof: boolean; upcoming?: boolean; neverPlayed?: boolean }
const retired: Retired[] = [];
if (existsSync(".cache/retired.wiki")) {
  const wiki = readFileSync(".cache/retired.wiki", "utf8");
  const start = wiki.indexOf("==Retired numbers==");
  const end = wiki.indexOf("==Unofficially retired numbers==");
  const section = wiki.slice(start, end);
  const table = section.slice(section.indexOf('{|class="wikitable sortable"'));
  const rows = table.split(/\n\|-=?\s*\n/).slice(1); // ("|-=" separates a few rows too: Red Kelly's)
  const unlink = (s: string) => s.replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, "$1");
  const clean = (cell: string) => {
    const sort = cell.match(/\{\{sortname\|([^}]*)\}\}/);
    if (sort) return unlink(sort[1].split("|").filter((x) => !x.includes("=")).slice(0, 2).join(" ")).replace(/\s+/g, " ").trim();
    const link = cell.match(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/);
    if (link) return link[1].trim();
    return cell.replace(/^[^{[]*\|/, "").replace(/'''?|''/g, "").trim();
  };
  // rowspans carry cells (Name, Team, No., Date) down to the next rows
  const carry = [0, 1, 2, 3].map(() => ({ left: 0, value: "" }));
  for (const row of rows) {
    const cells = row.split("\n").filter((l) => l.startsWith("|") && !l.startsWith("|}")).map((l) => l.slice(1));
    if (!cells.length) continue;
    const vals: string[] = [];
    for (let col = 0; col < 4; col++) {
      if (carry[col].left > 0) { vals.push(carry[col].value); carry[col].left--; continue; }
      const cell = cells.shift() ?? "";
      const span = cell.match(/rowspan="?(\d+)"?/);
      if (span) carry[col] = { left: Number(span[1]) - 1, value: cell };
      vals.push(cell);
    }
    const [nameCell, teamCell, numCell, dateCell] = vals;
    const name = clean(nameCell);
    const teamName = clean(teamCell);
    const tri = triOf(teamName);
    const number = Number(clean(numCell).replace(/[^\d]/g, ""));
    const year = Number(dateCell.match(/\{\{dts\|(\d{4})/)?.[1] ?? dateCell.match(/(\d{4})/)?.[1] ?? 0);
    if (!name || !number) continue;
    if (!tri) { if (!/All NHL teams|league-wide/i.test(teamName)) console.log(`  (skipped: ${name} #${number}, ${teamName})`); continue; }
    retired.push({ tri, number, name, year, hof: /#ffb;/.test(nameCell), ...(/''/.test(nameCell) ? { upcoming: true } : {}), ...(/#ffbbbb/.test(nameCell) ? { neverPlayed: true } : {}) });
  }
}

// recent real retirees: who they are and the year their last NHL season ended (their careers are in players)
const retirees = RETIREES.filter(([id]) => players[id] && raw[id]?.pos).map(([id, year, name]) => ({ id, name, pos: raw[id].pos as string, year }));
console.log(`${retirees.length} recent retirees`);
writeFileSync(`${DIR}/legacy.json`, JSON.stringify({ players, retired, retirees }));
const byClub: Record<string, number> = {};
for (const r of retired) byClub[r.tri] = (byClub[r.tri] ?? 0) + 1;
console.log(`${Object.keys(players).length} player legacies; ${retired.length} retired numbers`, byClub);
