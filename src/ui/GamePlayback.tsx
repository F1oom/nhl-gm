/**
 * Plays a simulated game back: scoreboard, playback controls, the 2D rink with
 * play-by-play, and the box score. Used by Watch a Game and by watching your
 * own scheduled games live.
 */
import { useEffect, useMemo, useState } from "react";
import type { SimResult } from "../engine/sim/events.ts";
import { useMatchPlayback } from "./useMatchPlayback.ts";
import { teamColor, readableColor } from "./teamColors.ts";
import { teamByTri } from "./league.ts";
import Scoreboard from "./Scoreboard.tsx";
import Rink from "./Rink.tsx";
import PlayByPlay from "./PlayByPlay.tsx";
import BoxScore from "./BoxScore.tsx";

const SPEEDS = [{ label: "Slow", v: 45 }, { label: "Normal", v: 90 }, { label: "Fast", v: 240 }];

export default function GamePlayback({ result, homeTri, awayTri, nameOf, autoplay = true, hideBoxUntilDone = false }: {
  result: SimResult;
  homeTri: string;
  awayTri: string;
  nameOf: (id: number) => string;
  autoplay?: boolean;
  hideBoxUntilDone?: boolean; // no peeking at the final while a live game plays
}) {
  const [tab, setTab] = useState<"watch" | "box">("watch");
  const [state, controls] = useMatchPlayback(result, homeTri, awayTri);
  useEffect(() => { if (autoplay) controls.play(); }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const homeMeta = teamByTri(homeTri)!;
  const awayMeta = teamByTri(awayTri)!;
  const hc = teamColor(homeTri).primary;
  const ac = teamColor(awayTri).primary;

  const periodStartClocks = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of result.events) if (e.type === "periodStart") m.set(e.period, e.clock);
    return m;
  }, [result]);

  const btn = (active: boolean): React.CSSProperties => ({
    padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer",
    background: active ? "var(--accent)" : "#1a2430", color: active ? "#fff" : "var(--ink)", fontSize: 13, fontWeight: 600,
  });
  const boxLocked = hideBoxUntilDone && !state.done;

  return (
    <div>
      <Scoreboard home={{ tri: homeTri, name: homeMeta.name }} away={{ tri: awayTri, name: awayMeta.name }} homeColor={hc} awayColor={ac} state={state} />

      <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "14px 0", flexWrap: "wrap" }}>
        {state.running
          ? <button style={btn(false)} onClick={controls.pause}>⏸ Pause</button>
          : <button style={btn(true)} onClick={state.done ? controls.restart : controls.play}>{state.done ? "↻ Replay" : "▶ Play"}</button>}
        {SPEEDS.map((s) => <button key={s.v} style={btn(state.speed === s.v)} onClick={() => controls.setSpeed(s.v)}>{s.label}</button>)}
        <button style={btn(false)} onClick={controls.skipToEnd}>⏭ Skip to end</button>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button style={btn(tab === "watch")} onClick={() => setTab("watch")}>Watch</button>
          <button style={{ ...btn(tab === "box"), ...(boxLocked ? { opacity: 0.45, cursor: "not-allowed" } : {}) }} disabled={boxLocked}
            title={boxLocked ? "Available at the final horn" : undefined} onClick={() => setTab("box")}>Box score</button>
        </div>
      </div>

      {tab === "watch" || boxLocked ? (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(260px, 1fr)", gap: 16, alignItems: "start" }}>
          <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 12 }}>
            <Rink recentShots={state.recentShots} clock={state.clock} homeTri={homeTri} homeColor={hc} awayColor={ac} />
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 12, color: "var(--muted)" }}>
              <span>← {awayMeta.short} attacks</span>
              <span>{homeMeta.short} attacks →</span>
            </div>
          </div>
          <PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={readableColor(homeTri)} awayColor={readableColor(awayTri)} />
        </div>
      ) : (
        <BoxScore away={result.away} home={result.home} awayName={awayMeta.name} homeName={homeMeta.name} awayColor={ac} homeColor={hc} />
      )}
    </div>
  );
}
