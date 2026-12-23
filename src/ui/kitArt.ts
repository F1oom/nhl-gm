/**
 * Draws the uniforms of kits.ts: the cloth and the crest the 3D view puts on its players (Kit.shader says how the cloth is
 * laid out), and the pictures you pick a jersey from, out of the same drawings.
 */
import { inkOf, type Kit } from "./kits.ts";

/** Metres a unit of a stripe is, on the body, the sleeves and the socks (the drawings they were measured from aren't all to one scale). */
const BODY = 0.0083, ARM = 0.0055, SOCK = 0.0056;
/** The cloth's picture, and where on it the parts are: x, y, width, height, and the metres each covers. */
const SHEET = 1024;
const FRONT = { x: 0, y: 0, w: 512, h: 576, across: 0.84, up: 0.94 }, BACK = { ...FRONT, x: 512 };
const SLEEVE = { x: 0, y: 576, w: 512, h: 448, up: 0.8 }, SOCKS = { x: 512, y: 576, w: 64, h: 448, up: 0.6 }, LEG = { x: 640, y: 576, w: 256, h: 448, up: 0.6 };

type Ctx = CanvasRenderingContext2D;
export type Drawable = CanvasImageSource & { width: number; height: number };
const canvas = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/** "k4 w4 t4" as [colour, width] pairs. */
const bands = (s: string | undefined) => (s ?? "").split(" ").filter(Boolean).map((b) => [b[0], Number(b.slice(1))] as [string, number]);
const total = (b: [string, number][]) => b.reduce((n, x) => n + x[1], 0);

/**
 * Stripes on one part, ending at its bottom edge. `rise` is how much higher they are at a place across the part (0 to 1),
 * in units; every band is a shape of its own reaching down to the edge, painted from the top down, so no seams show.
 */
function stripes(c: Ctx, k: Kit, list: [string, number][], r: { x: number; y: number; w: number; h: number; up: number }, unit: number, rise: (u: number) => number = () => 0, from = 0) {
  const px = (r.h / r.up) * unit;
  let top = total(list) + from;
  for (const [ink, w] of list) {
    c.fillStyle = inkOf(k, ink); c.beginPath(); c.moveTo(r.x, r.y + r.h);
    for (let i = 0; i <= 64; i++) c.lineTo(r.x + (r.w * i) / 64, r.y + r.h - (top + rise(i / 64)) * px);
    c.lineTo(r.x + r.w, r.y + r.h); c.fill();
    top -= w;
  }
}

/** The body: \`c\` is set up in units, x from the middle and y up from the hem. */
function body(c: Ctx, k: Kit, back: boolean) {
  const s = k.spec, art = s.art ?? "", W = 51, ink = (l: string) => inkOf(k, l), hem = bands(s.hem).slice(back ? s.chest ?? 0 : 0);
  const under = (pts: [number, number][], l: string) => { c.fillStyle = ink(l); c.beginPath(); c.moveTo(-W, -2); for (const [x, y] of pts) c.lineTo(x, y); c.lineTo(W, -2); c.fill(); };
  const curve = (f: (x: number) => number) => Array.from({ length: 69 }, (_, i): [number, number] => { const x = -W + (i * 2 * W) / 68; return [x, f(x)]; });
  const near = (x: number) => Math.min(1, Math.abs(x) / 35); // (0 in the middle, 1 at the side)
  c.fillStyle = ink(s.body); c.fillRect(-W, -2, 2 * W, 120);
  // stripes that follow a line of their own
  const along = (list: [string, number][], f: (x: number) => number) => { let top = total(list); for (const [l, w] of list) { const t = top; under(curve((x) => t + f(x)), l); top -= w; } };
  if (art === "dip") along(hem, (x) => 9 * near(x) ** 2);
  else if (art === "vee") along(hem, (x) => 14 * near(x));
  else if (art === "wave") along([["l", 5], ["o", 5], ["n", 14]], (x) => -5 + 9.5 * Math.cos(((x + 20) / 42) * Math.PI));
  else along(hem, () => 0);
  if (art === "peaks") {
    const line = (d: number): [number, number][] => ([[-W, 20], [-35, 12], [-27, 8], [0, 21], [27, 8], [35, 12], [W, 20]] as [number, number][]).map(([x, y]) => [x, y + d]);
    under(line(4), "s"); under(line(0), s.arm!);
  } else if (art === "star") {
    const line = (d: number): [number, number][] => [[-W, 62 + d], [-35, 52 + d], [-27 + d * 0.8, 42 + d * 0.2], [-31 + d, 9 + d * 1.6], [0, 26 + d], [31 - d, 9 + d * 1.6], [27 - d * 0.8, 42 + d * 0.2], [35, 52 + d], [W, 62 + d]];
    under(line(6), "w"); under(line(3), "s"); under(line(0), "g");
  } else if (art === "swoosh") {
    const side = (h: number, x: number, l: string) => { for (const m of [-1, 1]) { c.fillStyle = ink(l); c.beginPath(); c.moveTo(m * W, h + 26); c.lineTo(m * 35, h); c.quadraticCurveTo(m * (x + (35 - x) * 0.42), h * 0.4, m * x, -2); c.lineTo(m * W, -2); c.fill(); } };
    side(45, 4, "w"); side(29, 19, "r"); side(16, 28, "s");
  } else if (art === "tusks") {
    under(curve((x) => 7 + 15 * Math.max(0, near(x) - 0.35) ** 1.6 * 2 + (near(x) > 0.35 ? 4.5 * near(x) : 0)), "w"); under(curve((x) => 7 + 15 * Math.max(0, near(x) - 0.35) ** 1.6 * 2), "k");
  } else if (art.startsWith("wsh")) {
    // dark sides, and a line that sweeps over the chest from sleeve to sleeve
    for (const m of [-1, 1]) { c.fillStyle = ink("n"); c.beginPath(); c.moveTo(m * W, -2); c.lineTo(m * 27.5, -2); c.quadraticCurveTo(m * 28, 40, m * 35, 62); c.lineTo(m * W, 62); c.fill(); }
    if (!back) { c.strokeStyle = ink("n"); c.lineWidth = 2.2; c.beginPath(); c.moveTo(-W, 66); c.bezierCurveTo(-34, 88, -24, 86, 0, 86); c.bezierCurveTo(24, 86, 34, 88, W, 66); c.stroke(); }
    along(hem, () => 0);
  }
  if (s.yoke) {
    const [l, at, lines] = s.yoke, list = bands(lines), w = total(list); // (a little lower in the middle of the chest, as they're cut, and higher in the middle of the back, clear of the name)
    const drop = (x: number) => (back ? -6 : 2.5) * (1 - near(x));
    let low = at - w; const over = (l2: string, y: number) => { c.fillStyle = ink(l2); c.beginPath(); c.moveTo(-W, 120); for (const [x, yy] of curve((q) => y - drop(q))) c.lineTo(x, yy); c.lineTo(W, 120); c.fill(); };
    for (const [l2, w2] of [...list].reverse()) { over(l2, low); low += w2; }
    over(l, at);
  }
}

