/**
 * Cuts the club logos out of one picture of all 32 on white and lifts each off its white background.
 * The results go in public/logos, and scripts/visual/logos.mjs draws the sharp ones from them. The places below are for the picture the user
 * supplied on Dec 22, 2026 (849 by 810).
 *
 *   node scripts/visual/logo-sheet.mjs sheet.png outdir [check.png]
 *
 * White that the edge of the picture can reach is background; white closed in by the logo is the logo's own, unless the club's old
 * file in public/logos is see-through there. A pixel on the outline is a mix of the logo's colour and white, so its colour is
 * worked back out and the rest becomes transparency. The little (R) and TM marks are left out.
 */
import fs from "node:fs";
import path from "node:path";
import { page } from "./page.mjs";
const [sheet, out, check] = process.argv.slice(2), ROOT = path.resolve(import.meta.dirname, "../..");
const X = [105, 233, 361, 490, 618, 747], Y = [213, 320, 427, 535, 641, 748];
const ROWS = ["BOS BUF DET FLA MTL OTT", "TBL TOR CAR CBJ NJD NYI", "NYR PHI - - PIT WSH", "CHI COL - - DAL MIN", "NSH STL UTA WPG ANA CGY", "EDM LAK SJS SEA VAN VGK"].map((r) => r.split(" "));

// where each (R) or TM is in its 122 by 96 cut; a third number: a box that far each way, for one that touches the logo
const MARK = { BUF: [88, 80], FLA: [71, 84], MTL: [102, 72], OTT: [99, 75], TBL: [91, 69], CAR: [95, 64], CBJ: [88, 69], NJD: [83, 74], NYI: [90, 77], NYR: [94, 81], PIT: [65, 81], WSH: [104, 49], CHI: [94, 63], COL: [102, 52], DAL: [74, 79], MIN: [68, 75], NSH: [73, 73], STL: [58, 81], UTA: [89, 74], CGY: [53, 83], EDM: [90, 77], SEA: [79, 81], VAN: [98, 74], VGK: [72, 82],
  BOS: [86, 80, 2], PHI: [56, 70, 2], DET: [63, 71, 2], ANA: [66, 83, 2], LAK: [77, 72, 3], SJS: [63, 83, 2] };

