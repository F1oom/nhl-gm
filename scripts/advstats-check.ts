/**
 * Advanced stats, headlessly: the engine's 5-on-5 shot attempts, shots and
 * goals against NHL rates, expected goals that add up to goals, the books
 * balancing in a single game, and a full season whose club and player shares,
 * PDO, goals saved above expected and finishing look like an NHL season. Also
 * your lines' numbers together, the box score and the save.
 *
 * Run:  node --import tsx scripts/advstats-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE, allPlayers } = await import("../src/ui/league.ts");
const { buildSimTeam, autoLineupFor } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { XG_TALLY, XG_COEF, xgModel } = await import("../src/engine/sim/xg.ts");
const { compactBox, expandTeam } = await import("../src/engine/season/boxscore.ts");
const { useGm, SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
const { getSeason, simWith, saveSeason } = await import("../src/ui/season/seasonSession.ts");
const { createSeason, simRegularSeason } = await import("../src/engine/season/season.ts");
const A = await import("../src/engine/advstats.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
const f1 = (x: number) => x.toFixed(1), f2 = (x: number) => x.toFixed(2), f3 = (x: number) => x.toFixed(3);

// --- the engine, game by game ---------------------------------------------
const teams = LEAGUE.teams.map((t) => buildSimTeam(LEAGUE.players, t));
XG_TALLY.on = true;
let games = 0, cf = 0, sf = 0, gf = 0, xgf = 0, toi = 0;
for (let i = 0; i < 1500; i++) {
  const h = teams[i % 32], a = teams[(i * 11 + 5) % 32];
  if (h === a) continue;
  const r = simulateGame(h, a, 77000 + i); games++;
  for (const b of [r.home, r.away]) { cf += b.adv!.cf; sf += b.adv!.sf; gf += b.adv!.gf; xgf += b.adv!.xgf; toi += b.adv!.toi; }
}
XG_TALLY.on = false;
const min = toi / games / 2 / 60, cf60 = A.per60(cf, toi), sf60 = A.per60(sf, toi), gf60 = A.per60(gf, toi), xg60 = A.per60(xgf, toi);
console.log(`  per club at 5-on-5: ${f1(min)} min a game, ${f1(cf60)} attempts, ${f1(sf60)} shots, ${f2(gf60)} goals, ${f2(xg60)} xG per 60`);
check(min >= 45 && min <= 52, `about 48 minutes a game at 5-on-5, as in the NHL (${f1(min)})`);
check(sf60 >= 26 && sf60 <= 32, `about 29 shots on goal per 60 at 5-on-5, as in the NHL (${f1(sf60)})`);
check(cf60 >= 53 && cf60 <= 59, `about 56 shot attempts per 60 at 5-on-5, as in the NHL (${f1(cf60)})`);
check(sf / cf >= 0.49 && sf / cf <= 0.56, `about half of them on goal, the rest missed or blocked, as in the NHL (${(100 * sf / cf).toFixed(1)}% on goal)`);
check(gf60 >= 2.2 && gf60 <= 2.9, `about 2.5 goals per 60 at 5-on-5, as in the NHL (${f2(gf60)})`);
check(near(xgf / gf, 1, 0.05), `expected goals add up to goals at 5-on-5 (${f1(xgf)} xG, ${gf} goals)`);
// the model adds up for every kind of chance: by strength, by distance and by kind of shot (within sampling error)
const groups = new Map<string, { n: number; g: number; x: number; v: number }>();
for (const r of XG_TALLY.rows) {
  const band = r.d < 10 ? "0-10 ft" : r.d < 20 ? "10-20 ft" : r.d < 30 ? "20-30 ft" : r.d < 45 ? "30-45 ft" : "45+ ft";
  for (const k of [r.sit, band, r.type]) {
    const o = groups.get(k) ?? { n: 0, g: 0, x: 0, v: 0 };
    const m = 1 / (1 + Math.exp(-r.f.reduce((t, f, i) => t + f * XG_COEF[i], 0)));
    o.n++; o.g += r.g; o.x += m; o.v += m * (1 - m); groups.set(k, o);
  }
}
const off = [...groups].filter(([, o]) => o.n >= 1500 && Math.abs(o.g - o.x) > Math.max(0.006 * o.n, 3.5 * Math.sqrt(o.v)));
check(off.length === 0, `each chance's xG matches how often chances like it go in, by strength, distance and kind of shot${off.length ? ` (off: ${off.map(([k, o]) => `${k} ${f3(o.x / o.n)} vs ${f3(o.g / o.n)}`).join(", ")})` : ""}`);
const rate = (lo: number, hi: number) => { const rs = XG_TALLY.rows.filter((r) => r.sit === "EV" && r.d >= lo && r.d < hi); return rs.reduce((t, r) => t + r.g, 0) / rs.length; };
const close = rate(0, 10), slot = rate(10, 20), point = rate(55, 200);
check(close >= 0.13 && close <= 0.22 && slot >= 0.08 && slot <= 0.14 && point >= 0.01 && point <= 0.03, `shots go in about as often as in the NHL by distance at 5-on-5: ${f1(100 * close)}% from inside 10 feet, ${f1(100 * slot)}% from 10-20, ${f1(100 * point)}% from 55 and out`);
void xgModel;

// one game's books
const g1 = simulateGame(teams[0], teams[1], 4242), g2 = simulateGame(teams[0], teams[1], 4242);
const H = g1.home, W = g1.away;
check(g1.final.home === g2.final.home && g1.final.away === g2.final.away && g1.events.length === g2.events.length, "a replay of the same game is the same game (the new stats roll no dice)");
check(H.adv!.cf === W.adv!.ca && H.adv!.xgf === W.adv!.xga && H.adv!.gf === W.adv!.ga, "one club's attempts, xG and goals for are the other's against");
const onIceCf = H.skaters.reduce((t, s) => t + (s.adv?.cf ?? 0), 0);
check(onIceCf === 5 * H.adv!.cf, `five skaters are on the ice for every 5-on-5 attempt (${onIceCf} = 5 × ${H.adv!.cf})`);
const ixg = H.skaters.reduce((t, s) => t + (s.adv?.ixg ?? 0), 0);
check(near(ixg, H.xg!, 0.02), "the skaters' own xG adds up to the club's");
check(near(W.goalies.reduce((t, g) => t + (g.xga ?? 0), 0), H.xg!, 0.02), "the goalies faced the xG the other club created");
const fUnits = Object.entries(H.units!).filter(([k]) => k.startsWith("F:")).map(([, o]) => o);
check(fUnits.reduce((t, o) => t + o.toi, 0) <= H.adv!.toi + 5 && fUnits.reduce((t, o) => t + o.cf, 0) <= H.adv!.cf, "a club's forward lines can't have more time or attempts than the club");
const cb = compactBox(g1), back = expandTeam(cb.h, () => ({ name: "", pos: "C" }));
check(back.xg === Math.round(H.xg! * 100) / 100 && back.adv?.cf === H.adv!.cf && back.adv?.ca === H.adv!.ca, "the saved box score keeps the expected goals and the 5-on-5 attempts");

// --- a full season ---------------------------------------------------------
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
simWith((s) => simRegularSeason(s));
const ta = season.teamAdv ?? {};
const clubs = Object.entries(ta);
check(clubs.length === 32 && clubs.every(([, a]) => a.gp === 84), "every club's 84 games are in its advanced stats");
const sumCf = clubs.reduce((t, [, a]) => t + a.cf, 0), sumCa = clubs.reduce((t, [, a]) => t + a.ca, 0);
check(sumCf === sumCa, "the league's attempts for equal its attempts against");
const cfs = clubs.map(([, a]) => A.cfPct(a)).sort((a, b) => a - b);
console.log(`  club CF%: ${f1(cfs[0])} to ${f1(cfs[31])}`);
check(cfs[31] >= 52 && cfs[31] <= 60 && cfs[0] >= 40 && cfs[0] <= 48, `club shot shares spread like the NHL's (about 44% to 58%): ${f1(cfs[0])}% to ${f1(cfs[31])}%`);
const rank = (xs: number[]) => { const o = xs.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); const r = new Array(xs.length); o.forEach(([, i], k) => (r[i] = k)); return r; };
const spearman = (x: number[], y: number[]) => { const rx = rank(x), ry = rank(y), n = x.length; const d2 = rx.reduce((t, r, i) => t + (r - ry[i]) ** 2, 0); return 1 - (6 * d2) / (n * (n * n - 1)); };
const rho = spearman(clubs.map(([, a]) => A.xgfPct(a)), clubs.map(([t]) => season.records[t].pts));
check(rho >= 0.35, `clubs that win the chances win the standings (rank correlation of xGF% and points ${f2(rho)}; NHL seasons run about 0.6, single seasons vary)`);
const pdos = clubs.map(([, a]) => A.pdo(a));
const pdoMean = pdos.reduce((t, x) => t + x, 0) / 32;
check(pdos.every((p) => p >= 94 && p <= 106) && near(pdoMean, 100, 0.6), `PDO sits around 100 (${f1(Math.min(...pdos))} to ${f1(Math.max(...pdos))}, mean ${f1(pdoMean)})`);
const lg = clubs.reduce((t, [, a]) => ({ gf: t.gf + a.gf, sf: t.sf + a.sf }), { gf: 0, sf: 0 });
const sh = lg.gf / lg.sf;
// luck alone moves the whole league by three or four goals a club from one season to the next, so this one averages three seasons
const beyond = (s: typeof season) => Object.values(s.teamAdv ?? {}).reduce((t, a) => t + (a.g ?? 0) - a.xg, 0) / 32;
const over = [beyond(season)];
for (const seed of [1, 2]) { const x = createSeason(LEAGUE.players, LEAGUE.teams, 2026, seed); simRegularSeason(x); over.push(beyond(x)); }
const finAll = over.reduce((t, x) => t + x, 0) / over.length;
check(Math.abs(finAll) <= 6, `a club's goals beyond its expected goals average out near zero (${f1(finAll)} a club over three seasons: ${over.map(f1).join(", ")})`);
check(sh >= 0.07 && sh <= 0.095, `league shooting at 5-on-5 about 8%, save percentage about .915 (${(sh * 100).toFixed(1)}%, ${f3(1 - sh)})`);

const ps = Object.values(season.playerStats);
const byId = new Map(allPlayers(G()).map((p) => [p.id, p]));
const fwd = ps.filter((s) => s.pos !== "G" && s.pos !== "D" && (s.adv?.toi ?? 0) >= 500 * 60);
const fcf = fwd.map((s) => A.cfPct(s.adv!)).sort((a, b) => a - b);
// the 1st and 99th percentiles: the single lowest of 400 in one season can be a 50-rated fourth-liner on the thinnest roster
const p01 = fcf[Math.floor(fcf.length * 0.01)], p99 = fcf[Math.ceil(fcf.length * 0.99) - 1];
check(p01 >= 36 && p99 <= 64 && fcf[0] >= 30, `forwards' shot shares look like the NHL's (1st to 99th percentile ${f1(p01)}% to ${f1(p99)}%, extremes ${f1(fcf[0])}% and ${f1(fcf[fcf.length - 1])}%, ${fwd.length} with 500+ minutes)`);
const stars = fwd.filter((s) => (byId.get(s.id)?.overall ?? 0) >= 88), depth = fwd.filter((s) => (byId.get(s.id)?.overall ?? 99) <= 72);
const mean = (xs: number[]) => xs.reduce((t, x) => t + x, 0) / (xs.length || 1);
const starX = mean(stars.map((s) => A.xgfPct(s.adv!))), depthX = mean(depth.map((s) => A.xgfPct(s.adv!)));
check(stars.length > 5 && depth.length > 5 && starX >= 53 && depthX <= 48 && starX - depthX >= 5, `the stars drive play, as in the NHL (elite forwards about 55% xGF, fourth-liners about 46%): rated 88+ ${f1(starX)}%, 72 and under ${f1(depthX)}%`);
const dTop = mean(ps.filter((s) => s.pos === "D" && (s.adv?.toi ?? 0) >= 500 * 60 && (byId.get(s.id)?.overall ?? 0) >= 85).map((s) => A.xgfPct(s.adv!)));
const dLow = mean(ps.filter((s) => s.pos === "D" && (s.adv?.toi ?? 0) >= 500 * 60 && (byId.get(s.id)?.overall ?? 99) <= 74).map((s) => A.xgfPct(s.adv!)));
check(dTop - dLow >= 3, `and so do the best defencemen: rated 85+ ${f1(dTop)}% xGF, 74 and under ${f1(dLow)}%`);
const fin = (lo: number, hi: number) => mean(ps.filter((s) => s.pos !== "G" && s.adv && s.adv.ixg >= 5 && (byId.get(s.id)?.skater?.finishing ?? 0) >= lo && (byId.get(s.id)?.skater?.finishing ?? 0) <= hi).map((s) => A.goalsAboveExpected(s)));
const good = fin(90, 99), poor = fin(0, 70);
check(good > 0 && poor < 0, `finishers beat their expected goals and poor finishers fall short (${f1(good)} and ${f1(poor)} a player)`);
const gsx = ps.filter((s) => s.pos === "G" && s.shotsAgainst >= 800).map((s) => ({ s, v: A.gsax(s), r: byId.get(s.id)?.goalie ? byId.get(s.id)!.overall : 0 }));
const top = Math.max(...gsx.map((x) => x.v));
const sortedG = [...gsx].sort((a, b) => b.r - a.r), half = Math.floor(sortedG.length / 2);
const topHalf = mean(sortedG.slice(0, half).map((x) => x.v)), botHalf = mean(sortedG.slice(half).map((x) => x.v));
check(top >= 10 && top <= 50, `the best goalie saves 10-50 goals above expected (${f1(top)})`);
check(topHalf > botHalf, `better goalies save more than expected (top half by rating ${f1(topHalf)}, bottom half ${f1(botHalf)})`);
const bestF = fwd.reduce((b, s) => (A.cfPct(s.adv!) > A.cfPct(b.adv!) ? s : b));
check(A.percentile(ps, bestF, (x) => (x.adv ? A.cfPct(x.adv) : NaN)) >= 99, "the league's best shot share ranks at the top of the percentiles");

// your lines together
const auto = autoLineupFor(allPlayers(G()), "TOR");
const u = season.unitAdv ?? {};
const l1 = u[`F:${[...auto.forwardLines[0]].filter((x): x is number => x != null).sort((a, b) => a - b).join()}`];
const torF = Object.entries(u).filter(([k]) => k.startsWith("F:") && k.slice(2).split(",").every((id) => byId.get(Number(id))?.team === "TOR"));
const unitToi = torF.reduce((t, [, o]) => t + o.toi, 0);
check(torF.length > 3 && unitToi <= ta.TOR.toi + 60, `your lines' time together is kept (${torF.length} forward lines) and adds up to no more than the club's`);
// (a line can only play together in the games all three dress: an injury to one of them costs it the rest)
const l1Ids = [...auto.forwardLines[0]].filter((x): x is number => x != null);
const l1Gp = Math.min(...l1Ids.map((id) => season.playerStats[id]?.gp ?? 0));
check(!!l1 && l1.toi > 250 * 60 * (l1Gp / 84), `your top line played ${l1 ? Math.round(l1.toi / 60) : 0} minutes together at 5-on-5 (all three dressed for at most ${l1Gp} games: over ${Math.round((250 * l1Gp) / 84)} expected)`);

// the save
saveSeason();
const raw = mem.get(SEASON_SAVE_KEY) ?? "";
const saved = raw ? JSON.parse(raw) : {};
check(Object.keys(saved.teamAdv ?? {}).length === 32 && Object.keys(saved.unitAdv ?? {}).length > 0, "the clubs' and your lines' numbers are saved with the season");
check(raw.length < 2_500_000, `and the season save stays small enough (${(raw.length / 1e6).toFixed(2)} MB)`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