/** The sleeve, unrolled: across from the inside of the arm round the back, the outside and the front to the inside again. */
function sleeve(c: Ctx, k: Kit) {
  const s = k.spec, art = s.art ?? "", ink = (l: string) => inkOf(k, l), arm = s.arm ?? s.body, px = (SLEEVE.h / SLEEVE.up) * ARM;
  const X = (u: number) => SLEEVE.x + u * SLEEVE.w, Y = (h: number) => SLEEVE.y + SLEEVE.h - h * px;
  c.fillStyle = ink(arm); c.fillRect(SLEEVE.x, SLEEVE.y, SLEEVE.w, SLEEVE.h);
  const slant = s.slant ?? 0, inside = (u: number) => (1 - Math.cos(2 * Math.PI * (u - 0.5))) / 2; // (a straight cut across a round arm)
  if (art === "phi") { // the body's colour comes round under the arm
    c.fillStyle = ink(s.body); for (const m of [0, 1]) { c.beginPath(); c.moveTo(X(m), Y(32)); c.bezierCurveTo(X(m ? 0.84 : 0.16), Y(34), X(m ? 0.75 : 0.25), Y(44), X(m ? 0.77 : 0.23), Y(120)); c.lineTo(X(m), Y(120)); c.fill(); }
  }
  const inner = (from: number, l: string) => { c.fillStyle = ink(l); c.fillRect(X(0), SLEEVE.y, X(1 - from) - X(0), SLEEVE.h); c.fillRect(X(from), SLEEVE.y, X(1) - X(from), SLEEVE.h); };
  if (art === "peaks") { inner(0.74, "s"); inner(0.79, s.body); }
  if (art === "cbj") {
    // piping down the front and the back of the arm, the inside of it the body's colour; a star at the cuff
    c.fillStyle = ink(s.body); c.fillRect(X(0), SLEEVE.y, X(0.2) - X(0), SLEEVE.h); c.fillRect(X(0.8), SLEEVE.y, X(1) - X(0.8), SLEEVE.h);
    for (const m of [0.2, 0.8]) { c.fillStyle = ink("r"); c.fillRect(X(m) - 9, SLEEVE.y, 18, SLEEVE.h); c.fillStyle = ink("w"); c.fillRect(m < 0.5 ? X(m) + 3 : X(m) - 9, SLEEVE.y, 6, SLEEVE.h); }
    c.fillStyle = ink("w"); star(c, X(0.5), Y(9), 26); c.fill();
  }
  if (art.startsWith("wsh")) {
    // a panel down the front of the arm, widening to the cuff
    const wedge = (d: number, l: string) => { c.fillStyle = ink(l); c.beginPath(); c.moveTo(X(0.72 - d), SLEEVE.y); c.lineTo(X(0.68 - d), Y(0)); c.lineTo(X(0.85), Y(0)); c.lineTo(X(0.86), SLEEVE.y); c.fill(); };
    wedge(0.035, "n"); wedge(0, art.split(":")[1]);
  }
  stripes(c, k, bands(s.cuff), SLEEVE, ARM, (u) => slant * inside(u));
  if (art === "inner") { // the inside of the arm is the body's colour, between the stripes
    c.save(); c.beginPath(); c.rect(X(0), SLEEVE.y, X(0.2) - X(0), SLEEVE.h); c.rect(X(0.8), SLEEVE.y, X(1) - X(0.8), SLEEVE.h); c.clip();
    inner(0.8, s.body); let top = total(bands(s.cuff)); for (const [l, w] of bands(s.cuff)) { if (l !== arm) { c.fillStyle = ink(l); c.fillRect(X(0), Y(top), SLEEVE.w, w * px); } top -= w; } c.restore();
  }
  if (art === "swoosh") { c.fillStyle = ink("w"); for (const m of [-1, 1]) { c.beginPath(); c.moveTo(X(0.5 + m * 0.5), Y(100)); c.lineTo(X(0.5 + m * 0.3), Y(100)); c.quadraticCurveTo(X(0.5 + m * 0.42), Y(72), X(0.5 + m * 0.5), Y(52)); c.fill(); } }
  if (art === "bolt") {
    // lightning down to the forearm
    const zig = (d: number): [number, number][] => [[0.5, 25 + d], [0.62, 29 + d], [0.6, 36 + d], [0.76, 42 + d], [0.73, 50 + d], [1, 62 + d]];
    const poly = (d: number, l: string) => { c.fillStyle = ink(l); c.beginPath(); c.moveTo(X(0.5), Y(0)); for (const [u, h] of zig(d)) c.lineTo(X(u), Y(h)); c.lineTo(X(1), Y(0)); c.fill(); c.beginPath(); c.moveTo(X(0.5), Y(0)); for (const [u, h] of zig(d)) c.lineTo(X(1 - u), Y(h)); c.lineTo(X(0), Y(0)); c.fill(); };
    poly(5, "l"); poly(0, "g");
  }
  if (art === "filigree") {
    c.strokeStyle = ink("y"); c.lineWidth = 6; c.lineCap = "round";
    for (const m of [-1, 1]) {
      const at = (d: number) => X(0.5 + m * d);
      c.beginPath(); c.moveTo(at(0.06), Y(48)); c.bezierCurveTo(at(0.3), Y(48), at(0.1), Y(30), at(0.24), Y(14)); c.stroke();
      c.beginPath(); c.moveTo(at(0.24), Y(14)); c.bezierCurveTo(at(0.34), Y(4), at(0.12), Y(2), at(0.13), Y(12)); c.stroke();
      c.beginPath(); c.moveTo(at(0.16), Y(24)); c.bezierCurveTo(at(0.06), Y(22), at(0.05), Y(12), at(0), Y(10)); c.stroke();
    }
  }
}

function star(c: Ctx, x: number, y: number, r: number, inner = 0.4) {
  c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, q = i % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath();
}

/** The whole uniform's cloth. */
export function drawSheet(k: Kit): HTMLCanvasElement {
  const el = canvas(SHEET, SHEET), c = el.getContext("2d", { willReadFrequently: false })!, s = k.spec;
  c.fillStyle = inkOf(k, s.pants); c.fillRect(0, 0, SHEET, SHEET);
  for (const [r, back] of [[FRONT, false], [BACK, true]] as const) {
    c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip();
    c.translate(r.x + r.w / 2, r.y + r.h); c.scale((r.w / r.across) * BODY, -(r.h / r.up) * BODY); body(c, k, back); c.restore();
  }
  c.save(); c.beginPath(); c.rect(SLEEVE.x, SLEEVE.y, SLEEVE.w, SLEEVE.h); c.clip(); sleeve(c, k); c.restore();
  const sock = { ...SOCKS, x: SOCKS.x, w: 128 }; // (wider than it's read, so nothing else shows at its edge from afar)
  c.fillStyle = inkOf(k, s.leg ?? s.body); c.fillRect(sock.x, sock.y, sock.w, sock.h); stripes(c, k, bands(s.sock), sock, SOCK);
  // the breezers: stripes down the outside of the leg, and round the bottom
  c.fillStyle = inkOf(k, s.pants); c.fillRect(LEG.x, LEG.y, SHEET - LEG.x, LEG.h);
  let x = LEG.x; for (const [l, w] of bands(s.side)) { const wide = w * 7; c.fillStyle = inkOf(k, l); c.fillRect(x, LEG.y, wide, LEG.h); x += wide; }
  stripes(c, k, bands(s.knee), LEG, SOCK * 1.1);
  return el;
}

/* ---------- crests ---------- */

const rgb = (h: string) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));

