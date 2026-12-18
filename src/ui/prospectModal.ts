/** Which draft prospect's profile is open (UI-only state, never saved). Draft prospects aren't in the league's player pool, so the profile is handed the player himself. */
import { create } from "zustand";
import type { LeaguePlayer } from "../engine/roster.ts";

export const useProspectModal = create<{ p: LeaguePlayer | null; open: (p: LeaguePlayer) => void; close: () => void }>((set) => ({
  p: null,
  open: (p) => set({ p }),
  close: () => set({ p: null }),
}));
