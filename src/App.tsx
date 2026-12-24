import { useCallback, useEffect, useState } from "react";
import SearchPalette, { useSearchHotkey } from "./ui/SearchPalette.tsx";
import TooltipLayer from "./ui/TooltipLayer.tsx";
import TableFit from "./ui/TableFit.tsx";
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
import ProspectCard from "./ui/ProspectCard.tsx";
import RosterMove from "./ui/RosterMove.tsx";
import ClubPage from "./ui/ClubPage.tsx";
import OwnerPage from "./ui/OwnerPage.tsx";
import FiredScreen from "./ui/FiredScreen.tsx";
import { ensureOwnerGoals, runOwnerReview } from "./ui/ownerOffice.ts";
import { ensurePipeline } from "./ui/prospectOffice.ts";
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
import PlayerDatabase from "./ui/PlayerDatabase.tsx";
import ScoutingPage from "./ui/ScoutingPage.tsx";
import SettingsPage from "./ui/SettingsPage.tsx";
import SaveNotice from "./ui/SaveNotice.tsx";
import SeasonPreview from "./ui/SeasonPreview.tsx";
import GamePlanPage from "./ui/GamePlanPage.tsx";
import AffiliatePage from "./ui/AffiliatePage.tsx";
import MedicalPage from "./ui/MedicalPage.tsx";
import SeasonReview from "./ui/SeasonReview.tsx";
import LockerRoom from "./ui/LockerRoom.tsx";
import HelpPage from "./ui/HelpPage.tsx";
import AssistantPage from "./ui/AssistantPage.tsx";
import { startNews } from "./ui/newsOffice.ts";
import { ensureMediaDay } from "./ui/pressOffice.ts";
import { ensurePreview } from "./ui/rankingsOffice.ts";
import { startInbox } from "./ui/inbox.ts";
import { ensureCombine } from "./ui/combineOffice.ts";
import { ensureMilestones } from "./ui/milestones.ts";
import { ensureSeasonCopy } from "./ui/careers.ts";
import { keepYearbook } from "./ui/yearbookOffice.ts";
import YearbookPage from "./ui/YearbookPage.tsx";

startInbox(); // events (offers, injuries, the owner...) become inbox messages
startNews(); // league-wide events from the inbox also make the news
import { useNav } from "./ui/nav.ts";
import { useGm } from "./ui/store.ts";
import { refreshTradeOffers, useSeasonTick, type LiveGame as LiveHandle } from "./ui/season/seasonSession.ts";
import { clubAccent, darkAccent } from "./ui/teamColors.ts";
import { setScoutFog } from "./engine/offseason/scouting.ts";
import { scoutFog } from "./engine/difficulty.ts";
import TopBar from "./ui/TopBar.tsx";
import LiveGame from "./ui/season/LiveGame.tsx";
import SimProgress from "./ui/SimProgress.tsx";
import Ticker from "./ui/Ticker.tsx";
import { useTicker } from "./ui/tickerPref.ts";
import HomePage from "./ui/HomePage.tsx";
import MainMenu from "./ui/MainMenu.tsx";
import ErrorBoundary from "./ui/ErrorBoundary.tsx";
import { useTheme } from "./ui/theme.ts";

export type { View } from "./ui/nav.ts";

