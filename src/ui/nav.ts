/** Which page is showing (UI-only state, never saved): lets any component navigate. */
import { create } from "zustand";

export type View = "home" | "team" | "trades" | "season" | "schedule" | "stats" | "draft" | "freeagency" | "history" | "match" | "club" | "owner" | "inbox" | "staff" | "training" | "rankings" | "press" | "break" | "hall" | "news" | "prospects" | "wjc" | "deadline" | "career" | "yearbook" | "players" | "preview" | "gameplan" | "affiliate" | "medical" | "review" | "locker" | "help" | "scouting" | "settings" | "assistant";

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

/** The parts of Roster & Lines. */
export type TeamTab = "roster" | "lines" | "history";

/** A trade to begin with: the other club, someone of theirs to ask for, or someone of yours to shop. */
export interface TradeStart { partner?: string; get?: number; send?: number }

interface NavState {
  view: View;
  club: string | null; // the team shown on the club page
  tradeStart: TradeStart | null; // what the Trades page starts with
  teamTab: TeamTab | null; // the part of Roster & Lines it opens on
  bookYear: number | null; // the season the yearbook opens at (null: the latest)
  menu: boolean; // the main menu is showing
  go: (view: View) => void;
  openTeam: (tab: TeamTab) => void;
  openBook: (year: number) => void;
  openClub: (tri: string) => void;
  tradeWith: (tri: string, get?: number) => void;
  shop: (id: number) => void;
  openMenu: () => void;
  closeMenu: () => void;
}

/** Something on the page isn't saved yet: it's asked first, and leaves by calling `go`. (One at a time; null: nothing to lose.) */
let unsaved: ((go: () => void) => void) | null = null;
export function holdPage(ask: (go: () => void) => void): () => void {
  unsaved = ask;
  return () => { if (unsaved === ask) unsaved = null; };
}
/** Leave the page, or part of it: at once, or once you've said you don't mind losing what isn't saved. */
export function leavePage(go: () => void): void {
  const ask = unsaved;
  if (ask) ask(() => { unsaved = null; go(); }); else go();
}

export const useNav = create<NavState>((set) => ({
  view: "home",
  club: null,
  tradeStart: null,
  teamTab: null,
  bookYear: null,
  menu: menuAtStart(),
  go: (view) => leavePage(() => { set({ view, teamTab: null, bookYear: null }); window.scrollTo(0, 0); }),
  openTeam: (tab) => leavePage(() => { set({ view: "team", teamTab: tab }); window.scrollTo(0, 0); }),
  openBook: (year) => leavePage(() => { set({ view: "yearbook", bookYear: year }); window.scrollTo(0, 0); }),
  openClub: (tri) => leavePage(() => { set({ view: "club", club: tri }); window.scrollTo(0, 0); }),
  tradeWith: (tri, get) => leavePage(() => { set({ view: "trades", tradeStart: { partner: tri, get } }); window.scrollTo(0, 0); }),
  shop: (id) => leavePage(() => { set({ view: "trades", tradeStart: { send: id } }); window.scrollTo(0, 0); }),
  openMenu: () => leavePage(() => { set({ menu: true }); window.scrollTo(0, 0); }),
  closeMenu: () => { set({ menu: false }); window.scrollTo(0, 0); },
}));

/**
 * The browser’s Back and Forward buttons move between the game’s pages (each page change is a
 * history entry), rather than leaving the game for the site before it. Nothing goes in the address:
 * a reload still comes back to the menu as before.
 */
if (typeof window !== "undefined" && typeof history !== "undefined") {
  type Entry = { nhl: 1; view: View; club: string | null; menu: boolean };
  const entry = (s: NavState): Entry => ({ nhl: 1, view: s.view, club: s.club, menu: s.menu });
  let restoring = false, pushedThisTick = false;
  try { history.replaceState(entry(useNav.getState()), ""); } catch { /* no history: Back leaves, as before */ }
  useNav.subscribe((s, prev) => {
    if (restoring || (s.view === prev.view && s.club === prev.club && s.menu === prev.menu)) return;
    // one entry per move: changes made together (close the menu, then open a page) replace the entry just pushed
    try { if (pushedThisTick) history.replaceState(entry(s), ""); else { history.pushState(entry(s), ""); pushedThisTick = true; queueMicrotask(() => { pushedThisTick = false; }); } } catch { /* fine */ }
  });
  window.addEventListener("popstate", (e) => {
    const st = e.state as Entry | null;
    if (!st || st.nhl !== 1) return;
    if (unsaved) { // stay put while it asks, then go where Back was going
      history.pushState(entry(useNav.getState()), "");
      leavePage(() => history.back());
      return;
    }
    restoring = true;
    useNav.setState({ view: st.view, club: st.club, menu: st.menu });
    restoring = false;
  });
}
