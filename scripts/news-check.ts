/**
 * Around the League, headlessly: plays a season (day by day for six weeks,
 * then a week at a time, then the rest and the playoffs) and prints the news
 * it produced: how many stories of each kind, and a sample with their write-ups.
 *
 * Run:  node --import tsx scripts/news-check.ts [TEAM]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { startNews } = await import("../src/ui/newsOffice.ts");

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
startNews();
G().setTeam(process.argv[2] ?? "TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
for (let i = 0; i < 42 && season.phase === "regular"; i++) simWith((s) => simDay(s));
const afterDaily = G().news.length;
for (let w = 0; w < 4 && season.phase === "regular"; w++) simWith((s) => { for (let i = 0; i < 7 && s.phase === "regular"; i++) simDay(s); });
const beforeBig = G().news.length;
simWith((s) => { while (s.phase === "regular") simDay(s); });
const bigSim = G().news.length - beforeBig;
simWith((s) => simPlayoffs(s));

const news = G().news;
const by: Record<string, number> = {};
for (const n of news) by[n.cat] = (by[n.cat] ?? 0) + 1;
console.log(`${news.length} stories (${afterDaily} in the first six weeks, ${bigSim} from one sim of the rest of the regular season):`, by);
for (const cat of ["night", "streak", "injury", "rivalry", "milestone", "column", "move", "honour"]) {
  const ex = news.filter((n) => n.cat === cat).slice(-2);
  for (const n of ex) console.log(`\n[${cat} | ${n.when} | weight ${n.weight}] ${n.title}\n  ${n.body}`);
}
check(["night", "streak", "injury", "column", "milestone"].every((c) => (by[c] ?? 0) > 0), "big nights, streaks, injuries, columns and milestones all make the news");
check(new Set(news.map((n) => n.id)).size === news.length, "no story is filed twice");
// the game stories a long sim files are trimmed to the biggest 16 (columns, major news, deadline deals and league events from the inbox are kept apart)
const bigGames = G().news.slice(0, bigSim).filter((n) => ["night", "streak", "injury", "rivalry", "milestone"].includes(n.cat) && n.weight < 4).length;
check(bigGames <= 20 && bigSim <= 45, `a long sim keeps only the biggest stories (${bigGames} game stories, against about two a day played one by one; ${bigSim} in all with the columns, deadline deals and league events)`);
check(news.every((n) => n.title.length > 0 && n.body.length > 20), "every story has a headline and a write-up");
{ // paces are for a season still being played, among players who've played most of it (beta review B-63)
  const paces = news.filter((n) => n.id.includes("-col-pace-"));
  const gps = paces.flatMap((n) => [...n.body.matchAll(/ in (\d+)/g)].map((m) => +m[1]));
  console.log(`\n${paces.length} pace watches; the last: ${paces.at(-1)?.when}: ${paces.at(-1)?.body}`);
  check(paces.length > 0 && paces.every((n) => n.when !== "Late regular season"), "no pace watch once the regular season is over");
  check(paces.every((n) => { const g = [...n.body.matchAll(/ in (\d+)/g)].map((m) => +m[1]); return Math.min(...g) >= Math.max(...g) * 0.7; }), `each pace watch compares players with similar games played (${Math.min(...gps)} to ${Math.max(...gps)} across them all)`);
}
check((season.notes ?? []).length === 0, "game notes are cleared once read");
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