export default function App() {
  const view = useNav((s) => s.view);
  const setView = useNav((s) => s.go);
  const club = useNav((s) => s.club);
  const menu = useNav((s) => s.menu);
  const [live, setLive] = useState<LiveHandle | null>(null); // your game, when the top bar's button opened it
  useEffect(() => { setLive(null); }, [view, club, menu]); // off to another page (the browser's Back, the search): the game's put by, to pick up
  const teamTri = useGm((s) => s.teamTri);
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const seasonYear = useGm((s) => s.seasonYear);
  const capChecked = useGm((s) => s.capCheckedYear);
  const fired = useGm((s) => !!s.owner.fired);
  const fog = scoutFog(useGm((s) => s.difficulty?.scouting ?? "normal"));
  setScoutFog(fog); // before the page renders, so every report on it agrees
  const tickerOn = useTicker((s) => s.on), dark = useTheme((s) => s.dark);
  const [searchOpen, setSearchOpen] = useState(false);
  useSearchHotkey(useCallback(() => setSearchOpen(true), []));
  // the owner sets goals as each season opens, and reviews you when it ends
  useEffect(() => { ensureOwnerGoals(); runOwnerReview(); ensurePreview(); ensureMediaDay(); if (teamTri) ensurePipeline(); }, [teamTri, seasonYear, draftActive, faActive]);
  // AI clubs get cap-compliant before each season (the first one included)
  useEffect(() => { useGm.getState().ensureCapCompliance(); }, [seasonYear, capChecked]);
  // the offseason trade market opens when the draft / free agency does
  useEffect(() => { if (draftActive || faActive) refreshTradeOffers(); }, [draftActive, faActive]);
  // the whole app takes your club's primary colour as its accent: the colour itself for fills, darkened (or lifted, in dark) to read as text
  useEffect(() => {
    const root = document.documentElement.style;
    const a = teamTri ? clubAccent(teamTri) : null;
    if (a) { root.setProperty("--accent-fill", a.fill); root.setProperty("--on-accent", a.on); root.setProperty("--accent", a.text); root.setProperty("--accent-tv", darkAccent(teamTri!)); }
    else for (const k of ["--accent-fill", "--on-accent", "--accent", "--accent-tv"]) root.removeProperty(k);
  }, [teamTri, dark]);
  useSeasonTick((t) => t.n); // every sim redraws the page you're on
  // the draft combine is held once the regular season is over
  useEffect(() => { ensureCombine(); ensureMilestones(); ensureSeasonCopy(); keepYearbook(); });
  // the assistant's first-week suggestions tick off the pages you've opened (not while the main menu is up)
  useEffect(() => { if (teamTri && !menu) useGm.getState().onboard({ step: `visit:${view}` }); }, [view, teamTri, menu]);

  if (menu) return <ErrorBoundary resetKey="menu"><MainMenu /></ErrorBoundary>;

  return (
    <div className="shell">
      <TopBar onSearch={() => setSearchOpen(true)} onPlay={setLive} />
      {live && <ErrorBoundary resetKey={live.label}><LiveGame game={live} onClose={() => { setLive(null); useSeasonTick.setState((t) => ({ n: t.n + 1 })); }} /></ErrorBoundary>}
      <main className="main" id="main" tabIndex={-1}>
        <div className="page">
          <SaveNotice />
          <ErrorBoundary resetKey={`${view}-${club ?? ""}`}>{fired ? <FiredScreen /> : view === "home" ? (teamTri ? <HomePage /> : <TeamPage />) : view === "owner" ? <OwnerPage /> : view === "inbox" ? <InboxPage /> : view === "assistant" ? <AssistantPage /> : view === "staff" ? <StaffPage /> : view === "training" ? <TrainingPage /> : view === "rankings" ? <PowerRankings /> : view === "press" ? <PressRoom /> : view === "break" ? <BreakPage /> : view === "hall" ? <HallOfFame /> : view === "news" ? <NewsPage /> : view === "prospects" ? <ProspectsPage /> : view === "wjc" ? <WjcPage /> : view === "deadline" ? <DeadlinePage /> : view === "career" ? <CareerPage /> : view === "yearbook" ? <YearbookPage /> : view === "players" ? <PlayerDatabase /> : view === "scouting" ? <ScoutingPage /> : view === "settings" ? <SettingsPage /> : view === "preview" ? <SeasonPreview /> : view === "gameplan" ? <GamePlanPage /> : view === "affiliate" ? <AffiliatePage /> : view === "medical" ? <MedicalPage /> : view === "review" ? <SeasonReview /> : view === "locker" ? <LockerRoom /> : view === "help" ? <HelpPage /> : view === "team" ? <TeamPage /> : view === "trades" ? <TradeCenter /> : view === "season" ? <SeasonDashboard /> : view === "schedule" ? <Schedule /> : view === "stats" ? <Stats /> : view === "draft" ? <DraftRoom go={setView} /> : view === "freeagency" ? <FreeAgency go={setView} /> : view === "history" ? <History /> : view === "club" && club ? <ClubPage tri={club} /> : <MatchViewer />}</ErrorBoundary>
        </div>
      </main>
      <PlayerCard />
      <ProspectCard />
      <RosterMove />
      <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
      <SimProgress />
      {tickerOn && teamTri && !fired && <Ticker />}
      <TooltipLayer />
      <TableFit />
    </div>
  );
}
