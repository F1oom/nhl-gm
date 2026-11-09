import { useMemo, useState } from "react";
import leagueData from "../data/generated/league.json";
import { buildSimTeam, type LeaguePlayer, type LeagueTeam } from "../engine/roster.ts";
import { simulateGame } from "../engine/sim/engine.ts";
import { minorsSet } from "../engine/minors.ts";
import { aiTacticsMap } from "../engine/aiCoach.ts";
import { myTeamMorale, peekSeason } from "./season/seasonSession.ts";
import { moraleAdjustments } from "./morale.ts";
import type { SimResult } from "../engine/sim/events.ts";
import { useGm, usePlayerPool } from "./store.ts";
import { effectivePlayers } from "./league.ts";
import GamePlayback from "./GamePlayback.tsx";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const TEAMS = [...LEAGUE.teams].sort((a, b) => a.name.localeCompare(b.name));
const NAME_BY_ID = new Map(LEAGUE.players.map((p) => [p.id, p.name.split(" ").slice(1).join(" ") || p.name]));
const nameOf = (id: number) => NAME_BY_ID.get(id) ?? `#${id}`;


export default function MatchViewer() {
  const [awayTri, setAwayTri] = useState("BOS");
  const [homeTri, setHomeTri] = useState("TOR");
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));

  const lineups = useGm((s) => s.lineups);
  const tactics = useGm((s) => s.tactics);
  const assignments = useGm((s) => s.assignments);
  const myTri = useGm((s) => s.teamTri);
  const pool = usePlayerPool();
  const result: SimResult = useMemo(() => {
    const players = effectivePlayers(pool);
    const minors = minorsSet(players, assignments, myTri);
    const morale = myTeamMorale(peekSeason(), players);
    const coached = { ...aiTacticsMap(players, minors, myTri), ...(myTri && tactics[myTri] ? { [myTri]: tactics[myTri] } : {}) };
    const adj = morale ? moraleAdjustments(morale) : undefined;
    const home = buildSimTeam(players, TEAMS.find((t) => t.tri === homeTri)!, lineups[homeTri], coached[homeTri], minors, adj);
    const away = buildSimTeam(players, TEAMS.find((t) => t.tri === awayTri)!, lineups[awayTri], coached[awayTri], minors, adj);
    return simulateGame(home, away, seed);
  }, [homeTri, awayTri, seed, lineups, tactics, assignments, myTri, pool]);

  const sel: React.CSSProperties = {
    background: "#1a2430", color: "var(--ink)", border: "1px solid #2a3a4a", borderRadius: 8, padding: "7px 10px", fontSize: 14,
  };
  const btn: React.CSSProperties = { padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer", background: "#1a2430", color: "var(--ink)", fontSize: 13, fontWeight: 600 };

  return (
    <div style={{ maxWidth: 1040, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 18 }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>🏒 NHL GM</h1>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>Match Viewer</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <select style={sel} value={awayTri} onChange={(e) => setAwayTri(e.target.value)}>
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          <span style={{ color: "var(--muted)" }}>@</span>
          <select style={sel} value={homeTri} onChange={(e) => setHomeTri(e.target.value)}>
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          <button style={btn} onClick={() => setSeed(Math.floor(Math.random() * 1e6))}>⟳ Sim game</button>
        </div>
      </header>

      <GamePlayback result={result} homeTri={homeTri} awayTri={awayTri} nameOf={nameOf} />
    </div>
  );
}
