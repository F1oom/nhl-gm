/**
 * The desktop app: the built game (dist/) in its own window. The game is served from a private
 * app:// address rather than from files, so it behaves as it does in a browser: the career is
 * saved in the window's own storage (kept in the app's user-data folder between launches), and
 * the 3D view loads. Closing the window waits for the career to finish saving.
 *
 * NHL_GM_DEV_URL=http://localhost:5173 opens a running dev server instead of dist/, and
 * NHL_GM_USER_DATA=<folder> keeps the save somewhere else (a test copy).
 */
const { app, BrowserWindow, Menu, ipcMain, protocol, shell, screen } = require("electron");
const path = require("node:path");
const fs = require("node:fs");

const SCHEME = "app";
const HOST = "nhl-gm";
const ROOT = path.join(__dirname, "..", "dist");
const DEV_URL = process.env.NHL_GM_DEV_URL || null;

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".m4a": "audio/mp4",
  ".wasm": "application/wasm", ".unityweb": "application/octet-stream", ".data": "application/octet-stream",
};

if (process.env.NHL_GM_USER_DATA) app.setPath("userData", path.resolve(process.env.NHL_GM_USER_DATA));

protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true, codeCache: true } }]);

// one copy at a time: two windows writing the same save would trip over each other
if (!app.requestSingleInstanceLock()) app.quit();

/** A file of the built game, or the game's page for any route it doesn't have (the game routes itself). */
async function serve(request) {
  const url = new URL(request.url);
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const file = path.normalize(path.join(ROOT, rel || "index.html"));
  if (!file.startsWith(ROOT)) return new Response("Not found", { status: 404 });
  let target = file;
  try { if ((await fs.promises.stat(file)).isDirectory()) target = path.join(file, "index.html"); }
  catch { target = path.extname(rel) ? null : path.join(ROOT, "index.html"); }
  if (!target) return new Response("Not found", { status: 404 });
  try {
    const body = await fs.promises.readFile(target);
    return new Response(body, { headers: { "content-type": TYPES[path.extname(target).toLowerCase()] || "application/octet-stream", "cache-control": "no-cache" } });
  } catch { return new Response("Not found", { status: 404 }); }
}

// ---- the window's size and place, kept between launches ----
const boundsFile = () => path.join(app.getPath("userData"), "window.json");
function savedBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(boundsFile(), "utf8"));
    const on = screen.getAllDisplays().some((d) => { const a = d.workArea; return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y; });
    return on ? b : { width: b.width, height: b.height, maximized: b.maximized };
  } catch { return { width: 1440, height: 900 }; }
}
function keepBounds(win) {
  try { fs.writeFileSync(boundsFile(), JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch (e) { console.error("window size not kept:", e); }
}

function createWindow() {
  const b = savedBounds();
  const win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height, minWidth: 1024, minHeight: 680,
    title: "NHL GM", backgroundColor: "#c4ccd2", show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, "icon.png"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, spellcheck: false, autoplayPolicy: "no-user-gesture-required" },
  });
  if (b.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());

  // links out of the game open in the browser; the window never leaves the game
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) void shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => {
    const ours = DEV_URL ? url.startsWith(DEV_URL) : url.startsWith(`${SCHEME}://${HOST}/`);
    if (!ours) { e.preventDefault(); if (/^https?:/.test(url)) void shell.openExternal(url); }
  });

  // closing: let the game finish writing the career first (a few seconds at most)
  let closing = false;
  win.on("close", (e) => {
    if (process.env.NHL_GM_USER_DATA) console.log("closing; saving first:", !closing);
    keepBounds(win);
    if (closing) return;
    e.preventDefault();
    closing = true;
    const done = () => { if (!win.isDestroyed()) win.destroy(); };
    ipcMain.once("nhl:saved", done);
    setTimeout(done, 4000);
    win.webContents.send("nhl:before-close");
  });

  void win.loadURL(DEV_URL || `${SCHEME}://${HOST}/`);
  return win;
}

function buildMenu() {
  const template = [
    { label: "Game", submenu: [{ role: "reload", label: "Reload" }, { type: "separator" }, { role: "quit", label: "Quit NHL GM" }] },
    { label: "View", submenu: [
      { role: "togglefullscreen", label: "Full screen" }, { type: "separator" },
      { role: "zoomIn", label: "Bigger text" }, { role: "zoomOut", label: "Smaller text" }, { role: "resetZoom", label: "Normal size" },
      { type: "separator" }, { role: "toggleDevTools", label: "Developer tools" },
    ] },
    { label: "Help", submenu: [{ label: "Open the save folder", click: () => void shell.openPath(app.getPath("userData")) }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(() => {
  protocol.handle(SCHEME, serve);
  buildMenu();
  const win = createWindow();
  app.on("second-instance", () => { if (win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.focus(); });
});
app.on("window-all-closed", () => app.quit());
