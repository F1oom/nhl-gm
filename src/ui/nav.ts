/** Which page is showing (UI-only state, never saved): lets any component navigate. */
import { create } from "zustand";

export type View = "home" | "team" | "trades" | "season" | "schedule" | "stats" | "draft" | "freeagency" | "history" | "match" | "club" | "owner" | "inbox" | "staff" | "training" | "rankings" | "press" | "break" | "hall" | "news" | "prospects" | "wjc" | "deadline" | "career" | "players" | "preview" | "gameplan" | "affiliate" | "medical" | "review" | "locker" | "help" | "scouting" | "settings";

interface NavState {
  view: View;
  club: string | null; // the team shown on the club page
  tradePartner: string | null; // preselected partner when the Trade Center opens
  go: (view: View) => void;
  openClub: (tri: string) => void;
  tradeWith: (tri: string) => void;
}

export const useNav = create<NavState>((set) => ({
  view: "home",
  club: null,
  tradePartner: null,
  go: (view) => { set({ view }); window.scrollTo(0, 0); },
  openClub: (tri) => { set({ view: "club", club: tri }); window.scrollTo(0, 0); },
  tradeWith: (tri) => { set({ view: "trades", tradePartner: tri }); window.scrollTo(0, 0); },
}));
