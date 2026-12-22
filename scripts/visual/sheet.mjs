/**
 * Lays pictures out on one labelled JPEG:   node scripts/visual/sheet.mjs out.jpg <columns> <picture width> label=path [label=path ...]
 * Before and after: give each shot from both runs, with two columns.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
const [out, cols, w, ...items] = process.argv.slice(2), tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nhl-sheet-"));
const W = +w, H = Math.round(W * 9 / 16), bar = 30, rows = Math.ceil(items.length / +cols);
const cell = (s) => { const i = s.indexOf("="); return `<figure><figcaption>${s.slice(0, i)}</figcaption><img src="${pathToFileURL(path.resolve(s.slice(i + 1))).href}"></figure>`; };
fs.writeFileSync(path.join(tmp, "s.html"), `<!doctype html><meta charset=utf-8><style>body{margin:0;background:#14181f;display:grid;grid-template-columns:repeat(${cols},${W}px)}figure{margin:0;height:${H + bar}px}figcaption{font:600 17px/${bar}px Arial;color:#e8ecf2;padding-left:8px}img{width:${W - 4}px;height:${H - 2}px;object-fit:cover;display:block}</style>${items.map(cell).join("")}`);
const exe = process.env.CHROME ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", png = path.join(tmp, "s.png");
spawnSync(exe, ["--headless=new", "--no-first-run", "--hide-scrollbars", "--allow-file-access-from-files", `--user-data-dir=${path.join(tmp, "p")}`, `--window-size=${W * +cols},${rows * (H + bar)}`, `--screenshot=${png}`, pathToFileURL(path.join(tmp, "s.html")).href], { stdio: "ignore", timeout: 40000 });
for (let i = 0; i < 100 && !fs.existsSync(png); i++) await new Promise((r) => setTimeout(r, 100));
await new Promise((r) => setTimeout(r, 300));
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
const r = spawnSync("powershell", ["-NoProfile", "-Command", `Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile('${png}'); $e=New-Object Drawing.Imaging.EncoderParameters 1; $e.Param[0]=New-Object Drawing.Imaging.EncoderParameter ([Drawing.Imaging.Encoder]::Quality,[long]76); $c=[Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|?{$_.MimeType -eq 'image/jpeg'}; $i.Save('${path.resolve(out)}',$c,$e); $i.Dispose()`]);
if (r.status) throw new Error(String(r.stderr));
console.log(`${out}: ${items.length} pictures, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
