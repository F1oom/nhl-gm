/**
 * The main menu: what the game opens on, and where "Main menu" in the top bar
 * comes back to. Dark, like the broadcast of the 3D view. The choices sit on the
 * left, your club's crest stands large like the cover of a program; the panel beside them shows what the one you're on opens: your career as
 * you left it (record, cap space, unread mail, the next game), the clubs you could
 * take over, your other careers. Arrow keys move, Enter picks, Escape goes back to
 * the career you're playing.
 *
 * New career, loading another career or a backup reload the page (see careers.ts);
 * the page that comes back skips this menu and goes straight to the new career.
 */
import { useEffect, useRef, useState, type KeyboardEvent as KeyEvent, type ReactNode } from "react";
import pkg from "../../package.json";
import { useNav } from "./nav.ts";
import { dayTime } from "./CareersPanel.tsx";
import { useGm, usePlayerPool, capUsedFor, currentCap } from "./store.ts";
import { allPlayers, teamByTri, LEAGUE } from "./league.ts";
import { getSeason, leagueUnderway } from "./season/seasonSession.ts";
import { currentDay } from "../engine/season/season.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { formatCap } from "../engine/contracts.ts";
import { nextGameOf } from "./TopBar.tsx";
import TeamLogo from "./TeamLogo.tsx";
import { summerLine } from "./offseason.ts";
import { desktopApp } from "./pwa.ts";
import { shelfKept } from "./saveStore.ts";
import { readCareers, switchCareer, startNewCareer, replaceCareer, seasonLabel, type CareerEntry } from "./careers.ts";
import { downloadBackup, readBackup, summarize, type BackupFile } from "./backup.ts";

type Choice = "continue" | "new" | "load" | "exhibition" | "settings" | "help" | "quit";
interface Item { id: Choice; label: string; quiet?: boolean }

const DIVISIONS = ["Atlantic", "Metropolitan", "Central", "Pacific"];
const BY_DIVISION = DIVISIONS.map((d) => LEAGUE.teams.filter((t) => t.division === d).sort((a, b) => a.name.localeCompare(b.name)));
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
/** Reload into what was just set up: careers.ts has told the next page to skip this menu. */
const reload = () => window.location.reload();