/** A logo cut down to what's drawn, some of its colours changed for others ("-": cut out). */
function recolour(k: Kit, logo: Drawable, map: string | undefined): HTMLCanvasElement {
  const el = canvas(logo.width, logo.height), c = el.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(logo, 0, 0);
  const img = c.getImageData(0, 0, el.width, el.height), d = img.data;
  if (map) {
    // the logo's own colours: each pixel is one of them or, at an edge, a mix of the two nearest
    const seen = new Map<number, number>(); let n = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i + 3] > 250) { const q = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]; seen.set(q, (seen.get(q) ?? 0) + 1); n++; }
    const swaps = map.split(" ").map((m) => { const [a, b] = m.split(">"); return { from: rgb(a), to: b === "-" ? null : rgb(inkOf(k, b).slice(1)) }; });
    const pal: { c: number[]; to: number[] | null }[] = [];
    for (const [q, m] of [...seen].sort((a, b) => b[1] - a[1])) {
      const e = [q >> 16, (q >> 8) & 255, q & 255];
      if (m < n * 0.004 || pal.length >= 8 || pal.some((p) => Math.hypot(p.c[0] - e[0], p.c[1] - e[1], p.c[2] - e[2]) < 26)) continue;
      let best = swaps[0], bd = 1e9; for (const w of swaps) { const dd = Math.hypot(w.from[0] - e[0], w.from[1] - e[1], w.from[2] - e[2]); if (dd < bd) { bd = dd; best = w; } }
      pal.push({ c: e, to: bd < 90 ? best.to : e });
    }
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      let a = 0, b = 0, da = 1e9, db = 1e9;
      for (let j = 0; j < pal.length; j++) { const p = pal[j].c, dd = (p[0] - d[i]) ** 2 + (p[1] - d[i + 1]) ** 2 + (p[2] - d[i + 2]) ** 2; if (dd < da) { b = a; db = da; a = j; da = dd; } else if (dd < db) { b = j; db = dd; } }
      const A = pal[a], B = pal[b] ?? A; let t = 0;
      if (da > 60 && A !== B) { const v = [0, 1, 2].map((q) => B.c[q] - A.c[q]), l = v[0] ** 2 + v[1] ** 2 + v[2] ** 2; t = Math.max(0, Math.min(1, ((d[i] - A.c[0]) * v[0] + (d[i + 1] - A.c[1]) * v[1] + (d[i + 2] - A.c[2]) * v[2]) / l)); }
      const ca = A.to ?? B.to ?? [0, 0, 0], cb = B.to ?? ca;
      for (let q = 0; q < 3; q++) d[i + q] = ca[q] * (1 - t) + cb[q] * t;
      d[i + 3] *= (A.to ? 1 - t : 0) + (B.to ? t : 0);
    }
    if (map.includes("-")) thick(d, el.width, el.height, 8);
    c.putImageData(img, 0, 0);
  }
  return trim(el);
}

/** Takes away whatever is thinner than `r` pixels each side of its middle: the outline left behind by a colour that's been cut out. */
function thick(d: Uint8ClampedArray, w: number, h: number, r: number) {
  let a = new Uint8Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  const pass = (n: number, on: 0 | 1) => { for (const [dx, lines, step, len] of [[1, h, w, w], [w, w, 1, h]]) { const o = new Uint8Array(a.length).fill(on ? 0 : 1); for (let l = 0; l < lines; l++) { let last = on ? -1e9 : -1; const at = l * step; for (const back of [false, true]) { last = on ? -1e9 : -1; for (let q = 0; q < len; q++) { const i = at + (back ? len - 1 - q : q) * dx; if (a[i] === on) last = q; if (q - last <= n) o[i] = on; } } } a = o; } };
  pass(r, 0); pass(r + 2, 1); for (let i = 0; i < a.length; i++) if (!a[i]) d[i * 4 + 3] = 0;
}

/** A drawing without the empty space round it. */
function trim(el: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = el, d = el.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  let x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0) return el;
  const out = canvas(x1 - x0 + 1, y1 - y0 + 1); out.getContext("2d")!.drawImage(el, -x0, -y0); return out;
}

/** Block letters with feet, for the words clubs wear: strokes on a grid one letter high; "|" starts the feet. */
const LETTERS: Record<string, [number, string]> = {
  A: [0.86, "0.12,1 0.43,0 0.74,1;0.22,0.68 0.64,0.68|0,1 0.26,1;0.6,1 0.86,1"], B: [0.74, "0.16,0 0.16,1;0.16,0 0.5,0 0.6,0.12 0.6,0.36 0.5,0.48 0.16,0.48;0.5,0.48 0.62,0.6 0.62,0.88 0.5,1 0.16,1|0,0 0.2,0;0,1 0.2,1"],
  C: [0.72, "0.62,0.3 0.62,0.12 0.5,0 0.24,0 0.12,0.12 0.12,0.88 0.24,1 0.5,1 0.62,0.88 0.62,0.7"], D: [0.74, "0.16,0 0.16,1;0.16,0 0.48,0 0.62,0.14 0.62,0.86 0.48,1 0.16,1|0,0 0.2,0;0,1 0.2,1"],
  E: [0.7, "0.16,0 0.16,1;0.16,0 0.62,0 0.62,0.2;0.16,0.5 0.46,0.5;0.16,1 0.62,1 0.62,0.8|0,0 0.2,0;0,1 0.2,1"], G: [0.76, "0.62,0.28 0.62,0.12 0.5,0 0.24,0 0.12,0.12 0.12,0.88 0.24,1 0.5,1 0.62,0.88 0.62,0.58 0.4,0.58"],
  H: [0.84, "0.16,0 0.16,1;0.68,0 0.68,1;0.16,0.5 0.68,0.5|0,0 0.32,0;0,1 0.32,1;0.52,0 0.84,0;0.52,1 0.84,1"], I: [0.36, "0.18,0 0.18,1|0,0 0.36,0;0,1 0.36,1"],
  K: [0.84, "0.16,0 0.16,1;0.66,0 0.2,0.56;0.34,0.42 0.7,1|0,0 0.32,0;0,1 0.32,1;0.5,0 0.8,0;0.54,1 0.84,1"], L: [0.66, "0.16,0 0.16,1 0.58,1 0.58,0.76|0,0 0.32,0;0,1 0.2,1"],
  M: [1.02, "0.16,1 0.16,0 0.51,0.7 0.86,0 0.86,1|0,0 0.2,0;0,1 0.32,1;0.82,0 1.02,0;0.7,1 1.02,1"], N: [0.88, "0.16,1 0.16,0 0.72,1 0.72,0|0,0 0.2,0;0,1 0.32,1;0.56,0 0.88,0"],
  O: [0.74, "0.24,0 0.5,0 0.62,0.12 0.62,0.88 0.5,1 0.24,1 0.12,0.88 0.12,0.12 0.24,0 0.5,0"], P: [0.72, "0.16,1 0.16,0 0.48,0 0.6,0.12 0.6,0.42 0.48,0.54 0.16,0.54|0,0 0.2,0;0,1 0.32,1"],
  R: [0.82, "0.16,1 0.16,0 0.5,0 0.62,0.12 0.62,0.38 0.5,0.5 0.16,0.5;0.4,0.5 0.68,1|0,0 0.2,0;0,1 0.32,1;0.56,1 0.82,1"], S: [0.72, "0.6,0.24 0.6,0.12 0.48,0 0.24,0 0.12,0.12 0.12,0.36 0.24,0.48 0.48,0.52 0.6,0.64 0.6,0.88 0.48,1 0.24,1 0.12,0.88 0.12,0.76"],
  T: [0.78, "0.39,0 0.39,1;0.06,0.22 0.06,0 0.72,0 0.72,0.22|0.22,1 0.56,1"], U: [0.82, "0.16,0 0.16,0.88 0.28,1 0.54,1 0.66,0.88 0.66,0|0,0 0.32,0;0.5,0 0.82,0"], V: [0.84, "0.12,0 0.42,1 0.72,0|0,0 0.26,0;0.58,0 0.84,0"],
  W: [1.06, "0.12,0 0.3,1 0.53,0.3 0.76,1 0.94,0|0,0 0.28,0;0.78,0 1.06,0"], Y: [0.82, "0.1,0 0.41,0.5 0.72,0;0.41,0.5 0.41,1|0,0 0.24,0;0.58,0 0.82,0;0.24,1 0.58,1"],
};
/** One letter, its middle at 0, `size` high: \`line\` round it, that much wider. */
function letter(c: Ctx, ch: string, size: number, fill: string, line = "", edge = 0.1, heavy = 0.2, plain = false) {
  const [w, shape] = LETTERS[ch] ?? [0, ""]; if (!shape) return;
  c.save(); c.scale(size, size); c.translate(-w / 2, -0.5); c.lineJoin = "miter"; c.miterLimit = 2.6; if (plain) c.transform(1, 0, -0.2, 1, 0.1, 0); // (plain: no feet, and leaning)
  const [main, feet] = plain ? [shape.split("|")[0]] : shape.split("|");
  for (const [ink, more] of line ? [[line, edge], [fill, 0]] as const : [[fill, 0]] as const) {
    c.strokeStyle = ink;
    for (const [part, wide] of [[main, heavy], [feet, heavy * 0.72]] as const) { c.lineCap = more ? "square" : "butt"; c.lineWidth = wide + more; for (const l of (part ?? "").split(";").filter(Boolean)) { c.beginPath(); for (const p of l.split(" ")) { const [x, y] = p.split(",").map(Number); c.lineTo(x, Math.max(0.08, Math.min(0.92, y))); } c.stroke(); } }
  }
  c.restore();
}
const wide = (ch: string) => (LETTERS[ch]?.[0] ?? 0.4) + 0.1;
/** A word along a line or, with \`bend\`, an arch (\`bend\` is the angle it takes up, + over the top and - under). */
function word(c: Ctx, text: string, x: number, y: number, size: number, fill: string, line = "", o: { r?: number; turn?: number; slope?: number; edge?: number; heavy?: number; gap?: number; plain?: boolean } = {}) {
  const gap = o.gap ?? 0, len = [...text].reduce((n, ch) => n + (wide(ch) + gap) * size, 0); let at = -len / 2;
  for (const pass of line ? [0, 1] : [1]) {
    at = -len / 2;
    for (const ch of text) {
      const w = (wide(ch) + gap) * size, m = at + w / 2; at += w;
      c.save(); c.translate(x, y);
      if (o.r) { const a = m / Math.abs(o.r); if (o.r > 0) { c.rotate(a); c.translate(0, -o.r); } else { c.rotate(-a); c.translate(0, -o.r); } } else c.translate(m, (o.slope ?? 0) * m);
      if (pass) letter(c, ch, size, fill, "", 0, o.heavy, o.plain); else letter(c, ch, size, line, line, o.edge ?? 0.12, o.heavy, o.plain);
      c.restore();
    }
  }
}
const circle = (c: Ctx, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); };
const shape = (c: Ctx, pts: number[]) => { c.beginPath(); for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); };
/** A shape filled, with lines round it from the outside in: [colour, width] pairs. */
function lined(c: Ctx, path: () => void, fill: string, lines: [string, number][] = []) { c.lineJoin = "round"; for (const [l, w] of lines) { path(); c.strokeStyle = l; c.lineWidth = w; c.stroke(); } path(); c.fillStyle = fill; c.fill(); }

