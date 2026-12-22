/**
 * Times the built 3D view in a real, visible Edge window: frames a second with no cap, the spread of frame times, the script
 * time, draws and triangles a frame, and the size of the build.
 *
 *   node scripts/visual/fps.mjs [--build public/unity] [--arenas TOR,WPG] [--sizes 1280x720,1920x1080] [--cams broadcast,close]
 *        [--off none,players,crowd,mirror,shadows,post]   (time it again with each left out, alone; "lod|30|82" sets how near the crowd's two solid versions are drawn)
 *        [--adapter high,low]   (another graphics card, by its LUID: see HKLM\SOFTWARE\Microsoft\DirectX)
 */
import fs from "node:fs";
import path from "node:path";
import { open, ROOT } from "./browser.mjs";
const args = process.argv.slice(2), opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : d; };
const build = opt("build", "public/unity");
const dir = path.join(ROOT, build, "Build");
for (const f of fs.readdirSync(dir)) console.log(`${f}: ${(fs.statSync(path.join(dir, f)).size / 1048576).toFixed(2)} MB`);
console.log(`Total: ${(fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0) / 1048576).toFixed(2)} MB`);
const flags = ["--use-angle=d3d11", "--window-position=0,0", "--disable-frame-rate-limit", "--disable-gpu-vsync"];
if (opt("adapter")) flags.push(`--use-adapter-luid=${opt("adapter")}`);
// a fresh browser for each: a match loaded after another in the same page draws with the first one's lights as well
for (const size of opt("sizes", "1280x720,1920x1080").split(",")) for (const arena of opt("arenas", "TOR,WPG").split(",")) for (const off of opt("off", "none").split(",")) {
  const [w, h] = size.split("x").map(Number), b = await open({ build, w, h, headless: false, flags });
  await b.run(`A.load("${arena}")`);
  if (off !== "none") await b.run(`A.send("Audit","${off.includes("|") ? off : `off|${off}`}")`);
  await b.run(`A.send("Audit","fps|-1"); A.send("SetClock","20|1|0|0.6")`);
  for (const cam of opt("cams", "broadcast,close").split(",")) {
    const start = await b.run(`A.send("SetCamera","${cam}"); A.time(2500)`); // settling in, its longest frame noted
    console.log(JSON.stringify({ gpu: (await b.run("A.gpu()")).match(/RTX \d+|Radeon/)?.[0], size, arena, cam, off, ...(await b.run("A.time(4000)")), settling: start.worst }));
  }
  await b.close();
}
