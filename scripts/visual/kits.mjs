/**
 * Pictures of every uniform in src/ui/kits.ts, drawn by the app's own code, to lay beside the real ones.
 *
 *   node scripts/visual/kits.mjs [CLUBS|all] [--rows 3]      (.cache/visual/kits/<n>.png, not in git)
 */
import path from "node:path";
import { build } from "esbuild";
import { open, ROOT } from "./browser.mjs";

/** The app's kit code as a script that leaves it all on `window.KIT`. */
export async function kitCode() {
  const r = await build({ stdin: { contents: 'export * from "./src/ui/kits.ts"; export * from "./src/ui/kitArt.ts"; export { TEAM_COLORS } from "./src/ui/teamColors.ts";', resolveDir: ROOT, loader: "ts" }, bundle: true, write: false, format: "iife", globalName: "KIT", target: "es2022" });
  return r.outputFiles[0].text + ";window.KIT=KIT;";
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const args = process.argv.slice(2), rows = Number(args[args.indexOf("--rows") + 1]) || 3;
  const b = await open({ w: 1500, h: 330 * rows });
  try {
    await b.run((await kitCode()) + "0");
    const shown = await b.run(`(async () => {
      document.body.innerHTML = ""; document.body.style.cssText = "margin:0;background:#8fa9a0;font:600 15px sans-serif;display:flex;flex-wrap:wrap;align-content:flex-start"; document.documentElement.style.overflow = "hidden";
      const pick = ${JSON.stringify(args[0] ?? "all")}, list = [];
      for (const tri of pick === "all" ? Object.keys(KIT.TEAM_COLORS) : pick.split(",")) for (const id of KIT.kitsOf(tri)) list.push([tri, id]);
      const load = async (n) => { const i = new Image(); i.src = "/" + KIT.pictureFile(n); await i.decode(); return i; };
      window.show = async (from, n) => { document.body.innerHTML = ""; for (const [tri, id] of list.slice(from, from + n)) {
        const k = KIT.kitOf(tri, id, KIT.TEAM_COLORS[tri]), pic = await load(KIT.pictureOf(k));
        const box = document.createElement("div"); box.style.cssText = "width:300px;height:330px;position:relative"; const el = document.createElement("canvas"); el.width = 300; el.height = 300;
        KIT.drawJersey(el, k, KIT.drawSheet(k), KIT.drawCrest(k, pic)); box.append(el, Object.assign(document.createElement("div"), { textContent: tri + " " + id, style: "text-align:center" })); document.body.append(box); } return true; };
      return list.length; })()`);
    for (let i = 0, n = 5 * rows; i * n < shown; i++) { await b.run(`show(${i * n}, ${n})`); await b.shot(path.join(ROOT, `.cache/visual/kits/${i}.png`)); }
    console.log(`${shown} uniforms`); const bad = b.logs.filter((l) => /EXCEPTION|rror/.test(l)); if (bad.length) console.log(bad.join("\n"));
  } finally { await b.close(); }
  process.exit();
}
