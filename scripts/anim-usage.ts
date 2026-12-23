/**
 * How often each animation is on screen in the 3D view, and clips of real plays to render as contact sheets.
 *
 * Run:  node --import tsx scripts/anim-usage.ts
 * It plays six games through the position layer and prints, a game: the player-seconds spent in each way of skating and
 * each action (all over the ice, and within 25 feet of the puck, where people look), and how many times each happens. The
 * ways of skating are told apart by the rules ModelSkater.cs uses. The clips go to unity/Logs/clips/*.json, for
 * Nhl3D.PoseRender.Sheets (unity/Assets/Editor/PoseRender.cs) to play.
 */
import fs from "node:fs";
const { LEAGUE } = await import("../src/ui/league.ts");
const { buildSimTeam } = await import("../src/engine/roster.ts");
const { simulateGame } = await import("../src/engine/sim/engine.ts");
const { Choreographer, Act } = await import("../src/engine/choreo/choreo.ts");
type Frame = import("../src/engine/choreo/choreo.ts").Frame;

const byId = new Map(LEAGUE.players.map((p) => [p.id, p]));
const info = (id: number) => { const p = byId.get(id); if (!p) return undefined; const s = p.skater; return { pos: p.pos, skating: s ? (s.speed + s.acceleration + s.agility) / 3 : 60, name: p.name, number: p.jersey ?? null }; };
const team = (tri: string) => buildSimTeam(LEAGUE.players, LEAGUE.teams.find((t) => t.tri === tri)!);
const GAMES: [string, string, number][] = [["TOR", "MTL", 11], ["EDM", "CGY", 22], ["NYR", "BOS", 33], ["COL", "DAL", 44], ["TOR", "MTL", 111], ["EDM", "CGY", 122]];
const ACT = Object.fromEntries(Object.entries(Act).map(([k, v]) => [v, k])) as Record<number, string>;

interface Use { all: number; near: number; times: number }
const use = new Map<string, Use>();
const add = (k: string, near: boolean, began: boolean) => { const u = use.get(k) ?? { all: 0, near: 0, times: 0 }; u.all += 0.1; if (near) u.near += 0.1; if (began) u.times++; use.set(k, u); };
const count: Record<string, number> = {};
const bump = (k: string) => { count[k] = (count[k] ?? 0) + 1; };

/** The clips wanted, a name and how many: each is the first ones found, spread over the games. */
const WANT: Record<string, number> = { knocked: 3, Beaten: 2, hit: 2, stop: 2, pivot: 1, crossover: 2, "pass-receive": 2, Slap: 3, "one-timer": 6, Shoot: 2, Backhand: 3, Tip: 4, Deke: 2, DekeR: 2, Poke: 1, Save: 6, Faceoff: 1, Celebrate: 3, battle: 1, block: 3, bench: 1, box: 1, "box-out": 1, Fight: 1, Down: 3, carry: 2, "linesman-drop": 1, "ref-skate": 2, "ref-back": 2, "lines-skate": 1, "ref-stand": 1, SigGoal: 1, SigArm: 1, SigIcing: 1, SigOffside: 1, SigTrip: 1, SigHook: 1, SigSlash: 1, SigHigh: 1, SigInterfere: 1, SigWashout: 1, scrum: 1 };
const LEN: Record<string, [number, number]> = { Deke: [0.3, 1.2], DekeR: [0.3, 1.2], knocked: [0.8, 1.2], hit: [0.8, 1.2], stop: [0.6, 1.2], pivot: [0.5, 1.2], crossover: [0.5, 1.2], "pass-receive": [0.5, 1.5], Slap: [0.1, 1.8], "one-timer": [1.2, 0.9], Shoot: [0.2, 1.3], Backhand: [0.4, 1.3], Save: [0.5, 1.6], Beaten: [0.5, 1.8], Faceoff: [0.8, 3], Celebrate: [0.5, 6], Fight: [1, 3], Down: [0.6, 3.2], bench: [-2, 6.5], box: [2, 5], "box-out": [3.5, 2.5], "linesman-drop": [2.5, 0.8], scrum: [0.5, 2.5], carry: [0, 2], "ref-skate": [0.5, 3.5], "ref-back": [1, 3], "lines-skate": [0.5, 3.5], "ref-stand": [1.5, 3.5], SigGoal: [1, 3.5], SigArm: [1, 4.5], SigIcing: [2.8, 2.8], SigOffside: [1.5, 2.5], SigTrip: [3, 3.5], SigHook: [3, 3.5], SigSlash: [3, 3.5], SigHigh: [3, 3.5], SigInterfere: [3, 3.5], SigWashout: [1, 3.5] };
const got: Record<string, number> = {};
const outDir = process.argv[2] ?? "unity/Logs/clips";
fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true });

