/**
 * The 3D view's audit pictures: the real web build playing the scenes from scenes.ts, stopped at the same moments and seen
 * from the same cameras every run, so any two runs can be laid side by side.
 *
 *   node --import tsx scripts/visual/scenes.ts                        (once: the games)
 *   node scripts/visual/shots.mjs <label> [--build public/unity] [--arenas TOR,NYR] [--only goalie,net] [--full TOR,NYR]
 *
 * Pictures go to .cache/visual/<label>/<ARENA>-<shot>.png (not in git).
 */
import fs from "node:fs";
import path from "node:path";
import { open, ROOT } from "./browser.mjs";
import { kitCode } from "./kits.mjs";
const KITS = await kitCode(); // (what the clubs are wearing, drawn by the app's own code)

const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const label = args[0] ?? "now", only = opt("only", "").split(",").filter(Boolean);
const FULL = opt("full", "TOR").split(","), arenas = opt("arenas", "TOR,NYR,CGY,SEA,DET,WPG").split(",");
const out = path.join(ROOT, ".cache/visual", label);
const HW = 42.5, HL = 100;

const men = (f, roles) => { const o = []; for (let i = 0; i < f.p.length; i += 5) o.push({ r: f.p[i], x: f.p[i + 1], z: f.p[i + 2], h: f.p[i + 3] * Math.PI / 180, act: f.p[i + 4], ...roles[f.p[i]] }); return o; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const face = (m) => [Math.cos(m.h), Math.sin(m.h)];
/** A camera `d` feet from a man, `turn` degrees round from straight in front of him, `up` high, looking at height `at`. */
const near = (m, d, turn, up, at, fov) => { const a = m.h + turn * Math.PI / 180; return [m.x + Math.cos(a) * d, up, m.z + Math.sin(a) * d, m.x, at, m.z, fov]; };

/** The moments worth stopping at, found in the frames themselves. */
function moments(scene) {
  const { frames, setup: { roles }, goalAt } = scene;
  const first = (from, ok) => { for (const f of frames) if (f.t >= from) { const m = men(f, roles), v = ok(f, m); if (v) return { t: f.t, f, m, who: v === true ? null : v }; } return null; };
  const alone = (x, m, d) => m.every((o) => o === x || dist(o, x) > d);
  const live = first(20, (f, m) => f.c >= 0 && (() => { const c = m.find((x) => x.r === f.c); return c && c.team === "home" && c.kind !== "G" && c.act <= 1 && alone(c, m, 9) && Math.abs(c.z) < 22 && Math.abs(c.x) < 70 && c; })());
  const away = first(24, (f, m) => f.c >= 0 && (() => { const c = m.find((x) => x.r === f.c); return c && c.team === "away" && c.kind !== "G" && c.act <= 1 && alone(c, m, 8) && Math.abs(c.z) < 22 && Math.abs(c.x) < 70 && c; })());
  const zone = first(30, (f, m) => Math.abs(f.puck[0]) > 60 && Math.abs(f.puck[0]) < 84 && f.c >= 0 && m.filter((x) => Math.abs(x.x - f.puck[0]) < 35 && x.kind !== "G").length >= 8);
  const at = (t) => { const f = frames.findLast((x) => x.t <= t); return { t, f, m: men(f, roles) }; };
  return { faceoff: at(1.5), live, away, zone, shot: at(goalAt + 0.4), goal: at((first(goalAt, (f, m) => m.some((x) => x.act === 8))?.t ?? goalAt + 1) + 1), goalAt };
}

/** Every picture: the moment, and the camera (a fixed one, or one of the game's own by name). */
function plan(scene, full) {
  const M = moments(scene), S = [], add = (name, mo, cam) => { if (mo && (!only.length || only.some((o) => name.includes(o)))) S.push({ name, t: mo.t, cam }); };
  add("cam-broadcast-faceoff", M.faceoff, "broadcast");
  for (const c of ["broadcast", "director", "ice", "close"]) add(`cam-${c}`, M.zone, c);
  add("arena-wide", M.zone, [-84, 44, -48, 34, 18, 30, 72]);
  add("arena-end", M.zone, [-HL - 4, 40, 0, 40, 30, 0, 72]);
  add("scoreboard", M.zone, [-60, 22, -70, 0, 62, 0, 48]);
  // the building itself: low and high in the seats, a corner, the suites, and whatever only this one has
  add("stands-low", M.zone, [28, 13, 14, 46, 21, 90, 50]);
  add("stands-high", M.zone, [-10, 74, 20, 40, 88, 170, 48]);
  add("stands-corner", M.zone, [-50, 58, -34, 110, 46, 74, 60]);
  add("suites", M.zone, [0, 44, 60, 14, 46, 110, 40]);
  add("near-side", M.zone, [40, 34, 40, -20, 52, -120, 70]);
  add("own-end", M.zone, [34, 46, 0, 150, 52, 0, 62]);
  add("own-far-end", M.zone, [-34, 46, 0, -150, 52, 0, 62]);
  add("own-corner", M.zone, [60, 32, 8, 118, 34, 62, 40]);
  add("own-far-corner", M.zone, [-60, 80, 10, -160, 92, 110, 44]);
  add("rafters", M.zone, [-30, 60, 0, 40, 112, 14, 80]);
  add("cam-goal-broadcast", M.goal, "broadcast");
  if (!full) return { M, S: S.sort((a, b) => a.t - b.t || (b.name === "goal-light") - (a.name === "goal-light")) };
  add("cam-goal-director", M.goal, "director");
  add("cam-shot-behind-net", M.shot, "net");
  const me = M.live?.who, aw = M.away?.who;
  if (me) {
    add("skater-front", M.live, near(me, 11, 30, 4.6, 3.1, 36));
    add("skater-back", M.live, near(me, 11, 165, 4.8, 3.3, 36));
    add("skater-side", M.live, near(me, 11, 95, 4.2, 3.0, 36));
    add("face", M.live, near(me, 4.4, 20, 5.2, 5.0, 26));
    add("gloves-stick", M.live, near(me, 6, 50, 4.0, 2.9, 34));
    add("stick-blade", M.live, [M.live.f.puck[0] + face(me)[0] * 3 - face(me)[1] * 3, 1.6, M.live.f.puck[1] + face(me)[1] * 3 + face(me)[0] * 3, M.live.f.puck[0], 0.2, M.live.f.puck[1], 34]);
    { const f = face(me), c = [me.x + f[0] * 2.4, me.z + f[1] * 2.4]; add("blade", M.live, [c[0] + f[0] * 3.4 - f[1] * 2, 2.2, c[1] + f[1] * 3.4 + f[0] * 2, c[0], 0.5, c[1], 40]); }
    add("skates", M.live, near(me, 5, 80, 1.3, 0.8, 34));
  }
  if (aw) { add("skater-away-front", M.away, near(aw, 10, 35, 4.6, 3.1, 36)); add("skater-away-back", M.away, near(aw, 10, 160, 4.8, 3.3, 36)); }
  const g = M.zone.m.find((x) => x.kind === "G" && Math.sign(x.x) === Math.sign(M.zone.f.puck[0])) ?? M.zone.m.find((x) => x.kind === "G"), s = Math.sign(g.x);
  add("goalie-front", M.zone, [g.x - s * 11, 4.2, g.z + 4, g.x, 2.6, g.z, 36]);
  add("goalie-mask", M.zone, [g.x - s * 4.6, 4.8, g.z + 1.8, g.x, 4.5, g.z, 28]);
  add("goalie-head", M.zone, [g.x - s * 4, 6.1, g.z + 2.2, g.x, 5.7, g.z, 22]);
  add("goalie-back", M.zone, [s * 100, 7, 7, g.x, 2.4, g.z, 36]);
  add("net-front", M.zone, [-s * 74, 4, 7, -s * 90, 1.9, 0, 36]);
  add("net-side", M.zone, [-s * 89, 3.2, 13, -s * 90.5, 2, 0, 36]);
  const ref = M.zone.m.find((x) => x.kind === "ref") ?? M.zone.m.find((x) => x.team === "ref");
  if (ref) { add("official", M.zone, near(ref, 10, 25, 4.6, 3.1, 36)); add("official-back", M.zone, near(ref, 10, 170, 4.8, 3.1, 36)); }
  const p = M.zone.f.puck; add("puck", M.zone, [p[0] + 2.4, 1.3, p[1] - 2.4, p[0], 0.1, p[1], 30]);
  add("ice-low", M.zone, [-30, 3, 0, 60, 0, 6, 45]);
  add("ice-down", M.zone, [-69, 26, 22.1, -69, 0, 22, 45]);
  add("ice-scratches", M.zone, [-60, 4.5, 10, -52, 0, 16, 40]);
  add("centre-logo", M.zone, [0, 20, -26, 0, 0, 0, 42]);
  add("lines", M.zone, [-10, 9, -20, -30, 0, 4, 45]);
  add("boards", M.zone, [-30, 5, 18, -46, 2.6, HW, 45]);
  add("glass-corner", M.zone, [-60, 5.5, 6, -92, 5, 32, 50]);
  add("benches", M.goal, [-6, 9, 14, -18, 3.6, HW + 4, 46]);
  add("bench-behind", M.goal, [-34, 9, HW + 13, -18, 3, HW + 2, 46]);
  add("penalty-box", M.zone, [2, 9, -14, 8, 3.4, -HW - 4, 46]);
  add("crowd-near", M.zone, [-50, 9, 20, -56, 13, HW + 22, 38]);
  add("crowd-mid", M.zone, [0, 14, -10, 10, 34, HW + 70, 34]);
  add("crowd-goal", M.goal, [-50, 9, 20, -56, 13, HW + 22, 38]);
  add("glass-from-seats", M.zone, [-48, 13, -HW - 14, -40, 1, 6, 48]);
  add("goal-light", M.goal, [M.goal.f.puck[0] > 0 ? 70 : -70, 7, -10, M.goal.f.puck[0] > 0 ? 104 : -104, 9, 0, 40]);
  add("celebration", M.goal, "scorer");
  add("roof", M.zone, [-40, 6, -10, 30, 90, 20, 65]);
  // a man braking hard: the ice spray
  return { M, S: S.sort((a, b) => a.t - b.t || (b.name === "goal-light") - (a.name === "goal-light")) };
}

/** One arena in a browser of its own: a match loaded after another in the same page comes out brighter than the first. */
async function arena(home) {
  const scene = JSON.parse(fs.readFileSync(path.join(ROOT, `.cache/visual/scenes/${fs.existsSync(path.join(ROOT, `.cache/visual/scenes/${home}.json`)) ? home : "TOR"}.json`), "utf8"));
  const began = Date.now(); const { M, S } = plan(scene, FULL.includes(home));
  const b = await open({ build: opt("build", "public/unity"), flags: ["--use-angle=d3d11", "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
  try {
  for (let i = 0; i < 100 && !(await b.run("typeof A !== \"undefined\"")); i++) await new Promise((r) => setTimeout(r, 100));
  await b.run(KITS + "0"); await b.run("A.boot()");
  await b.run(`A.send("Audit","step|0.0166667"); A.send("Audit","fps|-1"); A.load("${home}")`);
  // whatever only this building has, from in front of it (the view says where they are)
  const has = b.logs.map((l) => l.match(/3D has (.*)/)?.[1].split("|")).filter(Boolean);
  for (const [what, ...n] of has) if (!only.length || only.some((o) => `own-${what}`.includes(o))) { const [x, y, z, fx, fz, size] = n.map(Number), d = 12 + size * 1.25; S.push({ name: `own-${what}`, t: M.zone.t, cam: [x + fx * d, y + d * (/coils|gondolas/.test(what) ? -0.45 : 0.22), z + fz * d, x, y, z, 52] }); }
  if (only.length === 0 || only.includes("seats")) console.log(`${home}: ${b.logs.find((l) => l.includes("fans"))}`);
  S.sort((a, b) => a.t - b.t); if (!S.length) return;
  let now = 0, t = -1, goals = false;
  await b.run(`A.send("Hold","")`);
  if (!args.includes("--old")) await b.run(`A.send("SetBoard","2|8:32|14|11|${opt("pp", "")}|${opt("pp", "") && "1:12"}")`); // (--old: a build from before the scoreboard was told these)
  for (const s of S) {
    if (s.t !== t) {
      t = s.t;
      if (goals) await b.run(`A.send("Hold","")`); // (play again after the goal's stoppage)
      if (t - 3 > now) { await b.run(`A.until(${(t - 3).toFixed(2)}, ${now}, 240)`); now = t - 3; }
      const director = S.some((x) => x.t === t && x.cam === "director");
      await b.run(`A.send("SetCamera","${director ? "director" : "broadcast"}"); A.send("Audit","cam")`);
      await b.run(`A.until(${t}, ${now}, 1)`); now = t;
      if (!goals && t > M.goalAt) { goals = true; await b.run(`A.send("Hold","goal"); A.send("SetScore","1|0"); A.frames(20)`); }
    }
    let cam = s.cam;
    if (cam === "net") { const side = Math.sign(M.shot.f.puck[0]); cam = [side * 104, 9, -10, M.shot.f.puck[0], 2, M.shot.f.puck[1], 38]; }
    if (cam === "scorer") { const m = M.goal.m.find((x) => x.act === 8) ?? M.goal.m[0]; cam = near(m, 13, 20, 5, 3.4, 42); }
    if (Array.isArray(cam)) await b.run(`A.send("Audit","cam|${cam.map((v) => v.toFixed(3)).join("|")}"); A.frames(20)`);
    else await b.run(`A.send("SetCamera","${cam}"); A.send("Audit","cam"); A.frames(40)`);
    await b.shot(path.join(out, `${home}-${s.name}.png`));
  }
  console.log(`${home}: ${S.length} pictures in ${((Date.now() - began) / 1000).toFixed(0)} s`);
  const bad = b.logs.filter((l) => /EXCEPTION|rror/.test(l)); if (bad.length) console.log(`${home}, page errors:\n` + bad.slice(0, 5).join("\n"));
  } finally { await b.close(); }
}
// three at a time: more would only fight over the graphics card
const queue = [...arenas];
await Promise.all([0, 1, 2].map(async () => { for (let h; (h = queue.shift()); ) await arena(h).catch((e) => { console.error(h, e); process.exitCode = 1; }); }));
process.exit(); // (a browser that is slow to close would keep this waiting)
