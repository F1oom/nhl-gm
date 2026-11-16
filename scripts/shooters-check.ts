/**
 * Shooting styles, rebounds and the rush, headlessly: players get a style
 * from their ratings and handedness (snipers, net-front players, danglers;
 * point cannons on the blue line), and it shows where and how they shoot;
 * saves kick out rebounds that go in far more often, and possessions won in
 * open play become rushes; expected goals know both, and scoring stays where
 * it was.
 *
 * Run:  node --import tsx scripts/shooters-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { shooterStyle, styleName, zoneOf, SHOT_TYPES } = await import("../src/engine/sim/shotLoc.ts");
const { XG_TALLY, XG_COEF } = await import("../src/engine/sim/xg.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const pct = (a: number, b: number) => (b ? (100 * a) / b : NaN);
const f1 = (x: number) => x.toFixed(1);

// --- styles ---------------------------------------------------------------------
const styleOf = new Map<number, { name: string; side: number }>();
const counts: Record<string, number> = {};
for (const p of LEAGUE.players) {
  const s = p.skater;
  if (!s || !p.team) continue;
  const inp = { pos: p.pos, shoots: p.shoots, shooting: s.shooting, finishing: s.finishing, passing: s.passing, puckHandling: s.puckHandling, skating: (s.speed + s.acceleration + s.agility) / 3, strength: s.strength, checking: s.checking };
  const st = shooterStyle(inp), name = styleName(st, inp).name;
  styleOf.set(p.id, { name, side: st.side });
  if (p.overall >= 70) counts[`${p.pos === "D" ? "D" : "F"}:${name}`] = (counts[`${p.pos === "D" ? "D" : "F"}:${name}`] ?? 0) + 1;
}
const fN = Object.entries(counts).filter(([k]) => k.startsWith("F:")).reduce((t, [, v]) => t + v, 0), dN = Object.entries(counts).filter(([k]) => k.startsWith("D:")).reduce((t, [, v]) => t + v, 0);
console.log(`  regular forwards: ${["Sniper", "Net-front presence", "Dangler", "All-round shooter", "Playmaker"].map((n) => `${n} ${counts[`F:${n}`] ?? 0}`).join(", ")}; defencemen: ${["Point cannon", "Gets pucks through", "Joins the rush"].map((n) => `${n} ${counts[`D:${n}`] ?? 0}`).join(", ")}`);
check(["Sniper", "Net-front presence", "Dangler", "All-round shooter"].every((n) => (counts[`F:${n}`] ?? 0) >= 0.1 * fN) && ["Point cannon", "Gets pucks through"].every((n) => (counts[`D:${n}`] ?? 0) >= 0.2 * dN), "forwards come in every style, and the blue line has its cannons and its puck-movers");
const named = (n: string) => styleOf.get(LEAGUE.players.find((p) => p.name === n)?.id ?? -1)?.name;
check(named("Alex Ovechkin") === "Sniper" && named("Zach Hyman") === "Net-front presence" && named("Connor McDavid") === "Dangler", `the names fit: Ovechkin a ${named("Alex Ovechkin")}, Hyman a ${named("Zach Hyman")}, McDavid a ${named("Connor McDavid")}`);

// --- in games -------------------------------------------------------------------
const teams = LEAGUE.teams.map((t) => buildSimTeam(LEAGUE.players, t));
interface By { n: number; front: number; circles: number; tips: number; slaps: number; left: number; right: number }
const by: Record<string, By> = {};
const add = (k: string) => (by[k] ??= { n: 0, front: 0, circles: 0, tips: 0, slaps: 0, left: 0, right: 0 });
let goals = 0, games = 0, rebGoals = 0, rebAssistOk = 0, rebAssists = 0, typeBooks = true;
XG_TALLY.on = true;
for (let i = 0; i < 1500; i++) {
  const h = teams[i % 32], a = teams[(i * 11 + 3) % 32];
  if (h === a) continue;
  const res = simulateGame(h, a, 71000 + i); games++;
  goals += res.final.home + res.final.away;
  let lastSave: { team: string; shooter: number } | null = null;
  for (const e of res.events) {
    if (e.type === "shot" && e.result === "save" && !e.rebound) lastSave = { team: e.team, shooter: e.shooter };
    if ((e.type !== "shot" && e.type !== "goal") || e.x == null || !e.shotType || (e.type === "goal" && e.emptyNet) || (e.type === "shot" && e.result === "block")) continue;
    const id = e.type === "goal" ? e.scorer : e.shooter;
    const st = styleOf.get(id);
    if (!st) continue;
    const z = zoneOf({ x: e.x, y: e.y ?? 0 });
    for (const k of [st.name, st.side > 0 ? "R-shot" : "L-shot"]) {
      const o = add(k); o.n++;
      if (z === "front" || z === "slot") o.front++;
      if (z === "left" || z === "right") o.circles++;
      if (z === "left") o.left++; if (z === "right") o.right++;
      if (e.shotType === "tip" || e.shotType === "deflected") o.tips++;
      if (e.shotType === "slap") o.slaps++;
    }
    if (e.type === "goal" && e.rebound) {
      rebGoals++;
      if (lastSave && lastSave.team === e.team && lastSave.shooter !== e.scorer) { rebAssists++; if (e.assists[0] === lastSave.shooter) rebAssistOk++; }
    }
  }
  if (i < 100) for (const b of [res.home, res.away]) for (const sk of b.skaters) {
    const t = sk.adv?.t, z = sk.adv?.z;
    if (t && z && t.reduce((x, y) => x + y, 0) !== z.slice(0, 8).reduce((x, y) => x + y, 0)) typeBooks = false;
  }
}
XG_TALLY.on = false;
const share = (k: string, f: keyof By) => pct(by[k]?.[f] ?? 0, by[k]?.n ?? 0);
console.log(`  from the slot or in front: net-front ${f1(share("Net-front presence", "front"))}%, dangler ${f1(share("Dangler", "front"))}%, sniper ${f1(share("Sniper", "front"))}%; from the circles: sniper ${f1(share("Sniper", "circles"))}%, net-front ${f1(share("Net-front presence", "circles"))}%`);
check(share("Net-front presence", "front") > share("Sniper", "front") + 3 && share("Sniper", "circles") > share("Net-front presence", "circles") + 3, "net-front players shoot from in close, snipers from the circles");
check(share("Net-front presence", "tips") > 1.3 * share("Sniper", "tips"), `net-front players tip far more pucks (${f1(share("Net-front presence", "tips"))}% of their attempts against snipers' ${f1(share("Sniper", "tips"))}%)`);
check(share("Point cannon", "slaps") > share("Gets pucks through", "slaps") + 8, `point cannons let the slap shot go (${f1(share("Point cannon", "slaps"))}% of their attempts against ${f1(share("Gets pucks through", "slaps"))}%)`);
const rL = by["R-shot"], lL = by["L-shot"];
check(!!rL && !!lL && rL.left > rL.right && lL.right > lL.left, `one-timers from the off side: right-handed shots favour the left circle (${rL?.left} to ${rL?.right}), left-handed the right (${lL?.right} to ${lL?.left})`);
check(typeBooks, "each skater's attempts by kind of shot add up to his attempts by zone");

// rebounds and the rush
const rows = XG_TALLY.rows, gl = rows.filter((r) => r.g);
const reb = rows.filter((r) => r.rebound), rush = rows.filter((r) => r.rush), other = rows.filter((r) => !r.rebound && !r.rush);
const rate = (xs: typeof rows) => pct(xs.filter((r) => r.g).length, xs.length);
console.log(`  rebounds: ${f1(pct(reb.length, rows.length))}% of unblocked attempts, ${f1(rate(reb))}% go in, ${f1(pct(gl.filter((r) => r.rebound).length, gl.length))}% of goals; rushes: ${f1(pct(rush.length, rows.length))}% of attempts, ${f1(rate(rush))}% go in (others ${f1(rate(other))}%)`);
check(pct(reb.length, rows.length) >= 2 && pct(reb.length, rows.length) <= 6 && rate(reb) >= 14 && rate(reb) <= 28, "rebounds are a few percent of the attempts and go in about one time in five, as in the NHL");
check(pct(rush.length, rows.length) >= 10 && pct(rush.length, rows.length) <= 25 && rate(rush) > rate(other) * 1.15, "rush chances are a real slice of the attempts and go in more often than settled ones");
check(rebAssists > 50 && rebAssistOk === rebAssists, `on a rebound goal, the shot that made it gets the first assist (${rebAssistOk} of ${rebAssists})`);
const xgBy = (xs: typeof rows) => xs.reduce((t, r) => t + 1 / (1 + Math.exp(-r.f.reduce((s, f, i) => s + f * XG_COEF[i], 0))), 0);
const gOf = (xs: typeof rows) => xs.filter((r) => r.g).length;
const okXg = (xs: typeof rows) => Math.abs(gOf(xs) - xgBy(xs)) <= Math.max(0.06 * gOf(xs), 3.5 * Math.sqrt(xgBy(xs)));
check(okXg(reb) && okXg(rush) && okXg(other), `expected goals know rebounds and rushes (rebounds ${gOf(reb)} goals on ${f1(xgBy(reb))} xG, rushes ${gOf(rush)} on ${f1(xgBy(rush))})`);
const gpg = goals / games / 2;
check(gpg >= 2.9 && gpg <= 3.4, `league scoring stays NHL-like (${gpg.toFixed(2)} goals a club game)`);

// an open game gives up more rushes
const buf = teams[LEAGUE.teams.findIndex((t) => t.tri === "BUF")], tbl = teams[LEAGUE.teams.findIndex((t) => t.tri === "TBL")];
const rushesAgainst = (style: "offensive" | "balanced") => {
  const me = { ...buf, tactics: { ...buf.tactics, style, adaptive: false, forecheck: style === "offensive" ? "aggressive" as const : "normal" as const } };
  let n = 0, all = 0;
  for (let i = 0; i < 400; i++) for (const e of simulateGame(me, tbl, 93000 + i).events) if (e.type === "shot" && e.team === "TBL") { all++; if (e.rush) n++; }
  return pct(n, all);
};
const open = rushesAgainst("offensive"), shut = rushesAgainst("balanced");
check(open > shut + 2, `an offensive system with an aggressive forecheck gives up more rushes (${f1(open)}% of attempts against, ${f1(shut)}% balanced)`);
void SHOT_TYPES;
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
