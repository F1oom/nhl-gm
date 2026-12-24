/**
 * Light, dark, or whatever the device is set to (Settings): kept when you switch careers. The colours themselves are
 * tokens in index.css, under :root and :root[data-theme="dark"]; clubs' colours are worked out in teamColors.ts.
 */
import { create } from "zustand";
import { saveStorage } from "./saveStore.ts";
import { setDarkPaper } from "./teamColors.ts";

export type Theme = "light" | "dark" | "auto";
const KEY = "nhl-gm-theme";
/** A note of it where the page can read it before the save opens (index.html), so it doesn't flash the other one. */
const EARLY = "gm-theme-early";
const media = typeof window === "undefined" || !window.matchMedia ? null : window.matchMedia("(prefers-color-scheme: dark)");
const saved = (): Theme => { try { const v = saveStorage.getItem(KEY); return v === "dark" || v === "auto" ? v : "light"; } catch { return "light"; } };
const isDark = (t: Theme) => t === "dark" || (t === "auto" && !!media?.matches);

function show(t: Theme): boolean {
  const dark = isDark(t);
  setDarkPaper(dark);
  if (typeof document === "undefined") return dark;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const meta = (name: string, v: string) => document.querySelector(`meta[name="${name}"]`)?.setAttribute("content", v);
  meta("color-scheme", dark ? "dark" : "light"); meta("theme-color", dark ? "#11161a" : "#c4ccd2"); // (the desktop app's window takes it too)
  try { localStorage.setItem(EARLY, t); } catch { /* it may flash, then */ }
  return dark;
}

export const useTheme = create<{ theme: Theme; dark: boolean; set: (t: Theme) => void }>((set) => ({
  theme: saved(), dark: show(saved()),
  set: (theme) => { set({ theme, dark: show(theme) }); try { saveStorage.setItem(KEY, theme); } catch { /* not saved: fine */ } },
}));
media?.addEventListener("change", () => { const { theme, dark } = useTheme.getState(); if (theme === "auto" && isDark(theme) !== dark) useTheme.setState({ dark: show(theme) }); });