const LEAF = [50, 2, 56, 15, 66, 9, 64, 26, 79, 17, 78, 27, 95, 25, 88, 38, 97, 43, 84, 53, 88, 64, 72, 61, 62, 70, 53, 66, 53, 84, 47, 84, 47, 66, 38, 70, 28, 61, 12, 64, 16, 53, 3, 43, 12, 38, 5, 25, 22, 27, 21, 17, 36, 26, 34, 9, 44, 15];

/** The crests that aren't a club's logo, drawn on a square of 100 (some spill over it). */
export const DRAWN: Record<string, (c: Ctx, ink: (l: string) => string, arg: string[], logo: Drawable | null, k: Kit) => void> = {
  bruins(c, ink) { word(c, "BRUINS", 50, 108, 27, ink("y"), ink("c"), { r: 74, edge: 0.16, heavy: 0.24 }); },
  /** The storm warning: two red flags with black middles, blowing from a hockey stick. */
  flag(c, ink) {
    c.save(); c.translate(50, 48); c.rotate(0.42); c.scale(0.86, 1.06); c.translate(-46, -48); c.lineJoin = "round";
    const flag = (x: number, y: number) => {
      const wave = (d: number) => { c.beginPath(); c.moveTo(x + d, y + d); c.bezierCurveTo(x + 18, y - 9 + d, x + 36, y + 10 + d, x + 58 - d, y - 3 + d); c.lineTo(x + 54 - d, y + 32 - d); c.bezierCurveTo(x + 34, y + 44 - d, x + 18, y + 26 - d, x - 3 + d, y + 35 - d); c.closePath(); };
      lined(c, () => wave(0), ink("r"), [[ink("w"), 5]]); c.fillStyle = "#121212"; shape(c, [x + 18, y + 10, x + 40, y + 12, x + 37, y + 26, x + 15, y + 24]); c.fill();
    };
    c.strokeStyle = ink("w"); c.lineWidth = 9; c.beginPath(); c.moveTo(26, 0); c.lineTo(10, 88); c.lineTo(-14, 97); c.stroke();
    flag(24, 8); flag(18, 47);
    c.strokeStyle = "#8c9296"; c.lineWidth = 4.5; c.beginPath(); c.moveTo(26, 0); c.lineTo(10, 88); c.lineTo(-14, 97); c.stroke(); c.restore();
  },
  /** A field gun in a ring. */
  cannon(c, ink) {
    lined(c, () => circle(c, 50, 50, 46), ink("c"), [[ink("b"), 8], [ink("c"), 3]]); circle(c, 50, 50, 38); c.strokeStyle = ink("b"); c.lineWidth = 5; c.stroke();
    c.save(); c.translate(50, 50); c.scale(0.62, 0.62); c.rotate(-0.16);
    c.fillStyle = ink("n"); shape(c, [-6, -20, 40, -25, 40, -10, -6, -2, -20, -6, -20, -16]); c.fill(); shape(c, [-10, -4, 4, -4, -34, 26, -46, 26]); c.fill();
    c.strokeStyle = ink("n"); c.lineWidth = 5; circle(c, 2, 8, 22); c.stroke(); c.lineWidth = 3; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 6; c.beginPath(); c.moveTo(2 - Math.cos(a) * 22, 8 - Math.sin(a) * 22); c.lineTo(2 + Math.cos(a) * 22, 8 + Math.sin(a) * 22); c.stroke(); }
    c.fillStyle = ink("b"); circle(c, 2, 8, 6); c.fill(); c.restore(); c.fillStyle = ink("b"); star(c, 50, 78, 6); c.fill();
  },
  /** A mountain, a C in it. */
  peakC(c, ink) {
    lined(c, () => shape(c, [50, 2, 98, 88, 2, 88]), ink("n"), [[ink("w"), 9]]);
    c.fillStyle = ink("w"); shape(c, [50, 2, 65, 30, 58, 25, 54, 33, 49, 26, 43, 33, 40, 27, 34, 31]); c.fill();
    bigC(c, 50, 59, 18, 9.5, ink("m"), ink("w"), 4);
  },
  bigC(c, ink) { bigC(c, 50, 50, 35, 21, ink("l"), ink("w"), 5, ink("s")); circle(c, 50, 50, 21); c.fillStyle = ink("d"); c.fill(); },
  stars(c, ink) {
    c.save(); c.transform(1, 0, -0.16, 1, 8, 0); word(c, "STARS", 50, 20, 24, ink("w"), "#5c6064", { edge: 0.12, heavy: 0.24, gap: 0.04 }); c.restore();
    lined(c, () => star(c, 50, 62, 32, 0.42), ink("g"), [[ink("s"), 9], [ink("k"), 0.1]]);
    c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = 1.4; for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; c.beginPath(); c.moveTo(50, 62); c.lineTo(50 + Math.cos(a) * 30, 62 + Math.sin(a) * 30); c.stroke(); }
  },
  hockeytown(c, ink, _a, logo, k) { word(c, "HOCKEYTOWN", 50, 124, 18, ink("w"), "", { r: 112, heavy: 0.19 }); if (logo) { const l = edged(recolour(k, logo, undefined), ink("w"), 0.012); c.drawImage(l, 12, 30, 80, (80 * l.height) / l.width); } },
  oilers(c, ink) {
    c.save(); c.translate(50, 46); c.rotate(-0.2); c.textAlign = "center"; c.textBaseline = "middle"; c.font = `italic 700 46px "Brush Script MT", "Segoe Script", "Snell Roundhand", cursive`;
    c.fillStyle = ink("o"); c.fillRect(-34, 25, 80, 4.4); c.fillRect(-10, -33, 54, 4.4); c.lineJoin = "round"; c.strokeStyle = ink("n"); c.lineWidth = 4.5; c.strokeText("Oilers", 0, 0, 100); c.fillStyle = ink("n"); c.fillText("Oilers", 0, 0, 100); c.restore();
  },
  /** Their shield, which says Panthers at home and Florida on the road. */
  panthers(c, _ink, _a, logo, k) {
    if (!logo) return; const l = recolour(k, logo, undefined), h = (100 * l.height) / l.width; c.drawImage(l, 0, 0, 100, h);
    c.fillStyle = "#ee0a2c"; c.beginPath(); c.moveTo(9, 15.4); c.quadraticCurveTo(50, -1, 91, 15.4); c.lineTo(91, 30.4); c.quadraticCurveTo(50, 16.5, 9, 30.4); c.fill();
    word(c, "PANTHERS", 50, 125.4, 10.5, "#ffffff", "", { r: 110, heavy: 0.2, gap: 0.06 });
  },
  palm(c, ink) {
    lined(c, () => circle(c, 48, 52, 33), ink("y"), [[ink("n"), 5]]);
    c.save(); circle(c, 48, 52, 33); c.clip(); c.fillStyle = ink("p"); for (const [y, h] of [[58, 3], [65, 4], [73, 5], [81, 6]]) c.fillRect(0, y, 100, h); c.restore();
    c.strokeStyle = ink("n"); c.lineCap = "round"; c.lineWidth = 5; c.beginPath(); c.moveTo(62, 84); c.quadraticCurveTo(72, 55, 68, 26); c.stroke();
    c.fillStyle = ink("n"); for (const a of [-2.9, -2.35, -1.7, -0.9, -0.25, 0.3]) { c.save(); c.translate(68, 26); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(16, -9, 31, 5); c.quadraticCurveTo(15, 0, 0, 0); c.fill(); c.restore(); }
    for (const m of [-1, 1]) for (const [l, w] of [[ink("n"), 7], [ink("o"), 3.6]] as const) { c.strokeStyle = l; c.lineWidth = w; c.beginPath(); c.moveTo(48 + m * 32, 24); c.lineTo(48 - m * 24, 84); c.lineTo(48 - m * 38, 87); c.stroke(); }
  },
  /** The kings' crown of the first years. */
  crown(c, ink) {
    const out = () => { c.beginPath(); c.moveTo(14, 80); c.quadraticCurveTo(50, 92, 86, 80); c.lineTo(89, 65); c.quadraticCurveTo(103, 47, 91, 35); c.quadraticCurveTo(76, 21, 58, 29); c.lineTo(58, 22); c.quadraticCurveTo(64, 14, 50, 6); c.quadraticCurveTo(36, 14, 42, 22); c.lineTo(42, 29); c.quadraticCurveTo(24, 21, 9, 35); c.quadraticCurveTo(-3, 47, 11, 65); c.closePath(); };
    lined(c, out, ink("s"), [[ink("s"), 4], [ink("k"), 0]]); c.strokeStyle = ink("k"); c.lineWidth = 3.4;
    for (const x of [-30, -14, 14, 30]) { c.beginPath(); c.moveTo(50 + x * 0.95, 64); c.quadraticCurveTo(50 + x * 1.42, 44, 50 + x * 0.3, 31); c.stroke(); }
    c.beginPath(); c.moveTo(50, 63); c.lineTo(50, 31); c.stroke(); c.beginPath(); c.moveTo(12, 65); c.quadraticCurveTo(50, 77, 88, 65); c.stroke();
    c.fillStyle = ink("k"); for (const [x, y] of [[26, 76], [38, 79], [50, 80], [62, 79], [74, 76]]) { circle(c, x, y, 2.6); c.fill(); } for (const x of [22, 39, 61, 78]) { circle(c, x, 53 - Math.abs(50 - x) * 0.06, 2.8); c.fill(); }
  },
  rangers(c, ink, [cols]) { diagonal(c, "RANGERS", ink(cols[0]), ink(cols[1])); },
  newyork(c, ink, [cols]) { diagonal(c, "NEW YORK", ink(cols[0]), ink(cols[1])); },
  utah(c, ink) { word(c, "UTAH", 50, 50, 34, ink("k"), ink("i"), { slope: 0.72, edge: 0.16, heavy: 0.27, plain: true }); },
  anchor(c, ink) {
    c.strokeStyle = ink("c"); c.fillStyle = ink("c"); c.lineCap = "butt"; c.lineWidth = 6; circle(c, 50, 9, 6); c.lineWidth = 4; c.stroke();
    c.lineWidth = 7; c.beginPath(); c.moveTo(50, 15); c.lineTo(50, 90); c.stroke(); c.lineWidth = 5; c.beginPath(); c.moveTo(35, 24); c.lineTo(65, 24); c.stroke();
    c.lineWidth = 9; c.beginPath(); c.moveTo(18, 57); c.quadraticCurveTo(24, 86, 50, 90); c.quadraticCurveTo(76, 86, 82, 57); c.stroke();
    shape(c, [18, 44, 32, 64, 8, 66]); c.fill(); shape(c, [82, 44, 92, 66, 68, 64]); c.fill(); shape(c, [50, 99, 42, 86, 58, 86]); c.fill();
  },
  /** A fin in the water. */
  fin(c, ink) {
    lined(c, () => circle(c, 50, 50, 43), ink("w"), [[ink("w"), 13], [ink("k"), 8], [ink("t"), 5]]);
    c.save(); circle(c, 50, 50, 43); c.clip(); c.fillStyle = ink("t"); c.beginPath(); c.moveTo(0, 74); c.quadraticCurveTo(28, 60, 52, 71); c.quadraticCurveTo(76, 81, 100, 66); c.lineTo(100, 100); c.lineTo(0, 100); c.fill(); c.restore();
    lined(c, () => { c.beginPath(); c.moveTo(3, 17); c.quadraticCurveTo(62, 16, 82, 71); c.quadraticCurveTo(60, 77, 40, 65); c.quadraticCurveTo(44, 34, 3, 17); c.closePath(); }, ink("k"), [[ink("w"), 6]]);
  },
  /** A club's logo in a ring with words round it. */
  ring(c, ink, [, ring, line, inside, top, low], logo, k) {
    lined(c, () => circle(c, 50, 50, 44), ink(ring), [[ink(line), 8]]); lined(c, () => circle(c, 50, 50, 27), ink(inside), [[ink(line), 4]]);
    const text = ink(line); word(c, top.replace(/[^A-Z ]/g, ""), 50, 50, 10.5, text, "", { r: 35.5, heavy: 0.19 }); word(c, low, 50, 50, 10.5, text, "", { r: -35.5, heavy: 0.19 });
    if (logo) { const l = recolour(k, logo, k.tri === "TBL" ? "002868>l ffffff>k" : undefined), s = 36 / Math.max(l.width, l.height); c.drawImage(l, 50 - (l.width * s) / 2, 50 - (l.height * s) / 2, l.width * s, l.height * s); }
  },
  leaf(c, ink) { lined(c, () => shape(c, LEAF), ink("n")); c.strokeStyle = ink("c"); c.lineWidth = 0.9; for (const [x, y] of [[50, 14], [70, 24], [84, 40], [30, 24], [16, 40]]) { c.beginPath(); c.moveTo(50, 62); c.lineTo(x, y); c.stroke(); } word(c, "TORONTO", 50, 33, 19, ink("n"), "", { r: -66, heavy: 0.22 }); },
  shamrock(c, ink) {
    const lobe = (a: number) => { c.save(); c.translate(50, 48); c.rotate(a); c.moveTo(0, 0); c.bezierCurveTo(-8, -10, -27, -20, -22, -36); c.bezierCurveTo(-18, -47, -4, -47, 0, -38); c.bezierCurveTo(4, -47, 18, -47, 22, -36); c.bezierCurveTo(27, -20, 8, -10, 0, 0); c.restore(); };
    lined(c, () => { c.beginPath(); lobe(0); lobe(2.02); lobe(-2.02); c.moveTo(48, 46); c.quadraticCurveTo(52, 78, 42, 98); c.lineTo(50, 98); c.quadraticCurveTo(58, 78, 54, 46); }, ink("g"), [[ink("w"), 7]]);
    word(c, "ST PATS", 50, 53, 12, ink("w"), "", { heavy: 0.22 });
  },
  /** The U with a tusk through it. */
  horn(c, ink) {
    lined(c, () => shape(c, [14, 6, 42, 6, 42, 62, 47, 68, 55, 68, 60, 62, 60, 6, 88, 6, 88, 70, 68, 94, 32, 94, 14, 70]), ink("k"), [[ink("w"), 5]]);
    lined(c, () => { c.beginPath(); c.moveTo(3, 44); c.quadraticCurveTo(30, 72, 60, 58); c.quadraticCurveTo(80, 48, 93, 22); c.quadraticCurveTo(92, 58, 68, 74); c.quadraticCurveTo(30, 92, 3, 44); c.closePath(); }, ink("w"), [[ink("k"), 4]]);
  },
  /** The flying skate. */
  skate(c, ink) {
    lined(c, () => circle(c, 52, 48, 38), ink("k"), [[ink("r"), 9], [ink("y"), 1]]); c.save(); c.transform(1, -0.22, 0, 1, 0, 12); c.lineJoin = "round";
    lined(c, () => shape(c, [30, 14, 62, 8, 66, 34, 92, 46, 104, 60, 100, 70, 18, 72, 22, 48]), ink("y"), [[ink("k"), 6]]);
    c.strokeStyle = ink("r"); c.lineWidth = 4; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(-4 + i * 5, 26 + i * 9); c.lineTo(60 + i * 8, 22 + i * 9); c.stroke(); }
    lined(c, () => shape(c, [-6, 86, 4, 78, 104, 76, 112, 70, 108, 86, 4, 90]), ink("y"), [[ink("k"), 5]]); c.strokeStyle = ink("y"); c.lineWidth = 5; for (const x of [30, 84]) { c.beginPath(); c.moveTo(x, 70); c.lineTo(x, 82); c.stroke(); } c.restore();
  },
  /** The Capitol, two sticks behind it. */
  dome(c, ink) {
    for (const m of [-1, 1]) for (const [l, w] of [[ink("w"), 8], [ink("k"), 4.5]] as const) { c.lineCap = "round"; c.strokeStyle = l; c.lineWidth = w; c.beginPath(); c.moveTo(50 + m * 30, 12); c.lineTo(50 - m * 34, 88); c.lineTo(50 - m * 46, 90); c.stroke(); }
    c.fillStyle = ink("t"); for (const x of [10, 90]) { star(c, x, 34, 12); c.fill(); }
    lined(c, () => { c.beginPath(); c.moveTo(24, 58); c.lineTo(24, 46); c.lineTo(30, 46); c.bezierCurveTo(30, 28, 38, 20, 46, 18); c.lineTo(48, 6); c.lineTo(52, 6); c.lineTo(54, 18); c.bezierCurveTo(62, 20, 70, 28, 70, 46); c.lineTo(76, 46); c.lineTo(76, 58); c.closePath(); }, ink("w"), [[ink("k"), 5]]);
    c.strokeStyle = ink("k"); c.lineWidth = 1.6; for (let x = 32; x <= 68; x += 6) { c.beginPath(); c.moveTo(x, 56); c.lineTo(x, 47); c.stroke(); } for (const x of [38, 44, 50, 56, 62]) { c.beginPath(); c.moveTo(x, 44); c.quadraticCurveTo(50 + (x - 50) * 0.8, 28, 50 + (x - 50) * 0.35, 21); c.stroke(); }
    lined(c, () => shape(c, [2, 56, 98, 56, 98, 76, 2, 76]), ink("k"), [[ink("w"), 5], [ink("b"), 2]]); word(c, "CAPITALS", 50, 66, 13, ink("w"), "", { heavy: 0.22, gap: 0.04 });
  },
  /** The first Jets: a roundel, the name with a jet for its J. */
  jets(c, ink) {
    lined(c, () => circle(c, 50, 50, 44), ink("n"), [[ink("r"), 5]]); c.fillStyle = ink("r"); circle(c, 33, 38, 15); c.fill();
    c.strokeStyle = ink("w"); c.lineWidth = 5; c.lineCap = "butt"; c.beginPath(); c.moveTo(66, 12); c.lineTo(44, 58); c.lineTo(28, 58); c.stroke();
    c.save(); c.transform(1, 0, -0.18, 1, 11, 0); word(c, "ETS", 66, 55, 19, ink("w"), "", { heavy: 0.24 }); c.restore(); c.fillStyle = ink("w"); shape(c, [10, 66, 88, 66, 84, 71, 12, 71]); c.fill(); word(c, "WINNIPEG", 50, 79, 11, ink("r"), "", { heavy: 0.22, gap: 0.03 });
  },
};

