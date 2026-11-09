import { useState } from "react";
import MatchViewer from "./ui/MatchViewer.tsx";
import SeasonDashboard from "./ui/season/SeasonDashboard.tsx";
import TeamPage from "./ui/gm/TeamPage.tsx";
import TradeCenter from "./ui/gm/TradeCenter.tsx";
import DraftRoom from "./ui/gm/DraftRoom.tsx";
import FreeAgency from "./ui/gm/FreeAgency.tsx";
import History from "./ui/History.tsx";
import { useGm } from "./ui/store.ts";

type View = "team" | "trades" | "season" | "draft" | "freeagency" | "history" | "match";

export default function App() {
  const [view, setView] = useState<View>("team");
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);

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
        {tab("trades", "Trades")}
        {tab("season", "Season")}
        {tab("draft", draftActive ? "Draft 🔴" : "Draft")}
        {tab("freeagency", faActive ? "Free Agency 🔴" : "Free Agency")}
        {tab("history", "History")}
        {tab("match", "Watch a Game")}
      </nav>
      {view === "team" ? <TeamPage /> : view === "trades" ? <TradeCenter /> : view === "season" ? <SeasonDashboard /> : view === "draft" ? <DraftRoom go={setView} /> : view === "freeagency" ? <FreeAgency go={setView} /> : view === "history" ? <History /> : <MatchViewer />}
    </div>
  );
}
