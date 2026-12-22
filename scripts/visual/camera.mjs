/**
 * How the game's cameras move: plays a stretch of each scene at 30 frames a second and measures how smooth the pan and zoom
 * are, how often the puck is out of the picture, and how often a man near the lens is in the way.
 *
 *   node scripts/visual/camera.mjs [--build public/unity] [--arenas TOR,NYR,CGY] [--cams broadcast,ice,close,director] [--from 10] [--secs 60]
 */
import { open } from "./browser.mjs";
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const from = +opt("from", 10), secs = +opt("secs", 60), HZ = 30, rows = [];
const q = (l, p) => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(p * (s.length - 1))] ?? 0; };
async function one(arena, cam) {
  const b = await open({ build: opt("build", "public/unity"), w: 640, h: 360, flags: ["--use-angle=d3d11", "--disable-frame-rate-limit", "--disable-gpu-vsync"] });
  try {
    await b.run("A.boot()"); await b.run(`A.send("Audit","fps|-1"); A.send("SetCamera","${cam}"); A.load("${arena}")`);
    await b.run(`A.send("Audit","step|${1 / HZ}"); A.send("SetCamera","${cam}"); A.send("Audit","cam"); A.until(${from}, ${from - 3}, 1)`);
    await b.run(`A.send("Audit","watch|1"); A.until(${from + secs}, ${from}, 1)`);
    const L = b.logs.filter((l) => l.startsWith("CAM ")).map((l) => l.split(" ").slice(1).map(Number));
    const d = (k) => L.slice(1).map((r, i) => (r[k] - L[i][k]) * HZ), acc = (v) => v.slice(1).map((x, i) => Math.abs(x - v[i]) * HZ), turns = (v, least) => { let n = 0, s = 0; for (const x of v) if (Math.abs(x) > least) { const g = Math.sign(x); if (s && g !== s) n++; s = g; } return n; };
    const yaw = d(4), zoom = d(6), px = d(1), out = L.filter((r) => r[7] < 0 || r[7] > 1 || r[8] < 0 || r[8] > 1).length, edge = L.filter((r) => r[7] < 0.08 || r[7] > 0.92).length, pct = (n) => +(100 * n / L.length).toFixed(1);
    rows.push({ arena, cam, frames: L.length, "slide accel p95": +q(acc(px), 0.95).toFixed(1), "turn accel p95": +q(acc(yaw), 0.95).toFixed(1), "zoom changes/min": +(turns(zoom, 0.15) / secs * 60).toFixed(1), "puck out %": pct(out), "at the edge %": pct(edge), "puck hidden %": pct(L.filter((r) => r[10]).length), "man fills >15% %": pct(L.filter((r) => r[9] > 0.15).length) });
    const bad = b.logs.filter((l) => /EXCEPTION|rror/.test(l)); if (bad.length) console.log(arena, cam, bad.slice(0, 3));
  } finally { await b.close(); }
}
const queue = opt("arenas", "TOR,NYR,CGY").split(",").flatMap((a) => opt("cams", "broadcast,ice,close,director").split(",").map((c) => [a, c]));
await Promise.all([0, 1, 2].map(async () => { for (let j; (j = queue.shift()); ) await one(...j).catch((e) => { console.error(j, e.message); process.exitCode = 1; }); }));
console.table(rows.sort((a, b) => (a.cam + a.arena).localeCompare(b.cam + b.arena)));
process.exit();
