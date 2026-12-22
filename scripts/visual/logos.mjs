/**
 * Sharp logos for the 3D view: redraws public/logos/*.png (75 to 95 pixels across, cut out by logo-sheet.mjs) at 512 as public/logos/hd/*.png.
 *
 *   node scripts/visual/logos.mjs [--sheet file.png] [--only TOR,BOS]
 *
 * Enlarging alone leaves soft edges ten pixels wide. So after it, every edge is pulled tight where it stands (a shock filter: each
 * side of an edge spreads towards the middle of it) while its outline is kept smooth, and the flat colours are made flat again. A
 * file already 256 or more across is only resized. Run it again after changing public/logos.
 */
import fs from "node:fs";
import path from "node:path";
import { page } from "./page.mjs";

const ROOT = path.resolve(import.meta.dirname, "../.."), IN = path.join(ROOT, "public/logos"), OUT = path.join(IN, "hd");
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : ""; };

async function redraw(url) {
  const N = 512, img = new Image(); img.src = url; await img.decode();
  const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const out = cv(N, N), og = out.getContext("2d"); og.imageSmoothingQuality = "high";
  const w = img.width, h = img.height, side = Math.max(w, h), pad = side * 0.03, span = side + pad * 2, X0 = (side - w) / 2 + pad, Y0 = (side - h) / 2 + pad, up = N / span;
  if (w >= 256) { og.drawImage(img, X0 * up, Y0 * up, w * up, h * up); return out.toDataURL("image/png"); }
  const sc = cv(w, h), sg = sc.getContext("2d"); sg.drawImage(img, 0, 0);
  const d = sg.getImageData(0, 0, w, h).data;
  const W = (t) => { const c = [(-t + 2 * t * t - t ** 3) / 2, (2 - 5 * t * t + 3 * t ** 3) / 2, (t + 4 * t * t - 3 * t ** 3) / 2, (-t * t + t ** 3) / 2], b = [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6]; return c.map((v, i) => v * 0.8 + b[i] * 0.2); };
  const blur = (src, sigma) => {
    const R = Math.ceil(sigma * 2.5), k = []; let sum = 0; for (let i = -R; i <= R; i++) { const v = Math.exp(-i * i / 2 / sigma / sigma); k.push(v); sum += v; }
    const a = new Float32Array(N * N), b = new Float32Array(N * N), cl = (v) => (v < 0 ? 0 : v >= N ? N - 1 : v);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let i = -R; i <= R; i++) s += k[i + R] * src[y * N + cl(x + i)]; a[y * N + x] = s / sum; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let i = -R; i <= R; i++) s += k[i + R] * a[cl(y + i) * N + x]; b[y * N + x] = s / sum; }
    return b;
  };
  // the colours carried on past the logo's outline, so that only its shape (the alpha) decides where it ends
  const rgb = new Float32Array(w * h * 3), known = new Uint8Array(w * h);
  // (but not the pale halo the small files carry round the outside)
  const al = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[(y * w + x) * 4 + 3]), around = (x, y, ok) => { for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) if ((u || v) && ok(x + u, y + v)) return true; return false; };
  const edge = (x, y) => around(x, y, (X, Y) => al(X, Y) < 160), inner = (x, y) => al(x, y) > 215 && !edge(x, y);
  const at3 = (x, y) => [0, 1, 2].map((c) => d[(y * w + x) * 4 + c] / 255);
  let deep = 0, all = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (al(x, y) > 215) { all++; if (inner(x, y)) deep++; }
  const halo = (x, y) => { // paler than the logo just behind it, on the way to white
    if (side >= 64 || deep < all * 0.5 || inner(x, y)) return false; // (files this size or more come from logo-sheet.mjs, with none)
    const p = at3(x, y); return around(x, y, (X, Y) => { if (!inner(X, Y)) return false; const q = at3(X, Y), up = [0, 1, 2].map((c) => (p[c] - q[c]) / Math.max(0.05, 1 - q[c])), t = (up[0] + up[1] + up[2]) / 3; return t > 0.08 && Math.max(...up) - Math.min(...up) < 0.3; });
  };
  for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 215 && !halo(i % w, (i / w) | 0)) { known[i] = 1; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = d[i * 4 + c] / 255; }
  for (let go = 0; go < side; go++) {
    const add = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!known[y * w + x]) { let n = 0; const s = [0, 0, 0]; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = x + u, Y = y + v, j = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && known[j]) { const k = u && v ? 0.5 : 1; n += k; for (let c = 0; c < 3; c++) s[c] += k * rgb[j * 3 + c]; } } if (n) add.push([y * w + x, s.map((v) => v / n)]); }
    if (!add.length) break;
    for (const [i, v] of add) { known[i] = 1; for (let c = 0; c < 3; c++) rgb[i * 3 + c] = v[c]; }
  }
  const soft = [];
  const planes = [0, 1, 2, 3].map((c) => {
    const cl = (v, m) => (v < 0 ? 0 : v >= m ? m - 1 : v);
    const at = (x, y) => (c < 3 ? rgb[(cl(y, h) * w + cl(x, w)) * 3 + c] : x < 0 || y < 0 || x >= w || y >= h ? 0 : d[(y * w + x) * 4 + 3] / 255);
    const row = new Float32Array(N * h); let I = new Float32Array(N * N);
    for (let x = 0; x < N; x++) { const u = (x + 0.5) / up - X0 - 0.5, f = Math.floor(u), k = W(u - f); for (let y = 0; y < h; y++) row[y * N + x] = k[0] * at(f - 1, y) + k[1] * at(f, y) + k[2] * at(f + 1, y) + k[3] * at(f + 2, y); }
    for (let y = 0; y < N; y++) { const v = (y + 0.5) / up - Y0 - 0.5, f = Math.floor(v), k = W(v - f); for (let x = 0; x < N; x++) { let s = 0; for (let j = 0; j < 4; j++) { const r = f - 1 + j; if (c < 3) s += k[j] * row[cl(r, h) * N + x]; else if (r >= 0 && r < h) s += k[j] * row[r * N + x]; } I[y * N + x] = Math.min(1, Math.max(0, s)); } }
    soft.push(I.slice());
    const mm = (a, b) => (a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b);
    for (let pass = 0; pass < 3; pass++) {
      const g = blur(I, up * [0.42, 0.3, 0.2][pass]), sgn = new Float32Array(N * N);
      for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x, gx = (g[i + 1] - g[i - 1]) / 2, gy = (g[i + N] - g[i - N]) / 2, xx = g[i + 1] - 2 * g[i] + g[i - 1], yy = g[i + N] - 2 * g[i] + g[i - N], xy = (g[i + N + 1] - g[i + N - 1] - g[i - N + 1] + g[i - N - 1]) / 4; const e = xx * gx * gx + 2 * xy * gx * gy + yy * gy * gy; sgn[i] = e / (Math.abs(e) + 1e-9); }
      for (let it = 0; it < 14; it++) {
        const J = I.slice();
        for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
          const i = y * N + x, a = I[i], r = I[i + 1] - a, l = a - I[i - 1], n = I[i + N] - a, s = a - I[i - N];
          const grad = Math.hypot(mm(r, l), mm(n, s)), fx = (r + l) / 2, fy = (n + s) / 2, q = fx * fx + fy * fy;
          let bend = 0; if (q > 1e-6) { const xx = r - l, yy = n - s, xy = (I[i + N + 1] - I[i + N - 1] - I[i - N + 1] + I[i - N - 1]) / 4; bend = (xx * fy * fy - 2 * xy * fx * fy + yy * fx * fx) / q; }
          J[i] = a - 0.45 * sgn[i] * grad + 0.08 * bend;
        }
        I = J;
      }
    }
    return I;
  });
  // where the detail is too fine to redraw (lettering, sharp points: edges running every way at once), the plain enlargement is
  // kept instead: soft letters read better than blobs
  const g3 = [0, 1, 2, 3].map((c) => (c < 3 ? soft[c].map((v, i) => v * soft[3][i]) : soft[3])), xx = new Float32Array(N * N), yy = new Float32Array(N * N), xy = new Float32Array(N * N);
  for (const g of g3) for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const i = y * N + x, a = g[i + 1] - g[i - 1], b = g[i + N] - g[i - N]; xx[i] += a * a; yy[i] += b * b; xy[i] += a * b; }
  const [bx, by, bz] = [xx, yy, xy].map((v) => blur(v, up * 2)), fine = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const t = bx[i] + by[i], one = Math.hypot(bx[i] - by[i], 2 * bz[i]) / (t + 1e-9), e = t * up * up; fine[i] = Math.min(1, Math.max(0, (0.72 - one) / 0.15)) * Math.min(1, e / 0.25); }
  const keep = blur(fine, up * 0.8);
  for (let c = 0; c < 4; c++) for (let i = 0; i < N * N; i++) planes[c][i] += (soft[c][i] - planes[c][i]) * keep[i];
  // the logo's own flat colours (not the mixes along its edges), and everything close to one of them made exactly it
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), solid = [], pal = [];
  for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 215) solid.push([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]]);
  const mixed = (p) => { for (const A of pal) { if (gap(p, A) < 0.17) return true; for (const B of pal) if (A !== B) { let n = 0, q = 0; for (let k = 0; k < 3; k++) { n += (p[k] - B[k]) * (A[k] - B[k]); q += (A[k] - B[k]) ** 2; } const t = Math.min(1, Math.max(0, n / q)); if (gap(p, A.map((v, k) => v * t + B[k] * (1 - t))) < 0.1) return true; } } return false; };
  while (pal.length < 9) {
    const left = solid.filter((p) => !mixed(p)); let top = [];
    for (const p of left) { const c = left.filter((q) => gap(p, q) < 0.1); if (c.length > top.length) top = c; }
    if (top.length < Math.max(4, solid.length * 0.01)) break;
    pal.push([0, 1, 2].map((k) => top.reduce((s, p) => s + p[k], 0) / top.length));
  }
  for (let i = 0; i < N * N; i++) {
    const c = [planes[0][i], planes[1][i], planes[2][i]]; let b = null, m = 9; for (const q of pal) { const g = gap(c, q); if (g < m) { m = g; b = q; } }
    if (!b) continue; const t = Math.min(1, Math.max(0, (0.42 - m) / 0.14)) * (1 - keep[i]); for (let k = 0; k < 3; k++) planes[k][i] = c[k] + (b[k] - c[k]) * t;
  }
  const o = og.createImageData(N, N);
  const step = (v, n) => Math.round(Math.min(1, Math.max(0, v)) * n) * (255 / n); // (a few levels less, for a much smaller file)
  for (let i = 0; i < N * N; i++) { const a = step(planes[3][i], 15); for (let c = 0; c < 3; c++) o.data[i * 4 + c] = a ? step(planes[c][i], 31) : 0; o.data[i * 4 + 3] = a; }
  og.putImageData(o, 0, 0);
  return out.toDataURL("image/png");
}

