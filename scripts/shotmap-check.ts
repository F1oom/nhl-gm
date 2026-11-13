/**
 * Shot locations and maps, headlessly: every attempt has a spot on the ice and
 * a kind of shot, spread like the NHL's (defencemen from the point, tips and
 * backhands in tight, slap shots from distance); closer shots go in more often,
 * goals come from closer than saves, scoring stays where it was, the saved box
 * score's shot map matches the game, and a season's players and clubs carry
 * their attempts and goals by zone.
 *
 * Run:  node --import tsx scripts/shotmap-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { inRink, shotDistance, zoneOf, SHOT_ZONES, spotFactor, sampleShot, D_SHARE } = await import("../src/engine/sim/shotLoc.ts");
const { Rng } = await import("../src/engine/sim/rng.ts");
const { compactBox, unpackShots, eventShots } = await import("../src/engine/season/boxscore.ts");
const { useGm, SEASON_SAVE_KEY } = await import("../src/ui/store.ts");
const { getSeason, simWith, saveSeason } = await import("../src/ui/season/seasonSession.ts");
const { simRegularSeason } = await import("../src/engine/season/season.ts");

let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const f1 = (x: number) => x.toFixed(1);
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / (xs.length || 1);

// --- the spots on their own --------------------------------------------------
const r = new Rng(99);
for (const g of ["low", "med", "high"] as const) {
  const fs = Array.from({ length: 20000 }, (_, i) => spotFactor(sampleShot(r, g, i < 20000 * D_SHARE), g));
  if (Math.abs(avg(fs) - 1) > 0.02) check(false, `the spot's effect averages out within the ${g}-danger grade (${avg(fs).toFixed(3)})`);
}
check(true, "where a shot comes from changes which shots go in, not how many: the spot's effect averages 1 in every danger grade over a league's mix of shots");

// --- a league's worth of games -----------------------------------------------
const teams = LEAGUE.teams.map((t) => buildSimTeam(LEAGUE.players, t));
const pos = new Map<number, string>();
for (const t of teams) for (const [id, p] of t.players) pos.set(id, p.pos);
interface Att { d: number; type: string; result: string; dman: boolean; zone: string; x: number; y: number }
const atts: Att[] = [];
let goals = 0, games = 0, outside = 0, missingSpot = 0, zoneBooks = true, zoneGoals = true;
for (let i = 0; i < 1200; i++) {
  const h = teams[i % 32], a = teams[(i * 13 + 7) % 32];
  if (h === a) continue;
  const res = simulateGame(h, a, 52000 + i); games++;
  goals += res.final.home + res.final.away;
  for (const e of res.events) {
    if (e.type !== "shot" && e.type !== "goal") continue;
    if (e.x == null || !e.shotType) { missingSpot++; continue; }
    if (!inRink(e.x, e.y ?? 0)) outside++;
    if (e.type === "goal" && e.emptyNet) continue;
    const id = e.type === "goal" ? e.scorer : e.shooter;
    atts.push({ d: shotDistance({ x: e.x, y: e.y ?? 0 }), type: e.shotType, result: e.type === "goal" ? "goal" : e.result, dman: pos.get(id) === "D", zone: zoneOf({ x: e.x, y: e.y ?? 0 }), x: e.x, y: e.y ?? 0 });
  }
  // each skater's zones add up to his unblocked attempts and goals (no empty nets)
  if (i < 200) for (const [box, tri] of [[res.home, res.home.teamId], [res.away, res.away.teamId]] as const) {
    for (const sk of box.skaters) {
      const mine = res.events.filter((e) => e.type === "shot" && e.team === tri && e.shooter === sk.id && e.result !== "block").length
        + res.events.filter((e) => e.type === "goal" && e.team === tri && e.scorer === sk.id && !e.emptyNet).length;
      const z = sk.adv?.z ?? [];
      const zn = z.slice(0, 8).reduce((t, v) => t + v, 0), zg = z.slice(8).reduce((t, v) => t + v, 0);
      if (zn > mine) zoneBooks = false; // (shots and misses at an empty net are on the event list but not in the zones)
      if (zg !== (sk.adv?.ig ?? 0)) zoneGoals = false;
    }
  }
}
check(missingSpot === 0 && outside === 0, `every attempt has a spot on the ice and a kind of shot (${atts.length} attempts, ${missingSpot} without a spot, ${outside} outside the boards)`);
check(zoneBooks && zoneGoals, "each skater's attempts and goals by zone add up to his own");
const gpg = goals / games / 2;
check(gpg >= 2.9 && gpg <= 3.4, `league scoring stays NHL-like (${gpg.toFixed(2)} goals a club game)`);

const unblocked = atts.filter((a) => a.result !== "block");
const fwd = avg(unblocked.filter((a) => !a.dman).map((a) => a.d)), dee = avg(unblocked.filter((a) => a.dman).map((a) => a.d));
console.log(`  average distance of an unblocked attempt: forwards ${f1(fwd)} ft, defencemen ${f1(dee)} ft, all ${f1(avg(unblocked.map((a) => a.d)))} ft`);
check(dee > fwd + 12 && fwd >= 22 && fwd <= 36, "defencemen shoot from much farther out, mostly from the point");
const dPoint = unblocked.filter((a) => a.dman).filter((a) => a.zone === "point").length / unblocked.filter((a) => a.dman).length;
check(dPoint >= 0.5, `most of a defenceman's attempts come from the point (${(100 * dPoint).toFixed(0)}%)`);

const share = (t: string) => unblocked.filter((a) => a.type === t).length / unblocked.length;
const types = ["wrist", "snap", "slap", "backhand", "tip", "deflected", "wrap"].map((t) => `${t} ${(100 * share(t)).toFixed(1)}%`).join(", ");
console.log(`  kinds of shot: ${types}`);
check(share("wrist") >= 0.4 && share("wrist") <= 0.56 && share("snap") >= 0.15 && share("snap") <= 0.27 && share("slap") >= 0.08 && share("slap") <= 0.18
  && share("backhand") >= 0.05 && share("backhand") <= 0.12 && share("tip") >= 0.035 && share("tip") <= 0.1 && share("wrap") <= 0.03 && share("deflected") <= 0.03,
  "the kinds of shot are spread about as in the NHL: about half wrist shots, then snaps, slap shots, backhands and tips");
const tipD = avg(unblocked.filter((a) => a.type === "tip").map((a) => a.d)), slapD = avg(unblocked.filter((a) => a.type === "slap").map((a) => a.d));
check(tipD < 15 && slapD > 40, `tips come from in tight (${f1(tipD)} ft on average), slap shots from distance (${f1(slapD)} ft)`);

const goalD = avg(atts.filter((a) => a.result === "goal").map((a) => a.d)), saveD = avg(atts.filter((a) => a.result === "save").map((a) => a.d));
check(goalD < saveD - 8 && goalD >= 14 && goalD <= 26, `goals come from closer than saves (${f1(goalD)} ft against ${f1(saveD)} ft)`);
const rateBy = (lo: number, hi: number) => { const xs = unblocked.filter((a) => a.d >= lo && a.d < hi); return xs.filter((a) => a.result === "goal").length / xs.length; };
const bands = [[0, 10], [10, 20], [20, 30], [30, 45], [45, 200]].map(([lo, hi]) => rateBy(lo, hi));
console.log(`  goals per unblocked attempt, every strength: ${bands.map((b) => `${(100 * b).toFixed(1)}%`).join(", ")} (0-10, 10-20, 20-30, 30-45, 45+ ft)`);
check(bands.every((b, i) => i === 0 || b < bands[i - 1]) && bands[0] > 4 * bands[4], "the closer the shot, the more often it goes in, as in the NHL (inside 10 feet several times the rate from the point)");
const zoneRate = (z: string) => { const xs = unblocked.filter((a) => a.zone === z); return xs.filter((a) => a.result === "goal").length / xs.length; };
check(zoneRate("front") > zoneRate("slot") && zoneRate("slot") > zoneRate("high") && zoneRate("high") > zoneRate("point"), `in front beats the slot beats the high slot beats the point (${["front", "slot", "high", "point"].map((z) => `${(100 * zoneRate(z)).toFixed(1)}%`).join(", ")})`);
const shareZ = (z: string) => unblocked.filter((a) => a.zone === z).length / unblocked.length;
console.log(`  where attempts come from: ${SHOT_ZONES.map((z) => `${z} ${(100 * shareZ(z)).toFixed(0)}%`).join(", ")}`);
check(shareZ("point") >= 0.15 && shareZ("point") <= 0.35 && shareZ("front") + shareZ("slot") >= 0.2 && shareZ("front") + shareZ("slot") <= 0.4 && shareZ("behind") <= 0.04, "attempts spread over the zone like the NHL's: a fifth to a third from the point, a fifth to two fifths from the slot and in front, hardly any from behind the net");

// --- an open game gives up the slot -------------------------------------------
const buf = teams[LEAGUE.teams.findIndex((t) => t.tri === "BUF")], tbl = teams[LEAGUE.teams.findIndex((t) => t.tri === "TBL")];
const innerAgainst = (style: "offensive" | "balanced") => {
  const me = { ...buf, tactics: { ...buf.tactics, style, adaptive: false } };
  let inner = 0, all = 0;
  for (let i = 0; i < 500; i++) {
    const res = simulateGame(me, tbl, 63000 + i);
    for (const s of eventShots(res, "TBL")) if (s.result !== "block" && !s.emptyNet) { all++; if (zoneOf(s) === "front" || zoneOf(s) === "slot") inner++; }
  }
  return inner / all;
};
const openInner = innerAgainst("offensive"), shutInner = innerAgainst("balanced");
check(openInner > shutInner, `an offensive system gives up more from the slot and in front: odd-man rushes (${(100 * openInner).toFixed(1)}% of attempts against, ${(100 * shutInner).toFixed(1)}% playing it balanced)`);

// --- the saved box score -----------------------------------------------------
const g1 = simulateGame(teams[3], teams[9], 4343), g2 = simulateGame(teams[3], teams[9], 4343);
check(JSON.stringify(eventShots(g1, g1.home.teamId)) === JSON.stringify(eventShots(g2, g2.home.teamId)) && g1.final.home === g2.final.home, "a replay of the same game puts every shot in the same spot");
const cb = compactBox(g1);
const same = (side: "h" | "a", tri: string) => JSON.stringify(unpackShots(cb[side])) === JSON.stringify(eventShots(g1, tri));
check(same("h", g1.home.teamId) && same("a", g1.away.teamId), `the saved box score keeps the whole shot map (${unpackShots(cb.h).length + unpackShots(cb.a).length} attempts in ${(cb.h.sp?.length ?? 0) + (cb.a.sp?.length ?? 0)} characters)`);

// --- a season ----------------------------------------------------------------
const G = () => useGm.getState();
G().setTeam("TOR");
const season = getSeason(G().seasonEpoch, G().seasonYear);
simWith((s) => simRegularSeason(s));
const clubs = Object.values(season.teamAdv ?? {});
check(clubs.length === 32 && clubs.every((t) => t.zf && t.za), "every club's shots for and against are kept by zone");
const sumF = clubs.reduce((t, c) => t + c.zf!.slice(0, 8).reduce((a, b) => a + b, 0), 0), sumA = clubs.reduce((t, c) => t + c.za!.slice(0, 8).reduce((a, b) => a + b, 0), 0);
check(sumF === sumA && sumF > 0, `the league's attempts for are its attempts against (${sumF})`);
const regulars = Object.values(season.playerStats).filter((s) => s.pos !== "G" && s.gp >= 60 && s.adv?.z);
const sniper = (s: (typeof regulars)[number]) => { const z = s.adv!.z!; const n = z.slice(0, 8).reduce((a, b) => a + b, 0); return n ? (z[0] + z[1]) / n : 0; };
const fInner = avg(regulars.filter((s) => s.pos !== "D").map(sniper)), dInner = avg(regulars.filter((s) => s.pos === "D").map(sniper));
check(regulars.length > 300 && fInner > dInner * 2, `players carry their attempts by zone: forwards get ${(100 * fInner).toFixed(0)}% of theirs from the slot and in front, defencemen ${(100 * dInner).toFixed(0)}%`);
const tor = season.boxes ? Object.values(season.boxes) : [];
check(tor.length >= 80 && tor.every((b) => (b.h.sp?.length ?? 0) > 0 && (b.a.sp?.length ?? 0) > 0), `every one of your games has its shot map saved (${tor.length} games)`);
saveSeason();
const raw = mem.get(SEASON_SAVE_KEY) ?? "";
check(raw.length < 2_500_000, `the season save stays small enough with the shot maps (${(raw.length / 1e6).toFixed(2)} MB)`);
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
