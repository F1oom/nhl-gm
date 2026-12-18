/**
 * Installing the game as an app, and its offline copy (pwa/sw.js). Only the built game
 * (npm run build) has an offline copy; the development server never registers one, so
 * a change you're working on always shows at once.
 */
import { useSyncExternalStore } from "react";

/** What the desktop app (electron/preload.cjs) hands the game. */
export interface DesktopBridge {
  desktop: true;
  onBeforeClose: (fn: () => Promise<void>) => void;
  isNewVersion: () => Promise<boolean>; // not yet backed up for this version of the app
  keepBackup: (json: string | null) => Promise<void>;
}
export const desktopApp = (): DesktopBridge | null => (typeof window !== "undefined" ? (window as { nhlDesktop?: DesktopBridge }).nhlDesktop ?? null : null);

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

interface PwaState {
  offline: "none" | "getting" | "ready"; // the offline copy: none (development, or not supported), being saved, ready
  update: boolean; // a new version is ready to switch to
  canInstall: boolean; // the browser will install it from a button (Chrome, Edge)
  installed: boolean; // running as an installed app
  desktop: boolean; // running in the desktop app (everything it needs is on the computer already)
}

let state: PwaState = { offline: "none", update: false, canInstall: false, installed: false, desktop: false };
let waiting: ServiceWorker | null = null;
let prompt: InstallPrompt | null = null;
const subs = new Set<() => void>();
const set = (p: Partial<PwaState>) => { state = { ...state, ...p }; subs.forEach((s) => s()); };

export function usePwa(): PwaState {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => state);
}

export function registerOfflineCopy(): void {
  if (typeof window === "undefined") return;
  // the desktop app has the whole game on disk: no offline copy to keep, nothing to install
  if (desktopApp()) { set({ desktop: true, installed: true }); return; }
  const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  set({ installed: standalone() });
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); prompt = e as InstallPrompt; set({ canInstall: true }); });
  addEventListener("appinstalled", () => { prompt = null; set({ canInstall: false, installed: true }); });

  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  set({ offline: sw.controller ? "ready" : "getting" });
  void sw.register(`${import.meta.env.BASE_URL}sw.js`).then((reg) => {
    const watch = (w: ServiceWorker | null) => {
      if (!w) return;
      const check = () => {
        if (w.state === "installed" && sw.controller) { waiting = w; set({ update: true }); }
        if (w.state === "activated") set({ offline: "ready" });
      };
      check();
      w.addEventListener("statechange", check);
    };
    if (reg.waiting && sw.controller) { waiting = reg.waiting; set({ update: true }); }
    watch(reg.installing);
    reg.addEventListener("updatefound", () => watch(reg.installing));
    if (reg.active && !reg.installing) set({ offline: "ready" });
    // look for a new version now and then while the game is open
    setInterval(() => { void reg.update().catch(() => {}); }, 60 * 60 * 1000);
  }).catch(() => set({ offline: "none" }));
  // the new version took over: load it
  let reloading = false;
  sw.addEventListener("controllerchange", () => { if (state.update && !reloading) { reloading = true; location.reload(); } });
}

/** Switch to the new version (the page reloads; your career is saved first). */
export async function applyUpdate(): Promise<void> {
  const { flushSave } = await import("./saveStore.ts");
  await flushSave();
  waiting?.postMessage("nhl-gm-update");
}

/** Ask the browser to install the game. */
export async function installApp(): Promise<boolean> {
  if (!prompt) return false;
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  prompt = null;
  set({ canInstall: false });
  return outcome === "accepted";
}
