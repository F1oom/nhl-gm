/**
 * The top bar: your club, the four sections (each a menu of its pages, with
 * the current section's pages as tabs underneath), search, the scoreboard
 * (your next game, or your last result) and the sim control, which always
 * offers the next sensible step: a day, a week, to the next stop, through the
 * playoffs, or on to the offseason. On the day of one of your games there's a
 * button to play it, too.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { useNav, type View } from "./nav.ts";
import { useGm, capUsedFor, openingAllowance, currentCap, type DraftState } from "./store.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { gameDayOf, getSeason, inSlices, simLong, simWith, toDay, toTheCup, useSeasonTick, peekSeason, type LiveGame as LiveHandle, type SimStep } from "./season/seasonSession.ts";
import { currentDay, simDay, type Season } from "../engine/season/season.ts";
import { simPlayoffDay, simPlayoffRound } from "../engine/season/playoffs.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { breakStop, breakInfo } from "./breakOffice.ts";
import { deadlineStop } from "./deskOffice.ts";
import { capForYear } from "../engine/contracts.ts";
import { jobStatus } from "../engine/owner.ts";
import { barColor } from "./teamColors.ts";
import TeamLogo from "./TeamLogo.tsx";
import { usePhone } from "./usePhone.ts";
import { tasksFor, simAllTasks, SIM_ALL } from "./tasks.ts";
import { draftOn } from "./offseason.ts";
import { startOffseason } from "./reviewOffice.ts";
import { showOnPage } from "./showOnPage.ts";

export interface NavItem { v: View; label: string }
export interface NavSection { id: string; label: string; items: NavItem[] }

export const SECTIONS: NavSection[] = [
  { id: "home", label: "Home", items: [{ v: "home", label: "Home" }] },
  { id: "club", label: "Club", items: [{ v: "team", label: "Roster & Lines" }, { v: "gameplan", label: "Game plan" }, { v: "locker", label: "Locker room" }, { v: "affiliate", label: "AHL affiliate" }, { v: "prospects", label: "Prospects" }, { v: "staff", label: "Coaching staff" }, { v: "medical", label: "Medical room" }, { v: "training", label: "Training" }, { v: "owner", label: "Owner" }, { v: "career", label: "Your career" }, { v: "yearbook", label: "Yearbooks" }] },
  { id: "office", label: "Office", items: [{ v: "inbox", label: "Inbox" }, { v: "assistant", label: "Assistant GM" }, { v: "players", label: "Player database" }, { v: "trades", label: "Trades" }, { v: "deadline", label: "Deadline desk" }, { v: "freeagency", label: "Free agency" }, { v: "scouting", label: "Scouting" }, { v: "draft", label: "Draft" }, { v: "press", label: "Press room" }, { v: "settings", label: "Settings" }] },
  { id: "league", label: "League", items: [{ v: "season", label: "Standings" }, { v: "review", label: "Season review" }, { v: "preview", label: "Season preview" }, { v: "schedule", label: "Schedule" }, { v: "stats", label: "League stats" }, { v: "rankings", label: "Power rankings" }, { v: "news", label: "Around the league" }, { v: "wjc", label: "World Juniors" }, { v: "break", label: "Midseason break" }, { v: "hall", label: "Hall of Fame" }, { v: "history", label: "Record book" }, { v: "match", label: "Exhibition game" }] },
];
export const sectionOf = (v: View) => SECTIONS.find((s) => s.items.some((i) => i.v === v)) ?? (v === "club" ? SECTIONS[3] : v === "home" ? SECTIONS[0] : null); // (Help and the like belong to none)

/** Which pages show right now (some only exist part of the year), and their badges. */
function useNavState() {
  const view = useNav((s) => s.view);
  // only the messages that need you: the owner's, and warnings and bad news about your club. (Offers and press conferences count on their own pages; the rest is there to read when you like.)
  const unread = useGm((s) => s.inbox.reduce((n, m) => n + (!m.read && m.year === s.seasonYear && (m.kind === "owner" || m.tone === "warn" || m.tone === "bad") ? 1 : 0), 0));
  const offerCount = useGm((s) => s.tradeOffers.length);
  const pressWaiting = useGm((s) => s.press?.pending.length ?? 0);
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const breakHappened = useGm((s) => !!s.breaks?.[s.seasonYear]?.played && !s.draft && !s.fa);
  const hasWjc = useGm((s) => Object.keys(s.wjc ?? {}).length > 0);
  // the desk leaves the menu once the deadline has passed (its recap is still a link away in the inbox)
  const deskOn = useGm((s) => s.desk?.year === s.seasonYear && !s.draft && !s.fa && !(s.tradeDeadline.passed && s.tradeDeadline.year === s.seasonYear));
  useSeasonTick((t) => t.n);
  const reviewable = draftActive || faActive || peekSeason()?.phase === "complete";
  const shown = (v: View) => (v !== "review" || reviewable || view === "review") && (v !== "break" || breakHappened || view === "break") && (v !== "wjc" || hasWjc || view === "wjc") && (v !== "deadline" || deskOn || view === "deadline");
  const badge = (v: View): { n?: number; dot?: boolean } | null => {
    if (v === "press" && pressWaiting) return { n: pressWaiting };
    if (v === "inbox" && unread) return { n: unread };
    if (v === "trades" && offerCount) return { n: offerCount };
    if ((v === "draft" && draftActive) || (v === "freeagency" && faActive)) return { dot: true };
    return null;
  };
  return { view, shown, badge };
}

