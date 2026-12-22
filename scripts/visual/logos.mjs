/**
 * The club logos, from a folder of big ones: one see-through PNG per club, with its name in the file name.
 *
 *   node scripts/visual/logos.mjs <folder> [--check file.png] [--only TOR,BOS]
 *
 * Writes public/logos/TOR.png (256 pixels, for the app's pages) and public/logos/hd/TOR.png (1024, for the 3D view). Each is cropped
 * to the logo with a small margin and centred. The little (R) and TM marks are left out, and the white that's see-through in
 * Edmonton's and Tampa Bay's files is filled in.
 */
import fs from "node:fs";
import path from "node:path";
import { page } from "./page.mjs";

const OUT = path.join(path.resolve(import.meta.dirname, "../.."), "public/logos"), from = process.argv[2];
const opt = (n) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : ""; };
const CLUBS = { ANA: "ducks", BOS: "bruins", BUF: "sabres", CAR: "hurricanes", CBJ: "blue-jackets", CGY: "flames", CHI: "blackhawks", COL: "avalanche", DAL: "stars", DET: "red-wings", EDM: "oilers", FLA: "panthers", LAK: "kings", MIN: "wild", MTL: "canadiens", NJD: "devils", NSH: "predators", NYI: "islanders", NYR: "rangers", OTT: "senators", PHI: "flyers", PIT: "penguins", SEA: "kraken", SJS: "sharks", STL: "blues", TBL: "lightning", TOR: "maple-leafs", UTA: "mammoth", VAN: "canucks", VGK: "golden-knights", WPG: "jets", WSH: "capitals" };

async function make(url, fill) {
  const cv = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const img = new Image(); img.src = url; await img.decode();
  const w = img.width, h = img.height, N = w * h, c = cv(w, h), g = c.getContext("2d"); g.drawImage(img, 0, 0);
  const I = g.getImageData(0, 0, w, h), d = I.data, ink = (i) => d[i * 4 + 3] > 20;
  // the separate pieces; a small one low on the right, clear of the biggest, is a mark
  const id = new Int32Array(N).fill(-1), P = [], q = new Int32Array(N);
  for (let s = 0; s < N; s++) if (id[s] < 0 && ink(s)) {
    const p = { n: 0, x0: w, x1: 0, y0: h, y1: 0 }, k = P.length; let a = 0, b = 0; q[b++] = s; id[s] = k;
    while (a < b) { const i = q[a++], x = i % w, y = (i / w) | 0; p.n++; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y); if (x && id[i - 1] < 0 && ink(i - 1)) { id[i - 1] = k; q[b++] = i - 1; } if (x < w - 1 && id[i + 1] < 0 && ink(i + 1)) { id[i + 1] = k; q[b++] = i + 1; } if (y && id[i - w] < 0 && ink(i - w)) { id[i - w] = k; q[b++] = i - w; } if (y < h - 1 && id[i + w] < 0 && ink(i + w)) { id[i + w] = k; q[b++] = i + w; } }
    P.push(p);
  }
  const big = P.reduce((a, b) => (b.n > a.n ? b : a)), mark = P.map((p) => p !== big && Math.max(p.x1 - p.x0, p.y1 - p.y0) < w * 0.06 && p.x0 > w * 0.55 && p.y0 > h * 0.6), gone = P.filter((p, k) => mark[k]).length;
  for (let i = 0; i < N; i++) if (id[i] >= 0 && mark[id[i]]) d[i * 4 + 3] = 0;
  if (fill) { // what the outside can't reach, going round the ink with `fill` pixels to spare (so a gap that narrow is closed)
    const far = (seed) => { const D = new Float32Array(N); for (let i = 0; i < N; i++) D[i] = seed(i) ? 0 : 1e9; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) D[i] = Math.min(D[i], D[i - 1] + 1); if (y) { D[i] = Math.min(D[i], D[i - w] + 1); if (x) D[i] = Math.min(D[i], D[i - w - 1] + 1.414); if (x < w - 1) D[i] = Math.min(D[i], D[i - w + 1] + 1.414); } } for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) D[i] = Math.min(D[i], D[i + 1] + 1); if (y < h - 1) { D[i] = Math.min(D[i], D[i + w] + 1); if (x < w - 1) D[i] = Math.min(D[i], D[i + w + 1] + 1.414); if (x) D[i] = Math.min(D[i], D[i + w - 1] + 1.414); } } return D; };
    const D = far((i) => d[i * 4 + 3] > 20), out = new Uint8Array(N); let a = 0, b = 0; q[b++] = 0; out[0] = 1;
    while (a < b) { const i = q[a++], x = i % w, y = (i / w) | 0; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (j >= 0 && !out[j] && D[j] > fill) { out[j] = 1; q[b++] = j; } }
    const O = far((i) => out[i]), inside = new Uint8Array(N); for (let i = 0; i < N; i++) inside[i] = !out[i] && O[i] > fill + 2 ? 1 : 0;
    // (only the real rooms, not the corners the closing left outside the logo)
    const seen = new Uint8Array(N); for (let s = 0; s < N; s++) if (inside[s] && !seen[s] && d[s * 4 + 3] < 255) { a = b = 0; q[b++] = s; seen[s] = 1; let deep = 0; while (a < b) { const i = q[a++]; deep = Math.max(deep, O[i]); for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < N && inside[j] && !seen[j] && d[j * 4 + 3] < 255) { seen[j] = 1; q[b++] = j; } } if (deep > fill * 2.2) for (let k = 0; k < b; k++) { const i = q[k], t = d[i * 4 + 3] / 255; for (let m = 0; m < 3; m++) d[i * 4 + m] = d[i * 4 + m] * t + 255 * (1 - t); d[i * 4 + 3] = 255; } }
  }
  g.putImageData(I, 0, 0);
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < N; i++) if (ink(i)) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const W = x1 - x0 + 1, H = y1 - y0 + 1, side = Math.max(W, H) * 1.06;
  const at = (n) => { const o = cv(n, n), og = o.getContext("2d"), k = n / side; og.imageSmoothingQuality = "high"; og.drawImage(c, x0, y0, W, H, (n - W * k) / 2, (n - H * k) / 2, W * k, H * k); return o; };
  const big2 = at(1024); let s = big2; for (const n of [512, 256]) { const o = cv(n, n); o.getContext("2d").drawImage(s, 0, 0, n, n); s = o; } // (halved twice: one big step leaves the edges jagged)
  return { gone, hd: big2.toDataURL("image/png"), small: s.toDataURL("image/png") };
}

