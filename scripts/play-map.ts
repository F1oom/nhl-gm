/**
 * Draws possessions from the 3D view's timeline from above, and measures how sensible the play looks: how often a
 * carrier skates into a prime scoring spot with no shot coming (and which rule sent him there), how long and how far
 * each man carries it, passes before a shot, how close he's checked, and how much the men without the puck move.
 *
 * Run:  node --import tsx scripts/play-map.ts [label]
 * It prints the numbers and writes them, with the pictures' pages, to .cache/play-map/<label>/ (not in git).
 * To make the pictures:  node scripts/play-map-shot.mjs .cache/play-map/<label>
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer, RINK } = await import("../src/engine/choreo/choreo.ts");
type Frame = import("../src/engine/choreo/choreo.ts").Frame;

const label = process.argv[2] ?? "now";
const out = `.cache/play-map/${label}`;
fs.mkdirSync(out, { recursive: true });

const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); if (!p) return undefined; const s = p.skater; return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);
const GAMES: [string, string, number][] = [["TOR", "MTL", 11], ["EDM", "CGY", 22], ["NYR", "BOS", 33], ["COL", "DAL", 44], ["TOR", "MTL", 111], ["EDM", "CGY", 122], ["NYR", "BOS", 133], ["COL", "DAL", 144], ["TOR", "MTL", 211], ["EDM", "CGY", 222], ["NYR", "BOS", 233], ["COL", "DAL", 244]];

/** A prime scoring spot, in the attacked end's frame: the "house", from the posts out to the dots and up to the top of the circles. */
const inHouse = (x: number, y: number) => x >= 54 && x <= 89 && Math.abs(y) <= (x <= 69 ? 22 : 22 - ((x - 69) / 20) * 19);
/** The heart of it: the inner slot, within about 20 feet of the net and between the dots' inside edges. */
const inSlot = (x: number, y: number) => x >= 69 && x <= 89 && Math.abs(y) <= Math.min(12, 22 - ((x - 69) / 20) * 19);
const SOON = 2.5; // a shot within this many seconds is what he went there for

interface Role { n: string; side: string; g: boolean }
interface Snap { t: number; puck: [number, number]; c: number; p: { r: number; x: number; y: number }[]; rule: string; why: string | null }
interface Poss { start: number; roles: Role[]; game: string; side: "home" | "away"; d: number; snaps: Snap[]; shots: number[]; entry: string }
/** The possessions drawn (game, when it starts on the show's clock): always the same ones, so two runs can be laid side by side. */
const DRAW = [["TOR-MTL 11", 159], ["NYR-BOS 33", 1607.3], ["TOR-MTL 111", 198], ["EDM-CGY 122", 2470.3], ["NYR-BOS 233", 1168]] as [string, number][];
const quant = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

const holds: number[] = [], zoneHolds: number[] = [], dists: number[] = [], passesBefore: number[] = [], gaps: number[] = [], passGap: number[] = [];
let slotVisits = 0, slotEmpty = 0, houseVisits = 0, houseEmpty = 0, leftAndPassed = 0, shots = 0, possessions = 0, passes = 0, offN = 0, offStill = 0, throughNet = 0, turned = 0, turnedPressed = 0;
let homeOk = 0, homeN = 0, houseOk = 0, houseN = 0; const opened: number[] = [], closed: number[] = [];
const byRule: Record<string, number> = {}, visitsByRule: Record<string, number> = {};
const heat = new Map<string, number>(); let heatN = 0;
const results = createHash("sha256"); // every shot, goal and final score with its time on the show's clock: a change to the 3D view mustn't move any
const examples: { p: Poss; at: number; from: number; to: number; who: number }[] = [];
const drawn: Poss[] = [];