export default function MainMenu() {
  const teamTri = useGm((s) => s.teamTri);
  const seasonYear = useGm((s) => s.seasonYear);
  const closeMenu = useNav((s) => s.closeMenu);
  const go = useNav((s) => s.go);
  const hasCareer = !!teamTri;
  const desktop = !!desktopApp();

  const items: Item[] = [
    ...(hasCareer ? [{ id: "continue" as const, label: "Continue" }] : []),
    { id: "new", label: "New career" },
    { id: "load", label: "Load career" },
    { id: "exhibition", label: "Exhibition game" },
    { id: "settings", label: "Settings", quiet: true },
    { id: "help", label: "How to play", quiet: true },
    ...(desktop ? [{ id: "quit" as const, label: "Quit", quiet: true }] : []),
  ];
  const [sel, setSel] = useState<Choice>(items[0].id);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const pane = useRef<HTMLDivElement>(null);
  // your other careers, read as the menu opens so Load career has them ready
  const [others, setOthers] = useState<CareerEntry[] | null>(null);
  useEffect(() => {
    if (!shelfKept()) { setOthers([]); return; }
    readCareers().then((c) => setOthers(c.list.filter((e) => e.id !== c.active).sort((a, b) => b.savedAt.localeCompare(a.savedAt))), () => setOthers([]));
  }, []);

  useEffect(() => { btns.current[0]?.focus({ preventScroll: true }); }, []);

  const leave = (to?: Parameters<typeof go>[0]) => { closeMenu(); if (to) go(to); };
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what); setError(null);
    try { await fn(); reload(); } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That didn’t work. Try again.");
      setBusy(null);
    }
  };
  /** Into the panel, for the choices whose panel has its own buttons. */
  const intoPane = () => pane.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();

  const pick = (id: Choice) => {
    if (busy) return;
    if (id === "continue") leave();
    else if (id === "new") {
      if (!hasCareer && !(shelfKept() && leagueUnderway())) leave("home"); // no career yet: the club picker is the first page (a league someone has played in is put away first, so a new career always gets its own)
      else if (shelfKept()) void run("Starting a new career", () => startNewCareer());
      else intoPane(); // one career only here: the panel asks first
    } else if (id === "load") intoPane();
    else if (id === "exhibition") leave("match");
    else if (id === "settings") leave("settings");
    else if (id === "help") leave("help");
    else if (id === "quit") window.close(); // the desktop app saves before its window closes
  };

  const onKey = (e: KeyEvent, i: number) => {
    const n = items.length;
    const to = e.key === "ArrowDown" ? (i + 1) % n : e.key === "ArrowUp" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    if (to >= 0) { e.preventDefault(); btns.current[to]?.focus(); }
  };
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && hasCareer && !busy) closeMenu(); };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [hasCareer, busy, closeMenu]);

  const hint: Partial<Record<Choice, string>> = {
    continue: "back to the office",
    new: hasCareer && !shelfKept() ? "to choose" : "to choose your club",
    load: "to choose one",
    exhibition: "to pick the two clubs",
    settings: "to open them",
    help: "to start reading",
    quit: "to close the game",
  };

  return (
    <div className="mm">
      <header className="mm-top">
        <h1>NHL GM</h1>
        {hasCareer && <span>Season {seasonLabel(seasonYear)}</span>}
      </header>

      <main className="mm-stage">
        <nav className="mm-menu" aria-label="Main menu">
          {[false, true].map((quiet) => (
            <ul key={String(quiet)} className={quiet ? "mm-quiet" : undefined}>
              {items.map((it, i) => !!it.quiet === quiet ? (
                <li key={it.id}>
                  <button
                    ref={(el) => { btns.current[i] = el; }}
                    className="mm-item"
                    aria-current={sel === it.id ? "true" : undefined}
                    aria-controls="mm-pane"
                    disabled={!!busy}
                    onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })}
                    onFocus={() => { setSel(it.id); setError(null); }}
                    onKeyDown={(e) => onKey(e, i)}
                    onClick={() => pick(it.id)}
                  >{it.label}</button>
                </li>
              ) : null)}
            </ul>
          ))}
        </nav>

        <section className="mm-panel" id="mm-pane" aria-live="polite" ref={pane}>
          <div className="mm-pane" key={sel}>
            {busy ? <p className="mm-busy">{busy}…</p> : (
              <>
                {sel === "continue" && <ContinuePane />}
                {sel === "new" && <NewPane hasCareer={hasCareer} run={run} />}
                {sel === "load" && <LoadPane others={others} run={run} setError={setError} />}
                {sel === "exhibition" && <Simple title="One game, any two clubs">Watch it on the 2D rink or in 3D, or coach it from the bench. Nothing counts toward a season.</Simple>}
                {sel === "settings" && <Simple title="Settings">Difficulty, your scouting director, your careers and backups.</Simple>}
                {sel === "help" && <Simple title="How to play">Every page of the front office and every term the game uses, explained.</Simple>}
                {sel === "quit" && <Simple title="Quit">Your career is saved on this computer and waits for you here.</Simple>}
                {error && <p className="mm-error" role="alert">{error}</p>}
                {hint[sel] && <p className="mm-hint"><kbd>Enter</kbd> {hint[sel]}</p>}
              </>
            )}
          </div>
        </section>
      </main>

      <footer className="mm-foot">
        <span>Version {pkg.version}</span>
        <span>Arrow keys move, Enter picks{hasCareer ? ", Escape goes back" : ""}.</span>
      </footer>
    </div>
  );
}

function Simple({ title, children }: { title: string; children: ReactNode }) {
  return <><h2>{title}</h2><p className="mm-lede">{children}</p></>;
}

/** Your career as you left it. */
function ContinuePane() {
  const gm = useGm();
  const pool = usePlayerPool();
  const you = gm.teamTri!;
  const team = teamByTri(you)!;
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const offseason = !!gm.draft || !!gm.fa;
  const r = season.records[you];
  const place = LEAGUE.teams.filter((t) => t.division === team.division)
    .map((t) => ({ tri: t.tri, r: season.records[t.tri] }))
    .sort((a, b) => (b.r?.pts ?? 0) - (a.r?.pts ?? 0) || (a.r?.gp ?? 0) - (b.r?.gp ?? 0))
    .findIndex((x) => x.tri === you) + 1;
  const space = currentCap(gm) - capUsedFor(you, allPlayers(pool), gm.assignments, you, gm.deadCap);
  const unread = gm.inbox.reduce((n, m) => n + (m.read ? 0 : 1), 0);
  const next = offseason ? null : nextGameOf(season, you);
  const opp = next ? (next.homeTri === you ? next.awayTri : next.homeTri) : null;
  const when = gm.owner.fired ? "Out of a job"
    : offseason ? summerLine(gm, allPlayers(pool))
    : season.phase === "complete" ? "The season is over"
    : `${season.phase === "playoffs" ? "The playoffs, " : ""}${fmtDay(season.year, currentDay(season), true)}`;

  return (
    <>
      <div className="mm-club">
        <div><h2>{team.name}</h2><p>{when}</p></div>
        <TeamLogo tri={you} size={288} />
      </div>
      <dl className="mm-facts">
        <div><dt>{r && r.gp > 0 ? `${ordinal(place)} in the ${team.division}` : "No games played yet"}</dt><dd>{r ? `${r.w}-${r.l}-${r.otl}` : "0-0-0"}</dd></div>
        <div><dt>{space < 0 ? "Over the cap" : "Cap space"}</dt><dd className={space < 0 ? "bad" : undefined}>{formatCap(Math.abs(space))}</dd></div>
        <div><dt>{unread === 1 ? "Unread message" : "Unread messages"}</dt><dd>{unread}</dd></div>
      </dl>
      {next && opp && (
        <div className="mm-next">
          <TeamLogo tri={opp} size={40} />
          <span>Next: the {teamByTri(opp)?.short ?? opp}, {next.homeTri === you ? "at home" : "on the road"}, {fmtDay(season.year, next.day)}</span>
        </div>
      )}
    </>
  );
}