function bigC(c: Ctx, x: number, y: number, r: number, w: number, fill: string, line: string, lw: number, outer = "") {
  for (const [l, more, open] of [...(outer ? [[outer, lw * 3.4, 0.4]] as const : []), [line, lw * 2, 0.44], [fill, 0, 0.52]] as const) { c.strokeStyle = l; c.lineWidth = w + more; c.lineCap = "butt"; c.beginPath(); c.arc(x, y, r, open, Math.PI * 2 - open); c.stroke(); }
}

/** A word down across the chest, each letter upright, with a shadow. */
function diagonal(c: Ctx, text: string, fill: string, line: string) {
  c.save(); c.translate(1.4, 1.6); word(c, text, 50, 50, 24, line, line, { slope: 0.68, edge: 0.1, heavy: 0.24, gap: -0.06 }); c.restore();
  word(c, text, 50, 50, 24, fill, line, { slope: 0.68, edge: 0.1, heavy: 0.24, gap: -0.06 });
}

/** A drawing with a line of cloth sewn round it, `w` of its size wide. */
function edged(el: HTMLCanvasElement, colour: string, w: number): HTMLCanvasElement {
  const r = Math.ceil(Math.max(el.width, el.height) * w), out = canvas(el.width + 2 * r, el.height + 2 * r), c = out.getContext("2d")!;
  for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12; c.drawImage(el, r + Math.cos(a) * r, r + Math.sin(a) * r); }
  c.globalCompositeOperation = "source-in"; c.fillStyle = colour; c.fillRect(0, 0, out.width, out.height); c.globalCompositeOperation = "source-over"; c.drawImage(el, r, r); return out;
}