for (const [h, a, seed] of GAMES) {
  const res = simulateGame(team(h), team(a), seed);
  const ch = new Choreographer({ home: h, away: a, events: res.events, info });
  // the plan is private: read it to say which rule was steering
  const inner = ch as unknown as { plan: { team: "home" | "away"; start: number; entry: string; setAt: number | null; got: number | null; shot?: { t: number } } | null; stop: unknown; period: number; dir(s: string, p: number): number };
  const all: Poss[] = [];
  let cur: Poss | null = null, key = -1;
  let fr: Frame[];
  let t = 0;
  while ((fr = ch.advanceTo(t += 0.1)).length || t < ch.length) {
    const f = fr[0]; if (!f) continue;
    const pl = inner.plan;
    if (!pl || inner.stop) { cur = null; key = -1; continue; }
    if (!cur || pl.start !== key) { cur = { start: pl.start, roles: ch.roles.map((r) => ({ n: r.number != null ? String(r.number) : r.name.split(" ").at(-1)!.slice(0, 3), side: r.team === h ? "home" : r.team === a ? "away" : "ref", g: r.kind === "G" })), game: `${h}-${a} ${seed}`, side: pl.team, d: inner.dir(pl.team, inner.period), snaps: [], shots: [], entry: pl.entry }; all.push(cur); key = pl.start; }
    const rule = pl.shot && f.t >= pl.shot.t - 3 && f.t <= pl.shot.t + 0.4 ? "shot coming" : pl.setAt == null ? `entry (${pl.entry})` : pl.entry === "rush" && f.t - pl.setAt < 1.5 ? "end of the rush" : "set-play loop";
    const p: Snap["p"] = []; for (let i = 0; i < f.p.length; i += 5) p.push({ r: f.p[i], x: f.p[i + 1], y: f.p[i + 2] });
    cur.snaps.push({ t: f.t, puck: [f.puck[0], f.puck[1]], c: f.c, p, rule, why: (ch as unknown as { reason?: string | null }).reason ?? null });
  }
  const shotTimes = res.events.flatMap((e) => ((e.type === "shot" || e.type === "goal") && !e.penaltyShot ? [{ t: ch.showTime(e)!, side: e.team === h ? "home" : "away" }] : []));
  shots += shotTimes.length;
  results.update(JSON.stringify([res.final, res.events.map((e) => [e, ch.showTime(e)])]));
  const sideOf = (r: number) => (ch.roles[r].team === h ? "home" : ch.roles[r].team === a ? "away" : "ref");
  // the players who came on later have numbers now
  for (const P of all) {
    P.roles = ch.roles.map((r) => ({ n: r.number != null ? String(r.number) : r.name.split(" ").at(-1)!.slice(0, 3), side: r.team === h ? "home" : r.team === a ? "away" : "ref", g: r.kind === "G" }));
    if (DRAW.some(([g, s]) => g === P.game && Math.abs(s - P.start) < 0.5)) drawn.push(P);
    possessions++;
    const S = P.snaps, d = P.d; if (S.length < 5) continue;
    P.shots = shotTimes.filter((s) => s.side === P.side && s.t >= S[0].t && s.t <= S[S.length - 1].t + 1.2).map((s) => s.t);
    // each man's carry, from getting it to losing it
    let i = 0, carriers = 0, last = -1;
    while (i < S.length) {
      const c = S[i].c; if (c < 0 || sideOf(c) !== P.side) { i++; continue; }
      let j = i; while (j + 1 < S.length && S[j + 1].c === c) j++;
      if (c !== last) { if (last >= 0) passes++; carriers++; last = c; }
      const pos = (s: Snap) => s.p.find((q) => q.r === c)!;
      let dist = 0; for (let k = i + 1; k <= j; k++) { const u = pos(S[k - 1]), v = pos(S[k]); dist += Math.hypot(u.x - v.x, u.y - v.y); }
      const dur = (j - i + 1) / 10;
      holds.push(dur); dists.push(dist); if (S[i].puck[0] * d > RINK.blueLine) zoneHolds.push(dur);
      const near = (s: Snap) => { const m = pos(s); return Math.min(...s.p.filter((q) => sideOf(q.r) !== P.side && sideOf(q.r) !== "ref" && ch.roles[q.r].kind !== "G").map((q) => Math.hypot(q.x - m.x, q.y - m.y))); };
      if (j + 1 < S.length && !P.shots.some((t) => Math.abs(t - S[j].t) < 0.35)) passGap.push(near(S[j]));
      // into the slot, and what came of it
      for (const [test, slot] of [[inSlot, true], [inHouse, false]] as const) {
        let k = i;
        while (k <= j) {
          const m = pos(S[k]);
          if (!test(m.x * d, m.y)) { k++; continue; }
          let e = k; while (e + 1 <= j && test(pos(S[e + 1]).x * d, pos(S[e + 1]).y)) e++;
          const shot = P.shots.some((t) => t >= S[k].t - 0.3 && t <= S[e].t + SOON);
          if (e - k >= 3) { // in there for a moment, not clipping the edge
            if (slot) { slotVisits++; visitsByRule[S[k].rule] = (visitsByRule[S[k].rule] ?? 0) + 1; } else houseVisits++;
            if (!shot) {
              if (slot) {
                slotEmpty++; byRule[S[k].rule] = (byRule[S[k].rule] ?? 0) + 1;
                const out = e < j ? pos(S[j]) : null;
                if (out && Math.hypot(RINK.goalLine - out.x * d, out.y) > 28 && j + 1 < S.length) { leftAndPassed++; examples.push({ p: P, at: S[k].t, from: Math.max(0, k - 25), to: Math.min(S.length - 1, j + 12), who: c }); }
              } else houseEmpty++;
            }
          }
          k = e + 1;
        }
      }
      for (let k = i; k <= j; k++) {
        const m = pos(S[k]), x = m.x * d;
        if (x > RINK.blueLine) { gaps.push(near(S[k])); const hk = `${Math.floor(x / 3)},${Math.floor((m.y + 45) / 3)}`; heat.set(hk, (heat.get(hk) ?? 0) + 1); heatN++; }
        if (x > 88.5 && x < 92 && Math.abs(m.y) < 3.2) throughNet++;
        // a sharp change of direction with nobody near him: no visible reason
        if (k - i >= 8 && k + 8 <= j) {
          const u = pos(S[k - 8]), v = pos(S[k + 8]), a1 = Math.atan2(m.y - u.y, m.x - u.x), a2 = Math.atan2(v.y - m.y, v.x - m.x), l1 = Math.hypot(m.x - u.x, m.y - u.y), l2 = Math.hypot(v.x - m.x, v.y - m.y);
          const turn = Math.abs(Math.atan2(Math.sin(a2 - a1), Math.cos(a2 - a1)));
          if (l1 > 6 && l2 > 6 && turn > 1.4 && x > RINK.blueLine) { turned++; if (near(S[k]) < 8) turnedPressed++; }
        }
      }
      i = j + 1;
    }
    if (P.shots.length) passesBefore.push(Math.max(0, carriers - 1));
    // the defenders, with the puck in their zone: is somebody home in front, are the men in the house covered, and does somebody come to a new carrier?
    const foe = (q: { r: number }) => sideOf(q.r) !== P.side && sideOf(q.r) !== "ref" && ch.roles[q.r].kind !== "G";
    for (let k = 1; k < S.length; k++) {
      if (S[k].puck[0] * d < 30 || S[k].c < 0 || sideOf(S[k].c) !== P.side) continue;
      const D = S[k].p.filter(foe), to = (s: Snap, r: number) => { const m = s.p.find((q) => q.r === r); return m ? Math.min(...s.p.filter(foe).map((q) => Math.hypot(q.x - m.x, q.y - m.y))) : NaN; };
      if (k % 5 === 0) {
        homeN++; if (D.some((q) => Math.hypot(RINK.goalLine - q.x * d, q.y) < 16)) homeOk++;
        for (const q of S[k].p) if (sideOf(q.r) === P.side && ch.roles[q.r].kind !== "G" && q.r !== S[k].c && inHouse(q.x * d, q.y)) { houseN++; if (to(S[k], q.r) < 8) houseOk++; }
      }
      if (S[k - 1].c !== S[k].c && k + 10 < S.length && S[k + 10].c === S[k].c) { const u = to(S[k], S[k].c), v = to(S[k + 10], S[k].c); if (u > 8) { opened.push(u); closed.push(v); } }
    }
    // the attackers without it, set up in the zone: moving, or standing on a mark?
    for (let k = 5; k < S.length; k += 5) {
      if (S[k].puck[0] * d < 40 || S[k].c < 0) continue;
      for (const q of S[k].p) { if (sideOf(q.r) !== P.side || q.r === S[k].c || ch.roles[q.r].kind === "G") continue; const w = S[k - 5].p.find((z) => z.r === q.r); if (!w) continue; offN++; if (Math.hypot(q.x - w.x, q.y - w.y) / 0.5 < 3) offStill++; }
    }
  }
}

