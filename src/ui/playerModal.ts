/** Which player profile is open (UI-only state, never saved). */
import { create } from "zustand";

interface PlayerModalState {
  id: number | null;
  open: (id: number) => void;
  close: () => void;
}

export const usePlayerModal = create<PlayerModalState>((set) => ({
  id: null,
  open: (id) => set({ id }),
  close: () => set({ id: null }),
}));