/** What's on the chest, `logo` being the club's own. Nothing, if it's the logo and there isn't one. */
export function drawCrest(k: Kit, logo: Drawable | null): HTMLCanvasElement | null {
  const cr = k.spec.crest ?? {}, ink = (l: string) => inkOf(k, l); let el: HTMLCanvasElement;
  if (cr.draw) {
    const [name, ...arg] = cr.draw.split(":"), big = canvas(1024, 1024), c = big.getContext("2d")!;
    c.scale(1024 / 160, 1024 / 160); c.translate(30, 30); DRAWN[name](c, ink, arg, logo, k); el = trim(big);
  } else if (logo) el = recolour(k, logo, cr.map); else return null;
  if (cr.edge) el = edged(el, ink(cr.edge), 0.012);
  // an even size, and room round it (the 3D view blurs it into its smaller copies)
  const size = 768, s = (size * 0.94) / Math.max(el.width, el.height), w = Math.round(el.width * s + size * 0.06), h = Math.round(el.height * s + size * 0.06), out = canvas(w, h), c = out.getContext("2d")!;
  c.imageSmoothingQuality = "high"; c.drawImage(el, size * 0.03, size * 0.03, el.width * s, el.height * s); return out;
}

/* ---------- for the 3D view ---------- */

/** What Unity is told about a uniform (MatchData.cs, KitData). */
export function kitJson(k: Kit, home: Kit, sheet: string, crest: string, crestSize: { width: number; height: number } | null) {
  const s = k.spec, ink = (l: string | undefined) => (l ? inkOf(k, l) : ""), size = ((s.crest?.size ?? 0.31) * 1.07) / 0.94, big = crestSize ? Math.max(crestSize.width, crestSize.height) : 1;
  const arms = s.arms ?? s.num, accent = bands(s.cuff).concat(bands(s.hem)).map((b) => b[0]).find((l) => l !== s.body && l !== "w") ?? s.num[0], y = s.yoke, hb = home.spec;
  return {
    sheet, crest, crestX: 0, crestY: (s.crest?.y ?? 50) * BODY, crestW: crestSize ? (size * crestSize.width) / big : size, crestH: crestSize ? (size * crestSize.height) / big : size, crestEdge: "",
    body: ink(s.body), sleeve: ink(s.arm ?? s.body), sock: ink(s.leg ?? s.body), pants: ink(s.pants), helmet: ink(s.helmet), gloves: ink(s.gloves), trim: ink(accent), collar: ink(s.collar[0]), collarTrim: ink(s.collar[1]),
    number: ink(s.num[0]), outline: ink(s.num[1]), name: ink(s.name ?? s.num[0]), plate: ink(s.plate), armNumber: ink(arms[0]), armOutline: ink(arms[1]), armDrop: (s.drop ?? 0) * ARM,
    yoke: y ? (y[1] - total(bands(y[2]))) * BODY : 0, fans: inkOf(home, hb.body), fans2: inkOf(home, hb.arm && hb.arm !== hb.body ? hb.arm : hb.num[0]),
  };
}
export type KitJson = ReturnType<typeof kitJson>;