const n = GAMES.length, r1 = (x: number) => Math.round(x * 10) / 10, pc = (a: number, b: number) => `${Math.round((100 * a) / Math.max(1, b))}%`;
const spread = (xs: number[], u: string) => `median ${r1(quant(xs, 0.5))}${u}, mean ${r1(mean(xs))}${u}, a tenth over ${r1(quant(xs, 0.9))}${u}`;
const lines = [
  `Results fingerprint (events, shooters, times, scores): ${results.digest("hex").slice(0, 16)}`,
  `${n} games, ${r1(possessions / n)} possessions and ${r1(shots / n)} shot attempts a game`,
  `Carrier into the inner slot: ${r1(slotVisits / n)} times a game, ${r1(slotEmpty / n)} (${pc(slotEmpty, slotVisits)}) with no shot within ${SOON}s`,
  `  what sent him there with no shot: ${Object.entries(byRule).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pc(v, slotEmpty)}`).join(", ")}`,
  `  ...and then skated 28+ ft from the net and moved it: ${r1(leftAndPassed / n)} a game`,
  `Carrier into the whole house (to the top of the circles): ${r1(houseVisits / n)} a game, ${r1(houseEmpty / n)} (${pc(houseEmpty, houseVisits)}) with no shot`,
  `Carrier through the net's footprint: ${r1(throughNet / n)} frames a game`,
  `Hold, all: ${spread(holds, "s")}`, `Hold, in the zone: ${spread(zoneHolds, "s")}`, `Carry distance: ${spread(dists, "ft")}`,
  `Passes: ${r1(passes / n)} times a game it goes from one man to a mate (passes, and loose pucks picked up; play-gap.ts counts the passes); before a possession’s shot, it changes hands: ${spread(passesBefore, "")}, none at all ${pc(passesBefore.filter((x) => !x).length, passesBefore.length)}`,
  `Nearest checker to the carrier in the zone: ${spread(gaps, "ft")}; when he moves it: ${spread(passGap, "ft")}`,
  `Sharp turns by a carrier in the zone: ${r1(turned / n)} a game, ${pc(turned - turnedPressed, turned)} with nobody within 8 ft`,
  `Defending: a man home in front of the net ${pc(homeOk, homeN)} of the time; attackers in the house with a checker within 8 ft: ${pc(houseOk, houseN)}; a man who gets it in space: nearest checker ${r1(mean(opened))}ft away, a second later ${r1(mean(closed))}ft`,
  `Attackers without the puck standing still in the zone: ${pc(offStill, offN)} of the time`,
];
console.log(lines.join("\n"));
fs.writeFileSync(`${out}/numbers.txt`, lines.join("\n") + "\n");