for (const [h, a, seed] of GAMES) {
  const res = simulateGame(team(h), team(a), seed);
  const ch = new Choreographer({ home: h, away: a, events: res.events, info });
  const frames: Frame[] = [];
  for (let t = 60; ; t += 60) { const f = ch.advanceTo(t); frames.push(...f); if (t > ch.length + 60) break; }
  const roles = ch.roles;
  const found: { k: string; i: number; role: number }[] = [];
  const perGame: Record<string, number> = {};
  const clip = (k: string, i: number, role: number) => { if (!(k in WANT) || (got[k] ?? 0) + (perGame[k] ?? 0) >= WANT[k] || (perGame[k] ?? 0) >= 1) return; perGame[k] = 1; found.push({ k, i, role }); };
  const was = new Map<number, { x: number; y: number; sp: number; dir: number; acc: number; turn: number; way: string; act: number; stopT: number; back: boolean; since: number }>();
  let lastC = -1, lastCt = -9;
  const places = frames.map((f) => { const m = new Map<number, [number, number]>(); for (let q = 0; q < f.p.length; q += 5) m.set(f.p[q], [f.p[q + 1], f.p[q + 2]]); return m; });
  frames.forEach((f, i) => {
    const inPlay = !f.cut;
    if (f.c >= 0) { if (f.c !== lastC && lastC >= 0 && roles[f.c].team === roles[lastC].team && f.t - lastCt > 0.15) { bump("receives a pass"); if (f.t > 40) clip("pass-receive", i, f.c); } lastC = f.c; lastCt = f.t; }
    // through the door of the penalty box, in and out
    if (i > 400) for (const [r, w] of was) if (w.act === Act.Box) { const now = places[i].has(r), then = places[i - 1].has(r); if (then && !now) clip("box", i, r); else if (now && !then) clip("box-out", i, r); }
    for (let q = 0; q < f.p.length; q += 5) {
      const r = f.p[q], x = f.p[q + 1], y = f.p[q + 2], act = f.p[q + 4], role = roles[r];
      const w = was.get(r);
      // his velocity on the curve Timeline.cs draws through the frames: from the one before to the one after
      const p0 = places[i - 1]?.get(r) ?? [x, y], p1 = places[i + 1]?.get(r) ?? [x, y];
      const dx = w ? (p1[0] - p0[0]) / 0.2 : 0, dy = w ? (p1[1] - p0[1]) / 0.2 : 0;
      let sp = Math.hypot(dx, dy); if (sp > 45) sp = 0; // a jump
      sp = w ? w.sp + (sp - w.sp) * 0.56 : sp; // smoothed as ModelSkater does
      const dir = sp > 2 ? Math.atan2(dy, dx) : w?.dir ?? 0;
      const acc = w ? w.acc + ((sp - w.sp) / 0.1 - w.acc) * 0.33 : 0;
      let dd = dir - (w?.dir ?? dir); dd = ((dd + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const turn = w ? w.turn + (((dd * 180) / Math.PI) / 0.1 - w.turn) * 0.33 : 0;
      const px = f.puck[0] - x, py = f.puck[1] - y, pd = Math.hypot(px, py), near = pd < 25, has = f.c === r;
      const dot = sp > 0.1 && pd > 2 ? (dx * px + dy * py) / (Math.hypot(dx, dy) * pd || 1) : 0;
      const skater = role.kind === "F" || role.kind === "D";
      let back = w?.back ?? false;
      if (skater) { if (!has && sp > 3 && sp < 26 && dot < -0.35) back = true; else if (has || sp < 2 || dot > -0.1) back = false; }
      let stopT = Math.max(0, (w?.stopT ?? 0) - 0.1);
      let slowest = 99; // over the next 0.7 s: a stop, or only easing off?
      for (let j = i + 1; j <= i + 7 && j < frames.length && !frames[j].cut; j++) { const b0 = places[j - 1].get(r), b1 = places[j].get(r); if (!b0 || !b1) break; slowest = Math.min(slowest, Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) / 0.1); }
      if (skater && stopT <= 0 && acc < -14 && sp > 15 && slowest < 4) stopT = 0.9;
      if (sp < 2.5) stopT = 0;
      const who = role.kind === "G" ? "goalie" : skater ? "skater" : "official";
      let way: string;
      if (!skater) way = sp < 2 ? "set" : role.kind === "G" ? "moving" : "skating";
      else if (stopT > 0) way = "hockey stop";
      else if (sp < 2) way = "standing";
      else if (back) way = "backward";
      else if (Math.abs(turn) > 55 && sp > 6) way = "crossover turn";
      else if (acc > 8 && sp < 15) way = "quick start";
      else if (sp < 6 || acc < -5) way = "gliding";
      else if (Math.abs(turn) > 25) way = "wide turn";
      else way = sp > 18 ? "stride, fast" : "stride, easy";
      const special = act > 1;
      const k = special ? `${who}: ${ACT[act]}` : `${who}: ${way}${has ? " (with the puck)" : ""}`;
      const key = special ? ACT[act] : way;
      const began = w?.way !== key;
      add(k, near, began);
      const calm = w && i > 400 && i + 40 < frames.length && inPlay;
      if (calm && began && near) {
        if (special && skater && act === Act.Check) { const both = [...Array(f.p.length / 5).keys()].filter((n) => f.p[n * 5 + 4] === Act.Check).length; clip(both > 1 ? "battle" : "hit", i, r); }
        else if (special && act !== Act.Celebrate) clip(act === Act.Bench ? "bench" : act === Act.Box ? "to the box" : act === Act.Hit ? "knocked" : act === Act.Save && skater ? "blocks" : ACT[act], i, r);
        else if (way === "hockey stop") clip("stop", i, r);
        else if (way === "backward" && sp > 10) clip("pivot", i, r);
        else if (way === "crossover turn" && sp > 14) clip("crossover", i, r);
        else if (has && way.startsWith("stride")) clip("carry", i, r);
      }
      if (began && act >= Act.SigGoal) clip(ACT[act], i, r);
      // the officials, wherever they are: one of them getting going, one coming to a stand
      if (calm && began && !special && !skater && role.kind !== "G" && pd < 90) clip(way === "skating" ? (dot < -0.4 ? "ref-back" : role.kind === "ref" ? "ref-skate" : "lines-skate") : "ref-stand", i, r);
      was.set(r, { x, y, sp, dir, acc, turn, way: key, act, stopT, back, since: 0 });
    }
  });
  const at = (t: number) => { let lo = 0, hi = frames.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (frames[m].t < t) lo = m + 1; else hi = m; } return lo; };
  const roleOf = (id: number) => roles.findIndex((r) => r.id === id);
  for (const e of res.events) {
    if (e.type === "shot" || e.type === "goal") {
      // straight off a pass: a mate had it last, a way off, and the shooter never stopped it
      const r = roleOf(e.type === "goal" ? e.scorer : e.shooter), i = at(ch.showTime(e)! - 0.05);
      let m = i; while (m > 0 && i - m < 10 && frames[m].c < 0) m--;
      const him = places[i]?.get(r), pass = i - m > 1 && frames[m].c >= 0 && frames[m].c !== r && roles[frames[m].c].team === roles[r]?.team && !!him && Math.hypot(frames[m].puck[0] - him[0], frames[m].puck[1] - him[1]) > 9;
      const tag = frames[Math.min(i + 1, frames.length - 1)].p; let hit = false; for (let q = 0; q < tag.length; q += 5) if (tag[q] === r && tag[q + 4] === Act.Slap) hit = true;
      if (pass && hit) { bump("one-timer"); clip("one-timer", i, r); }
      bump(`shot: ${e.shotType ?? "other"}`);
      if (e.type === "shot") bump(`result: ${e.result}`); else { bump("goal"); if (!e.penaltyShot && e.period <= 3) clip("Celebrate", at(ch.showTime(e)! + 0.3), roleOf(e.scorer)); }
      if (e.type === "shot" && e.result === "block" && e.blocker != null) clip("block", at(ch.showTime(e)!), roleOf(e.blocker));
    } else if (e.type === "whistle") bump(`whistle: ${e.reason}`);
    else if (["hit", "faceoff", "penalty", "lineChange", "takeaway"].includes(e.type)) bump(e.type);
    if (e.type === "faceoff") { const t = ch.showTime(e)!; const i = at(t - 1); if (i > 600) { const f = frames[i]; let best = -1, bd = 1e9; for (let q = 0; q < f.p.length; q += 5) if (roles[f.p[q]].kind === "lines") { const d = Math.hypot(f.p[q + 1] - f.puck[0], f.p[q + 2] - f.puck[1]); if (d < bd) { bd = d; best = f.p[q]; } } clip("linesman-drop", at(t), best); } }
  }
  for (const b of (ch as unknown as { brawls: { kind: string; ids: number[]; t0: number }[] }).brawls ?? []) { bump(b.kind); if (b.kind === "scrum") clip("scrum", at(b.t0), roleOf(b.ids[0])); }
  for (const { k, i, role } of found) { const [b, z] = LEN[k] ?? [0.4, 1.2]; save(k, h, a, roles, frames, role, frames[i].t - b, frames[i].t + z); }
}
function save(k: string, h: string, a: string, roles: InstanceType<typeof Choreographer>["roles"], frames: Frame[], role: number, t0: number, t1: number) {
  got[k] = (got[k] ?? 0) + 1;
  fs.writeFileSync(`${outDir}/real-${k.toLowerCase()}-${got[k]}.json`, JSON.stringify({
    name: `real-${k.toLowerCase()}-${got[k]}`, focus: role, t0, t1,
    roles: roles.map((r) => ({ id: r.id, team: r.team === h ? "home" : r.team === a ? "away" : "ref", kind: r.kind, number: r.number ?? -1, name: r.name })),
    frames: frames.filter((f) => f.t > t0 - 1.6 && f.t < t1 + 0.5),
  }));
}
// a fight's rare: the first one these two have, squaring off, in the middle of it and breaking up (not counted in the averages)
for (let seed = 1; seed < 400; seed++) {
  const res = simulateGame(team("BOS"), team("MTL"), seed);
  if (!res.events.some((e) => e.type === "penalty" && e.kind === "fight")) continue;
  const ch = new Choreographer({ home: "BOS", away: "MTL", events: res.events, info }), frames = ch.advanceTo(ch.length + 1), b = ch.brawls.find((x) => x.kind === "fight")!;
  const role = ch.roles.findIndex((r) => r.id === b.ids[0]);
  for (const [t0, t1] of [[b.t0 - 0.5, b.t0 + 3.5], [b.t0 + 5, b.t0 + 7], [b.t1 - 1.8, b.t1 + 5]]) save("Fight", "BOS", "MTL", ch.roles, frames, role, t0, t1);
  console.log(`(a fight: BOS-MTL, seed ${seed}, at ${b.t0.toFixed(0)} s on the show clock)\n`);
  break;
}
// and a scrum's rarer still: coming together, in the middle of it, broken up
for (let seed = 1; seed < 400; seed++) {
  const res = simulateGame(team("CHI"), team("STL"), seed);
  if (!res.events.some((e) => e.type === "penalty" && e.offsetting === true)) continue;
  const ch = new Choreographer({ home: "CHI", away: "STL", events: res.events, info }), frames = ch.advanceTo(ch.length + 1), b = ch.brawls.find((x) => x.kind === "scrum");
  if (!b) continue;
  const role = ch.roles.findIndex((r) => r.id === b.ids[0]);
  for (const [t0, t1] of [[b.t0 - 1.5, b.t0 + 1.5], [b.t0 + 1, b.t0 + 3], [b.t1 - 1.8, b.t1 + 2.5]]) save("scrum", "CHI", "STL", ch.roles, frames, role, t0, t1);
  console.log(`(a scrum: CHI-STL, seed ${seed}, at ${b.t0.toFixed(0)} s on the show clock)\n`);
  break;
}
const n = GAMES.length, f1 = (v: number) => (v / n).toFixed(v / n < 10 ? 1 : 0).padStart(8);
console.log(`a game (average of ${n})                         all ice   near puck    times\n                                             seconds     seconds`);
for (const [k, u] of [...use].sort((p, q) => q[1].near - p[1].near)) console.log(k.padEnd(44), f1(u.all), "  ", f1(u.near), f1(u.times));
console.log("\nin the engine's events, a game");
for (const [k, v] of Object.entries(count).sort((p, q) => q[1] - p[1])) console.log(k.padEnd(44), f1(v));
console.log("\nclips:", Object.entries(got).map(([k, v]) => `${k} ${v}`).join(", "), "\nnone found:", Object.keys(WANT).filter((k) => !got[k]).join(", ") || "-");
