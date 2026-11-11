/**
 * Plays a simulated game back: scoreboard, playback controls, the 2D rink with
 * play-by-play, and the box score. Used by Watch a Game and by watching your
 * own scheduled games live.
 */
import { useEffect, useMemo, useState } from "react";
import type { SimResult } from "../engine/sim/events.ts";
import { useMatchPlayback } from "./useMatchPlayback.ts";
import { teamColor, barColor } from "./teamColors.ts";
import { teamByTri } from "./league.ts";
import { nationName } from "../engine/intl.ts";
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

  // national teams (the break's tournaments) aren't clubs
  const homeMeta = teamByTri(homeTri) ?? { name: nationName(homeTri), short: nationName(homeTri) };
  const awayMeta = teamByTri(awayTri) ?? { name: nationName(awayTri), short: nationName(awayTri) };
  const hc = teamColor(homeTri).primary;
  const ac = teamColor(awayTri).primary;
  const hb = barColor(homeTri), ab = barColor(awayTri); // read on the dark panels

  const periodStartClocks = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of result.events) if (e.type === "periodStart") m.set(e.period, e.clock);
    return m;
  }, [result]);

  const boxLocked = hideBoxUntilDone && !state.done;
  const view = tab === "watch" || boxLocked ? "watch" : "box";

  return (
    <div className="stack">
      <Scoreboard home={{ tri: homeTri, name: homeMeta.name }} away={{ tri: awayTri, name: awayMeta.name }} homeColor={hb} awayColor={ab} state={state} otLength={result.otLength} />

      <div className="row-wrap">
        {state.running
          ? <button className="btn" onClick={controls.pause}>Pause</button>
          : <button className="btn btn-primary" onClick={state.done ? controls.restart : controls.play}>{state.done ? "Replay" : "Play"}</button>}
        <div className="seg" role="radiogroup" aria-label="Playback speed">
          {SPEEDS.map((s) => <button key={s.v} type="button" role="radio" aria-checked={state.speed === s.v} onClick={() => controls.setSpeed(s.v)}>{s.label}</button>)}
        </div>
        <button className="btn btn-quiet" onClick={controls.skipToEnd} disabled={state.done}>Skip to the end</button>
        <span className="spacer" />
        <div className="seg" role="radiogroup" aria-label="Show">
          <button type="button" role="radio" aria-checked={view === "watch"} onClick={() => setTab("watch")}>Rink</button>
          <button type="button" role="radio" aria-checked={view === "box"} disabled={boxLocked} title={boxLocked ? "Available at the final horn" : undefined} onClick={() => setTab("box")}>Box score</button>
        </div>
      </div>

      {view === "watch" ? (
        <div className="cols cols-main">
          <section className="sheet sheet-pad">
            <Rink recentShots={state.recentShots} clock={state.clock} homeTri={homeTri} homeColor={hc} awayColor={ac} />
            <div className="row small muted" style={{ justifyContent: "space-between", marginTop: "var(--sp-2)" }}>
              <span>{awayMeta.short} attack left</span>
              <span>{homeMeta.short} attack right</span>
            </div>
          </section>
          <PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={hb} awayColor={ab} otLength={result.otLength} />
        </div>
      ) : (
        <BoxScore away={result.away} home={result.home} awayName={awayMeta.name} homeName={homeMeta.name} awayColor={ab} homeColor={hb} />
      )}
    </div>
  );
}
