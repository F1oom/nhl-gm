/**
 * Quick search (Ctrl/⌘ K, or "/" when you're not typing): jump to any player's
 * profile, any club page, or any page of the app. Built on cmdk inside the
 * app's accessible Modal; arrow keys move, Enter opens, Escape closes.
 */
import { useEffect, useMemo, useState } from "react";
import { Command } from "cmdk";
import Modal from "./Modal.tsx";
import { useGm, usePlayerPool } from "./store.ts";
import { allPlayers, TEAMS } from "./league.ts";
import { usePlayerModal } from "./playerModal.ts";
import { useNav, type View } from "./nav.ts";
import { useTheme } from "./theme.ts";

const PAGES: { v: View; label: string; words?: string }[] = [
  { v: "home", label: "Home", words: "dashboard desk front office today overview" }, { v: "inbox", label: "Inbox", words: "messages" }, { v: "news", label: "Around the league", words: "news stories headlines streaks injuries" }, { v: "press", label: "Press room", words: "media headlines fans" },
  { v: "team", label: "Roster & Lines", words: "lineup tactics" }, { v: "prospects", label: "Prospects", words: "draft picks rights junior college entry-level sign" }, { v: "wjc", label: "World Juniors", words: "wjc world junior championship u20" }, { v: "deadline", label: "Deadline desk", words: "trade deadline rumours rentals buyers sellers" }, { v: "help", label: "Help", words: "help guide how to glossary terms tips tutorial faq" }, { v: "locker", label: "Locker room", words: "morale mood unhappy trade request grievance promise meet room dressing" }, { v: "review", label: "Season review", words: "recap year end awards owner offseason summary story" }, { v: "medical", label: "Medical room", words: "injuries injured ltir injured reserve trainer doctor rush back cap relief" }, { v: "affiliate", label: "AHL affiliate", words: "ahl minors minor league farm calder cup standings call up marlies" }, { v: "gameplan", label: "Game plan", words: "tactics matchup line matching scouting report opponent forecheck trap system" }, { v: "preview", label: "Season preview", words: "predictions odds favourites cup awards magazine" }, { v: "players", label: "Player database", words: "search shortlist free agents trade bait" }, { v: "scouting", label: "Scouting", words: "scouts scouting trips regions reports draft prospects scouting list director" }, { v: "settings", label: "Settings", words: "settings options automatic auto scouting director simplicity" }, { v: "career", label: "Your career", words: "reputation job market contract resign interview" }, { v: "owner", label: "Owner", words: "job goals trust" },
  { v: "staff", label: "Coaching staff", words: "coaches" }, { v: "training", label: "Training" }, { v: "trades", label: "Trades", words: "trade center offers waivers" },
  { v: "freeagency", label: "Free agency", words: "contracts offer sheets arbitration" }, { v: "draft", label: "Draft & scouting", words: "prospects lottery" },
  { v: "season", label: "Standings", words: "sim playoffs awards" }, { v: "rankings", label: "Power rankings", words: "preview" },
  { v: "break", label: "Midseason break", words: "all-star olympics 4 nations" }, { v: "schedule", label: "Schedule", words: "games box scores" },
  { v: "stats", label: "League stats", words: "leaders" }, { v: "history", label: "Record book", words: "history champions franchise" }, { v: "hall", label: "Hall of Fame", words: "hof inductees retired numbers legends" },
  { v: "match", label: "Exhibition game" },
];

/**
 * How well an entry matches what's typed: the start of a name or word beats
 * the middle of one, and nothing else counts (cmdk's own fuzzy match let
 * "Trades" find 80 players). Pages edge out players and teams on an equal match.
 */