function Badge({ b, label }: { b: { n?: number; dot?: boolean } | null; label: string }) {
  if (!b) return null;
  if (b.dot) return <span className="dot" aria-label="open now" />;
  return <span className="count" aria-label={`${b.n} ${label}`}>{b.n! > 99 ? "99+" : b.n}</span>;
}

/**
 * A menu's keys, on the box holding its button and its list: Down or Up opens it and moves through it, Home and End
 * jump to its ends, and Escape closes it and puts you back on the button.
 */
const menuKeys = (open: boolean, setOpen: (o: boolean) => void) => (e: ReactKeyboardEvent<HTMLElement>) => {
  const box = e.currentTarget;
  const items = () => [...box.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')];
  if (e.key === "Escape" && open) { setOpen(false); box.querySelector<HTMLElement>("[aria-haspopup]")?.focus(); return; }
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const onButton = (e.target as HTMLElement).hasAttribute("aria-haspopup");
  if (!open && (!onButton || e.key === "Home" || e.key === "End")) return;
  e.preventDefault();
  const to = (at: number) => { const all = items(); all[(at + all.length) % all.length]?.focus(); };
  if (!open) { setOpen(true); requestAnimationFrame(() => to(e.key === "ArrowUp" ? -1 : 0)); return; }
  const at = items().indexOf(document.activeElement as HTMLElement);
  to(e.key === "Home" ? 0 : e.key === "End" ? -1 : e.key === "ArrowDown" ? at + 1 : at < 0 ? -1 : at - 1);
};

/** For the keyboard: straight past the bar and its tabs to the page. Shows only when you Tab to it. */
const SkipLink = () => <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); const m = document.getElementById("main"); m?.focus(); m?.scrollIntoView(); }}>Skip to content</a>;

