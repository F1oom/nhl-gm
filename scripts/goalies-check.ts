/**
 * Goalie styles and the net, headlessly: every shot on goal is aimed at a
 * spot (high glove, high blocker, low glove, low blocker, five-hole), the
 * goalie's rating for that spot decides it, good shooters go for a weak spot,
 * rebound control and the kind of save decide the rebounds, goalies get a
 * style from their ratings, and scoring stays where it was.
 *
 * Run:  node --import tsx scripts/goalies-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { goalieStyle, NET_SPOTS, NET_LABEL, weakSpot } = await import("../src/engine/sim/net.ts");
const { goalieQuality } = await import("../src/engine/playerPower.ts");
type Team = ReturnType<typeof buildSimTeam>;

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f3 = (x: number) => x.toFixed(3).replace(/^0/, "");
const pct = (a: number, b: number) => (b ? (100 * a) / b : NaN);

// --- styles -------------------------------------------------------------------
const styles: Record<string, number> = {};
const regulars = LEAGUE.players.filter((p) => p.goalie && p.team && p.overall >= 70);
for (const p of regulars) { const g = p.goalie!; const n = goalieStyle({ q: goalieQuality(g), ...g }).name; styles[n] = (styles[n] ?? 0) + 1; }
console.log(`  ${regulars.length} regular goalies: ${Object.entries(styles).map(([k, v]) => `${k} ${v}`).join(", ")}`);
check(Object.keys(styles).length >= 4 && (styles.Hybrid ?? 0) <= 0.7 * regulars.length, "goalies come in several styles, not all hybrids");

// --- a league of games -------------------------------------------------------------
const teams = LEAGUE.teams.map((t) => buildSimTeam(LEAGUE.players, t));
const nt = new Array(10).fill(0);
let goals = 0, games = 0, books = true, sa = 0, sv = 0;
const reb: Record<string, [number, number]> = {}; // saves by spot, and the rebounds after them
for (let i = 0; i < 1500; i++) {
  const h = teams[i % 32], a = teams[(i * 7 + 3) % 32];
  if (h === a) continue;
  const res = simulateGame(h, a, 47000 + i); games++;
  goals += res.final.home + res.final.away;
  for (const b of [res.home, res.away]) for (const g of b.goalies) {
    g.net?.forEach((v, k) => (nt[k] += v)); sa += g.shotsAgainst; sv += g.saves;
    if (g.net && g.net.slice(0, 5).reduce((x, y) => x + y, 0) !== g.shotsAgainst) books = false;
  }
  for (let k = 0; k < res.events.length; k++) {
    const e = res.events[k];
    if (e.type !== "shot" || e.result !== "save" || e.rebound || !e.net) continue;
    const r = (reb[e.net] ??= [0, 0]); r[0]++;
    const n = res.events[k + 1];
    if (n && (n.type === "shot" || n.type === "goal") && n.rebound) r[1]++;
  }
}
check(books, "a goalie's shots by spot add up to the shots he faced");
const G = nt.slice(5).reduce((x, y) => x + y, 0), S = nt.slice(0, 5).reduce((x, y) => x + y, 0);
const svAt = (k: number) => 1 - nt[5 + k] / nt[k];
console.log(`  ${NET_SPOTS.map((s, k) => `${NET_LABEL[s]} ${pct(nt[k], S).toFixed(0)}% of shots, ${pct(nt[5 + k], G).toFixed(0)}% of goals (${f3(svAt(k))})`).join("; ")}`);
check(NET_SPOTS.every((_, k) => pct(nt[5 + k], G) >= 10 && pct(nt[5 + k], G) <= 32), "goals go in all over the net: every spot between a tenth and a third of them");
check(Math.max(svAt(0), svAt(1)) < Math.min(svAt(2), svAt(3)), "the top corners are harder to stop than shots along the ice");
check((reb.hg?.[1] ?? 0) / (reb.hg?.[0] || 1) < 0.6 * (reb.lb?.[1] ?? 0) / (reb.lb?.[0] || 1), `a glove save is caught; pad saves kick out rebounds (${pct(reb.hg?.[1] ?? 0, reb.hg?.[0] ?? 0).toFixed(1)}% after high glove saves, ${pct(reb.lb?.[1] ?? 0, reb.lb?.[0] ?? 0).toFixed(1)}% after low blocker)`);
const gpg = goals / games / 2;
check(gpg >= 2.9 && gpg <= 3.4 && sv / sa >= 0.893 && sv / sa <= 0.912, `scoring and saves stay NHL-like (${gpg.toFixed(2)} goals a club game, ${f3(sv / sa)} save percentage)`);

// --- one goalie, changed ------------------------------------------------------------
const home = teams[LEAGUE.teams.findIndex((t) => t.tri === "BOS")], opps = teams.filter((t) => t !== home);
const withGoalie = (t: Team, patch: (k: NonNullable<ReturnType<Team["players"]["get"]>>["gk"] & object) => void): Team => {
  const id = t.lineup.starter!, p = t.players.get(id)!;
  const gk = { ...p.gk! }; patch(gk);
  const players = new Map(t.players); players.set(id, { ...p, gk });
  return { ...t, players };
};
const faced = (t: Team, n = 700) => {
  const out = { nt: new Array(10).fill(0), saves: 0, rebounds: 0 };
  const id = t.lineup.starter!;
  for (let i = 0; i < n; i++) {
    const res = simulateGame(t, opps[i % opps.length], 52000 + i);
    const g = res.home.goalies.find((x) => x.id === id);
    g?.net?.forEach((v, k) => (out.nt[k] += v));
    for (const e of res.events) {
      if (e.type === "shot" && e.team !== t.id && e.result === "save" && e.goalie === id && !e.rebound) out.saves++;
      if ((e.type === "shot" || e.type === "goal") && e.team !== t.id && e.rebound) out.rebounds++;
    }
  }
  return out;
};
const weakGlove = withGoalie(home, (k) => { k.glove -= 12; });
// 2,100 games: shooters aim more at the weak spot, so its save % moves by about a point, which 700 games can't tell from noise
const base = faced(home, 2100), weak = faced(weakGlove, 2100);
const svk = (o: { nt: number[] }, k: number) => 1 - o.nt[5 + k] / o.nt[k];
const shareHg = (o: { nt: number[] }) => pct(o.nt[0], o.nt.slice(0, 5).reduce((x, y) => x + y, 0));
console.log(`  Boston's goalie with a glove 12 points worse: high glove ${f3(svk(base, 0))} -> ${f3(svk(weak, 0))}, ${shareHg(base).toFixed(1)}% -> ${shareHg(weak).toFixed(1)}% of shots aimed there`);
const hgGoals = (o: { nt: number[] }) => o.nt[5];
console.log(`  goals high on the glove side: ${hgGoals(base)} -> ${hgGoals(weak)}`);
check(weakSpot(weakGlove.players.get(weakGlove.lineup.starter!)!.gk!) === "hg" && svk(weak, 0) < svk(base, 0) && hgGoals(weak) >= 1.5 * hgGoals(base), "a weak glove gets beaten up high on the glove side: more shots and goals there, and fewer of them stopped");
check(shareHg(weak) > shareHg(base) + 1.5, "and shooters go after it");
const sticky = faced(withGoalie(home, (k) => { k.reboundControl = 95; })), leaky = faced(withGoalie(home, (k) => { k.reboundControl = 62; }));
console.log(`  rebounds per 100 saves: rebound control 95 ${pct(sticky.rebounds, sticky.saves).toFixed(1)}, rebound control 62 ${pct(leaky.rebounds, leaky.saves).toFixed(1)}`);
check(pct(leaky.rebounds, leaky.saves) > 1.4 * pct(sticky.rebounds, sticky.saves), "rebound control decides how many second chances he gives up");
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
