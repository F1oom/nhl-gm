import { useReducer, useRef } from "react";
import leagueData from "../../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../../engine/roster.ts";
import { createSeason, simDay, simRegularSeason, currentDay, type Season } from "../../engine/season/season.ts";
import { simPlayoffRound, simPlayoffs } from "../../engine/season/playoffs.ts";
import { rank, conferenceField } from "../../engine/season/standings.ts";
import StandingsTable from "./StandingsTable.tsx";
import Leaders from "./Leaders.tsx";
import PlayoffBracket from "./PlayoffBracket.tsx";
import { useGm } from "../store.ts";
import { effectivePlayers } from "../league.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const DIVISIONS = ["Metropolitan", "Atlantic", "Central", "Pacific"];
const shortName = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri)?.short ?? tri;

function makeSeason(seed: number, year: number) {
  // Trades, development, drafted rookies, and your custom lineups are all applied.
  const gm = useGm.getState();
  const players = effectivePlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired });
  return createSeason(players, LEAGUE.teams, year, seed, gm.lineups);
}

export default function SeasonDashboard() {
  const [, force] = useReducer((x) => x + 1, 0);
  const seasonYear = useGm((s) => s.seasonYear);
  const seasonEpoch = useGm((s) => s.seasonEpoch);
  const enterOffseason = useGm((s) => s.enterOffseason);
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const draftIncomplete = useGm((s) => !!s.draft && s.draft.onClock < s.draft.order.length);
  const seasonRef = useRef<{ epoch: number; season: Season } | null>(null);
  if (!seasonRef.current || seasonRef.current.epoch !== seasonEpoch) {
    seasonRef.current = { epoch: seasonEpoch, season: makeSeason(seasonYear * 1000 + 1, seasonYear) };
  }
  const season = seasonRef.current.season;

  const run = (fn: (s: Season) => void) => { fn(season); force(); };
  const newSeason = () => { seasonRef.current = { epoch: seasonEpoch, season: makeSeason(Math.floor(Math.random() * 1e6), seasonYear) }; force(); };
  const goOffseason = () => {
    const worstFirst = rank(LEAGUE.teams.map((t) => t.tri), season.records).reverse();
    enterOffseason(worstFirst);
  };

  // playoff-cut highlighting
  const clinch = new Set<string>();
  const wildcard = new Set<string>();
  if (season.records[LEAGUE.teams[0].tri].gp > 0) {
    for (const conf of ["Eastern", "Western"]) {
      const f = conferenceField(LEAGUE.teams, season.records, conf);
      [f[0].high, f[1].high, f[1].low, f[2].high, f[3].high, f[3].low].forEach((t) => clinch.add(t));
      [f[0].low, f[2].low].forEach((t) => wildcard.add(t));
    }
  }

  const btn: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer", background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600 };
  const btn2: React.CSSProperties = { ...btn, background: "#1a2430", color: "var(--ink)" };

  const day = currentDay(season);
  const phaseLabel = season.phase === "regular" ? `Day ${day} / ${season.totalDays}` : season.phase === "playoffs" ? "Playoffs" : "Season complete";

  const recent = season.schedule.slice(Math.max(0, season.nextGame - 8), season.nextGame).reverse();

  return (
    <div style={{ maxWidth: 1160, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>🏒 {season.year}–{(season.year + 1) % 100} Season</h1>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>{phaseLabel}</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {season.phase === "regular" && <>
            <button style={btn} onClick={() => run(simDay)}>Sim Day</button>
            <button style={btn2} onClick={() => run((s) => { for (let i = 0; i < 7 && s.phase === "regular"; i++) simDay(s); })}>Sim Week</button>
            <button style={btn2} onClick={() => run(simRegularSeason)}>Sim to Playoffs</button>
          </>}
          {season.phase === "playoffs" && <>
            <button style={btn} onClick={() => run(simPlayoffRound)}>Sim Round</button>
            <button style={btn2} onClick={() => run(simPlayoffs)}>Sim to Cup</button>
          </>}
          {season.phase === "complete" && !draftActive && !faActive && (
            <button style={btn} onClick={goOffseason}>Enter Offseason →</button>
          )}
          {(draftActive || faActive) && (
            <span style={{ fontSize: 13, color: "#d8a13a", fontWeight: 600, alignSelf: "center" }}>
              Offseason in progress — open the {draftIncomplete ? "Draft" : "Free Agency"} tab
            </span>
          )}
          <button style={btn2} onClick={newSeason}>↻ Replay Season</button>
        </div>
      </header>

      {season.playoffs && (
        <div style={{ marginBottom: 18 }}>
          <PlayoffBracket playoffs={season.playoffs} nameOf={shortName} />
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2.2fr) minmax(240px, 1fr)", gap: 16, alignItems: "start" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {DIVISIONS.map((d) => {
            const tris = rank(LEAGUE.teams.filter((t) => t.division === d).map((t) => t.tri), season.records);
            return <StandingsTable key={d} title={d} rows={tris.map((tri) => season.records[tri])} nameOf={shortName} clinch={clinch} wildcard={wildcard} />;
          })}
        </div>

        <div style={{ display: "grid", gap: 14 }}>
          <Leaders stats={season.playerStats} />
          <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
            <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>LATEST RESULTS</h3>
            {recent.length === 0 && <div style={{ color: "var(--muted)", fontSize: 13 }}>Press “Sim Day” to begin the season.</div>}
            {recent.map((g) => g.result && (
              <div key={g.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "4px 0", borderTop: "1px solid #182230" }}>
                <span>{g.awayTri} {g.result.awayGoals} — {g.result.homeGoals} {g.homeTri}</span>
                <span style={{ color: "var(--muted)" }}>{g.result.endedIn !== "REG" ? g.result.endedIn : ""}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.6 }}>
            <span style={{ display: "inline-block", width: 8, height: 8, background: "#2f9e5e", borderRadius: 2, marginRight: 5 }} /> division spot&nbsp;&nbsp;
            <span style={{ display: "inline-block", width: 8, height: 8, background: "#d8a13a", borderRadius: 2, marginRight: 5 }} /> wild card
          </div>
        </div>
      </div>
    </div>
  );
}