/** Taking over a club: the whole league, a division to a row. */
function NewPane({ hasCareer, run }: { hasCareer: boolean; run: (what: string, fn: () => Promise<void>) => void }) {
  const club = useGm((s) => (s.teamTri ? teamByTri(s.teamTri)?.name : null));
  if (hasCareer && !shelfKept()) {
    return (
      <>
        <h2>Start over?</h2>
        <p className="mm-lede">This browser keeps only one career, so a new one takes the place of your {club} career. Download a backup first to keep it.</p>
        <div className="mm-actions">
          <button className="mm-btn" onClick={downloadBackup}>Download a backup</button>
          <button className="mm-btn mm-btn-danger" onClick={() => run("Starting a new career", () => startNewCareer())}>Start a new career</button>
        </div>
      </>
    );
  }
  return (
    <>
      <h2>Take over a club</h2>
      <p className="mm-lede">Any of the 32, with its real roster and cap.{hasCareer ? " Your career with the " + (club ?? "club") + " stays saved." : ""}</p>
      <div className="mm-league" aria-hidden>
        {BY_DIVISION.map((teams, i) => (
          <div key={DIVISIONS[i]} className="mm-division">{teams.map((t) => <TeamLogo key={t.tri} tri={t.tri} size={44} />)}</div>
        ))}
      </div>
    </>
  );
}

/** Your other careers, and backup files. */
function LoadPane({ others, run, setError }: { others: CareerEntry[] | null; run: (what: string, fn: () => Promise<void>) => void; setError: (s: string | null) => void }) {
  const [picked, setPicked] = useState<BackupFile | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const kept = shelfKept();

  const onFile = async (f: File | undefined) => {
    setError(null); setPicked(null);
    if (!f) return;
    const r = readBackup(await f.text());
    if (r.ok) setPicked(r.backup); else setError(r.why);
    if (file.current) file.current.value = "";
  };
  const sum = picked ? summarize(picked) : null;

  if (picked && sum) {
    return (
      <>
        <h2>Load {sum.club ?? "this backup"}{sum.season ? `, ${sum.season}` : ""}?</h2>
        <p className="mm-lede">{day(sum.savedAt) ? `Saved ${day(sum.savedAt)}. ` : ""}{kept ? "It joins your careers here; the one you’re playing stays saved." : "This browser keeps only one career, so it takes the place of the one here."}</p>
        <div className="mm-actions">
          <button className="mm-btn mm-btn-go" onClick={() => run("Loading the career", () => (kept ? startNewCareer(picked) : replaceCareer(picked)))}>Load it</button>
          <button className="mm-btn" onClick={() => setPicked(null)}>Cancel</button>
        </div>
      </>
    );
  }
  return (
    <>
      <h2>{others?.length ? "Your other careers" : "Load a career"}</h2>
      {others?.length ? (
        <ul className="mm-careers">
          {others.map((e) => (
            <li key={e.id}>
              <button onClick={() => run("Opening the career", () => switchCareer(e.id))}>
                {e.tri ? <TeamLogo tri={e.tri} size={36} /> : <span className="mm-nologo" />}
                <b>{e.club ?? "No club picked yet"}</b>
                <span>{e.season?.replace("-", "–") ?? "Not started"}{e.record ? `, ${e.record}` : ""}, played {dayTime(e.savedAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : others ? <p className="mm-lede">{kept ? "No other careers are saved here yet." : "This browser keeps only one career."} A backup file from another browser or computer loads here.</p> : null}
      <div className="mm-actions">
        <button className="mm-btn" onClick={() => file.current?.click()}>Load a backup file</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => void onFile(e.target.files?.[0])} aria-label="Backup file to load" />
      </div>
    </>
  );
}