const files = fs.readdirSync(from).filter((f) => f.endsWith(".png")), names = Object.keys(CLUBS).filter((t) => !opt("only") || opt("only").split(",").includes(t)), done = {}, queue = [...names];
fs.mkdirSync(path.join(OUT, "hd"), { recursive: true });
await Promise.all([0, 1, 2, 3].map(async () => {
  const p = await page("<!doctype html>");
  try {
    await p.run(`window.make = ${make}; 1`);
    for (let t; (t = queue.shift()); ) {
      const f = files.filter((n) => n.toLowerCase().includes(CLUBS[t])); if (f.length !== 1) throw new Error(`${t}: ${f.length} files with "${CLUBS[t]}" in the name`);
      const r = await p.run(`make("data:image/png;base64,${fs.readFileSync(path.join(from, f[0])).toString("base64")}", ${{ EDM: 2, TBL: 40 }[t] ?? 0})`);
      fs.writeFileSync(path.join(OUT, "hd", t + ".png"), Buffer.from(r.hd.split(",")[1], "base64")); fs.writeFileSync(path.join(OUT, t + ".png"), Buffer.from(r.small.split(",")[1], "base64")); done[t] = r;
    }
  } finally { await p.close(); }
}));
const kb = (d) => (names.reduce((s, t) => s + fs.statSync(path.join(OUT, d, t + ".png")).size, 0) / 1024).toFixed(0);
console.log(`${names.length} logos: ${kb("")} KB for the app, ${kb("hd")} KB for the 3D view. Marks left out:`, names.filter((t) => done[t].gone).map((t) => `${t} ${done[t].gone}`).join(", "));
if (opt("check")) {
  const p = await page(`<!doctype html><body style="margin:0;line-height:0;background:repeating-linear-gradient(90deg,#d8433c 0 100px,#2fa060 100px 200px)">`, 1600, 800);
  await p.run(`document.body.innerHTML = ${JSON.stringify(names.map((t) => `<img src="${done[t].small}" width=200 height=200>`).join(""))}; Promise.all([...document.images].map((i) => i.decode()))`);
  fs.writeFileSync(opt("check"), await p.shot()); await p.close();
}
