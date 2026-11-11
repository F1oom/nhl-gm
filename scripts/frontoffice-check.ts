/**
 * AI coaching and GM changes, headlessly: plays a season day by day (the hot
 * seat is checked weekly), then the summer, and reports every firing and hire,
 * the coaches looking for work (and that you can hire them), and the news.
 *
 * Run:  node --import tsx scripts/frontoffice-check.ts [TEAM]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, staffFor, gmFor, marketFor } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { startNews } = await import("../src/ui/newsOffice.ts");
const { MAX_FIRINGS } = await import("../src/engine/frontOffice.ts");
const leagueData = (await import("../src/data/generated/league.json")).default as { teams: { tri: string; name: string }[] };
const { useNav } = await import("../src/ui/nav.ts");
void useNav;

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
startNews();
const you = process.argv[2] ?? "TOR";
G().setTeam(you);
const season = getSeason(G().seasonEpoch, G().seasonYear);
while (season.phase === "regular") simWith((s) => simDay(s));
simWith((s) => simPlayoffs(s));
// (the Standings page records the season in the record book; do the same here)
const teams: Record<string, { w: number; l: number; otl: number; pts: number; gf: number; ga: number; po?: string; rounds?: number; cup?: boolean }> = {};
for (const t of leagueData.teams) { const r = season.records[t.tri]; teams[t.tri] = { w: r.w, l: r.l, otl: r.otl, pts: r.pts, gf: r.gf, ga: r.ga }; }
season.playoffs?.rounds.forEach((round, i) => round.forEach((s) => {
  if (!s.winner) return;
  const loser = s.winner === s.high ? s.low : s.high;
  teams[s.winner].rounds = (teams[s.winner].rounds ?? 0) + 1;
  teams[s.winner].po = i === season.playoffs!.rounds.length - 1 ? "Won the Stanley Cup" : teams[s.winner].po ?? "Made the playoffs";
  teams[loser].po = `Lost in the ${season.playoffs!.roundNames[i]}`;
}));
G().recordSeason({ year: season.year, champion: season.playoffs?.champion ?? "", userTeam: you, userResult: "", awards: { presidentsTeam: "", presidentsDetail: "", hart: null, artRoss: null, rocket: null, norris: null, vezina: null }, teams });

const inSeason = G().frontOffice.moves.filter((m) => m.when !== "Offseason");
console.log(`In-season firings (${inSeason.length}, cap ${MAX_FIRINGS}):`);
for (const m of [...inSeason].reverse()) console.log(`  ${m.when.padEnd(8)} ${m.tri}: ${m.out} out after ${m.reason}; ${m.in}${m.interim ? " (interim)" : ""} in`);
check(inSeason.length <= MAX_FIRINGS, "no more firings than the league sees in a year");
check(new Set(inSeason.map((m) => m.tri)).size === inSeason.length, "no club fires two coaches in a season");
check(inSeason.every((m) => m.tri !== you), "your club is never touched");
for (const m of inSeason) check(staffFor(G(), m.tri).head?.name === m.in, `${m.tri}'s new coach is behind the bench`);
const pool = G().coachPool;
console.log(`Coaches looking for work: ${pool.map((c) => `${c.name} (${c.rating}, let go by ${c.firedBy})`).join(", ") || "none"}`);
const market = marketFor(G());
check(pool.every((c) => market.some((m) => m.id === c.id)), "the coaches let go are on your market");

G().enterOffseason(leagueData.teams.map((t) => t.tri));
const summer = G().frontOffice.moves.filter((m) => m.when === "Offseason");
console.log(`\nSummer moves (${summer.length}):`);
for (const m of summer) console.log(`  ${m.tri}: ${m.kind === "gm" ? "GM" : "coach"} ${m.out} out after ${m.reason}; ${m.in} in`);
check(summer.every((m) => m.tri !== you), "your club is never touched in the summer either");
for (const m of summer.filter((x) => x.kind === "gm")) check(gmFor(G(), m.tri).name === m.in, `${m.tri}'s new GM is in charge`);

const office = G().news.filter((n) => n.cat === "office");
console.log(`\n${office.length} front-office stories, e.g.:`);
for (const n of office.slice(0, 4)) console.log(`  [${n.when}] ${n.title}\n    ${n.body}`);
check(office.length > 0, "the changes make the news");
console.log(fails ? `\n${fails} FAILED` : "\nall checks passed");