export default function TopBar({ onSearch, onPlay }: { onSearch: () => void; onPlay: (g: LiveHandle) => void }) {
  const go = useNav((s) => s.go);
  const teamTri = useGm((s) => s.teamTri);
  const fired = useGm((s) => !!s.owner.fired);
  const trust = useGm((s) => s.owner.trust);
  const { view, shown, badge } = useNavState();
  const [open, setOpen] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  useSeasonTick((t) => t.n); // redraw after every sim
  // close a menu on outside click or Escape
  useEffect(() => {
    if (!open) return;
    // on a phone the menus hang below the row of sections (wherever it ends)
    const row = barRef.current?.querySelector(".sections")?.getBoundingClientRect();
    if (row) document.documentElement.style.setProperty("--menu-top", `${Math.round(row.bottom)}px`);
    const click = (e: MouseEvent) => { if (!barRef.current?.contains(e.target as Node)) setOpen(null); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    document.addEventListener("mousedown", click); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", click); document.removeEventListener("keydown", key); };
  }, [open]);

  // the current page's tab, brought into view when the row is too long for the screen
  const tabs = useRef<HTMLElement>(null);
  useEffect(() => {
    const row = tabs.current, tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && tab && row.scrollWidth > row.clientWidth) row.scrollTo({ left: tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2 });
  }, [view]);

  const team = teamTri ? teamByTri(teamTri) : null;
  const current = sectionOf(view);
  const job = jobStatus(trust);
  const sectionBadge = (s: NavSection) => s.items.filter((i) => shown(i.v)).reduce((n, i) => n + (badge(i.v)?.n ?? 0), 0);
  const pick = (v: View) => { setOpen(null); go(v); };

  return (
    <header className="topbar" ref={barRef}>
      <SkipLink />
      <div className="topbar-main">
        <button className="club-mark" onClick={() => (team ? pick("home") : useNav.getState().openMenu())} title={team ? `${team.name}: home` : "Main menu"}>
          <span className="stripe" />
          {team && <TeamLogo tri={team.tri} size={34} />}
          <span className="tri">{team?.tri ?? "GM"}</span>
          {team && <span className="meta"><b>{team.name}</b><br />{fired ? "Out of a job" : <>Job: <span className={job.tone ? `${job.tone}-t` : ""}>{job.label}</span></>}</span>}
        </button>
        {!fired && team && (
          <nav className="sections" aria-label="Main navigation">
            {SECTIONS.map((s) => {
              const n = sectionBadge(s);
              if (s.id === "home") return <div key={s.id} className="section"><button className="section-btn" aria-current={current?.id === "home" ? "true" : undefined} onClick={() => pick("home")}>Home</button></div>;
              return (
                <div key={s.id} className="section" onKeyDown={menuKeys(open === s.id, (o) => setOpen(o ? s.id : null))}>
                  <button className="section-btn" aria-current={current?.id === s.id ? "true" : undefined} aria-expanded={open === s.id} aria-haspopup="menu"
                    onClick={() => setOpen(open === s.id ? null : s.id)}>
                    {s.label}{n > 0 && <span className="count" aria-label={`${n} new`}>{n > 99 ? "99+" : n}</span>}<span className="caret" aria-hidden>▾</span>
                  </button>
                  {open === s.id && (
                    <div className="menu" role="menu">
                      {s.items.filter((i) => shown(i.v)).map((i) => (
                        <button key={i.v} role="menuitem" aria-current={view === i.v ? "page" : undefined} onClick={() => pick(i.v)}>{i.label}<Badge b={badge(i.v)} label="new" /></button>
                      ))}
                      {s.id === "office" && <button role="menuitem" className="menu-sep" onClick={() => { setOpen(null); useNav.getState().openMenu(); }}>Main menu</button>}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        )}
        <div className="topbar-tools">
          {!fired && <button className="top-search" onClick={onSearch} aria-keyshortcuts="Control+K"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><circle cx="6.75" cy="6.75" r="4.75" /><path d="M10.5 10.5 14 14" /></svg><span className="label">Search</span><kbd>Ctrl K</kbd></button>}
          {!fired && <button className="top-help" onClick={() => useNav.getState().go("help")} aria-label="Help" title="Help: every page and every term">?</button>}
          {team && !fired && <Scoreboard you={team.tri} />}
          {team && !fired && <PlayGame you={team.tri} onPlay={(g) => { setOpen(null); onPlay(g); }} />}
          {team && !fired && <SimControl you={team.tri} open={open === "sim"} setOpen={(o) => setOpen(o ? "sim" : null)} />}
        </div>
      </div>
      {team && !fired && current && current.id !== "home" && (
        <nav className="subnav" ref={tabs} aria-label={`${current.label} pages`}>
          {current.items.filter((i) => shown(i.v)).map((i) => (
            <button key={i.v} aria-current={view === i.v ? "page" : undefined} onClick={() => pick(i.v)}>{i.label}<Badge b={badge(i.v)} label="new" /></button>
          ))}
        </nav>
      )}
    </header>
  );
}

/** Your next game, scoreboard-style (or your last result once there are no more). */
function Scoreboard({ you }: { you: string }) {
  const go = useNav((s) => s.go);
  const epoch = useGm((s) => s.seasonEpoch), year = useGm((s) => s.seasonYear);
  const offseason = useGm((s) => !!s.draft || !!s.fa);
  if (offseason) return null;
  const season = getSeason(epoch, year);
  // in the playoffs: your series (the latest one you played in), not the last regular-season game
  if (season.phase !== "regular" && season.playoffs) {
    const rounds = season.playoffs.rounds;
    let ser: (typeof rounds)[number][number] | undefined, ri = -1;
    rounds.forEach((r, i) => { const x = r.find((q) => q.high === you || q.low === you); if (x) { ser = x; ri = i; } });
    if (ser) {
      const st = ser;
      const lead = st.highWins === st.lowWins ? `Tied ${st.highWins}-${st.lowWins}` : `${st.highWins > st.lowWins ? st.high : st.low} ${st.winner ? "won" : "leads"} ${Math.max(st.highWins, st.lowWins)}-${Math.min(st.highWins, st.lowWins)}`;
      const out = !!st.winner && st.winner !== you; // knocked out: say so for the rest of the playoffs, not just the score
      const outIn = ["Out in the first round", "Out in the second round", "Out in the conference final", "Lost the Stanley Cup Final"][ri] ?? "Eliminated";
      return (
        <button className="scoreboard" onClick={() => go("season")} title={`${season.playoffs.roundNames[ri] ?? "Playoffs"}, ${out ? outIn.toLowerCase() : lead}: open the bracket`}>
          <span className="sb-team"><span className="bar" style={{ background: barColor(st.low) }} /><TeamLogo tri={st.low} size={26} /><span><span className="sb-tri">{st.low}</span></span></span>
          <span className="sb-mid"><span className="score">{st.lowWins}-{st.highWins}</span><span className="when">{out ? outIn : lead}</span></span>
          <span className="sb-team away"><span className="bar" style={{ background: barColor(st.high) }} /><TeamLogo tri={st.high} size={26} /><span><span className="sb-tri">{st.high}</span></span></span>
        </button>
      );
    }
  }
  const g = nextGameOf(season, you) ?? lastGameOf(season, you);
  if (!g) return null;
  const rec = (t: string) => { const r = season.records[t]; return r ? `${r.w}-${r.l}-${r.otl}` : ""; };
  const r = g.result;
  return (
    <button className="scoreboard" onClick={() => go("schedule")} title={r ? "Your last result: open the schedule" : "Your next game: open the schedule"}>
      <span className="sb-team"><span className="bar" style={{ background: barColor(g.awayTri) }} /><TeamLogo tri={g.awayTri} size={26} /><span><span className="sb-tri">{g.awayTri}</span> <span className="sb-rec">{rec(g.awayTri)}</span></span></span>
      <span className="sb-mid">
        {r ? <span className="score">{r.awayGoals}-{r.homeGoals}</span> : <span className="vs">at</span>}
        <span className="when">{r ? `Final${r.endedIn !== "REG" ? ` (${r.endedIn})` : ""}` : fmtDay(season.year, g.day, true)}</span>
      </span>
      <span className="sb-team away"><span className="bar" style={{ background: barColor(g.homeTri) }} /><TeamLogo tri={g.homeTri} size={26} /><span><span className="sb-rec">{rec(g.homeTri)}</span> <span className="sb-tri">{g.homeTri}</span></span></span>
    </button>
  );
}

export function nextGameOf(season: Season, you: string) {
  for (let i = season.nextGame; i < season.schedule.length; i++) { const g = season.schedule[i]; if (!g.result && (g.homeTri === you || g.awayTri === you)) return g; }
  return null;
}
export function lastGameOf(season: Season, you: string) {
  for (let i = Math.min(season.nextGame, season.schedule.length) - 1; i >= 0; i--) { const g = season.schedule[i]; if (g.result && (g.homeTri === you || g.awayTri === you)) return g; }
  return null;
}

interface Step { label: string; short?: string /* on a phone */; sub?: string; run?: (s: Season) => void; steps?: { step: SimStep; end?: number }; to?: View; act?: () => void }

/** Sim day by day (each a full day: the press, the room, the wire) until something needs you, or up to a day. */
function simUntilTask(until: number) {
  const at = peekSeason();
  if (!at) return;
  void inSlices(() => {
    const s = peekSeason();
    if (!s || s.phase !== "regular" || currentDay(s) >= until) return false;
    simWith(simDay, true);
    return !tasksFor(useGm.getState()).length;
  }, () => ({ label: fmtDay(at.year, currentDay(peekSeason() ?? at), true), pct: null }));
}

/** The draft's next step: to its page, and once you're there, on with it. */
function draftStep(draft: DraftState, you: string, onPage: boolean): Step {
  const left = draft.order.slice(draft.onClock);
  if (draft.lottery && !draft.lotteryRevealed) return onPage ? { label: "On to the draft", sub: "Shows the whole lottery and opens the draft", act: () => useGm.getState().revealLottery() } : { label: "Draft lottery", to: "draft" };
  if (left[0] === you) return { label: "You’re on the clock", short: "Your pick", sub: "Pick a prospect from the board", act: () => { useNav.getState().go("draft"); requestAnimationFrame(() => showOnPage(document.getElementById("draft-board"))); } };
  if (!onPage) return { label: "Go to the draft", to: "draft" };
  return left.includes(you) ? { label: "Skip to my pick", sub: `${left.indexOf(you)} selection${left.indexOf(you) === 1 ? "" : "s"} from now`, act: () => useGm.getState().draftAutoTo(you) }
    : { label: "Finish the draft", sub: "You have no picks left", act: () => useGm.getState().draftSimRest() };
}

/** Pressed in free agency: the page (FreeAgency.tsx) starts the season, as its own button does, or shows what's in the way. */
export const START_SEASON = "nhl-gm:start-season";

/** The next sensible steps for the season as it stands. On the page a step would take you to, it's that page's own next step. */
export function stepsFor(season: Season, gm: ReturnType<typeof useGm.getState>, you: string, view?: View): { main: Step; more: Step[]; blocked?: string } {
  if (draftOn(gm)) return { main: draftStep(gm.draft!, you, view === "draft"), more: [] };
  if (gm.draft || gm.fa) return { main: view === "freeagency" ? { label: "Start the season", short: "Start season", sub: "When you’re done signing players", act: () => window.dispatchEvent(new Event(START_SEASON)) } : { label: "Free agency", to: "freeagency" }, more: [] };
  if (season.phase === "complete") return { main: view === "review" ? { label: "Start the offseason", short: "Offseason", sub: "The draft, then free agency", act: () => { startOffseason(season); useNav.getState().go("draft"); } } : { label: "Season review", sub: "Your year, awards, then the offseason", to: "review" }, more: [] };
  if (season.phase === "playoffs") return { main: { label: "Sim a game", sub: "One game in every series", run: (s) => simPlayoffDay(s) }, more: [{ label: "Sim the round", run: simPlayoffRound }, { label: "Sim to the Cup", steps: { step: toTheCup } }] };
  const day = currentDay(season);
  // opening night needs a cap-compliant roster (real rosters get a little leeway in the data season)
  const players = allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
  const over = season.nextGame === 0 && capUsedFor(you, players, gm.assignments, you, gm.deadCap) > capForYear(season.year) + openingAllowance(you, season.year);
  void currentCap;
  const after = (x: number) => (x > day ? x : Infinity);
  const dl = deadlineStop(season), br = breakStop(season);
  const stop = Math.min(after(dl), after(br));
  const toStop: Step = stop === Infinity
    ? { label: "Sim to the playoffs", steps: { step: toDay(Infinity) } }
    : { label: stop === dl ? "Sim to the deadline" : "Sim to the break", sub: stop === dl ? `Trade deadline, ${fmtDay(season.year, dl, true)}` : `${breakInfo(season.year).title}, ${fmtDay(season.year, br, true)}`, steps: { step: toDay(stop), end: stop } };
  const week: Step = { label: "Sim a week", sub: "Stops at the deadline and the break", steps: { step: toDay(Math.min(stop, day + 7)), end: Math.min(stop, day + 7) } };
  // on until something needs you: a press conference, a trade offer, or the morning of your next game
  const untilEnd = Math.min(stop, mineFromDay(season, you, day + 1)?.day ?? stop);
  const untilTask: Step = { label: "Sim until a task", sub: "Stops for anything waiting on you, or your next game", act: () => simUntilTask(untilEnd) };
  // to your next game: stop on the morning of it, so you can watch it or sim it (if you play today, that's today's game and on to the next one)
  let nextGame: Step | null = null;
  const mineFrom = (fromDay: number) => season.schedule.find((g, i) => i >= season.nextGame && !g.result && g.day >= fromDay && (g.homeTri === you || g.awayTri === you));
  const target = mineFrom(day + 1);
  if (target) {
    const end = Math.min(target.day, stop);
    const opp = target.homeTri === you ? target.awayTri : target.homeTri;
    const playsToday = mineFrom(day)?.day === day;
    nextGame = { label: "Sim to next game",
      sub: end < target.day ? `Stops at the ${end === dl ? "deadline" : "break"} first` : `${playsToday ? "Plays today’s game, then stops" : "Stops"} before ${target.homeTri === you ? "hosting" : "visiting"} ${teamByTri(opp)?.short ?? opp}, ${fmtDay(season.year, target.day, true)}`,
      steps: { step: toDay(end), end } };
  }
  const more = (...steps: (Step | null)[]) => [...steps.filter((x): x is Step => !!x), untilTask];
  if (day === dl && !(gm.tradeDeadline.passed && gm.tradeDeadline.year === season.year))
    return { main: { label: "Deadline desk", sub: "The phones are open until 3 p.m.", to: "deadline" }, more: more({ label: "Sim a day", sub: "Plays the rest of deadline day out", run: simDay }, nextGame, week, toStop) };
  return { main: { label: "Sim a day", run: simDay }, more: more(nextGame, week, toStop), blocked: over ? "Get under the salary cap before opening night" : undefined };
}

function mineFromDay(season: Season, you: string, fromDay: number) {
  return season.schedule.find((g, i) => i >= season.nextGame && !g.result && g.day >= fromDay && (g.homeTri === you || g.awayTri === you));
}

/** The day of one of your games: straight to it (the jerseys, then the bench), without looking for it on the schedule. */
function PlayGame({ you, onPlay }: { you: string; onPlay: (g: LiveHandle) => void }) {
  const gm = useGm();
  if (gm.draft || gm.fa) return null;
  const season = getSeason(gm.seasonEpoch, gm.seasonYear), g = gameDayOf(season, you);
  if (!g) return null;
  const { blocked } = stepsFor(season, gm, you);
  return (
    <button className="btn-play" disabled={!!blocked} title={blocked ?? `${g.what}, ${g.home ? "hosting" : "visiting"} the ${teamByTri(g.opp)?.short ?? g.opp}. Pick the jerseys and coach it live.`}
      onClick={() => { const l = g.start(); if (l) onPlay(l); }}>{g.begun ? "Pick up your game" : "Play next game"}</button>
  );
}

function SimControl({ you, open, setOpen }: { you: string; open: boolean; setOpen: (o: boolean) => void }) {
  const go = useNav((s) => s.go);
  const gm = useGm();
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const steps = stepsFor(season, gm, you, useNav((s) => s.view));
  const { blocked } = steps, phone = usePhone();
  let { main, more } = steps;
  // tasks waiting on you hold the sim, as in a football manager: deal with them, or sim them and go on
  const tasks = main.run && !gm.draft && !gm.fa ? tasksFor(gm) : [];
  if (tasks.length) {
    const first = main;
    more = [{ label: `Sim the task${tasks.length === 1 ? "" : "s"}, then ${first.label.toLowerCase().replace(/^sim /, "")}`, sub: tasks.length === 1 ? tasks[0].simLabel : SIM_ALL, act: () => { simAllTasks(); if (first.run) simWith(first.run); } }, first, ...more.filter((s) => s.label !== "Sim until a task")];
    main = { label: tasks.length === 1 ? "1 task waiting" : `${tasks.length} tasks waiting`, short: tasks.length === 1 ? "1 task" : `${tasks.length} tasks`, sub: tasks[0].title, to: "inbox" };
  }
  const doStep = (s: Step) => { setOpen(false); if (s.to) go(s.to); else if (s.act) s.act(); else if (s.steps) void simLong(s.steps.step, s.steps.end); else if (s.run) simWith(s.run); };
  const item = (s: Step): ReactNode => <button key={s.label} role="menuitem" disabled={!!blocked && !!(s.run || s.act || s.steps)} onClick={() => doStep(s)}><span>{s.label}{s.sub && <span className="sub">{s.sub}</span>}</span></button>;
  return (
    <div className="sim-wrap" onKeyDown={menuKeys(open, setOpen)}>
      <button className={`btn-go${tasks.length ? " tasks" : ""}`} disabled={!!blocked && !!main.run} title={blocked ?? main.sub} onClick={() => doStep(main)}>{(phone && main.short) || main.label}</button>
      {more.length > 0 && <button className="btn-more" aria-label="More ways to sim" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>▾</button>}
      {open && <div className="menu" role="menu">{more.map(item)}</div>}
    </div>
  );
}
