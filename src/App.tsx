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
import { refreshTradeOffers, peekSeason } from "./ui/season/seasonSession.ts";
import { teamByTri } from "./ui/league.ts";
import { accentColor } from "./ui/teamColors.ts";

export type View = "team" | "trades" | "season" | "schedule" | "stats" | "draft" | "freeagency" | "history" | "match";

const NAV: { group: string; items: { v: View; label: string }[] }[] = [
  { group: "Club", items: [{ v: "team", label: "Roster & lines" }, { v: "trades", label: "Trades" }, { v: "freeagency", label: "Free agency" }, { v: "draft", label: "Draft & scouting" }] },
  { group: "Season", items: [{ v: "season", label: "Standings" }, { v: "schedule", label: "Schedule" }, { v: "stats", label: "League stats" }, { v: "history", label: "Record book" }] },
  { group: "Games", items: [{ v: "match", label: "Exhibition game" }] },
];

export default function App() {
  const [view, setView] = useState<View>("team");
  const teamTri = useGm((s) => s.teamTri);
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const offerCount = useGm((s) => s.tradeOffers.length);
  const seasonYear = useGm((s) => s.seasonYear);
  const capChecked = useGm((s) => s.capCheckedYear);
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
            </div>
          </div>
        )}
        <nav>
          {NAV.map((g) => (
            <div key={g.group} className="side-group">
              <div className="side-group-label">{g.group}</div>
              {g.items.map((it) => (
                <button key={it.v} className="side-link" aria-current={view === it.v ? "page" : undefined} onClick={() => setView(it.v)}>
                  {it.label}
                  {marker(it.v)}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">Saved automatically in this browser.</div>
      </aside>
      <main className="main">
        <div className="page">
          {view === "team" ? <TeamPage /> : view === "trades" ? <TradeCenter /> : view === "season" ? <SeasonDashboard /> : view === "schedule" ? <Schedule /> : view === "stats" ? <Stats /> : view === "draft" ? <DraftRoom go={setView} /> : view === "freeagency" ? <FreeAgency go={setView} /> : view === "history" ? <History /> : <MatchViewer />}
        </div>
      </main>
      <PlayerCard />
    </div>
  );
}
