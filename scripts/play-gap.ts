/**
 * How the 3D view's play compares with the NHL's. Two references:
 *  - published 5v5 figures from the league's own tracking (sources beside each number below), measured here by the
 *    same definitions;
 *  - the real play-by-plays kept by fetch-nhl-reference.mjs: where shots are taken from, and how soon after a puck won.
 *
 * Run:  node --import tsx scripts/play-gap.ts
 */
import fs from "node:fs";
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer, RINK } = await import("../src/engine/choreo/choreo.ts");

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const q = (xs: number[], f: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(f * xs.length))] ?? 0;
const r = (x: number, d = 1) => x.toFixed(d), pc = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))}%`;
/** The inner slot, as in play-map.ts: within about 20 feet of the net, between the dots. (x, y in the attacked end's frame.) */
const inSlot = (x: number, y: number) => x >= 69 && x <= 89 && Math.abs(y) <= Math.min(12, 22 - ((x - 69) / 20) * 19);
const SEEN = ["goal", "shot-on-goal", "missed-shot"]; // a blocked shot's spot is where it was blocked, so it's left out of the places

// ---- ours: the timeline at five-on-five ----------------------------------------------------------------------
const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); if (!p) return undefined; const s = p.skater; return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);
const GAMES: [string, string, number][] = [["TOR", "MTL", 11], ["EDM", "CGY", 22], ["NYR", "BOS", 33], ["COL", "DAL", 44], ["TOR", "MTL", 111], ["EDM", "CGY", 122], ["NYR", "BOS", 133], ["COL", "DAL", 144], ["TOR", "MTL", 211], ["EDM", "CGY", 222], ["NYR", "BOS", 233], ["COL", "DAL", 244]];
type Touch = { z: "DZ" | "NZ" | "OZ"; dur: number; dist: number; D: boolean };
const touches: Touch[] = []; let live = 0, passes = 0;
const entries: Record<string, { n: number; five: number; shots: number }> = {};
const ourShots: { x: number; y: number }[] = [], ourGain: number[] = []; let ourGains = 0, attempts = 0;
for (const [h, a, seed] of GAMES) {
  const ev = simulateGame(team(h), team(a), seed).events;
  const ch = new Choreographer({ home: h, away: a, events: ev, info });
  const inner = ch as unknown as { plan: { team: "home" | "away"; start: number; entry: string } | null; stop: unknown; period: number; dir(s: string, p: number): number };
  const shots = ev.flatMap((e) => ((e.type === "shot" || e.type === "goal") && !e.penaltyShot ? [{ t: ch.showTime(e)!, side: e.team === h ? "home" : "away", e }] : []));
  attempts += shots.length;
  for (const s of shots) if (s.e.x != null && !(s.e.type === "shot" && s.e.result === "block")) ourShots.push({ x: s.e.x, y: s.e.y! });
  // the puck won, and the first shot by the club that won it (before the other has it back)
  ev.forEach((e, i) => { if (e.type !== "takeaway") return; ourGains++; for (let j = i + 1; j < ev.length; j++) { const n = ev[j]; if (n.type === "whistle" || n.type === "faceoff" || n.type === "takeaway") break; if (n.type === "shot" || n.type === "goal") { if (n.team === e.team) ourGain.push(n.clock - e.clock); break; } } });
  const sideOf = (role: number) => (ch.roles[role].team === h ? "home" : "away");
  let t = 0, c = -1, from = 0, dist = 0, px = 0, py = 0, zone: Touch["z"] = "DZ", lastC = -1, lastSide = "", outside = true, sent = 0, passed = false, dead = 0;
  const close = (now: number) => { if (c >= 0) touches.push({ z: zone, dur: now - from, dist, D: info(ch.roles[c].id!)?.pos === "D" }); c = -1; };
  while (t < ch.length) {
    t += 0.1; const f = ch.advanceTo(t)[0]; if (!f) continue;
    const pl = inner.plan; let sk = 0; for (let i = 0; i < f.p.length; i += 5) { const role = ch.roles[f.p[i]]; if ((role.team === h || role.team === a) && role.kind !== "G" && Math.abs(f.p[i + 2]) < 43) sk++; }
    if (!pl || inner.stop || sk !== 10) { close(f.t); lastC = -1; outside = true; continue; }
    live += 0.1;
    if (ch.tally.passes > sent) { sent = ch.tally.passes; passed = true; dead = 0; } else if (!(ch as any).has && !(ch as any).flight && (ch as any).loose && Math.hypot((ch as any).loose.vx, (ch as any).loose.vy) < 8 && (dead += 0.1) > 0.6) passed = false; // (it died short of him)
    const d = inner.dir(pl.team, inner.period), bx = f.puck[0] * d;
    // over the blue line, and how (the plan's own word for it)
    if (bx > RINK.blueLine + 1 && outside) { outside = false; if (pl.entry !== "zone") { const e = (entries[pl.entry] ??= { n: 0, five: 0, shots: 0 }); e.n++; const s = shots.filter((s) => s.side === pl.team && s.t >= f.t - 0.2); if (s.some((x) => x.t <= f.t + 5)) e.five++; e.shots += s.filter((x) => x.t < f.t + 25).length ? 1 : 0; } }
    if (bx < RINK.blueLine - 1) outside = true;
    if (f.c !== c) { close(f.t); if (f.c >= 0) { c = f.c; from = f.t; dist = 0; const at = f.p.findIndex((v, i) => i % 5 === 0 && v === c); px = f.p[at + 1]; py = f.p[at + 2]; const x = px * inner.dir(sideOf(c), inner.period); zone = x < -RINK.blueLine ? "DZ" : x > RINK.blueLine ? "OZ" : "NZ"; if (passed && lastC >= 0 && lastC !== c && lastSide === sideOf(c)) passes++; passed = false; lastC = c; lastSide = sideOf(c); } }
    else if (c >= 0) { const at = f.p.findIndex((v, i) => i % 5 === 0 && v === c); dist += Math.hypot(f.p[at + 1] - px, f.p[at + 2] - py); px = f.p[at + 1]; py = f.p[at + 2]; }
  }
}
const per20 = (n: number) => n / (live / 1200) / 10; // each man's number for twenty minutes of five-on-five
const T = (f: (t: Touch) => boolean) => touches.filter(f);
const row = (what: string, ours: string, real: string, src: string) => console.log(`${what.padEnd(62)}${ours.padEnd(16)}${real.padEnd(18)}${src}`);
row("FIVE-ON-FIVE", "ours", "NHL", "source");
const I = "tracking 2023-24 (Iaboni et al. 2025)";
row("Time on the puck, each touch (mean)", `${r(mean(touches.map((t) => t.dur)), 2)}s`, "1.29s", I);
for (const [z, v] of [["DZ", "1.43s"], ["NZ", "1.47s"], ["OZ", "1.05s"]] as const) row(`  in the ${{ DZ: "defensive", NZ: "neutral", OZ: "offensive" }[z]} zone`, `${r(mean(T((t) => t.z === z).map((t) => t.dur)), 2)}s`, v, I);
row("Touches, each man per 20 minutes", r(per20(touches.length)), "33 to 34", I);
row("Time with the puck, each man per 20 minutes", `${r(per20(touches.reduce((s, t) => s + t.dur, 0)), 0)}s`, "39 to 43s", I);
row("Share of play with the puck on somebody’s stick", pc(touches.reduce((s, t) => s + t.dur, 0), live), "33 to 36%", `${I}, ten men’s time added up`);
row("Feet carried, touches over a second: forwards", `${r(mean(T((t) => t.dur > 1 && !t.D).map((t) => t.dist)), 0)}`, "38", I);
row("Feet carried, touches over a second: defencemen", `${r(mean(T((t) => t.dur > 1 && t.D).map((t) => t.dist)), 0)}`, "33", I);
row("Completed passes a game (60 min, both clubs)", r(passes / (live / 3600), 0), "about 420", "2021-22 medians, 12 a forward and 17 a D per 20 (Radke et al. 2023)");
for (const k of Object.keys(entries)) { const e = entries[k]; row(`Entries by ${k}: a game; attempt within 5s; attempt that possession  `, `${r(e.n / GAMES.length, 0)}; ${pc(e.five, e.n)}; ${pc(e.shots, e.n)}`, "-", "no like-for-like figure"); }

// ---- the real play-by-plays ----------------------------------------------------------------------------------
const dir = ".cache/nhl-ref", files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith("pbp-")) : [];
const sec = (s: string) => { const [m, x] = s.split(":").map(Number); return m * 60 + x; };
const real: { x: number; y: number }[] = [], gain: number[] = []; let gains = 0, realAtt = 0, regulation = 0;
for (const f of files) {
  const g = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
  if (!["OFF", "FINAL"].includes(g.gameState)) continue;
  regulation++;
  const plays = g.plays.filter((p: any) => p.periodDescriptor.number <= 4 && p.periodDescriptor.periodType !== "SO").sort((a: any, b: any) => a.sortOrder - b.sortOrder);
  plays.forEach((p: any, i: number) => {
    if ([...SEEN, "blocked-shot"].includes(p.typeDescKey)) realAtt++;
    if (SEEN.includes(p.typeDescKey) && p.details?.zoneCode === "O") real.push({ x: Math.abs(p.details.xCoord), y: p.details.yCoord });
    // a takeaway's owner won it; a giveaway's owner lost it
    if (p.typeDescKey !== "takeaway" && p.typeDescKey !== "giveaway") return;
    gains++;
    for (let j = i + 1; j < plays.length; j++) {
      const n = plays[j]; if (n.periodDescriptor.number !== p.periodDescriptor.number || ["stoppage", "faceoff", "takeaway", "giveaway"].includes(n.typeDescKey)) break;
      if (![...SEEN, "blocked-shot"].includes(n.typeDescKey)) continue;
      // a blocked shot is listed under the shooter's club
      const winner = p.typeDescKey === "takeaway" ? p.details.eventOwnerTeamId : p.details.eventOwnerTeamId === g.homeTeam.id ? g.awayTeam.id : g.homeTeam.id;
      if (n.details.eventOwnerTeamId === winner) gain.push(sec(n.timeInPeriod) - sec(p.timeInPeriod)); break;
    }
  });
}
console.log(`\nREAL PLAY-BY-PLAY (${regulation} games)`);
if (regulation) {
  const S = "play-by-play 2025-26", slot = (xs: { x: number; y: number }[]) => xs.filter((s) => inSlot(s.x, s.y)).length, dst = (xs: { x: number; y: number }[]) => xs.map((s) => Math.hypot(89 - s.x, s.y));
  row("Shot attempts a game", r(attempts / GAMES.length, 0), r(realAtt / regulation, 0), S);
  row("Unblocked attempts from the inner slot, a game", `${r(slot(ourShots) / GAMES.length, 0)} (${pc(slot(ourShots), ourShots.length)})`, `${r(slot(real) / regulation, 0)} (${pc(slot(real), real.length)})`, S);
  row("Feet from the net, unblocked attempts: quarter, median, three-quarters", [0.25, 0.5, 0.75].map((f) => r(q(dst(ourShots), f), 0)).join("/"), [0.25, 0.5, 0.75].map((f) => r(q(dst(real), f), 0)).join("/"), S);
  row("A puck won that leads straight to an attempt; median wait", `${pc(ourGain.length, ourGains)}; ${r(q(ourGain, 0.5), 0)}s`, `${pc(gain.length, gains)}; ${r(q(gain, 0.5), 0)}s`, `${S} (ours: takeaways)`);
}
