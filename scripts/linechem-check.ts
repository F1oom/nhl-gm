/**
 * Line chemistry, headlessly: fit (a centre, a playmaker and a finisher; a
 * left and a right shot, a puck-mover beside a defender), time together and
 * how a line has played building each unit's chemistry, chemistry making a
 * line play better on the ice, and a full season in which every club's lines
 * grow it without changing league scoring.
 *
 * Run:  node --import tsx scripts/linechem-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE, allPlayers } = await import("../src/ui/league.ts");
const { buildSimTeam, autoLineupFor } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { fitParts, timeBonus, playBonus, lineChemistry, lineChemRating, unitKey } = await import("../src/engine/lineChem.ts");
const { emptyOnIce } = await import("../src/engine/sim/events.ts");
const { useGm, SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
const { getSeason, simWith, saveSeason } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason } = await import("../src/engine/season/season.ts");
const { xgfPct } = await import("../src/engine/advstats.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f1 = (x: number) => x.toFixed(1);
const sum = (ps: { delta: number }[]) => ps.reduce((t, x) => t + x.delta, 0);

// --- fit ---------------------------------------------------------------------
const sk = (o: Partial<{ finishing: number; shooting: number; passing: number; offensiveIQ: number; defensiveIQ: number }>) => ({ finishing: 70, shooting: 70, passing: 70, offensiveIQ: 70, defensiveIQ: 70, ...o });
const good = [
  { id: 1, pos: "C", skater: sk({ passing: 90, offensiveIQ: 88 }) },
  { id: 2, pos: "LW", skater: sk({ finishing: 90, shooting: 88 }) },
  { id: 3, pos: "RW", skater: sk({ defensiveIQ: 84 }) },
];
const poor = [1, 2, 3].map((id) => ({ id, pos: "LW", skater: sk({ passing: 65, offensiveIQ: 65, finishing: 66, shooting: 66, defensiveIQ: 60 }) }));
console.log(`  a centre, a playmaker, a finisher and a two-way winger: ${sum(fitParts("F", good))}; three wingers with no one to make or finish plays: ${sum(fitParts("F", poor))}`);
check(sum(fitParts("F", good)) >= 6 && sum(fitParts("F", poor)) <= -8, "a line that fits starts well ahead of one that doesn't");
const pairGood = [{ id: 4, pos: "D", shoots: "L" as const, skater: sk({ passing: 84, offensiveIQ: 82 }) }, { id: 5, pos: "D", shoots: "R" as const, skater: sk({ defensiveIQ: 86 }) }];
const pairPoor = [{ id: 4, pos: "D", shoots: "L" as const, skater: sk({ passing: 84, offensiveIQ: 82, defensiveIQ: 60 }) }, { id: 5, pos: "D", shoots: "L" as const, skater: sk({ passing: 82, offensiveIQ: 80, defensiveIQ: 62 }) }];
check(sum(fitParts("D", pairGood)) >= 5 && sum(fitParts("D", pairPoor)) <= -3, "a left and a right shot with a puck-mover beside a defender fits; two lefty puck-movers don't");

// --- time and play -----------------------------------------------------------
const tb = [0, 60, 200, 500, 1500].map((m) => timeBonus(m * 60));
check(tb.every((v, i) => i === 0 || v >= tb[i - 1]) && tb[0] === 0 && tb[4] <= 12 && tb[2] >= 4, `time together builds it quickly, then levels off (${tb.join(", ")} at 0/60/200/500/1500 minutes)`);
const on = (toi: number, xgf: number, xga: number) => ({ ...emptyOnIce(), toi: toi * 60, xgf, xga });
const pb = [playBonus(on(60, 3, 2)), playBonus(on(400, 20, 13)), playBonus(on(400, 13, 20)), playBonus(on(5, 3, 0))];
check(pb[0] > 0 && pb[1] > pb[0] && pb[2] < 0 && pb[3] === 0, `winning their minutes adds to it, more as minutes pile up; losing them takes away (${pb.join(", ")})`);
const club = on(4000, 88, 112); // a club getting 44% of the chances
check(playBonus(on(400, 19, 21), club) > 0 && playBonus(on(400, 19, 21)) < 0, "it's judged against the club: a line at 48% on a club at 44% is outplaying the rest of the team");
const best = lineChemistry("F", good, on(1500, 60, 30)), worst = lineChemistry("F", poor, on(1500, 20, 40));
check(best.value <= 90 && worst.value >= 10 && Math.abs(lineChemRating(90) - 1.5) < 1e-9 && Math.abs(lineChemRating(10) + 1.5) < 1e-9, `it stays between 10 and 90 (${best.value} and ${worst.value}), worth up to ±1.5 on the ice`);

// --- on the ice --------------------------------------------------------------
const tor = LEAGUE.teams.find((t) => t.tri === "TOR")!, mtl = LEAGUE.teams.find((t) => t.tri === "MTL")!;
const plain = buildSimTeam(LEAGUE.players, tor), opp = buildSimTeam(LEAGUE.players, mtl);
const chemTeam = (rating: number) => {
  const m = new Map<string, number>();
  for (const l of plain.lineup.forwardLines) if (l.every((x) => x != null)) m.set(unitKey("F", l as number[]), rating);
  for (const d of plain.lineup.defensePairs) if (d.every((x) => x != null)) m.set(unitKey("D", d as number[]), rating);
  return { ...plain, unitChem: m };
};
const share = (team: typeof plain) => { let f = 0, a = 0; for (let i = 0; i < 2000; i++) { const r = simulateGame(team, opp, 61000 + i); f += r.home.adv!.xgf; a += r.home.adv!.xga; } return (100 * f) / (f + a); };
const hi = share(chemTeam(1.5)), base = share(plain), lo = share(chemTeam(-1.5));
console.log(`  Toronto's 5-on-5 xGF% against Montreal: ${f1(lo)} with every line at its worst chemistry, ${f1(base)} neutral, ${f1(hi)} at its best`);
check(hi > base + 0.5 && base > lo + 0.5 && hi - lo > 2, `chemistry makes a line play better (and a bad fit worse): ${f1(hi - lo)} points of xGF% from worst to best`);

// --- a season ----------------------------------------------------------------
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
simWith((s) => simRegularSeason(s));
const players = allPlayers(G());
const teamOf = new Map(players.map((p) => [p.id, p.team]));
const clubsWithUnits = new Set(Object.keys(season.unitAdv ?? {}).map((k) => teamOf.get(Number(k.slice(2).split(",")[0]))).filter(Boolean));
check(clubsWithUnits.size >= 30, `every club's lines and pairs are tracked (${clubsWithUnits.size} clubs)`);
const tops = LEAGUE.teams.map((t) => {
  const l = autoLineupFor(players, t.tri).forwardLines[0].filter((x): x is number => x != null);
  const ps = l.map((id) => players.find((p) => p.id === id)!);
  return lineChemistry("F", ps, season.unitAdv?.[unitKey("F", l)]);
});
const mean = tops.reduce((t, c) => t + c.value, 0) / tops.length;
check(mean >= 55, `a season together builds the top lines' chemistry (average ${f1(mean)})`);
const r = Object.values(season.records), gpg = r.reduce((t, x) => t + x.gf, 0) / r.reduce((t, x) => t + x.gp, 0);
check(gpg >= 2.9 && gpg <= 3.4, `league scoring stays where it was (${gpg.toFixed(2)} goals a club game)`);
const pts = r.map((x) => x.pts).sort((a, b) => a - b);
check(pts[0] >= 45 && pts[pts.length - 1] <= 135, `and chemistry doesn't run away with the standings (${pts[0]} to ${pts[pts.length - 1]} points)`);
const torUnits = Object.entries(season.unitAdv ?? {}).filter(([k, o]) => k.startsWith("F:") && teamOf.get(Number(k.slice(2).split(",")[0])) === "TOR" && o.toi >= 100 * 60);
const winners = torUnits.filter(([, o]) => xgfPct(o) >= 52).length, losers = torUnits.filter(([, o]) => xgfPct(o) < 48).length;
check(torUnits.length >= 3, `your lines with real minutes together have a record to judge them by (${torUnits.length} lines, ${winners} winning their minutes, ${losers} losing them)`);
saveSeason();
const raw = mem.get(SEASON_SAVE_KEY) ?? "";
check(raw.length < 2_500_000, `the season save stays small enough with every club's lines (${(raw.length / 1e6).toFixed(2)} MB)`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
