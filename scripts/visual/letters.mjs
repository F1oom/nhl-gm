/**
 * The lettering on the arena's scoreboard and ribbon boards: one picture of every character, and how wide each is
 * (unity/Assets/Resources/Rink/lettering.bytes, a PNG, and letters.json).
 *
 *   node scripts/visual/letters.mjs
 *
 * The lettering is Inter (SIL Open Font License), from the copy that comes with Blender.
 */
import fs from "node:fs";
import path from "node:path";
import { page } from "./page.mjs";

const ROOT = path.resolve(import.meta.dirname, "../.."), BL = "C:/Program Files (x86)/Steam/steamapps/common/Blender";
const font = fs.readdirSync(BL).map((d) => path.join(BL, d, "datafiles/fonts/Inter.woff2")).find((f) => fs.existsSync(f));
if (!font) throw new Error("Blender's Inter.woff2 wasn't found");
const W = 1024, H = 512, SIZE = 88, ROW = 100;
const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.-'&!/#";
const p = await page(`<!doctype html><meta charset="utf-8"><style>@font-face{font-family:Inter;src:url(data:font/woff2;base64,${fs.readFileSync(font).toString("base64")});font-weight:100 900}body{margin:0}canvas{display:block}</style><canvas id="c" width="${W}" height="${H}"></canvas>`, W, H);
try {
  const got = await p.run(`(async () => {
    await document.fonts.load("800 ${SIZE}px Inter"); const g = c.getContext("2d"); g.font = "800 ${SIZE}px Inter"; g.fontVariantNumeric = "tabular-nums"; g.fillStyle = "#fff"; g.textBaseline = "alphabetic";
    const out = { x: [], y: [], w: [] }; let x = 6, y = 0; const ten = g.measureText("0").width;
    for (const ch of ${JSON.stringify(chars)}) {
      const own = g.measureText(ch).width, w = ch >= "0" && ch <= "9" ? ten : own; if (x + w + 6 > ${W}) { x = 6; y += ${ROW}; }
      g.fillText(ch, x + (w - own) / 2, y + 82); out.x.push(+x.toFixed(2)); out.y.push(y); out.w.push(+w.toFixed(2)); x += w + 12;
    }
    return out;
  })()`);
  const dir = path.join(ROOT, "unity/Assets/Resources/Rink"), png = await p.shot();
  fs.writeFileSync(path.join(dir, "lettering.bytes"), png);
  fs.writeFileSync(path.join(dir, "letters.json"), JSON.stringify({ chars, row: ROW, cap: 64, base: 82, width: W, height: H, ...got }) + "\n");
  console.log(`letters: ${(png.length / 1024).toFixed(0)} KB, ${chars.length} characters, last row at ${Math.max(...got.y)}`);
} finally { await p.close(); }
