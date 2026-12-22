/**
 * The rink's advertisers, all made up: sixteen strips for the boards and eight marks for the ice, drawn into one picture that the
 * 3D view loads (unity/Assets/Resources/Rink/sponsors.bytes, a PNG).
 *
 *   node scripts/visual/sponsors.mjs
 *
 * The lettering is Inter (SIL Open Font License), from the copy that comes with Blender. Nothing else is borrowed.
 */
import fs from "node:fs";
import path from "node:path";
import { page } from "./page.mjs";

const ROOT = path.resolve(import.meta.dirname, "../.."), BL = "C:/Program Files (x86)/Steam/steamapps/common/Blender";
const font = fs.readdirSync(BL).map((d) => path.join(BL, d, "datafiles/fonts/Inter.woff2")).find((f) => fs.existsSync(f));
if (!font) throw new Error("Blender's Inter.woff2 wasn't found");

// small emblems in a 100 x 100 box, drawn in the current colour
const I = {
  peak: `<path d="M4 84 38 20 56 52 66 36 96 84Z"/><path d="M38 20 27 41 36 47 43 39 51 45Z" fill="var(--b)"/>`,
  kay: `<path d="M14 12h20v32L62 12h26L52 50l36 38H62L34 58v30H14Z"/>`,
  bolt: `<path d="M60 4 18 56h26L34 96 82 40H54Z"/>`,
  leaf: `<path d="M12 88C6 40 40 10 92 10 92 62 62 96 22 84L70 34Z"/>`,
  cup: `<path fill-rule="evenodd" d="M12 24h62v8h8a18 18 0 0 1 0 36h-10a26 26 0 0 1-24 18H36A24 24 0 0 1 12 62Zm62 18v16h7a8 8 0 0 0 0-16Z"/>`,
  bars: `<path d="M8 60h18v32H8ZM32 42h18v50H32ZM56 24h18v68H56ZM80 6h14v86H80Z"/>`,
  shield: `<path d="M50 4 90 18v32c0 26-18 38-40 46C28 88 10 76 10 50V18Z"/><path d="M50 22v54c14-6 24-14 24-28V30Z" fill="var(--b)"/>`,
  tread: `<path d="M4 18h26l22 32-22 32H4l22-32ZM48 18h26l22 32-22 32H48l22-32Z"/>`,
  wing: `<path d="M4 30h92L74 46H36ZM22 52h52L56 68H40ZM40 74h20L48 88Z"/>`,
  drop: `<path d="M50 4C66 32 82 46 82 64a32 32 0 0 1-64 0C18 46 34 32 50 4Z"/><path d="M34 62a16 16 0 0 0 16 16" fill="none" stroke="var(--b)" stroke-width="7"/>`,
  slice: `<path d="M8 22Q50 0 92 22L50 96Z"/><g fill="var(--b)"><circle cx="38" cy="38" r="7"/><circle cx="60" cy="36" r="7"/><circle cx="49" cy="60" r="7"/></g>`,
  hex: `<path fill-rule="evenodd" d="M50 4 90 27v46L50 96 10 73V27Zm0 22L29 38v24l21 12 21-12V38Z"/>`,
  arc: `<path d="M6 80a44 44 0 0 1 88 0H74a24 24 0 0 0-48 0Z"/><circle cx="50" cy="80" r="11"/>`,
  star: `<path d="M50 4 60 40 96 50 60 60 50 96 40 60 4 50 40 40Z"/>`,
};
const T = (bg, fg, icon, name, css = "", extra = "") => ({ bg, fg, icon, name, css, extra });
const boards = [
  T("#f4f6f8", "#0b4da2", "wing", "QUILLON AIR", "font-weight:800;font-style:italic"),
  T("#d21f2f", "#ffffff", "tread", "TUNDREL TIRES", "font-weight:900;letter-spacing:-3px"),
  T("#f4f6f8", "#123b2a", "leaf", "Farrowgate", "font-weight:700;letter-spacing:-2px", "HARDWARE"),
  T("#0d1b33", "#ffd23f", "bolt", "BRIGHTFEN", "font-weight:900;font-style:italic", "ENERGY"),
  T("#f4f6f8", "#c2410c", "slice", "Hearthly Pizza", "font-weight:900;letter-spacing:-3px"),
  T("#0a5c8f", "#ffffff", "kay", "kelvara", "font-weight:600;letter-spacing:4px", "MOBILE"),
  T("#f4f6f8", "#1a1a1a", "peak", "NORDWICK", "font-weight:800;letter-spacing:8px", "BANK"),
  T("#161616", "#f2f2f2", "hex", "VANTRELL", "font-weight:300;letter-spacing:14px", "MOTORS"),
  T("#f4f6f8", "#6b2d0e", "cup", "Oskaro Coffee", "font-weight:800;letter-spacing:-1px"),
  T("#ffffff", "#0077b6", "drop", "GLACIEL", "font-weight:900;font-style:italic;letter-spacing:4px", "SPRING WATER"),
  T("#154734", "#ffffff", "shield", "Stonehollow", "font-weight:600", "INSURANCE"),
  T("#f4f6f8", "#7a1f5c", "arc", "yondrel.travel", "font-weight:700;letter-spacing:-2px"),
  T("#f4b400", "#14213d", "bars", "MARROWBY", "font-weight:900;letter-spacing:2px", "BUILDERS"),
  T("#f4f6f8", "#b3122a", "star", "POLSTAD", "font-weight:900;font-style:italic;letter-spacing:6px", "SKATES &amp; STICKS"),
];
// the last two are the home club's own: white on whatever colour lies under them
const club = [`<b style="font-weight:900;font-style:italic;letter-spacing:10px">HOME ICE</b>`, `<b style="font-weight:800;letter-spacing:8px">HOCKEY LIVES HERE</b>`];
const ice = [
  T("transparent", "#0b4da2", "wing", "QUILLON", "font-weight:800;font-style:italic", "AIR"), T("transparent", "#c81d2e", "tread", "TUNDREL", "font-weight:900;letter-spacing:-2px", "TIRES"),
  T("transparent", "#1a1a1a", "peak", "NORDWICK", "font-weight:800;letter-spacing:2px", "BANK"), T("transparent", "#0077b6", "drop", "GLACIEL", "font-weight:900;font-style:italic", "SPRING WATER"),
  T("transparent", "#c2410c", "slice", "Hearthly", "font-weight:900;letter-spacing:-2px", "PIZZA"), T("transparent", "#154734", "shield", "Stonehollow", "font-weight:700;letter-spacing:-2px", "INSURANCE"),
  T("transparent", "#14213d", "hex", "VANTRELL", "font-weight:500;letter-spacing:4px", "MOTORS"), T("transparent", "#6b2d0e", "cup", "Oskaro", "font-weight:800", "COFFEE"),
];
const svg = (t, s) => `<svg viewBox="0 0 100 100" width="${s}" height="${s}" fill="currentColor">${I[t.icon]}</svg>`;
// (a strip is 1024 x 128 here and about 23.5 x 2.7 ft on the boards: drawn narrower by a tenth, it comes out right)
const strip = (t) => `<div class="s" style="background:${t.bg};color:${t.fg};--b:${t.bg}"><p>${svg(t, 84)}<b style="${t.css}">${t.name}</b>${t.extra ? `<i>${t.extra}</i>` : ""}</p></div>`;
const mark = (t) => `<div class="m" style="color:${t.fg};--b:#fff">${svg(t, 118)}<b style="${t.css}">${t.name}</b><i>${t.extra}</i></div>`;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${fs.readFileSync(font).toString("base64")});font-weight:100 900}
*{box-sizing:border-box;margin:0}body{width:2048px;height:1536px;font-family:Inter;display:flex;flex-wrap:wrap;align-content:flex-start}
.s{width:1024px;height:128px;overflow:hidden}.s p{display:flex;gap:26px;align-items:center;justify-content:center;height:128px;transform:scaleX(.91);white-space:nowrap}
.s b{font-size:80px;line-height:1}.s i{font-style:normal;font-weight:600;font-size:34px;letter-spacing:3px;align-self:center;padding-left:22px;border-left:5px solid currentColor}
.m{width:512px;height:256px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px}.m b{font-size:76px;line-height:1}.m i{font-style:normal;font-weight:700;font-size:30px;letter-spacing:8px}
</style>${boards.map(strip).join("")}${club.map((c) => `<div class="s" style="color:#fff"><p style="font-size:80px">${c}</p></div>`).join("")}${ice.map(mark).join("")}`;
const p = await page(html, 2048, 1536);
try {
  await p.run("document.fonts.ready.then(() => 1)");
  const png = await p.shot(), out = path.join(ROOT, "unity/Assets/Resources/Rink/sponsors.bytes");
  fs.writeFileSync(out, png); console.log(`${path.relative(ROOT, out)}: ${(png.length / 1024).toFixed(0)} KB`);
  await p.run(`document.body.style.background = "#8fa3b0"; 1`); fs.mkdirSync(path.join(ROOT, ".cache/visual"), { recursive: true }); fs.writeFileSync(path.join(ROOT, ".cache/visual/sponsors.png"), await p.shot());
} finally { await p.close(); }
