/**
 * Plays a simulated game back: scoreboard, playback controls, the 2D rink with
 * play-by-play, and the box score. Used by Watch a Game and by watching your
 * own scheduled games live.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { GameSim } from "../engine/sim/engine.ts";
import type { SimResult } from "../engine/sim/events.ts";
import { useMatchPlayback, SPEEDS } from "./useMatchPlayback.ts";
import { teamColor, barColor } from "./teamColors.ts";
import { teamByTri } from "./league.ts";
import { nationName } from "../engine/intl.ts";
import Scoreboard from "./Scoreboard.tsx";
import Rink from "./Rink.tsx";
import PlayByPlay from "./PlayByPlay.tsx";
import BoxScore from "./BoxScore.tsx";
import { GameShotMap } from "./ShotMap.tsx";
import { eventShots } from "../engine/season/boxscore.ts";
import { SHOT_TYPE_LABEL, ZONE_LABEL, zoneOf, shotDistance } from "../engine/sim/shotLoc.ts";
import { NET_LABEL } from "../engine/sim/net.ts";


export default function GamePlayback({ result, live, onBreak, aside, onControls, homeTri, awayTri, nameOf, autoplay = true, hideBoxUntilDone = false }: {
  result?: SimResult;
  live?: GameSim; // a game being coached: simmed as it's watched
  onBreak?: () => void; // a live game reached an intermission
  aside?: ReactNode; // shown beside the rink (the coaching panel)
  onControls?: (c: { play: () => void; pause: () => void; running: boolean; clock: number; period: number; periodElapsed: number }) => void;
  homeTri: string;
  awayTri: string;
  nameOf: (id: number) => string;
  autoplay?: boolean;
  hideBoxUntilDone?: boolean; // no peeking at the final while a live game plays
}) {
  const [tab, setTab] = useState<"watch" | "box">("watch");
  const [state, controls] = useMatchPlayback(result ?? null, homeTri, awayTri, live ? { sim: live, onBreak: onBreak ?? (() => {}) } : undefined);
  useEffect(() => { if (autoplay) controls.play(); }, [result, live]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onControls?.({ play: controls.play, pause: controls.pause, running: state.running, clock: state.clock, period: state.period, periodElapsed: state.periodElapsed }); }); // eslint-disable-line react-hooks/exhaustive-deps
  const events = live ? live.liveEvents : result?.events ?? [];
  const final = live ? live.result : result ?? null;
  const otLength = live ? live.otLength : result?.otLength;

  // national teams (the break's tournaments) aren't clubs
  const homeMeta = teamByTri(homeTri) ?? { name: nationName(homeTri), short: nationName(homeTri) };
  const awayMeta = teamByTri(awayTri) ?? { name: nationName(awayTri), short: nationName(awayTri) };
  const hc = teamColor(homeTri).primary;
  const ac = teamColor(awayTri).primary;
  const hb = barColor(homeTri), ab = barColor(awayTri); // read on the dark panels

  const periodStartClocks = useMemo(() => {
    const m = new Map<number, number>();
    for (const e of events) if (e.type === "periodStart") m.set(e.period, e.clock);
    return m;
  }, [events, events.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const boxLocked = (hideBoxUntilDone && !state.done) || !final;
  const view = tab === "watch" || boxLocked ? "watch" : "box";

  return (
    <div className="stack">
      <Scoreboard home={{ tri: homeTri, name: homeMeta.name }} away={{ tri: awayTri, name: awayMeta.name }} homeColor={hb} awayColor={ab} state={state} otLength={otLength} />

      <div className="row-wrap">
        {state.running
          ? <button className="btn" onClick={controls.pause}>Pause</button>
          : live && state.done ? <span className="badge">Final</span>
          : live && live.onBreak ? null // the intermission card starts the next period
          : <button className="btn btn-primary" onClick={state.done ? controls.restart : controls.play}>{state.done ? "Replay" : "Play"}</button>}
        <div className="seg" role="radiogroup" aria-label="Playback speed">
          {SPEEDS.map((s) => <button key={s.v} type="button" role="radio" aria-checked={state.speed === s.v} title={s.title} onClick={() => controls.setSpeed(s.v)}>{s.label}</button>)}
        </div>
        <button className="btn btn-quiet" onClick={controls.skipToEnd} disabled={state.done} title={live ? "Plays out the rest of the game with things as they are" : undefined}>{live ? "Sim to the end" : "Skip to the end"}</button>
        <span className="spacer" />
        <div className="seg" role="radiogroup" aria-label="Show">
          <button type="button" role="radio" aria-checked={view === "watch"} onClick={() => setTab("watch")}>Rink</button>
          <button type="button" role="radio" aria-checked={view === "box"} disabled={boxLocked} title={boxLocked ? "Available at the final horn" : undefined} onClick={() => setTab("box")}>Box score</button>
        </div>
      </div>

      {view === "watch" ? (
        <div className="cols cols-main">
          <div className="stack">
            <section className="sheet sheet-pad">
              <div className="rink-wrap">
                <Rink recentShots={state.recentShots} events={events} clock={state.clock} speed={state.speed} homeTri={homeTri} homeColor={hc} awayColor={ac} />
                {state.goal && (() => {
                  const g = state.goal;
                  const home = g.team === homeTri;
                  const club = home ? homeMeta : awayMeta;
                  const how = g.x != null && g.shotType && !g.emptyNet ? `${SHOT_TYPE_LABEL[g.shotType]} from ${ZONE_LABEL[zoneOf({ x: g.x, y: g.y ?? 0 })]}, ${Math.round(shotDistance({ x: g.x, y: g.y ?? 0 }))} ft${g.net ? `, ${NET_LABEL[g.net]}` : ""}` : g.emptyNet ? "into the empty net" : "";
                  const tags = [g.rebound ? "Rebound" : g.rush ? "Off the rush" : "", g.strength === "PP" ? "Power play" : g.strength === "PK" ? "Short-handed" : "", g.emptyNet ? "Empty net" : ""].filter(Boolean).join(", ");
                  return (
                    <div className="goal-flash" role="status" aria-live="assertive" style={{ ["--flash" as string]: home ? hb : ab }}>
                      <span className="goal-flash-word">Goal</span>
                      <span className="goal-flash-club">{club.name}{tags ? <span className="goal-flash-tag">{tags}</span> : null}</span>
                      <span className="goal-flash-who">{nameOf(g.scorer)}{how ? <span className="goal-flash-how">, {how}</span> : null}</span>
                      <span className="goal-flash-assist">{g.assists.length ? `Assists: ${g.assists.map(nameOf).join(", ")}` : "Unassisted"}</span>
                      <span className="goal-flash-score">{awayMeta.short} {state.awayGoals}, {homeMeta.short} {state.homeGoals}</span>
                    </div>
                  );
                })()}
              </div>
              <div className="row small muted" style={{ justifyContent: "space-between", marginTop: "var(--sp-2)" }}>
                <span>{awayMeta.short} attack left</span>
                <span>{homeMeta.short} attack right</span>
              </div>
            </section>
            {aside && <PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={hb} awayColor={ab} otLength={otLength} />}
          </div>
          {aside ?? <PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={hb} awayColor={ab} otLength={otLength} />}
        </div>
      ) : final ? (
        <div className="stack">
          <GameShotMap homeTri={homeTri} awayTri={awayTri} home={eventShots(final, final.home.teamId)} away={eventShots(final, final.away.teamId)} nameOf={nameOf} />
          <BoxScore away={final.away} home={final.home} awayName={awayMeta.name} homeName={homeMeta.name} awayColor={ab} homeColor={hb} />
        </div>
      ) : null}
    </div>
  );
}
