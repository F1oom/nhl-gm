/**
 * The 3D engine (the Unity build in public/unity): started the first time a 3D view opens, then kept and moved from one
 * view to the next. It can't be closed and started again: Unity's page code leaves a frame counter and window listeners
 * running after Quit, which hold on to everything the old engine had, so each new one took close to two gigabytes that
 * never came back (fix plan 1.5). While no view is showing it, it's paused and its canvas waits off screen.
 */
export interface UnityInstance { SendMessage: (obj: string, method: string, arg?: string | number) => void; Module?: { pauseMainLoop?: () => void; resumeMainLoop?: () => void } }
declare global { interface Window { createUnityInstance?: (canvas: HTMLCanvasElement, config: Record<string, unknown>, onProgress?: (p: number) => void) => Promise<UnityInstance> } }

const BASE = import.meta.env.BASE_URL;

/** Why there's no 3D: the build isn't there, or nothing answered at all (offline, or the server's down). */
export class No3D extends Error { constructor(readonly why: "missing" | "offline") { super(why); } }

let script: Promise<void> | null = null;
function loadScript(src: string): Promise<void> {
  return (script ??= new Promise<void>((res, rej) => {
    const s = document.createElement("script");
    s.src = src; s.async = true;
    s.onload = () => res(); s.onerror = () => { script = null; s.remove(); rej(new Error(`Couldn’t load ${src}`)); };
    document.body.appendChild(s);
  }));
}

async function boot(canvas: HTMLCanvasElement): Promise<UnityInstance> {
  let r: Response;
  try { r = await fetch(`${BASE}unity/build.json`, { cache: "no-store" }); } catch { throw new No3D("offline"); }
  if (!r.ok) throw new No3D("missing");
  let build: { loader: string; data: string; framework: string; wasm: string; built?: string };
  try { build = await r.json(); } catch { throw new No3D("missing"); } // (a server that answers every address with the page)
  const dir = `${BASE}unity/Build/`;
  const v = `?v=${encodeURIComponent(build.built ?? "")}`; // a new build gets new addresses: no stale copy from the browser's cache
  await loadScript(dir + build.loader + v);
  if (!window.createUnityInstance) throw new Error("no loader");
  const ready = new Promise<void>((res) => window.addEventListener("nhl3d-ready", () => res(), { once: true }));
  const u = await window.createUnityInstance(canvas, {
    dataUrl: dir + build.data + v, frameworkUrl: dir + build.framework + v, codeUrl: dir + build.wasm + v,
    companyName: "NHL GM", productName: "NHL GM 3D", productVersion: "1", devicePixelRatio: Math.min(2, window.devicePixelRatio || 1),
  }, (p) => progress?.(p));
  await ready;
  return u;
}

let canvas: HTMLCanvasElement | null = null;
let engine: Promise<UnityInstance> | null = null;
let running: UnityInstance | null = null; // once it has started
let paused = false;
let holder: HTMLElement | null = null; // the view it's in now
let progress: ((p: number) => void) | null = null;

/** Run while a view is showing it, and stop while none is. */
function pace() {
  const m = running?.Module;
  if (!m || paused === !holder) return;
  paused = !holder;
  if (paused) m.pauseMainLoop?.(); else m.resumeMainLoop?.();
}

/** Off screen, but still in the page and with a size: Unity fits its picture to the canvas. */
function shelf(): HTMLElement {
  let el = document.getElementById("nhl3d-shelf");
  if (!el) {
    el = document.createElement("div");
    el.id = "nhl3d-shelf"; el.setAttribute("aria-hidden", "true");
    el.style.cssText = "position:fixed;left:-9999px;top:0;width:320px;height:180px;visibility:hidden;pointer-events:none";
    document.body.appendChild(el);
  }
  return el;
}

/** Bring the engine into a view (starting it if it isn't running yet). */
export function show3D(view: HTMLElement, label: string, onProgress: (p: number) => void): Promise<UnityInstance> {
  holder = view;
  progress = onProgress;
  if (!engine || !canvas) {
    const c = document.createElement("canvas");
    c.id = "nhl3d-canvas"; c.className = "match3d-canvas"; c.tabIndex = -1;
    canvas = c; running = null; paused = false;
    const forget = () => { if (canvas !== c) return; canvas = null; engine = null; running = null; c.remove(); }; // the next view starts a fresh one
    c.addEventListener("webglcontextlost", forget); // (the graphics driver restarted, or the browser took its memory back)
    view.appendChild(c);
    engine = boot(c).then((u) => { if (canvas === c) { running = u; pace(); } return u; });
    engine.catch(forget);
  } else view.appendChild(canvas);
  canvas.setAttribute("aria-label", label);
  pace();
  return engine;
}

/** The view is closing: put the engine away, if it's still the one showing it. */
export function putAway3D(view: HTMLElement) {
  if (holder !== view) return;
  holder = null; progress = null;
  pace();
  if (canvas) shelf().appendChild(canvas);
}
