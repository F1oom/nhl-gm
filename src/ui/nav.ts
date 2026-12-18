/** Which page is showing (UI-only state, never saved): lets any component navigate. */
import { create } from "zustand";

export type View = "home" | "team" | "trades" | "season" | "schedule" | "stats" | "draft" | "freeagency" | "history" | "match" | "club" | "owner" | "inbox" | "staff" | "training" | "rankings" | "press" | "break" | "hall" | "news" | "prospects" | "wjc" | "deadline" | "career" | "players" | "preview" | "gameplan" | "affiliate" | "medical" | "review" | "locker" | "help" | "scouting" | "settings";

/**
 * The game opens on the main menu, except when the page was reloaded to start a
 * career you just chose (a new one, another of yours, a backup): careers.ts marks
 * that reload, and the page that comes back goes straight to it. Kept for this tab
 * only (sessionStorage), and only for the one reload.
 */
const SKIP_MENU = "nhl-gm:skip-menu";
export function skipMenuOnce(): void {
  try { sessionStorage.setItem(SKIP_MENU, "1"); } catch { /* no session storage: the menu shows, no harm */ }
}
function menuAtStart(): boolean {
  if (typeof window === "undefined") return false; // the headless checks
  try {
    const skip = sessionStorage.getItem(SKIP_MENU) === "1";
    sessionStorage.removeItem(SKIP_MENU);
    return !skip;
  } catch { return true; }
}

interface NavState {
  view: View;
  club: string | null; // the team shown on the club page
  tradePartner: string | null; // preselected partner when the Trade Center opens
  menu: boolean; // the main menu is showing
  go: (view: View) => void;
  openClub: (tri: string) => void;
  tradeWith: (tri: string) => void;
  openMenu: () => void;
  closeMenu: () => void;
}

export const useNav = create<NavState>((set) => ({
  view: "home",
  club: null,
  tradePartner: null,
  menu: menuAtStart(),
  go: (view) => { set({ view }); window.scrollTo(0, 0); },
  openClub: (tri) => { set({ view: "club", club: tri }); window.scrollTo(0, 0); },
  tradeWith: (tri) => { set({ view: "trades", tradePartner: tri }); window.scrollTo(0, 0); },
  openMenu: () => { set({ menu: true }); window.scrollTo(0, 0); },
  closeMenu: () => { set({ menu: false }); window.scrollTo(0, 0); },
}));
