import { useEffect, useState } from "react";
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
import { useGm } from "./ui/store.ts";
import { refreshTradeOffers } from "./ui/season/seasonSession.ts";

type View = "team" | "trades" | "season" | "schedule" | "stats" | "draft" | "freeagency" | "history" | "match";

export default function App() {
  const [view, setView] = useState<View>("team");
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const offerCount = useGm((s) => s.tradeOffers.length);
  const seasonYear = useGm((s) => s.seasonYear);
  const capChecked = useGm((s) => s.capCheckedYear);
  // AI clubs get cap-compliant before each season (the first one included)
  useEffect(() => { useGm.getState().ensureCapCompliance(); }, [seasonYear, capChecked]);
  // the offseason trade market opens when the draft / free agency does
  useEffect(() => { if (draftActive || faActive) refreshTradeOffers(); }, [draftActive, faActive]);

  const tab = (v: View, label: string) => (
    <button
      onClick={() => setView(v)}
      style={{
        padding: "8px 16px", borderRadius: 8, cursor: "pointer", fontSize: 14, fontWeight: 600,
        border: "1px solid #2a3a4a",
        background: view === v ? "var(--accent)" : "transparent",
        color: view === v ? "#fff" : "var(--muted)",
      }}
    >
      {label}
    </button>
  );

  return (
    <div>
      <nav style={{ display: "flex", gap: 8, alignItems: "center", padding: "12px 20px", borderBottom: "1px solid #1c2733", position: "sticky", top: 0, background: "var(--bg)", zIndex: 10 }}>
        <strong style={{ fontSize: 15, marginRight: 8 }}>🏒 NHL GM</strong>
        {tab("team", "My Team")}
        {tab("trades", offerCount ? `Trades 📞${offerCount}` : "Trades")}
        {tab("season", "Season")}
        {tab("schedule", "Schedule")}
        {tab("stats", "Stats")}
        {tab("draft", draftActive ? "Draft 🔴" : "Draft")}
        {tab("freeagency", faActive ? "Free Agency 🔴" : "Free Agency")}
        {tab("history", "History")}
        {tab("match", "Watch a Game")}
      </nav>
      {view === "team" ? <TeamPage /> : view === "trades" ? <TradeCenter /> : view === "season" ? <SeasonDashboard /> : view === "schedule" ? <Schedule /> : view === "stats" ? <Stats /> : view === "draft" ? <DraftRoom go={setView} /> : view === "freeagency" ? <FreeAgency go={setView} /> : view === "history" ? <History /> : <MatchViewer />}
      <PlayerCard />
    </div>
  );
}
