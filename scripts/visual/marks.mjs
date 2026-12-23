/**
 * The crests of the uniforms that don't wear their club's logo (the alternates and the Remixes), from a folder of pictures of
 * them, each cut out of whatever it's on.
 *
 *   node scripts/visual/marks.mjs <folder> [--check file.png] [--only CAR,BUF-goat]
 *
 * The folder's marks.json says which picture is which mark: { "CAR-stormy": { "from": "stormy.png", "size": 512, "holes": true,
 * "keep": true, "crop": [x, y, w, h] } }. `size` is its longer side in pixels (512); `holes`: the background showing
 * through inside it is cloth too; `keep`: a small piece low on the right belongs to it (otherwise it's an (R) or a TM, left out); `crop`: the
 * part of the picture it's in, as fractions; `frame`: there's a thin line round the picture; `mark`: and a stamp in its corner;
 * `photo`: it's on real cloth, whose colour changes from place to place (`near`: how much; `hue`: tell it by its hue alone); `oval`: it's round and fills the crop;
 * `without`: parts of it to leave out; `one`: it's all one piece; `path`: a line traced round it, outside which
 * it's all background (`exact`: and inside which it's all the mark); `turn`: degrees to straighten it by. Writes public/logos/kits/CAR-stormy.webp (kits.ts names them).
 */
import fs from "node:fs";
import path from "node:path";
import { page } from "./page.mjs";

const OUT = path.join(path.resolve(import.meta.dirname, "../.."), "public/logos/kits"), from = process.argv[2];
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : ""; };

