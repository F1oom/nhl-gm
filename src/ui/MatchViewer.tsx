import { useMemo, useState, useEffect } from "react";
import leagueData from "../data/generated/league.json";
import { buildSimTeam, type LeaguePlayer, type LeagueTeam } from "../engine/roster.ts";
import { simulateGame } from "../engine/sim/engine.ts";
import type { SimResult } from "../engine/sim/events.ts";
import { useMatchPlayback } from "./useMatchPlayback.ts";
import { teamColor, readableColor } from "./teamColors.ts";
import { useGm, usePlayerPool } from "./store.ts";
import { effectivePlayers } from "./league.ts";
import Scoreboard from "./Scoreboard.tsx";
import Rink from "./Rink.tsx";
import PlayByPlay from "./PlayByPlay.tsx";
import BoxScore from "./BoxScore.tsx";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const TEAMS = [...LEAGUE.teams].sort((a, b) => a.name.localeCompare(b.name));
const NAME_BY_ID = new Map(LEAGUE.players.map((p) => [p.id, p.name.split(" ").slice(1).join(" ") || p.name]));
const nameOf = (id: number) => NAME_BY_ID.get(id) ?? `#${id}`;

const SPEEDS = [{ label: "Slow", v: 45 }, { label: "Normal", v: 90 }, { label: "Fast", v: 240 }];

export default function MatchViewer() {
  const [awayTri, setAwayTri] = useState("BOS");
  const [homeTri, setHomeTri] = useState("TOR");
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));
  const [tab, setTab] = useState<"watch" | "box">("watch");

  const lineups = useGm((s) => s.lineups);
  const tactics = useGm((s) => s.tactics);
  const pool = usePlayerPool();
  const result: SimResult = useMemo(() => {
    const players = effectivePlayers(pool);
    const home = buildSimTeam(players, TEAMS.find((t) => t.tri === homeTri)!, lineups[homeTri], tactics[homeTri]);
    const away = buildSimTeam(players, TEAMS.find((t) => t.tri === awayTri)!, lineups[awayTri], tactics[awayTri]);
    return simulateGame(home, away, seed);
  }, [homeTri, awayTri, seed, lineups, tactics, pool]);

  const [state, controls] = useMatchPlayback(result, homeTri, awayTri);
  useEffect(() => { controls.play(); }, [result]); // autoplay each new sim

  const homeMeta = TEAMS.find((t) => t.tri === homeTri)!;
  const awayMeta = TEAMS.find((t) => t.tri === awayTri)!;
  const hc = teamColor(homeTri).primary;
  const ac = teamColor(awayTri).primary;
  const hcText = readableColor(homeTri);
  const acText = readableColor(awayTri);

  const periodStartClocks = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of result.events) if (e.type === "periodStart") m.set(e.period, e.clock);
    return m;
  }, [result]);

  const btn = (active: boolean): React.CSSProperties => ({
    padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer",
    background: active ? "var(--accent)" : "#1a2430", color: active ? "#fff" : "var(--ink)", fontSize: 13, fontWeight: 600,
  });
  const sel: React.CSSProperties = {
    background: "#1a2430", color: "var(--ink)", border: "1px solid #2a3a4a", borderRadius: 8, padding: "7px 10px", fontSize: 14,
  };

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
          <button style={btn(false)} onClick={() => setSeed(Math.floor(Math.random() * 1e6))}>⟳ Sim game</button>
        </div>
      </header>

      <Scoreboard home={{ tri: homeTri, name: homeMeta.name }} away={{ tri: awayTri, name: awayMeta.name }} homeColor={hc} awayColor={ac} state={state} />

      <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "14px 0", flexWrap: "wrap" }}>
        {state.running
          ? <button style={btn(false)} onClick={controls.pause}>⏸ Pause</button>
          : <button style={btn(true)} onClick={state.done ? controls.restart : controls.play}>{state.done ? "↻ Replay" : "▶ Play"}</button>}
        {SPEEDS.map((s) => <button key={s.v} style={btn(state.speed === s.v)} onClick={() => controls.setSpeed(s.v)}>{s.label}</button>)}
        <button style={btn(false)} onClick={controls.skipToEnd}>⏭ Skip to end</button>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button style={btn(tab === "watch")} onClick={() => setTab("watch")}>Watch</button>
          <button style={btn(tab === "box")} onClick={() => setTab("box")}>Box score</button>
        </div>
      </div>

      {tab === "watch" ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)", gap: 16, alignItems: "start" }}>
          <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 12 }}>
            <Rink recentShots={state.recentShots} clock={state.clock} homeTri={homeTri} homeColor={hc} awayColor={ac} />
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 12, color: "var(--muted)" }}>
              <span>← {awayMeta.short} attacks</span>
              <span>{homeMeta.short} attacks →</span>
            </div>
          </div>
          <PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={hcText} awayColor={acText} />
        </div>
      ) : (
        <BoxScore away={result.away} home={result.home} awayName={awayMeta.name} homeName={homeMeta.name} awayColor={ac} homeColor={hc} />
      )}
    </div>
  );
}
