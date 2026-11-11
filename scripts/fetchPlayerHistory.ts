/**
 * Every player who has ever played for each of the 32 franchises, with his
 * totals for that franchise: regular season (seasons, years, GP, goals,
 * assists, points, PIM, +/-; goalies W-L-T-OTL, shutouts, GAA, save %) and
 * playoffs. From the NHL stats API, one franchise at a time; stops before the
 * season the game plays. Writes src/data/generated/players/{TRI}.json.
 *
 * Run:  node --import tsx scripts/fetchPlayerHistory.ts
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../src/data/generated");
const OUT = resolve(DIR, "players");
const LAST = 20252026; // the last completed real season
const API = "https://api.nhle.com/stats/rest/en";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url: string): Promise<any> {
  for (let a = 1; a <= 6; a++) {
    const res = await fetch(url);
    if (res.ok) return res.json();
    await sleep(4000 * a);
  }
  throw new Error(`failed: ${url}`);
}
const q = (kind: "skater" | "goalie", f: number, gameType: 2 | 3, aggregate: boolean) =>
  `${API}/${kind}/summary?isAggregate=${aggregate}&isGame=false&limit=-1&cayenneExp=${encodeURIComponent(`franchiseId=${f} and gameTypeId=${gameType} and seasonId<=${LAST}`)}`;

const league = JSON.parse(readFileSync(resolve(DIR, "league.json"), "utf8")) as { teams: { tri: string; name: string }[] };
const teams = (await getJSON(`${API}/team`)).data as { id: number; franchiseId: number | null; fullName: string; triCode: string }[];
// the original Winnipeg Jets (1979-96) belong to the Coyotes' franchise, not today's Jets (see fetchHistory.ts)
const NOT_THIS_FRANCHISE: Record<string, string[]> = { WPG: ["WIN"] };

mkdirSync(OUT, { recursive: true });
let total = 0;
for (const c of league.teams) {
  const t = teams.find((x) => x.triCode === c.tri && x.franchiseId != null && x.fullName === c.name) ?? teams.find((x) => x.triCode === c.tri && x.franchiseId != null);
  const f = t!.franchiseId!;
  const skip = new Set(NOT_THIS_FRANCHISE[c.tri] ?? []);
  const keep = (r: any) => !String(r.teamAbbrevs ?? "").split(",").map((s) => s.trim()).some((a) => skip.has(a));

  // skaters: [id, name, pos, from, to, seasons, gp, g, a, p, pim, pm, poGp, poG, poA, poP]
  const sk = new Map<number, any[]>();
  for (const r of (await getJSON(q("skater", f, 2, false))).data.filter(keep)) {
    const y = Math.floor(r.seasonId / 10000) + 1; // season end year
    const e = sk.get(r.playerId) ?? [r.playerId, r.skaterFullName, r.positionCode, y, y, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    e[3] = Math.min(e[3], y); e[4] = Math.max(e[4], y); e[5] += 1;
    e[6] += r.gamesPlayed ?? 0; e[7] += r.goals ?? 0; e[8] += r.assists ?? 0; e[9] += r.points ?? 0; e[10] += r.penaltyMinutes ?? 0; e[11] += r.plusMinus ?? 0;
    sk.set(r.playerId, e);
  }
  await sleep(400);
  for (const r of (await getJSON(q("skater", f, 3, false))).data.filter(keep)) {
    const e = sk.get(r.playerId); if (!e) continue;
    e[12] += r.gamesPlayed ?? 0; e[13] += r.goals ?? 0; e[14] += r.assists ?? 0; e[15] += r.points ?? 0;
  }
  await sleep(400);

  // goalies: [id, name, from, to, seasons, gp, w, l, t, otl, so, ga, sa, toiSec, poGp, poW, poSo]
  const gk = new Map<number, any[]>();
  for (const r of (await getJSON(q("goalie", f, 2, false))).data.filter(keep)) {
    const y = Math.floor(r.seasonId / 10000) + 1;
    const e = gk.get(r.playerId) ?? [r.playerId, r.goalieFullName, y, y, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    e[2] = Math.min(e[2], y); e[3] = Math.max(e[3], y); e[4] += 1;
    e[5] += r.gamesPlayed ?? 0; e[6] += r.wins ?? 0; e[7] += r.losses ?? 0; e[8] += r.ties ?? 0; e[9] += r.otLosses ?? 0; e[10] += r.shutouts ?? 0;
    e[11] += r.goalsAgainst ?? 0; e[12] += r.shotsAgainst ?? 0; e[13] += r.timeOnIce ?? 0;
    gk.set(r.playerId, e);
  }
  await sleep(400);
  for (const r of (await getJSON(q("goalie", f, 3, false))).data.filter(keep)) {
    const e = gk.get(r.playerId); if (!e) continue;
    e[14] += r.gamesPlayed ?? 0; e[15] += r.wins ?? 0; e[16] += r.shutouts ?? 0;
  }
  await sleep(400);

  const skaters = [...sk.values()].sort((a, b) => b[9] - a[9]);
  const goalies = [...gk.values()].sort((a, b) => b[6] - a[6]);
  writeFileSync(resolve(OUT, `${c.tri}.json`), JSON.stringify({ through: Math.floor(LAST / 10000) + 1, skaters, goalies }));
  total += skaters.length + goalies.length;
  console.log(`${c.tri}: ${skaters.length} skaters, ${goalies.length} goalies; points leader ${skaters[0]?.[1]} (${skaters[0]?.[9]}), wins leader ${goalies[0]?.[1]} (${goalies[0]?.[6]})`);
}
console.log(`wrote ${total} player histories`);
