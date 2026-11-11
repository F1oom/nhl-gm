import { useCallback, useEffect, useState } from "react";
import SearchPalette, { useSearchHotkey } from "./ui/SearchPalette.tsx";
import TooltipLayer from "./ui/TooltipLayer.tsx";
import MatchViewer from "./ui/MatchViewer.tsx";
import SeasonDashboard from "./ui/season/SeasonDashboard.tsx";
import Schedule from "./ui/season/Schedule.tsx";
import Stats from "./ui/season/Stats.tsx";
import TeamPage from "./ui/gm/TeamPage.tsx";
import TradeCenter from "./ui/gm/TradeCenter.tsx";
import DraftRoom from "./ui/gm/DraftRoom.tsx";
import FreeAgency from "./ui/gm/FreeAgency.tsx";
import History from "./ui/History.tsx";
import PlayerCard from "./ui/PlayerCard.tsx";
import ClubPage from "./ui/ClubPage.tsx";
import OwnerPage from "./ui/OwnerPage.tsx";
import FiredScreen from "./ui/FiredScreen.tsx";
import { ensureOwnerGoals, runOwnerReview } from "./ui/ownerOffice.ts";
import { jobStatus } from "./engine/owner.ts";
import InboxPage from "./ui/InboxPage.tsx";
import StaffPage from "./ui/StaffPage.tsx";
import TrainingPage from "./ui/TrainingPage.tsx";
import PowerRankings from "./ui/PowerRankings.tsx";
import PressRoom from "./ui/PressRoom.tsx";
import BreakPage from "./ui/BreakPage.tsx";
import HallOfFame from "./ui/HallOfFame.tsx";
import NewsPage from "./ui/NewsPage.tsx";
import ProspectsPage from "./ui/ProspectsPage.tsx";
import WjcPage from "./ui/WjcPage.tsx";
import DeadlinePage from "./ui/DeadlinePage.tsx";
import CareerPage from "./ui/CareerPage.tsx";
import { startNews } from "./ui/newsOffice.ts";
import { ensureMediaDay } from "./ui/pressOffice.ts";
import { ensurePreview } from "./ui/rankingsOffice.ts";
import { startInbox } from "./ui/inbox.ts";

startInbox(); // events (offers, injuries, the owner...) become inbox messages
startNews(); // league-wide events from the inbox also make the news
import { useNav, type View } from "./ui/nav.ts";
import { useGm } from "./ui/store.ts";
import { refreshTradeOffers, peekSeason } from "./ui/season/seasonSession.ts";
import { teamByTri } from "./ui/league.ts";
import { accentColor } from "./ui/teamColors.ts";

export type { View } from "./ui/nav.ts";

const NAV: { group: string; items: { v: View; label: string }[] }[] = [
  { group: "Club", items: [{ v: "inbox", label: "Inbox" }, { v: "news", label: "Around the league" }, { v: "press", label: "Press room" }, { v: "team", label: "Roster & lines" }, { v: "prospects", label: "Prospects" }, { v: "owner", label: "Owner" }, { v: "career", label: "Your career" }, { v: "staff", label: "Coaching staff" }, { v: "training", label: "Training" }, { v: "trades", label: "Trades" }, { v: "deadline", label: "Deadline desk" }, { v: "freeagency", label: "Free agency" }, { v: "draft", label: "Draft & scouting" }] },
  { group: "Season", items: [{ v: "season", label: "Standings" }, { v: "rankings", label: "Power rankings" }, { v: "wjc", label: "World Juniors" }, { v: "break", label: "Midseason break" }, { v: "hall", label: "Hall of Fame" }, { v: "schedule", label: "Schedule" }, { v: "stats", label: "League stats" }, { v: "history", label: "Record book" }] },
  { group: "Games", items: [{ v: "match", label: "Exhibition game" }] },
];