// ---- the pictures (each an HTML page of SVG; the attack always goes right) ----------------------------
const X = (x: number) => (x - 10) * 4, Y = (y: number) => (42.5 - y) * 4; // feet to pixels: from just outside the far blue line to the end boards
const rink = `<path d="M0 0H${X(72)}A112 112 0 0 1 ${X(100)} 112V${340 - 112}A112 112 0 0 1 ${X(72)} 340H0Z" fill="#f7fafc" stroke="#34414c" stroke-width="2"/><path d="M${X(25)} 0V340" stroke="#2456a6" stroke-width="4"/><path d="M${X(89)} 14V326" stroke="#c23b3b" stroke-width="1.5"/>${[22, -22].map((y) => `<circle cx="${X(69)}" cy="${Y(y)}" r="60" fill="none" stroke="#e3a5a5"/><circle cx="${X(69)}" cy="${Y(y)}" r="4" fill="#c23b3b"/>`).join("")}<path d="M${X(89)} ${Y(3)}L${X(69)} ${Y(22)}H${X(54)}V${Y(-22)}H${X(69)}L${X(89)} ${Y(-3)}Z" fill="#f2c14e22" stroke="#d9a520" stroke-dasharray="5 4"/><rect x="${X(89)}" y="${Y(3)}" width="14" height="24" fill="#fff" stroke="#c23b3b" stroke-width="2"/>`;
const page = (body: string, w: number) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#fff;font:15px system-ui;color:#18212a;width:${w}px}h1{font-size:20px;margin:0 0 4px}p{margin:0 0 12px}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}figcaption{font-size:14px;margin-top:2px}figure{margin:0}svg{width:100%;display:block}</style>${body}`;
drawn.forEach((P, n) => {
  // from when it nears their blue line (or the last ten seconds, if that's more)
  const S = P.snaps.slice(Math.max(0, Math.min(P.snaps.length - 100, P.snaps.findIndex((s) => s.puck[0] * P.d > 8)))), d = P.d, N = 12, roles = P.roles;
  const panels = Array.from({ length: N }, (_, i) => {
    const k = Math.round((i * (S.length - 1)) / (N - 1)), s = S[k];
    // turned so the attack goes right
    const at = (x: number, y: number) => [X(x * d), Y(y * d)] as const;
    const trail = S.slice(0, k + 1).map((q) => at(q.puck[0], q.puck[1]).join(",")).join(" ");
    const men = s.p.filter((q) => roles[q.r].side !== "ref" && q.x * d > 8).map((q) => { const [cx, cy] = at(q.x, q.y), mine = roles[q.r].side === P.side; return `<circle cx="${cx}" cy="${cy}" r="11" fill="${q.r === s.c ? "#e8590c" : mine ? "#1c4e9c" : "#fff"}" stroke="${mine ? "#1c4e9c" : "#5b6670"}" stroke-width="2"/><text x="${cx}" y="${cy + 4}" font-size="11" text-anchor="middle" fill="${mine ? "#fff" : "#38434d"}">${roles[q.r].g ? "G" : roles[q.r].n}</text>`; }).join("");
    const [px, py] = at(s.puck[0], s.puck[1]);
    return `<figure><svg viewBox="0 0 364 342">${rink}<polyline points="${trail}" fill="none" stroke="#e8590c" stroke-width="2.5" opacity=".65"/>${men}<circle cx="${px}" cy="${py}" r="4.5" fill="#000"/></svg><figcaption>${(s.t - S[0].t).toFixed(1)}s, ${s.c < 0 ? s.why ? `(${s.why})` : "puck loose or on its way" : `#${roles[s.c].n} ${s.why ?? (s.rule === "set-play loop" ? "gets it" : s.rule)}`}</figcaption></figure>`;
  });
  const shot = P.shots.length ? `shot at ${(P.shots[0] - S[0].t).toFixed(1)}s` : "no shot";
  fs.writeFileSync(`${out}/play-${n + 1}.html`, page(`<h1>${label}: ${P.game}, ${Math.floor(P.start / 60)}:${String(Math.floor(P.start % 60)).padStart(2, "0")} into the show (${shot})</h1><p>Orange: the carrier and the puck’s path. Blue: his team. White: the defenders. Dashed: the prime scoring area.</p><div class="g">${panels.join("")}</div>`, 1500));
});
const top = Math.max(...heat.values());
const cells = [...heat].map(([k, v]) => { const [cx, cy] = k.split(",").map(Number); return `<rect x="${X(cx * 3)}" y="${Y(cy * 3 - 45 + 3)}" width="12" height="12" fill="#c92a2a" opacity="${Math.min(1, Math.sqrt(v / top)).toFixed(2)}"/>`; }).join("");
fs.writeFileSync(`${out}/heat.html`, page(`<h1>Where the puck carrier is in the attacking zone (${n} games)</h1><p>Darker red: more time. Dashed: the prime scoring area.</p><svg viewBox="0 0 364 342" style="width:760px">${rink}${cells}</svg>`, 800));
fs.writeFileSync(`${out}/numbers.json`, JSON.stringify({ slotVisits: slotVisits / n, slotEmpty: slotEmpty / n, byRule, holds: [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => quant(holds, q)), zoneHolds: [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => quant(zoneHolds, q)) }));
console.log(`${examples.length} plays like that; pages in ${out}`);