const url = (el: HTMLCanvasElement) => new Promise<string>((res) => el.toBlob((b) => res(b ? URL.createObjectURL(b) : "")));
const made = new Map<string, Promise<KitJson>>();
/** A uniform ready for the 3D view, drawn the first time it's worn. */
export function dressed(k: Kit, home: Kit, logo: Promise<Drawable | null>): Promise<KitJson> {
  const key = `${k.tri}-${k.id}`; let p = made.get(key);
  if (!p) made.set(key, (p = (async () => { const crest = drawCrest(k, await logo); const [a, b] = await Promise.all([url(drawSheet(k)), crest ? url(crest) : ""]); return kitJson(k, home, a, b, crest); })()));
  return p;
}

/* ---------- for the crowd ---------- */

/** One jersey in the fans' picture: its front, a sleeve and its back side by side (Wear.cginc reads them), and how many of a jersey's metres that is. */
const WORN = { w: 768, h: 320, front: 336, sleeve: 96, up: 0.8 }, DIGITS = 192;

/**
 * What the 3D view is told about the fans' jerseys (MatchData.cs, WearData): the home club's uniforms, then the visitors',
 * in the order they're in the picture, and which each club has on tonight.
 */
export function wearJson(home: Kit[], away: Kit[], now: { home: string; away: string }) {
  const all = [...home, ...away], at = (l: Kit[], id: string) => Math.max(0, l.findIndex((k) => k.id === id));
  return { home: home.length, away: away.length, homeNow: at(home, now.home), awayNow: at(away, now.away), body: all.map((k) => inkOf(k, k.spec.body)), ink: all.map((k) => inkOf(k, k.spec.num[0])), edge: all.map((k) => inkOf(k, k.spec.num[1])) };
}

