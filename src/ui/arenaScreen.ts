/**
 * The whole screen, for a game (Arena.tsx): whether games open on it (Settings, kept when you switch careers), and going
 * onto it and off it. It's the page itself that fills the screen, so pop-ups over a game show as they always do.
 */
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { saveStorage } from "./saveStore.ts";

const KEY = "nhl-gm-game-full";
const saved = (): boolean => { try { return saveStorage.getItem(KEY) !== "off"; } catch { return true; } };
export const useGameFull = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: saved(),
  set: (on) => { set({ on }); try { saveStorage.setItem(KEY, on ? "on" : "off"); } catch { /* not saved: fine */ } },
}));

const watch = (f: () => void) => { document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); };
export const isFull = () => !!document.fullscreenElement;
export const useIsFull = () => useSyncExternalStore(watch, isFull, () => false);
/** (Where the browser won't, or it wasn't a click that asked: the game fills the window instead.) */
export const goFull = () => { if (!isFull()) document.documentElement.requestFullscreen?.({ navigationUI: "hide" }).catch(() => { /* it fills the window */ }); };
export const leaveFull = () => { if (isFull()) document.exitFullscreen().catch(() => { /* already off */ }); };

let games = 0; // games on the screen
/** A game's up: the screen's given back once there's none left. (After a beat: one can hand over to another, and React's development double mount comes and goes at once.) */
export function holdScreen(): () => void {
  games++;
  return () => { games--; setTimeout(() => { if (games === 0) leaveFull(); }, 0); };
}
