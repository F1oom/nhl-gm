/** Whether the ticker shows along the bottom of the screen (Settings): kept when you switch careers. */
import { create } from "zustand";
import { saveStorage } from "./saveStore.ts";

const KEY = "nhl-gm-ticker";
const saved = (): boolean => { try { return saveStorage.getItem(KEY) !== "off"; } catch { return true; } };

export const useTicker = create<{ on: boolean; set: (on: boolean) => void }>((set) => ({
  on: saved(),
  set: (on) => { set({ on }); try { saveStorage.setItem(KEY, on ? "on" : "off"); } catch { /* not saved: fine */ } },
}));