/** Every jersey the fans wear in one picture, two across, and under them the figures for their backs (red, their outline green). */
export async function drawWorn(kits: Kit[], logo: (tri: string) => Promise<Drawable | null>): Promise<HTMLCanvasElement> {
  const el = canvas(WORN.w * 2, WORN.h * Math.ceil(kits.length / 2) + DIGITS), c = el.getContext("2d")!; c.imageSmoothingQuality = "high";
  c.fillStyle = "#000"; c.fillRect(0, 0, el.width, el.height);
  for (const [i, k] of kits.entries()) {
    const sheet = drawSheet(k), crest = drawCrest(k, await logo(k.tri)), s = k.spec, x = (i % 2) * WORN.w, y = Math.floor(i / 2) * WORN.h, cut = FRONT.h * (1 - WORN.up / FRONT.up);
    const px = WORN.h / WORN.up, sx = WORN.front / FRONT.across, mid = x + WORN.front / 2, sleeve = x + WORN.front, back = sleeve + WORN.sleeve;
    c.save(); c.beginPath(); c.rect(x, y, WORN.w, WORN.h); c.clip();
    for (const [from, to] of [[FRONT.x, x], [BACK.x, back]]) c.drawImage(sheet, from + 1, FRONT.y + cut, FRONT.w - 2, FRONT.h - cut, to, y, WORN.front, WORN.h);
    // the sleeve, half a metre of it, with the shoulder's cloth over the yoke's edge
    c.drawImage(sheet, SLEEVE.x + SLEEVE.w * 0.38, SLEEVE.y + SLEEVE.h * (1 - 0.52 / SLEEVE.up), SLEEVE.w * 0.24, SLEEVE.h * (0.52 / SLEEVE.up), sleeve, y, WORN.sleeve, WORN.h);
    if (s.yoke) {
      const low = (s.yoke[1] - total(bands(s.yoke[2]))) * BODY, down = Math.max(0, 0.68 - low); // (how far down the arm it comes)
      const from = FRONT.y + FRONT.h * (1 - 0.68 / FRONT.up); c.drawImage(sheet, FRONT.x + 12, from, 4, FRONT.h * (down / FRONT.up), sleeve, y, WORN.sleeve, WORN.h * (down / 0.52));
    }
    if (crest) { const j = kitJson(k, k, "", "", crest); c.drawImage(crest, mid - (j.crestW / 2) * sx, y + WORN.h - (j.crestY + j.crestH / 2) * px, j.crestW * sx, j.crestH * px); }
    for (const [m, deep] of [[mid, 0.056], [back + WORN.front / 2, 0.03]]) for (const [l, more] of [[s.collar[1], 0.014], [s.collar[0], 0]] as const) { c.fillStyle = inkOf(k, l); c.beginPath(); c.ellipse(m, y, (0.125 + more) * sx, (deep + more) * px, 0, 0, Math.PI); c.fill(); }
    c.restore(); await new Promise((r) => setTimeout(r)); // (a breath between them, so the page never stalls)
  }
  const wide = el.width / 10, top = el.height - DIGITS; c.textAlign = "center"; c.textBaseline = "alphabetic"; c.lineJoin = "round"; c.font = "bold 200px 'Arial Narrow', Arial, sans-serif";
  for (let d = 0; d < 10; d++) {
    c.save(); c.beginPath(); c.rect(d * wide, top, wide, DIGITS); c.clip(); c.translate((d + 0.5) * wide, el.height - 24); const m = c.measureText(String(d)); c.scale((wide * 0.72) / m.width, 1);
    c.strokeStyle = "#0f0"; c.lineWidth = 34; c.strokeText(String(d), 0, 0); c.fillStyle = "#f00"; c.fillText(String(d), 0, 0); c.restore();
  }
  return el;
}

const stands = new Map<string, Promise<string>>();
/** That picture's address, drawn the first time two clubs meet. (Only the last few are kept.) */
export function wornUrl(kits: Kit[], logo: (tri: string) => Promise<Drawable | null>): Promise<string> {
  const key = kits.map((k) => k.tri + k.id).join(); let p = stands.get(key);
  if (!p) {
    stands.set(key, (p = drawWorn(kits, logo).then(url)));
    if (stands.size > 4) { const [old, gone] = [...stands][0]; stands.delete(old); void gone.then((u) => URL.revokeObjectURL(u), () => {}); }
  }
  return p;
}

/* ---------- a picture of the jersey ---------- */

/** The jersey from the front, on a canvas about as wide as it's tall. */
export function drawJersey(el: HTMLCanvasElement, k: Kit, sheet: HTMLCanvasElement, crest: HTMLCanvasElement | null) {
  const c = el.getContext("2d")!, W = el.width, H = el.height, s = k.spec, m = Math.min(W / 1.02, H / 0.92); // pixels a metre
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.imageSmoothingQuality = "high";
  const X = (x: number) => W / 2 + x * m, Y = (y: number) => H - (y + 0.03) * m;
  const torso = () => { c.beginPath(); c.moveTo(X(-0.285), Y(0)); c.lineTo(X(-0.28), Y(0.5)); c.lineTo(X(-0.27), Y(0.74)); c.quadraticCurveTo(X(-0.2), Y(0.84), X(-0.1), Y(0.86)); c.quadraticCurveTo(X(0), Y(0.76), X(0.1), Y(0.86)); c.quadraticCurveTo(X(0.2), Y(0.84), X(0.27), Y(0.74)); c.lineTo(X(0.28), Y(0.5)); c.lineTo(X(0.285), Y(0)); c.closePath(); };
  const arm = (d: number) => { c.beginPath(); c.moveTo(X(d * 0.14), Y(0.85)); c.quadraticCurveTo(X(d * 0.33), Y(0.84), X(d * 0.39), Y(0.62)); c.lineTo(X(d * 0.475), Y(0.09)); c.lineTo(X(d * 0.315), Y(0.045)); c.lineTo(X(d * 0.27), Y(0.42)); c.lineTo(X(d * 0.22), Y(0.7)); c.closePath(); };
  const line = () => { c.lineWidth = Math.max(1, m * 0.006); c.strokeStyle = "rgba(0,0,0,.55)"; c.lineJoin = "round"; c.stroke(); };
  const cloth = () => c.drawImage(sheet, FRONT.x + 1, FRONT.y, FRONT.w - 2, FRONT.h, X(-FRONT.across / 2), Y(FRONT.up), FRONT.across * m, FRONT.up * m);
  for (const d of [-1, 1]) {
    c.save(); arm(d); c.clip();
    c.save(); c.translate(X(d * 0.395), Y(0.062)); c.scale(-d, 1); c.rotate(0.17); // (the outside of the arm at its edge, its front toward the body)
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI, b = ((i + 1) / 16) * Math.PI, x0 = Math.cos(a) * 0.1, x1 = Math.cos(b) * 0.1; c.drawImage(sheet, SLEEVE.x + SLEEVE.w * (0.5 + i / 32), SLEEVE.y, SLEEVE.w / 32, SLEEVE.h, -x0 * m - 0.5, -SLEEVE.up * m, (x0 - x1) * m + 1, SLEEVE.up * m); }
    c.restore();
    if (s.yoke) { const low = (s.yoke[1] - total(bands(s.yoke[2]))) * BODY; c.beginPath(); c.rect(0, 0, W, Y(low)); c.clip(); cloth(); }
    c.restore(); arm(d); line();
  }
  c.save(); torso(); c.clip(); cloth();
  const g = c.createLinearGradient(X(-0.29), 0, X(0.29), 0); g.addColorStop(0, "rgba(0,0,0,.2)"); g.addColorStop(0.18, "rgba(0,0,0,0)"); g.addColorStop(0.82, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.2)"); c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore();
  torso(); line();
  // the collar
  const neck = (r: number) => { c.beginPath(); c.moveTo(X(-0.075 - r), Y(0.875)); c.quadraticCurveTo(X(-0.07), Y(0.77 - r), X(0), Y(0.745 - r)); c.quadraticCurveTo(X(0.07), Y(0.77 - r), X(0.075 + r), Y(0.875)); c.quadraticCurveTo(X(0), Y(0.835), X(-0.075 - r), Y(0.875)); c.closePath(); };
  neck(0.034); c.fillStyle = inkOf(k, s.collar[1]); c.fill(); line(); neck(0.024); c.fillStyle = inkOf(k, s.collar[0]); c.fill(); neck(0); c.fillStyle = "#17181a"; c.fill();
  if (crest) { const j = kitJson(k, k, "", "", crest), f = 0.94; c.drawImage(crest, X(-j.crestW * f / 2), Y(j.crestY + j.crestH * f / 2), j.crestW * f * m, j.crestH * f * m); }
}