async function make(url, o) {
  const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const img = new Image(); img.src = url; await img.decode();
  const [cx, cy, cw, ch] = o.crop ?? [0, 0, 1, 1], grow = Math.max(1, 1100 / Math.max(img.width * cw, img.height * ch));
  const w = Math.round(img.width * cw * grow), h = Math.round(img.height * ch * grow), N = w * h, c = cv(w, h), g = c.getContext("2d"); g.imageSmoothingQuality = "high";
  g.drawImage(img, -img.width * cx * grow, -img.height * cy * grow, img.width * grow, img.height * grow);
  const I = g.getImageData(0, 0, w, h), d = I.data, at = (x, y) => y * w + x, off = Math.round(Math.min(w, h) * 0.03), bg = common();
  // the background's colour: the commonest a little way in from the edges
  function common() {
    const n = new Map(), see = (i) => { const q = [0, 1, 2].map((k) => d[i * 4 + k]), k = q.map((v) => v >> (o.photo ? 4 : 0)).join(), e = n.get(k) ?? { n: 0, q }; e.n++; n.set(k, e); };
    for (let x = off; x < w - off; x++) { see(at(x, off)); see(at(x, h - 1 - off)); } for (let y = off; y < h - off; y++) { see(at(off, y)); see(at(w - 1 - off, y)); }
    return [...n.values()].sort((a, b) => b.n - a.n)[0].q;
  }
  const solid = [at(off, off), at(w - off, off), at(off, h - off), at(w - off, h - off)].every((i) => d[i * 4 + 3] > 250), sum = (a, b, c) => a + b + c + 1, hue = (i) => { const m = sum(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]), n = sum(...bg); return m < n * 0.45 ? 255 : 300 * Math.hypot(d[i * 4] / m - bg[0] / n, d[i * 4 + 1] / m - bg[1] / n, d[i * 4 + 2] / m - bg[2] / n); }, far = (i) => o.hue ? hue(i) : Math.hypot(d[i * 4] - bg[0], d[i * 4 + 1] - bg[1], d[i * 4 + 2] - bg[2]);
  if (o.path) {
    const m = cv(w, h), mg = m.getContext("2d"); mg.beginPath(); for (const [x, y] of o.path) mg.lineTo(x * w, y * h); mg.closePath(); mg.fill(); const a = mg.getImageData(0, 0, w, h).data;
    for (let i = 0; i < N; i++) if (o.exact) d[i * 4 + 3] = a[i * 4 + 3]; else if (a[i * 4 + 3] < 128) for (let k = 0; k < 3; k++) d[i * 4 + k] = bg[k];
  }
  if (o.oval) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = Math.hypot((x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5) * 2; d[at(x, y) * 4 + 3] = 255 * Math.max(0, Math.min(1, ((1 - q) * w) / 4)); }
  } else if (solid && !o.exact) {
    // the background, from the edges in (and through the holes), then the pixels at its shore, each a mix of it and the ink beside it
    const out = new Uint8Array(N), q = new Int32Array(N), near = o.near ?? 34; let a = 0, b = 0; const was = o.photo && !o.hue ? new Float32Array(N * 3) : null;
    const add = (i, by = -1) => {
      if (out[i]) return;
      if (was) { const e = by < 0 ? bg : [was[by * 3], was[by * 3 + 1], was[by * 3 + 2]]; if (Math.hypot(d[i * 4] - e[0], d[i * 4 + 1] - e[1], d[i * 4 + 2] - e[2]) > (by < 0 ? near * 2 : near)) return; for (let k = 0; k < 3; k++) was[i * 3 + k] = e[k] * 0.988 + d[i * 4 + k] * 0.012; }
      else if (far(i) >= near) return;
      out[i] = 1; q[b++] = i;
    };
    const edge = (i) => { if ((o.mark || o.frame) && !out[i]) { out[i] = 1; q[b++] = i; } else add(i); };
    for (const [a, b, e, f] of o.without ?? []) for (let y = Math.floor(b * h); y < f * h; y++) for (let x = Math.floor(a * w); x < e * w; x++) for (let k = 0; k < 3; k++) d[at(x, y) * 4 + k] = bg[k];
    if (o.mark) for (let y = Math.round(h * 0.7); y < h; y++) for (let x = Math.round(w * 0.82); x < w; x++) for (let k = 0; k < 3; k++) d[at(x, y) * 4 + k] = bg[k]; // (the site's own faint stamp)
    for (let k = 0; k < (o.mark || o.frame ? off : 1); k++) { for (let x = 0; x < w; x++) for (const y of [k, h - 1 - k]) edge(at(x, y)); for (let y = 0; y < h; y++) for (const x of [k, w - 1 - k]) edge(at(x, y)); } // (and the thin frame some have)
    if (o.holes) for (let i = 0; i < N; i++) if (far(i) < 12) add(i);
    while (a < b) { const i = q[a++], x = i % w; if (x) add(i - 1, i); if (x < w - 1) add(i + 1, i); if (i >= w) add(i - w, i); if (i < N - w) add(i + w, i); }
    const src = d.slice(), R = Math.ceil(2 * grow) + 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = at(x, y); if (out[i]) { d[i * 4 + 3] = 0; continue; }
      let shore = false; for (let v = -R; v <= R && !shore; v++) for (let u = -R; u <= R; u++) { const X = x + u, Y = y + v; if (X >= 0 && Y >= 0 && X < w && Y < h && out[at(X, Y)]) { shore = true; break; } }
      if (!shore) continue;
      let best = i, bd = far(i); for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const X = x + u, Y = y + v; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = at(X, Y), f = Math.hypot(src[j * 4] - bg[0], src[j * 4 + 1] - bg[1], src[j * 4 + 2] - bg[2]); if (!out[j] && f > bd) { bd = f; best = j; } }
      const t = Math.min(1, Math.hypot(src[i * 4] - bg[0], src[i * 4 + 1] - bg[1], src[i * 4 + 2] - bg[2]) / Math.max(1, bd)); if (t > 0.92) continue;
      for (let k = 0; k < 3; k++) d[i * 4 + k] = src[best * 4 + k]; d[i * 4 + 3] = 255 * t;
    }
  }
  // the separate pieces: specks go, and a small one low on the right
  const ink = (i) => d[i * 4 + 3] > 40, id = new Int32Array(N).fill(-1), P = [], q = new Int32Array(N);
  for (let s = 0; s < N; s++) if (id[s] < 0 && ink(s)) { const p = { n: 0, x0: w, x1: 0, y0: h, y1: 0 }, k = P.length; let a = 0, b = 0; q[b++] = s; id[s] = k; while (a < b) { const i = q[a++], x = i % w, y = (i / w) | 0; p.n++; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y); for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < N && id[j] < 0 && ink(j)) { id[j] = k; q[b++] = j; } } P.push(p); }
  const big = P.reduce((a, b) => (b.n > a.n ? b : a), P[0]), W0 = big.x1 - big.x0, gone = P.map((p) => p !== big && (o.one || p.n < (o.photo ? big.n * 0.012 : 60) || (!o.keep && !o.photo && Math.max(p.x1 - p.x0, p.y1 - p.y0) < W0 * 0.075 && (p.x0 > w * 0.55 || p.y0 > h * 0.85) && p.y0 > h * 0.55)));
  for (let i = 0; i < N; i++) if (id[i] >= 0 ? gone[id[i]] : d[i * 4 + 3] < 40) d[i * 4 + 3] = 0;
  g.putImageData(I, 0, 0);
  if (o.turn) { const t = cv(w, h), tg = t.getContext("2d"); tg.imageSmoothingQuality = "high"; tg.drawImage(c, 0, 0); g.clearRect(0, 0, w, h); g.translate(w / 2, h / 2); g.rotate((-o.turn * Math.PI) / 180); g.drawImage(t, -w / 2, -h / 2); }
  let x0 = w, x1 = 0, y0 = h, y1 = 0; P.forEach((p, k) => { if (!gone[k]) { x0 = Math.min(x0, p.x0); x1 = Math.max(x1, p.x1); y0 = Math.min(y0, p.y0); y1 = Math.max(y1, p.y1); } });
  if (o.turn) { const m = Math.round(Math.max(w, h) * 0.02); x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m); }
  const W = x1 - x0 + 1, H = y1 - y0 + 1, k = Math.min(1, (o.size ?? 512) / Math.max(W, H)), fin = cv(Math.round(W * k) + 4, Math.round(H * k) + 4), fg = fin.getContext("2d"); fg.imageSmoothingQuality = "high"; fg.drawImage(c, x0, y0, W, H, 2, 2, W * k, H * k);
  return { solid, gone: gone.filter(Boolean).length, w: fin.width, h: fin.height, url: fin.toDataURL("image/webp", 0.9) };
}

