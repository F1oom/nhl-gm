/**
 * The yearbooks, headlessly: a season played through the Cup leaves one behind without opening a page; its games, playoff run,
 * trades and players match the season; the big nights are in the box scores; it's still there, the same, once the next season has
 * replaced the last; and a season from before yearbooks were kept gets what the record book has.
 *
 * Run:  node --import tsx scripts/yearbook-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay, simRegularSeason, currentDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { allPlayers, LEAGUE } = await import("../src/ui/league.ts");
const { yearbooks, tradesNow, keepYearbook, makeYearbook } = await import("../src/ui/yearbookOffice.ts");
const { won, extra, atHome, bookSeries, bigNights } = await import("../src/engine/yearbook.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();
G().setTeam("EDM");
const season = getSeason(G().seasonEpoch, G().seasonYear);
simWith((s) => { while (currentDay(s) < 30) simDay(s); });
check(yearbooks(G()).length === 0, "nothing on the shelf while your first season's on");
const pool = allPlayers(G()), mine = pool.filter((p) => p.team === "EDM" && p.contract && p.overall < 75).sort((a, b) => a.overall - b.overall)[0];
const theirs = pool.find((p) => p.team === "SJS" && p.contract && Math.abs(p.contract.capHit - mine.contract!.capHit) < 1.5e6 && p.overall < 75)!;
G().executeTrade({ you: "EDM", partner: "SJS", sendPlayers: [mine.id], recvPlayers: [theirs.id], sendPicks: [], recvPicks: [] } as never);
simWith((s) => simRegularSeason(s));
// (box scores are only kept for your club: for the playoffs, the one that plays the most overtime, found by playing them once on a copy)
const trial = structuredClone(season); simPlayoffs(trial);
const otGames = (t: string) => bookSeries(trial, t, String).flatMap((s) => s.games).filter((g) => extra(g)).length;
const best = LEAGUE.teams.map((t) => t.tri).sort((a, b) => otGames(b) - otGames(a))[0];
simWith((s) => { s.track = best; simPlayoffs(s); s.track = "EDM"; });

const b = G().yearbooks![season.year], r = season.records.EDM;
check(!!b && b.team === "EDM", "the season's yearbook is written as it ends, no page needed");
console.log(`    ${b.result}, ${r.w}-${r.l}-${r.otl}; captain ${b.captain}; ${b.honours.length} honours; ${(JSON.stringify(b).length / 1024).toFixed(1)} KB`);
const w = b.games.filter(won).length, otl = b.games.filter((g) => !won(g) && extra(g)).length;
check(b.games.length === r.gp && w === r.w && otl === r.otl && b.games.length - w - otl === r.l, "its games add up to your record");
check(b.games.filter(atHome).length === r.gp / 2, "half of them at home");
// (a shootout's winner gets a goal in the final score and in the standings)
check(b.games.reduce((n, g) => n + g[2], 0) === r.gf && b.games.reduce((n, g) => n + g[3], 0) === r.ga, `and to your goals (${r.gf} for, ${r.ga} against)`);
check(b.trades.length === 1 && b.trades[0].got === theirs.name && b.trades[0].gave === mine.name && !!tradesNow(G(), b).get(b.trades[0].key)?.text, `your trade's in it, and how it looks today (${tradesNow(G(), b).get(b.trades[0].key)?.text})`);
check(b.moments.length > 2 && !b.moments.some((m) => /^Trade with|^Beat the|^Out against/.test(m.title)) && b.moments.every((m, i) => !i || b.moments[i - 1].order <= m.order), "the moments are in order, with the trades and the playoffs in their own places");
for (const m of b.moments) console.log(`    ${m.when.padEnd(10)} ${m.title}: ${m.text}`);
check(b.players.length > 18 && b.players.every((p) => { const s = season.playerStats[p.id]; return s.team === "EDM" && (p.pos === "G" ? p.s[1] === s.gWins && p.s[4] === s.saves : p.s[1] === s.g && p.s[2] === s.a); }), `everybody who played, with his season (${b.players.length})`);

// every club's year holds up, not only yours
const name = (id: number) => season.playerStats[id]?.name ?? "?", po = season.playoffs!;
const runs = LEAGUE.teams.map((t) => ({ t: t.tri, s: bookSeries(season, t.tri, name) })), champ = runs.find((x) => x.t === po.champion)!;
check(runs.filter((x) => x.s.length).length === 16 && champ.s.length === 4 && champ.s.every((s) => s.won && s.w === 4), "the champion's run is four series won, and sixteen clubs have one");
check(runs.every((x) => x.s.every((s, i) => s.games.filter(won).length === s.w && s.games.length === s.w + s.l && (s.won || i === x.s.length - 1))), "each series' games add up to it, and a run ends at the first one lost");
const run = bookSeries(season, best, (id) => String(id)), ots = run.flatMap((s) => s.games.map((g, i) => ({ g, hero: s.heroes[i], opp: s.opp })));
check(ots.some((x) => x.hero) && ots.every(({ g, hero, opp }) => (extra(g) === "OT" ? !!hero && season.playoffStats[Number(hero)]?.team === (won(g) ? best : opp) : hero === null)), `overtime games name who ended them, a man from the side that won (${ots.filter((x) => x.hero).length} of ${ots.length} games went there)`);
const night = bigNights(season, "EDM", name, (t) => t, (d) => `Day ${d}`), boxes = season.schedule.filter((g) => season.boxes[`R${g.id}`]).map((g) => season.boxes[`R${g.id}`]);
const most = Math.max(...boxes.flatMap((x) => (x.h.t === "EDM" ? x.h : x.a).sk.map((s) => s[1])));
check(most < 3 || night.some((m) => (most >= 4 ? m.title.endsWith(`scores ${most}`) : m.title.startsWith("A hat trick"))), `the most goals anyone had in a night (${most}) is among the big nights`);
check(!night.some((m) => /since gone|undefined|\?/.test(m.title + m.text)), "and everybody in them has a name");

// kept for good
const before = JSON.stringify(b);
keepYearbook(season); check(G().yearbooks![season.year] === b, "written once");
G().enterOffseason(LEAGUE.teams.map((t) => t.tri)); G().draftSimRest(); G().openFreeAgency(); G().startNextSeason();
const next = getSeason(G().seasonEpoch, G().seasonYear);
check(next.year === season.year + 1 && JSON.stringify(yearbooks(G())[0]) === before, "the next season starts and it's still there, word for word");
check(yearbooks(G()).length === 1 && makeYearbook(next, G())!.year === next.year, "with nothing for the new one yet");

// one from before
useGm.setState({ yearbooks: undefined });
const old = yearbooks(G())[0];
check(!!old?.early && old.record.w === r.w && old.result === b.result && old.leagueRank === b.leagueRank && old.trades.length === 1, "a season from before yearbooks were kept has its record, result, place and trades");
check(old.honours.join() === b.honours.join() && old.players.length > 10 && old.players.every((p) => { const x = b.players.find((q) => q.id === p.id); return !x || (x.s[0] === p.s[0] && x.s[1] === p.s[1] && x.s[2] === p.s[2]); }), `its awards, and the players still around (${old.players.length} of ${b.players.length})`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
process.exit(fails ? 1 : 0);
