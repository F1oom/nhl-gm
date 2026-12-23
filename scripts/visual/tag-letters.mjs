/**
 * The lettering on the puck carrier's name tag, the same as the app's broadcast graphics (src/ui/Broadcast.tsx): names
 * in Hanken Grotesk, numbers in IBM Plex Mono. One picture of every character at the size the tag draws it
 * (unity/Assets/Resources/Rink/tagletters.bytes, a PNG, and tag.json: where each is, how wide, and the row's height and baseline).
 *
 *   node scripts/visual/tag-letters.mjs
 *
 * Both typefaces are SIL Open Font License, and come from the files the app ships (public/fonts).
 */
import fs from "node:fs";
import path from "node:path";
import { page } from "./page.mjs";

const ROOT = path.resolve(import.meta.dirname, "../.."), W = 1024, H = 256, ROW = 62, BASE = 47;
const face = (family, weight, file) => `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, "public/fonts", file)).toString("base64")}); }`;
const faces = face("Hanken Grotesk", "500 700", "hanken-grotesk-latin.woff2") + face("Hanken Grotesk Extended", "500 700", "hanken-grotesk-latin-ext.woff2") + face("IBM Plex Mono", 600, "ibm-plex-mono-600-latin.woff2");
// every letter in the league's names, and the rest of what western European and Slavic names use
const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-'.’áàâäåãæçčćďéèêëěíìîïłñňóòôöõøřšśťúùûüůýžźÁÄÅÆČÇÉÈÍŁÓÖØŘŠŽÜ";
const p = await page(`<!doctype html><meta charset="utf-8"><style>${faces}body{margin:0}canvas{display:block}</style><canvas id="c" width="${W}" height="${H}"></canvas>`, W, H);
try {
  const got = await p.run(`(async () => {
    const name = '700 41px "Hanken Grotesk", "Hanken Grotesk Extended"', number = '600 42px "IBM Plex Mono"', chars = ${JSON.stringify(chars)};
    await Promise.all([document.fonts.load(name, chars), document.fonts.load(number, "0123456789")]);
    if (!document.fonts.check(name) || !document.fonts.check(number) || document.fonts.size === 0) throw new Error("the typefaces didn't load");
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.textBaseline = "alphabetic"; const out = { x: [], y: [], w: [] }; let x = 4, y = 0;
    for (const ch of chars) {
      g.font = ch >= "0" && ch <= "9" ? number : name; const w = g.measureText(ch).width; if (x + w + 4 > ${W}) { x = 4; y += ${ROW}; }
      g.fillText(ch, x, y + ${BASE}); out.x.push(x); out.y.push(y); out.w.push(+w.toFixed(2)); x = Math.ceil(x + w + 8);
    }
    return out;
  })()`);
  if (Math.max(...got.y) + ROW > H) throw new Error("the lettering doesn't fit");
  const dir = path.join(ROOT, "unity/Assets/Resources/Rink"), png = await p.shot();
  fs.writeFileSync(path.join(dir, "tagletters.bytes"), png);
  fs.writeFileSync(path.join(dir, "tag.json"), JSON.stringify({ chars, row: ROW, base: BASE, ...got }) + "\n");
  console.log(`tag letters: ${(png.length / 1024).toFixed(0)} KB, ${chars.length} characters`);
} finally { await p.close(); }
