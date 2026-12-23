/** One blank page in Edge, for drawing pictures with the browser's own canvas and fonts (logos.mjs, sponsors.mjs). */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export async function page(html, w = 800, h = 600) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nhl-page-")), file = path.join(dir, "page.html");
  fs.writeFileSync(file, html);
  const exe = process.env.CHROME ?? "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
  const proc = spawn(exe, ["--headless=new", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", `--user-data-dir=${path.join(dir, "profile")}`, "file:///" + file.replaceAll("\\", "/")], { stdio: "ignore" });
  const portFile = path.join(dir, "profile/DevToolsActivePort"), nap = () => new Promise((r) => setTimeout(r, 100));
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await nap();
  const port = fs.readFileSync(portFile, "utf8").split("\n")[0];
  let p;
  for (let i = 0; i < 50 && !p; i++) { p = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page" && x.url.startsWith("file:")); if (!p) await nap(); }
  const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data), f = wait.get(d.id); if (f) { wait.delete(d.id); f(d); } };
  const cdp = (method, params = {}) => new Promise((res, rej) => { wait.set(++id, (d) => (d.error ? rej(new Error(d.error.message)) : res(d.result))); ws.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  while (!(await run("location.protocol === 'file:' && document.readyState === 'complete'").catch(() => false))) await nap();
  await cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await cdp("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
  return {
    run,
    async shot() { return Buffer.from((await cdp("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: w, height: h, scale: 1 } })).data, "base64"); },
    async close() { await Promise.race([cdp("Browser.close").catch(() => {}), new Promise((r) => setTimeout(r, 1000))]); /* (it may be gone before it answers) */ ws.close(); await new Promise((r) => setTimeout(r, 800)); proc.kill(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* a temp folder */ } },
  };
}
