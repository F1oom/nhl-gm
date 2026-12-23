/**
 * The long run: sims seasons back to back through the whole loop (regular
 * season, playoffs, the books, the draft, free agency, the next season) with
 * every club in AI hands, and checks the league stays healthy: talent level,
 * stars, rosters, goalies, contracts, the cap, scoring, parity, the player
 * pool's size and age, and the size of the save.
 *
 * Run:  node --import tsx scripts/longrun-check.ts [seasons=10]
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const N = Number(process.argv[2] ?? 10);
const { useGm, capUsedFor, openingAllowance } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { allPlayers, LEAGUE } = await import("../src/ui/league.ts");
const { splitRoster, activeCount, aiAssignments, CONTRACT_LIMIT } = await import("../src/engine/minors.ts");
const { capForYear } = await import("../src/engine/contracts.ts");
const { startOffseason } = await import("../src/ui/reviewOffice.ts");
const { peekAhl } = await import("../src/ui/ahlSession.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const G = () => useGm.getState();
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
const tris = LEAGUE.teams.map((t) => t.tri);

// observer mode: no club of yours, every club run by the AI
useGm.setState({ teamTri: null });
G().ensureCapCompliance();

interface Row { year: number; dressedOvr: number; top10: number; stars90: number; players: number; fa: number; age: number; nhlMin: number; nhlMax: number; goaliesMin: number; contractsMax: number; overCap: number; capAvg: number; gpg: number; bestPts: number; worstPts: number; retired: number; drafted: number; saveKB: number; secs: number; champ: string; ahlChamp: string }
const rows: Row[] = [];
const snapshot = (year: number, extra: Partial<Row>): Row => {
  const players = allPlayers(G());
  const cap = capForYear(year);
  const dressed: number[] = [], nhlSizes: number[] = [], goalies: number[] = [], contracts: number[] = [], caps: number[] = [];
  let over = 0;
  for (const tri of tris) {
    const r = players.filter((p) => p.team === tri);
    const sp = splitRoster(r, aiAssignments(r));
    nhlSizes.push(activeCount(sp.nhl));
    goalies.push(sp.nhl.filter((p) => p.pos === "G").length);
    contracts.push(r.filter((p) => p.contract && p.contract.yearsRemaining > 0).length);
    const top = [...sp.nhl.filter((p) => p.pos !== "G").sort((a, b) => b.overall - a.overall).slice(0, 18), ...sp.nhl.filter((p) => p.pos === "G").sort((a, b) => b.overall - a.overall).slice(0, 1)];
    dressed.push(avg(top.map((p) => p.overall)));
    const used = capUsedFor(tri, players, {}, null, G().deadCap);
    caps.push(used);
    if (used > cap + openingAllowance(tri, 2026)) over++;
  }
  const onTeams = players.filter((p) => p.team && p.team !== "FA");
  const sorted = [...onTeams].sort((a, b) => b.overall - a.overall);
  const saveKB = Math.round([...mem.values()].reduce((a, v) => a + v.length, 0) / 1024);
  return {
    year, dressedOvr: avg(dressed), top10: avg(sorted.slice(0, 10).map((p) => p.overall)), stars90: onTeams.filter((p) => p.overall >= 90).length,
    players: onTeams.length, fa: players.filter((p) => p.team === "FA").length, age: avg(onTeams.map((p) => p.age ?? 27)),
    nhlMin: Math.min(...nhlSizes), nhlMax: Math.max(...nhlSizes), goaliesMin: Math.min(...goalies), contractsMax: Math.max(...contracts),
    overCap: over, capAvg: avg(caps) / cap, gpg: 0, bestPts: 0, worstPts: 0, retired: 0, drafted: 0, saveKB, secs: 0, champ: "", ahlChamp: "", ...extra,
  };
};

// signed extensions (beta review B-55): the data's run on after this season at their own cap hit, not the entry-level one for nine years
const signed = allPlayers(G()).filter((p) => p.contract?.extension).map((p) => ({ id: p.id, name: p.name, ext: p.contract!.extension! }));
const cheapLong = allPlayers(G()).filter((p) => p.contract && !p.contract.extension && p.contract.capHit < 1_000_000 && p.contract.yearsRemaining > 3);
check(signed.length >= 30, `the real extensions are in the data (${signed.length}, Ostlund's among them: ${signed.some((x) => x.name === "Noah Ostlund")})`);
check(cheapLong.length <= 3, `no deal under $1M runs more than three years (${cheapLong.map((p) => `${p.name} ${p.contract!.yearsRemaining}`).join(", ") || "none"})`);
const start = snapshot(G().seasonYear, {});
console.log(`start ${start.year}: dressed ${start.dressedOvr.toFixed(1)}, top-10 ${start.top10.toFixed(1)}, 90+ ${start.stars90}, ${start.players} on clubs, age ${start.age.toFixed(1)}`);
for (let i = 0; i < N; i++) {
  const t0 = Date.now();
  const year = G().seasonYear;
  const opening = snapshot(year, {});
  const season = getSeason(G().seasonEpoch, year);
  simWith((s) => simRegularSeason(s));
  simWith((s) => simPlayoffs(s));
  const recs = Object.values(season.records);
  const gpg = recs.reduce((a, r) => a + r.gf, 0) / recs.reduce((a, r) => a + r.gp, 0);
  const pts = recs.map((r) => r.pts).sort((a, b) => b - a);
  const retiredBefore = G().retired.length, prospectsBefore = G().prospects.length;
  startOffseason(season);
  if (i === 0) { // each extension is his deal now (looked at here: later in the summer a club may release him, and another sign him for less)
    const now = new Map(allPlayers(G()).map((p) => [p.id, p]));
    const live = signed.filter((x) => now.get(x.id)?.contract && now.get(x.id)!.team !== "FA" && !G().retired.includes(x.id)); // (released, a deal ends, extension and all)
    const ok = live.filter((x) => { const c = now.get(x.id)!.contract!; return c.capHit === x.ext.capHit && c.yearsRemaining === x.ext.years && !c.extension; });
    check(live.length > 20 && ok.length === live.length, `a summer on, every signed extension has taken over at its cap hit (${ok.length} of ${live.length}${live.length > ok.length ? `; not: ${live.filter((x) => !ok.includes(x)).slice(0, 3).map((x) => `${x.name} ${JSON.stringify(now.get(x.id)!.contract)}`).join("; ")}` : ""})`);
  }
  G().draftSimRest();
  G().openFreeAgency();
  G().startNextSeason();
  G().ensureCapCompliance();
  const row: Row = { ...opening, gpg, bestPts: pts[0], worstPts: pts[pts.length - 1], champ: season.playoffs?.champion ?? "?", ahlChamp: peekAhl()?.cup?.champion ?? "?",
    retired: G().retired.length - retiredBefore, drafted: G().prospects.length - prospectsBefore, secs: (Date.now() - t0) / 1000, saveKB: snapshot(year, {}).saveKB };
  rows.push(row);
  console.log(`${year}: dressed ${row.dressedOvr.toFixed(1)} top-10 ${row.top10.toFixed(1)} 90+ ${row.stars90} | ${row.players} on clubs (${row.fa} FA), age ${row.age.toFixed(1)} | NHL rosters ${row.nhlMin}-${row.nhlMax}, goalies >= ${row.goaliesMin}, contracts <= ${row.contractsMax} | over cap ${row.overCap}, cap used ${(row.capAvg * 100).toFixed(0)}% | ${row.gpg.toFixed(2)} gpg, pts ${row.bestPts}-${row.worstPts} | retired ${row.retired}, drafted ${row.drafted} | Cup ${row.champ}, Calder ${row.ahlChamp} | save ${row.saveKB} KB | ${row.secs.toFixed(0)}s`);
}

const lastRow = rows[rows.length - 1];
const end = snapshot(G().seasonYear, {});
console.log(`end ${end.year}: dressed ${end.dressedOvr.toFixed(1)}, top-10 ${end.top10.toFixed(1)}, 90+ ${end.stars90}, ${end.players} on clubs, age ${end.age.toFixed(1)}`);
check(G().history.length === N, `${N} seasons in the books`);
check(Math.abs(end.dressedOvr - start.dressedOvr) < 3, `the league's talent holds (dressed lineups ${start.dressedOvr.toFixed(1)} -> ${end.dressedOvr.toFixed(1)})`);
// today's stars age out and draft picks take four or five years to arrive: the count of 90+ players
// should hold through that gap, not just recover by the end
const stars = [...rows.map((r) => r.stars90), end.stars90];
check(stars.every((n) => n >= 65 && n <= 110), `stars keep coming: 65-110 players rated 90+ every season (the old drift fell into the 40s and 50s) (${stars.join(", ")})`);
// the real data lists mostly NHL regulars; organizations fill out to realistic depth, then it should settle
const settle = rows.slice(-3).map((r) => r.players);
check(Math.max(...settle) - Math.min(...settle) < Math.max(...settle) * 0.1 && end.players <= 32 * 50, `the player pool settles (${start.players} at the start, ${settle.join(", ")} lately)`);
check(end.age > 24 && end.age < 29, `a sensible age profile (average ${end.age.toFixed(1)})`);
check(rows.every((r) => r.nhlMax <= 23 && r.nhlMin >= 20), "every club opens every season with a full NHL roster (20-23)");
check(rows.every((r) => r.goaliesMin >= 2), "every club has two goalies");
check(rows.every((r) => r.contractsMax <= CONTRACT_LIMIT), `nobody carries more than ${CONTRACT_LIMIT} contracts`);
check(rows.every((r) => r.overCap <= 2), `clubs stay under the cap (most over in a season: ${Math.max(...rows.map((r) => r.overCap))})`);
// the engine is calibrated to about 3.1 goals a club game; invented players and development must not drift it
check(rows.every((r) => Math.abs(r.gpg - 3.1) <= 0.15), `scoring holds at about 3.1 goals a club game, within 0.15 every season (${rows.map((r) => r.gpg.toFixed(2)).join(", ")})`);
check(rows.every((r) => r.bestPts <= 135 && r.worstPts >= 35), "parity holds: no 140-point juggernauts, no 30-point disasters");
check(new Set(rows.map((r) => r.champ)).size >= Math.min(4, N), `different champions (${[...new Set(rows.map((r) => r.champ))].join(", ")})`);
check(rows.every((r) => r.retired > 20 && r.drafted > 20), "players retire and draft classes arrive every year");
check(lastRow.saveKB < 4500, `the save stays small enough for the browser (${lastRow.saveKB} KB after ${N} seasons)`);
console.log(`\n${rows.map((r) => r.secs).reduce((a, b) => a + b, 0).toFixed(0)}s for ${N} seasons`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
