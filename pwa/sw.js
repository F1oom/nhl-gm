/*
 * The offline copy of the game (a service worker). The build (vite.config.ts) puts two
 * lines in front of this file: the build's version and the list of its files.
 *
 *  - Installing keeps every file of this version of the game, so it opens with no
 *    connection at all. Your career isn't here: it's in the browser's own storage.
 *  - A new version installs alongside and waits; the game offers to switch when it's
 *    ready (pwa.ts), so a page never ends up half old and half new.
 *  - The 3D view (18 MB) is kept the first time you watch a game in 3D, not up front,
 *    and only its latest build is kept. The fonts are kept the first time they load.
 */
/* global VERSION, PRECACHE */
const SHELL = `nhl-gm-shell-${VERSION}`;
const RUNTIME = "nhl-gm-runtime";
const scope = new URL(self.registration.scope);
const here = (path) => new URL(path, scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await cache.addAll(PRECACHE.map(here));
    // the very first install has no older version to wait for
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("nhl-gm-shell-") && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "nhl-gm-update") self.skipWaiting();
});

const FONT_HOSTS = new Set(["fonts.googleapis.com", "fonts.gstatic.com"]);

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (FONT_HOSTS.has(url.hostname)) { event.respondWith(fresh(req, event)); return; }
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);

  // the page itself: this version's copy, so the page and its files always match
  if (req.mode === "navigate") { event.respondWith(fromShell(here("index.html"), req)); return; }
  // which 3D build is current: ask the network, fall back to the copy
  if (path === "unity/build.json") { event.respondWith(networkFirst(req)); return; }
  // the 3D build: keep it once it's downloaded, and only the latest one
  if (path.startsWith("unity/Build/")) { event.respondWith(keepLatest(req, url)); return; }
  event.respondWith(fromShell(req, req));
});

async function fromShell(key, req) {
  const hit = await caches.match(key, { ignoreSearch: typeof key === "string" });
  if (hit) return hit;
  return fetch(req);
}

async function networkFirst(req) {
  const cache = await caches.open(RUNTIME);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

async function keepLatest(req, url) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    // an older build of the same file goes
    for (const old of await cache.keys()) {
      const u = new URL(old.url);
      if (u.pathname === url.pathname && u.search !== url.search) await cache.delete(old);
    }
    await cache.put(req, res.clone());
  }
  return res;
}

/** The fonts: the copy at once if there is one, refreshed in the background. */
async function fresh(req, event) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(req);
  const update = fetch(req).then(async (res) => { if (res.ok || res.type === "opaque") await cache.put(req, res.clone()); return res; });
  if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
  return update;
}