export default function App() {
  const view = useNav((s) => s.view);
  const setView = useNav((s) => s.go);
  const club = useNav((s) => s.club);
  const teamTri = useGm((s) => s.teamTri);
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const offerCount = useGm((s) => s.tradeOffers.length);
  const unread = useGm((s) => s.inbox.reduce((n, m) => n + (m.read ? 0 : 1), 0));
  const pressWaiting = useGm((s) => s.press?.pending.length ?? 0);
  const breakHappened = useGm((s) => !!s.breaks?.[s.seasonYear]?.played && !s.draft && !s.fa);
  const hasWjc = useGm((s) => Object.keys(s.wjc ?? {}).length > 0);
  const deskOn = useGm((s) => s.desk?.year === s.seasonYear && !s.draft && !s.fa);
  const newsUnread = useGm((s) => { const i = (s.news ?? []).findIndex((n) => n.id === s.newsSeen); return i < 0 ? (s.news ?? []).length : i; });
  const seasonYear = useGm((s) => s.seasonYear);
  const capChecked = useGm((s) => s.capCheckedYear);
  const trust = useGm((s) => s.owner.trust);
  const fired = useGm((s) => !!s.owner.fired);
  const [searchOpen, setSearchOpen] = useState(false);
  useSearchHotkey(useCallback(() => setSearchOpen(true), []));
  // the owner sets goals as each season opens, and reviews you when it ends
  useEffect(() => { ensureOwnerGoals(); runOwnerReview(); ensurePreview(); ensureMediaDay(); }, [teamTri, seasonYear, draftActive, faActive]);
  // AI clubs get cap-compliant before each season (the first one included)
  useEffect(() => { useGm.getState().ensureCapCompliance(); }, [seasonYear, capChecked]);
  // the offseason trade market opens when the draft / free agency does
  useEffect(() => { if (draftActive || faActive) refreshTradeOffers(); }, [draftActive, faActive]);
  // the whole app takes your franchise's color as its accent
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--accent", teamTri ? accentColor(teamTri) : "#2c3e50");
  }, [teamTri]);

  const team = teamTri ? teamByTri(teamTri) : null;
  const rec = teamTri ? peekSeason()?.records[teamTri] : undefined;
  const marker = (v: View) => {
    if (v === "news" && newsUnread) return <span className="count" aria-label={`${newsUnread} new stories`}>{newsUnread > 99 ? "99+" : newsUnread}</span>;
    if (v === "press" && pressWaiting) return <span className="count" aria-label={`${pressWaiting} press conference${pressWaiting === 1 ? "" : "s"} waiting`}>{pressWaiting}</span>;
    if (v === "inbox" && unread) return <span className="count" aria-label={`${unread} unread messages`}>{unread > 99 ? "99+" : unread}</span>;
    if (v === "trades" && offerCount) return <span className="count" aria-label={`${offerCount} trade offers`}>{offerCount}</span>;
    if ((v === "draft" && draftActive) || (v === "freeagency" && faActive)) return <span className="dot" aria-label="open now" />;
    return null;
  };

  return (
    <div className="shell">
      <aside className="side" aria-label="Main navigation">
        <div className="side-mark">NHL GM</div>
        {team && (
          <div className="side-team">
            <span className="stripe" />
            <div>
              <div className="name">{team.name}</div>
              <div className="meta">
                {seasonYear}–{String((seasonYear + 1) % 100).padStart(2, "0")}
                {rec && rec.gp > 0 ? `, ${rec.w}-${rec.l}-${rec.otl} (${rec.pts} pts)` : ""}
              </div>
              {!fired && <button className="side-job" onClick={() => setView("owner")} title={`Owner's trust: ${trust} of 100`}>
                Job: <span className={jobStatus(trust).tone ? `${jobStatus(trust).tone}-t` : ""}>{jobStatus(trust).label}</span>
              </button>}
            </div>
          </div>
        )}
        {!fired && <button className="side-search" onClick={() => setSearchOpen(true)} aria-keyshortcuts="Control+K">Search<kbd>Ctrl K</kbd></button>}
        {!fired && <nav>
          {NAV.map((g) => (
            <div key={g.group} className="side-group">
              <div className="side-group-label">{g.group}</div>
              {g.items.filter((it) => (it.v !== "break" || breakHappened || view === "break") && (it.v !== "wjc" || hasWjc || view === "wjc") && (it.v !== "deadline" || deskOn || view === "deadline")).map((it) => (
                <button key={it.v} className="side-link" aria-current={view === it.v ? "page" : undefined} onClick={() => setView(it.v)}>
                  {it.label}
                  {marker(it.v)}
                </button>
              ))}
            </div>
          ))}
        </nav>}
        <div className="side-foot">Saved automatically in this browser.</div>
      </aside>
      <main className="main">
        <div className="page">
          {fired ? <FiredScreen /> : view === "owner" ? <OwnerPage /> : view === "inbox" ? <InboxPage /> : view === "staff" ? <StaffPage /> : view === "training" ? <TrainingPage /> : view === "rankings" ? <PowerRankings /> : view === "press" ? <PressRoom /> : view === "break" ? <BreakPage /> : view === "hall" ? <HallOfFame /> : view === "news" ? <NewsPage /> : view === "prospects" ? <ProspectsPage /> : view === "wjc" ? <WjcPage /> : view === "deadline" ? <DeadlinePage /> : view === "career" ? <CareerPage /> : view === "team" ? <TeamPage /> : view === "trades" ? <TradeCenter /> : view === "season" ? <SeasonDashboard /> : view === "schedule" ? <Schedule /> : view === "stats" ? <Stats /> : view === "draft" ? <DraftRoom go={setView} /> : view === "freeagency" ? <FreeAgency go={setView} /> : view === "history" ? <History /> : view === "club" && club ? <ClubPage tri={club} /> : <MatchViewer />}
        </div>
      </main>
      <PlayerCard />
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      <TooltipLayer />
    </div>
  );
}