const names = fs.readdirSync(IN).filter((f) => f.endsWith(".png") && (!opt("only") || opt("only").split(",").includes(f.slice(0, -4))));
fs.mkdirSync(OUT, { recursive: true });
const done = {}, queue = [...names];
await Promise.all([0, 1, 2, 3].map(async () => {
  const p = await page("<!doctype html>");
  try {
    await p.run(`window.redraw = ${redraw}; 1`);
    for (let f; (f = queue.shift()); ) {
      const src = "data:image/png;base64," + fs.readFileSync(path.join(IN, f)).toString("base64"), hd = await p.run(`redraw(${JSON.stringify(src)})`);
      fs.writeFileSync(path.join(OUT, f), Buffer.from(hd.split(",")[1], "base64")); done[f] = [src, hd];
    }
  } finally { await p.close(); }
}));
console.log(`${names.length} logos, ${(names.reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0) / 1024).toFixed(0)} KB in all`);
if (opt("sheet")) {
  const p = await page(`<!doctype html><body style="margin:0;background:#dfe5ea">`, 1560, 1040);
  await p.run(`document.body.innerHTML = ${JSON.stringify(names.flatMap((f) => done[f]).map((s) => `<img src="${s}" style="width:${1560 / 12}px;height:130px;object-fit:contain">`).join(""))}; Promise.all([...document.images].map((i) => i.decode()))`);
  fs.writeFileSync(opt("sheet"), await p.shot());
  await p.close();
}