function matchScore(value: string, search: string, keywords?: string[]): number {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  // the name itself beats a keyword: "Scouting" opens Scouting before the Game plan (whose keywords mention scouting)
  const name = value.toLowerCase().replace(/ page$/, "");
  let best = name === q ? 1 : name.startsWith(q) ? 0.95 : name.split(/[\s.'-]+/).some((w) => w.startsWith(q)) ? 0.8 : 0;
  for (const h of (keywords ?? []).map((x) => x.toLowerCase())) {
    if (h.startsWith(q)) best = Math.max(best, 0.85);
    else if (h.split(/[\s.'-]+/).some((w) => w.startsWith(q))) best = Math.max(best, 0.7);
    else if (q.length >= 3 && h.includes(q)) best = Math.max(best, 0.5);
  }
  if (!best && q.length >= 3 && name.includes(q)) best = 0.5;
  return best && (value.endsWith(" page") ? best : best * 0.9);
}

/** Opens on Ctrl/⌘ K anywhere, or "/" outside a text field. */
export function useSearchHotkey(open: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName));
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); open(); }
      else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); open(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}

export default function SearchPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pool = usePlayerPool();
  const openPlayer = usePlayerModal((s) => s.open);
  const go = useNav((s) => s.go);
  const openClub = useNav((s) => s.openClub);
  const dark = useTheme((s) => s.dark);
  const [q, setQ] = useState("");
  const breakHappened = useGm((s) => !!s.breaks?.[s.seasonYear]?.played && !s.draft && !s.fa);
  const hasWjc = useGm((s) => Object.keys(s.wjc ?? {}).length > 0);
  const deskOn = useGm((s) => s.desk?.year === s.seasonYear && !s.draft && !s.fa);
  useEffect(() => { if (open) setQ(""); }, [open]);
  const players = useMemo(() => (open ? allPlayers(pool).filter((p) => p.team).sort((a, b) => b.overall - a.overall) : []), [open, pool]);
  const short = useMemo(() => new Map(TEAMS.map((t) => [t.tri, t.short])), []);
  // only show players once you've typed something: the full list is long
  const typed = q.trim().length >= 2;
  const pick = (fn: () => void) => { onClose(); fn(); };

  return (
    <Modal open={open} onClose={onClose} title="Search players, teams and pages" className="dialog palette" focusFirst>
      <Command label="Search" loop filter={matchScore}>
        <Command.Input className="palette-input" placeholder="Search players, teams, pages…" value={q} onValueChange={setQ} autoFocus />
        <Command.List className="palette-list">
          <Command.Empty className="palette-empty">Nothing matches "{q}".</Command.Empty>
          <Command.Group heading="Clubs">
            {TEAMS.map((t) => (
              <Command.Item key={t.tri} value={t.name} keywords={[t.name, t.short, t.tri]} onSelect={() => pick(() => openClub(t.tri))}>
                <span className="palette-main">{t.name}</span><span className="palette-meta">{t.division}</span>
              </Command.Item>
            ))}
          </Command.Group>
          <Command.Group heading="Display">
            <Command.Item value={dark ? "Light mode" : "Dark mode"} keywords={["dark mode", "light mode", "theme", "appearance", "night"]} onSelect={() => pick(() => useTheme.getState().set(dark ? "light" : "dark"))}>
              <span>{dark ? "Switch to light mode" : "Switch to dark mode"}</span>
            </Command.Item>
          </Command.Group>
          <Command.Group heading="Pages">
            {PAGES.filter((pg) => (pg.v !== "break" || breakHappened) && (pg.v !== "wjc" || hasWjc) && (pg.v !== "deadline" || deskOn)).map((pg) => (
              <Command.Item key={pg.v} value={`${pg.label} page`} keywords={[pg.label, ...(pg.words?.split(" ") ?? [])]} onSelect={() => pick(() => go(pg.v))}>
                <span className="palette-main">{pg.label}</span>
              </Command.Item>
            ))}
          </Command.Group>
          {typed && (
            <Command.Group heading="Players">
              {players.map((p) => (
                <Command.Item key={p.id} value={`${p.name} #${p.id}`} keywords={[p.name, short.get(p.team) ?? p.team, p.team, p.pos]} onSelect={() => pick(() => openPlayer(p.id))}>
                  <span className="palette-main">{p.name}</span>
                  <span className="palette-meta">{p.pos}, {p.team === "FA" ? "Free agent" : short.get(p.team) ?? p.team}, {p.overall}</span>
                </Command.Item>
              ))}
            </Command.Group>
          )}
        </Command.List>
        <div className="palette-foot">↑↓ to move, Enter to open, Esc to close</div>
      </Command>
    </Modal>
  );
}
