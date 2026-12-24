/** Whether the 2D rink writes out the commentary (Settings, and the CC button at a game): kept when you switch careers. */
import { create } from "zustand";
import { saveStorage } from "./saveStore.ts";

const KEY = "nhl-gm-captions";
const saved = (): boolean => { try { return saveStorage.getItem(KEY) !== "off"; } catch { return true; } };

export const useCaptionPref = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: saved(),
  set: (on) => { set({ on }); try { saveStorage.setItem(KEY, on ? "on" : "off"); } catch { /* not saved: fine */ } },
}));