const list = JSON.parse(fs.readFileSync(path.join(from, "marks.json"), "utf8")), only = opt("only").split(",").filter(Boolean), names = Object.keys(list).filter((n) => !only.length || only.some((o) => n.startsWith(o))), queue = [...names], done = {};
fs.mkdirSync(OUT, { recursive: true });
await Promise.all([0, 1, 2, 3].slice(0, names.length).map(async () => {
  const p = await page("<!doctype html>");
  try {
    await p.run(`window.make = ${make}; 1`);
    for (let n; (n = queue.shift()); ) {
      const o = list[n], f = path.join(from, o.from), svg = f.endsWith(".svg"); let b = fs.readFileSync(f);
      if (svg) { const [, , , vw, vh] = String(b).match(/viewBox="([\d.-]+)[ ,]+([\d.-]+)[ ,]+([\d.]+)[ ,]+([\d.]+)"/) ?? [0, 0, 0, 960, 640]; b = Buffer.from(String(b).replace(/<svg[^>]*>/, (t) => t.replace(/ (width|height)="[^"]*"/g, "").replace("<svg", `<svg width="1400" height="${Math.round((1400 * vh) / vw)}"`))); } // (drawn big)
      done[n] = await p.run(`make("data:image/${svg ? "svg+xml" : f.endsWith("gif") ? "gif" : f.endsWith("jpg") ? "jpeg" : "png"};base64,${b.toString("base64")}", ${JSON.stringify(o)})`);
      fs.writeFileSync(path.join(OUT, n + ".webp"), Buffer.from(done[n].url.split(",")[1], "base64"));
    }
  } finally { await p.close(); }
}));
console.log(`${names.length} marks, ${(names.reduce((s, n) => s + fs.statSync(path.join(OUT, n + ".webp")).size, 0) / 1024).toFixed(0)} KB`);
if (opt("check")) {
  const p = await page(`<!doctype html><body style="margin:0;font:12px sans-serif;background:repeating-linear-gradient(90deg,#e0592f 0 100px,#3a9a6a 100px 200px)">`, 1600, Math.ceil(names.length / 8) * 200);
  await p.run(`document.body.innerHTML = ${JSON.stringify(names.map((n) => `<div style="float:left;width:200px;height:200px;text-align:center"><img src="${done[n].url}" style="width:184px;height:178px;object-fit:contain"><br>${n} ${done[n].w}x${done[n].h}</div>`).join(""))}; Promise.all([...document.images].map((i) => i.decode()))`);
  fs.writeFileSync(opt("check"), await p.shot()); await p.close();
}
process.exit();
