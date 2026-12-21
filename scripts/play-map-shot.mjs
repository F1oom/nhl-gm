/** Turns play-map.ts's pages into PNGs beside them, with Edge (or CHROME=<path>):  node scripts/play-map-shot.mjs .cache/play-map/<label> */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
const dir = path.resolve(process.argv[2]);
const exe = process.env.CHROME ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
await Promise.all(fs.readdirSync(dir).filter((f) => f.endsWith(".html")).map(async (f) => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "play-map-")), png = path.join(dir, f.replace(".html", ".png"));
  fs.rmSync(png, { force: true });
  spawn(exe, ["--headless=new", "--disable-gpu", "--no-first-run", "--hide-scrollbars", `--user-data-dir=${profile}`, `--window-size=${f.startsWith("play") ? "1540,1230" : "860,830"}`, `--screenshot=${png}`, pathToFileURL(path.join(dir, f)).href], { stdio: "ignore" });
  // Edge hands the job to another process and returns at once: wait for the picture itself
  for (let i = 0; i < 100 && !fs.existsSync(png); i++) await new Promise((r) => setTimeout(r, 200));
  console.log(fs.existsSync(png) ? `made ${path.relative(".", png)}` : `no picture for ${f}`);
}));
