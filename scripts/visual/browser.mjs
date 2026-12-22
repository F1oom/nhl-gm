/** A browser to run the built 3D view in: serves the harness, the build and the scenes, and drives Edge over its debugging port. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "../..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png" };

export async function open({ build = "public/unity", w = 1600, h = 900, dpr = 1, headless = true, flags = [] } = {}) {
  const dirs = { "/unity/": path.resolve(ROOT, build), "/logos/": path.join(ROOT, "public/logos"), "/scenes/": path.join(ROOT, ".cache/visual/scenes") };
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const k = Object.keys(dirs).find((d) => u.startsWith(d));
    const f = u === "/" ? path.join(import.meta.dirname, "harness.html") : k ? path.join(dirs[k], u.slice(k.length)) : null;
    if (!f || u.includes("..") || !fs.existsSync(f)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] ?? "application/octet-stream" }); fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "nhl-visual-"));
  const exe = process.env.CHROME ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
  const proc = spawn(exe, [...(headless ? ["--headless=new"] : []), "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--mute-audio", "--hide-scrollbars", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", `--user-data-dir=${profile}`, `--window-size=${w + 40},${h + 140}`, ...flags, `http://127.0.0.1:${server.address().port}/?w=${w}&h=${h}&dpr=${dpr}`], { stdio: "ignore" });
  const portFile = path.join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 100));
  const port = fs.readFileSync(portFile, "utf8").split("\n")[0];
  let page;
  for (let i = 0; i < 50 && !page; i++) { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((p) => p.type === "page" && p.url.startsWith("http://127.0.0.1")); if (!page) await new Promise((r) => setTimeout(r, 100)); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const pending = new Map(), logs = [], heard = {};
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    heard[d.method]?.(d.params);
    if (d.id) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    else if (d.method === "Runtime.consoleAPICalled") logs.push(d.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    else if (d.method === "Runtime.exceptionThrown") logs.push("EXCEPTION " + (d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text));
  };
  const cdp = (method, params = {}) => new Promise((res, rej) => { pending.set(++id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  await cdp("Runtime.enable");
  if (headless) await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  const run = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  for (let i = 0; i < 50 && !(await run("!!window.A")); i++) await new Promise((r) => setTimeout(r, 100));
  return {
    run, logs, cdp, on: (method, f) => { heard[method] = f; },
    async shot(file) { const { data } = await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: h, scale: 1 } }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(data, "base64")); },
    async close() { await Promise.race([cdp("Browser.close").catch(() => {}), new Promise((r) => setTimeout(r, 3000))]); server.close(); ws.close(); proc.kill(); await new Promise((r) => setTimeout(r, 1000)); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Edge still has a file open: it is only a temp folder */ } },
  };
}
