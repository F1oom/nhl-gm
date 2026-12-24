/**
 * Light and dark (index.css, ui/teamColors.ts): in both, the ink and the status colours read on every surface they sit on,
 * and every club's and country's colour does as your accent, on a button and as a bar or a name.
 *
 * Run:  node --import tsx scripts/theme-check.ts
 */
import fs from "node:fs";
const T = await import("../src/ui/teamColors.ts");
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const css = fs.readFileSync("src/index.css", "utf8");
const block = (sel: string) => { const i = css.indexOf(`\n${sel} {`); return css.slice(i, css.indexOf("\n}", i)); };
const tokens = (s: string) => Object.fromEntries([...s.matchAll(/--([\w-]+):\s*oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)/g)].map((m) => [m[1], [+m[2] / 100, +m[3], +m[4]]]));
/** Luminance of an oklch colour, and of a hex one. */
const lumOk = ([l, c, h]: number[]) => {
  const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963 * a + 0.2158 * b) ** 3, M = (l - 0.1056 * a - 0.0639 * b) ** 3, S = (l - 0.0895 * a - 1.2915 * b) ** 3;
  const [r, g, bl] = [4.0767 * L - 3.3077 * M + 0.231 * S, -1.2685 * L + 2.6098 * M - 0.3413 * S, -0.0042 * L - 0.7034 * M + 1.7076 * S].map((v) => Math.max(0, Math.min(1, v)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
};
const lumHex = (x: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const light = tokens(block(":root")), modes = { light, dark: { ...light, ...tokens(block(':root[data-theme="dark"]')) } };
const tris = [...Object.keys(T.TEAM_COLORS), ...Object.keys(T.NATION_COLORS)];
for (const [mode, t] of Object.entries(modes)) {
  T.setDarkPaper(mode === "dark");
  const low = (inks: string[], on: string[]) => Math.min(...inks.flatMap((i) => on.map((s) => ratio(lumOk(t[i]), lumOk(t[s])))));
  const ink = low(["ink", "ink-2", "ink-3"], ["desk", "sheet", "sheet-2"]), status = low(["good", "warn", "bad"], ["desk", "sheet"]);
  check(ink >= 4.5 && status >= 4.5, `${mode}: ink reads at ${ink.toFixed(1)}:1 or better on every surface, good, caution and bad at ${status.toFixed(1)}:1`);
  check(ratio(lumOk(t.desk), lumOk(t.sheet)) > 1.1 && (mode === "dark") === (lumOk(t.sheet) < 0.1), `${mode}: the sheet stands off the page`);
  const paper = Math.min(...["desk", "sheet"].map((s) => Math.min(...tris.map((x) => ratio(lumHex(T.clubAccent(x).text), lumOk(t[s]))))));
  const on = Math.min(...tris.map((x) => { const a = T.clubAccent(x); return ratio(lumHex(a.fill), lumHex(a.on)); }));
  const bar = Math.min(...tris.map((x) => ratio(lumHex(T.barColor(x)), lumOk(t.sheet))));
  check(paper >= 4.4 && on >= 4.4 && bar >= 4.4, `${mode}: all ${tris.length} clubs and countries read as text (${paper.toFixed(1)}:1), under a button's words (${on.toFixed(1)}:1) and as a bar (${bar.toFixed(1)}:1)`);
  const gone = tris.filter((x) => mode === "dark" && ratio(lumHex(T.clubAccent(x).fill), lumOk(t.sheet)) < 2);
  check(!gone.length, `${mode}: no club's button sinks into the page${gone.length ? `: ${gone.join(", ")}` : ""}`);
}
// a lifted navy stays blue, not grey or purple
const hue = (x: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)); return b > g && g > r && b - r > 60; };
T.setDarkPaper(true);
const navies = ["WPG", "TOR", "TBL", "BUF", "CBJ", "VAN", "STL", "NYR"], off = navies.filter((x) => !hue(T.clubAccent(x).fill) || !hue(T.barColor(x)));
check(!off.length, `dark: the navies (${navies.join(", ")}) come up blue${off.length ? `, but not ${off.join(", ")}` : ""}`);
console.log(fails ? `\n${fails} failed` : "\nAll good"); process.exit(fails ? 1 : 0);