async function cut(src, old, cx, cy, mark, clear, full) {
  const load = async (u) => { const i = new Image(); i.src = u; await i.decode(); return i; }, cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const im = (window.sheet ??= await load(src)), W = 122, H = 96, c = cv(W, H), g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); g.drawImage(im, cx - W / 2, cy - H / 2, W, H, 0, 0, W, H);
  const I = g.getImageData(0, 0, W, H), d = I.data, N = W * H, dark = (i) => 255 - Math.min(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
  // the pieces of ink; the small ones at the lower right are (R) and TM
  const id = new Int32Array(N).fill(-1), pieces = [];
  for (let s = 0; s < N; s++) if (id[s] < 0 && dark(s) > 70) { const p = { n: 0, x0: W, x1: 0, y0: H, y1: 0, ink: 0 }, q = [s]; id[s] = pieces.length; while (q.length) { const i = q.pop(), x = i % W, y = (i / W) | 0; p.n++; p.ink = Math.max(p.ink, dark(i)); p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y); for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v, j = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && id[j] < 0 && dark(j) > 70) { id[j] = pieces.length; q.push(j); } } } pieces.push(p); }
  const gone = []; if (window.LIST) return pieces.filter((p) => p.n < 45 && p.x1 - p.x0 < 9 && p.y1 - p.y0 < 9).map((p) => [Math.round((p.x0 + p.x1) / 2), Math.round((p.y0 + p.y1) / 2), p.n].join("/")).join(" ");
  if (mark?.[2]) { gone.push("box"); for (let y = mark[1] - mark[2]; y <= mark[1] + mark[2]; y++) for (let x = mark[0] - mark[2]; x <= mark[0] + mark[2]; x++) d.fill(255, (y * W + x) * 4, (y * W + x) * 4 + 3); }
  else if (mark) for (const [k, p] of pieces.entries()) if (Math.hypot((p.x0 + p.x1) / 2 - mark[0], (p.y0 + p.y1) / 2 - mark[1]) < 5 && p.n < 45) { gone.push(p.n); for (let y = Math.max(0, p.y0 - 2); y <= Math.min(H - 1, p.y1 + 2); y++) for (let x = Math.max(0, p.x0 - 2); x <= Math.min(W - 1, p.x1 + 2); x++) if (id[y * W + x] < 0 || id[y * W + x] === k) d.fill(255, (y * W + x) * 4, (y * W + x) * 4 + 3); }
  let x0 = W, x1 = 0, y0 = H, y1 = 0; for (let i = 0; i < N; i++) if (dark(i) > 30) { const x = i % W, y = (i / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // the old file laid over it, to ask it which white is the logo's
  const o = await load(old), oc = cv(o.width, o.height), og = oc.getContext("2d"); og.drawImage(o, 0, 0); const od = og.getImageData(0, 0, o.width, o.height).data; let a0 = o.width, a1 = 0, b0 = o.height, b1 = 0; for (let i = 0; i < o.width * o.height; i++) if (od[i * 4 + 3] > 90) { const x = i % o.width, y = (i / o.width) | 0; a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); }
  const was = (x, y) => { const u = Math.round(a0 + ((x - x0) / (x1 - x0)) * (a1 - a0)), v = Math.round(b0 + ((y - y0) / (y1 - y0)) * (b1 - b0)); return u < 0 || v < 0 || u >= o.width || v >= o.height ? 0 : od[(v * o.width + u) * 4 + 3]; };
  const white = (i) => dark(i) < 14, back = new Uint8Array(N), seen = new Uint8Array(N), flood = (from, mark) => { const q = [from], all = []; seen[from] = 1; while (q.length) { const i = q.pop(), x = i % W, y = (i / W) | 0; all.push(i); for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + u, Y = y + v, j = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && !seen[j] && white(j)) { seen[j] = 1; q.push(j); } } } if (mark(all)) for (const i of all) back[i] = 1; };
  const share = []; flood(0, () => true); for (let s = 0; s < N; s++) if (!seen[s] && white(s)) flood(s, (all) => { const m = all.reduce((t, i) => t + was(i % W, (i / W) | 0), 0) / all.length; if (all.length > 5) share.push([s % W - x0, ((s / W) | 0) - y0, all.length, Math.round(m)]); return m < 110 || clear; });
  // (Tampa Bay's oval is open at one end, so the edge can reach into it: the old file says it's white)
  if (full) for (let i = 0; i < N; i++) { const x = i % W, y = (i / W) | 0; if (back[i] && [-2, 0, 2].every((v) => [-2, 0, 2].every((u) => was(x + u, y + v) > 250))) back[i] = 0; }
  // the outline: next to background and paler than the logo just inside it
  const at = (i) => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], res = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) {
    const x = i % W, y = (i / W) | 0; if (back[i]) continue; let c = at(i), a = 1, near = clear; // (Washington has no white of its own)
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const j = (y + v) * W + x + u; if (x + u < 0 || x + u >= W || y + v < 0 || y + v >= H || back[j]) near = true; }
    if (near) { // the solid colour behind it: of the pixels up to two away, the one farthest from white
      let best = i; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) { const X = x + u, Y = y + v, j = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && !back[j]) { const far = (k) => { const p = at(k), q = c; const n = Math.hypot(...p.map((t) => 255 - t)), m = Math.hypot(...q.map((t) => 255 - t)); const dot = p.reduce((s, t, k2) => s + (255 - t) * (255 - q[k2]), 0) / (n * m + 1e-6); return dot > (m < 110 ? 0.75 : 0.97) ? n : 0; }; if (far(j) > far(best)) best = j; } }
      const p = at(best), n = p.reduce((s, t) => s + (255 - t) ** 2, 0), m = p.reduce((s, t, k) => s + (255 - t) * (255 - c[k]), 0); a = Math.min(1, m / (n + 1e-6)); if (a > 0.92) a = 1; else c = p;
    }
    res.set([...c, Math.round(a * 255)], i * 4);
  }
  const w = x1 - x0 + 3, h = y1 - y0 + 3, S = Math.max(w, h), r = cv(S, S); I.data.set(res); g.putImageData(I, 0, 0); r.getContext("2d").drawImage(c, x0 - 1, y0 - 1, w, h, (S - w) >> 1, (S - h) >> 1, w, h);
  return { url: r.toDataURL("image/png"), w, h, gone, share };
}

const png = (f) => "data:image/png;base64," + fs.readFileSync(f).toString("base64"), p = await page(`<!doctype html><body style="margin:0;background:linear-gradient(90deg,#d8433c 50%,#223 50%)">`, 1560, 1040), done = [];
fs.mkdirSync(out, { recursive: true });
await p.run(`window.cut = ${cut}; window.LIST = ${!!process.env.LIST}; window.SRC = ${JSON.stringify(png(sheet))}; 1`);
for (const [j, row] of ROWS.entries()) for (const [i, t] of row.entries()) if (t !== "-") { const r = await p.run(`cut(SRC, ${JSON.stringify(png(path.join(ROOT, "public/logos", t + ".png")))}, ${X[i]}, ${Y[j]}, ${JSON.stringify(MARK[t] ?? null)}, ${t === "WSH"}, ${t === "TBL"})`); if (process.env.LIST) { console.log(t, r); continue; }; fs.writeFileSync(path.join(out, t + ".png"), Buffer.from(r.url.split(",")[1], "base64")); done.push(r.url); console.log(t, `${r.w}x${r.h}`, "marks left out", JSON.stringify(r.gone), "white inside [x, y, size, old alpha]", JSON.stringify(r.share)); }
if (check) { await p.run(`document.body.innerHTML = ${JSON.stringify(done.map((u) => `<img src="${u}" style="width:195px;height:173px;object-fit:contain;image-rendering:pixelated">`).join(""))}; Promise.all([...document.images].map((i) => i.decode()))`); fs.writeFileSync(check, await p.shot()); }
await p.close();
