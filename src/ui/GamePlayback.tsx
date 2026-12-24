/**
 * Plays a simulated game back: scoreboard, playback controls, the 2D rink with
 * play-by-play, and the box score. Used by Watch a Game and by watching your
 * own scheduled games live.
 */
import type { CupNight } from "../engine/choreo/cup.ts";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GameSim } from "../engine/sim/engine.ts";
import type { SimResult } from "../engine/sim/events.ts";
import { useMatchPlayback } from "./useMatchPlayback.ts";
import { SPEEDS, speedTitle, timeLeft } from "./playbackSpeed.ts";
import { teamColor, barColor } from "./teamColors.ts";
import { teamByTri } from "./league.ts";
import { nationName } from "../engine/intl.ts";
import Scoreboard from "./Scoreboard.tsx";
import Rink from "./Rink.tsx";
import Match3D from "./Match3D.tsx";
import type { ScoreBug, SeasonSoFar } from "./tvGraphics.ts";
import PlayByPlay from "./PlayByPlay.tsx";
import BoxScore from "./BoxScore.tsx";
import { GameShotMap } from "./ShotMap.tsx";
import { eventShots } from "../engine/season/boxscore.ts";
import { SHOT_TYPE_LABEL, ZONE_LABEL, zoneOf, shotDistance } from "../engine/sim/shotLoc.ts";
import { NET_LABEL } from "../engine/sim/net.ts";
import { saveStorage } from "./saveStore.ts";
import { useArenaSound, useSoundPref } from "./arenaSound.ts";
import { lockScroll } from "./scrollLock.ts";
import type { Jerseys } from "./kitRoom.ts";
import { ReelView } from "./HighlightReel.tsx";


export default function GamePlayback({ result, live, resumeAt, onBreak, aside, notice, onControls, homeTri, awayTri, nameOf, autoplay = true, hideBoxUntilDone = false, season, jerseys, cupNight }: {
  result?: SimResult;
  live?: GameSim; // a game being coached: simmed as it's watched
  resumeAt?: number; // picked up after a reload: the game clock to start from
  onBreak?: () => void; // a live game reached an intermission
  aside?: ReactNode; // shown beside the rink (the coaching panel)
  notice?: ReactNode; // a card to answer (an intermission, a challenge): above the game, and over it in full screen
  onControls?: (c: { play: () => void; pause: () => void; running: boolean; clock: number; period: number; periodElapsed: number; over: boolean /* the final horn has gone, as you see it */ }) => void;
  homeTri: string;
  awayTri: string;
  nameOf: (id: number) => string;
  autoplay?: boolean;
  hideBoxUntilDone?: boolean; // no peeking at the final while a live game plays
  season?: SeasonSoFar; // the season before this game, for the 3D view's graphics (a game that counts)
  jerseys?: Jerseys; // what the clubs wear in the 3D view (left out: the usual home and road ones)
  cupNight?: CupNight; // a win tonight wins the Stanley Cup: the 3D view plays on through the celebration
}) {
  const [tab, setTab] = useState<"watch" | "box" | "reel">("watch");
  // the 2D rink or the 3D view (remembered in this browser); national teams have no arena, so 2D only
  const [dim, setDimState] = useState<"2d" | "3d">(() => { try { return saveStorage.getItem("nhl-gm-rink-dim") === "3d" ? "3d" : "2d"; } catch { return "2d"; } });
  const setDim = (d: "2d" | "3d") => { setDimState(d); try { saveStorage.setItem("nhl-gm-rink-dim", d); } catch { /* not saved: fine */ } };
  const clubs = !!teamByTri(homeTri) && !!teamByTri(awayTri); // (the break's tournaments are between nations)
  const [state, controls] = useMatchPlayback(result ?? null, homeTri, awayTri, live ? { sim: live, onBreak: onBreak ?? (() => {}), startAt: resumeAt } : undefined, dim === "3d" && clubs ? "3d" : "2d", cupNight);
  useEffect(() => { if (autoplay && !resumeAt) controls.play(); }, [result, live]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onControls?.({ play: controls.play, pause: controls.pause, running: state.running, clock: state.clock, period: state.period, periodElapsed: state.periodElapsed, over: state.done && (!state.running || !!state.cup) }); }); // eslint-disable-line react-hooks/exhaustive-deps
  const events = live ? live.liveEvents : result?.events ?? [];
  const final = live ? live.result : result ?? null;
  const otLength = live ? live.otLength : result?.otLength;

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

  const left = timeLeft(state, state.speed);
  const boxLocked = (hideBoxUntilDone && !state.done) || !final;
  // the 3D view's score bar: the period's clock, shots on goal, and a power play's time left
  const bug = ((): ScoreBug => {
    let home = 0, away = 0;
    for (const e of state.revealed) if ((e.type === "shot" && (e.result === "save" || e.result === "goal")) || e.type === "goal") { if (e.team === homeTri) home++; else away++; }
    const len = state.period >= 4 ? otLength ?? 300 : 1200;
    const left = (ps: { endsAt: number }[]) => Math.min(...ps.map((p) => p.endsAt)) - state.clock;
    const h = state.penalties.home.length, a = state.penalties.away.length;
    const pp = h > a ? { tri: awayTri, left: left(state.penalties.home) } : a > h ? { tri: homeTri, left: left(state.penalties.away) } : null;
    return { period: state.period, remaining: Math.max(0, len - state.periodElapsed), shots: { home, away }, pp, so: state.shootout, skaters: state.skaters, done: state.done && !state.flying /* (not before the winner's in the net) */ };
  })();
  const over = !boxLocked && state.done && !state.running; // (no highlights of what you haven't seen)
  const view = tab === "watch" || boxLocked || (tab === "reel" && !over) ? "watch" : tab;
  const tape = useMemo(() => (final ? { home: homeTri, away: awayTri, events: final.events, otLength } : null), [final]); // eslint-disable-line react-hooks/exhaustive-deps
  // a game you coached is over: on to the box score, once the 3D view's final graphic has been up a while
  const opened = useRef(false);
  const shooting = useRef(false); // photo mode stopped play: it goes on after
  const horn = !!live && state.done && !state.running && !boxLocked;
  // the building's sound (horns, whistle, shots, hits), for the game as it's watched
  const [sound, setSound] = useSoundPref();

  // full screen for the 3D view: the same elements laid out over the picture (so the 3D view keeps running), with
  // the playback controls along the bottom and the bench (or the play-by-play) in a panel you can hide. The
  // browser's own full screen where it has one; otherwise it fills the window.
  const root = useRef<HTMLDivElement>(null);
  const [theatre, setTheatre] = useState(false);
  const [panel, setPanel] = useState(!!aside); // the bench starts open; the play-by-play starts hidden
  const leftAt = useRef(0);
  const theatreOn = theatre && dim === "3d" && clubs && view === "watch";
  useEffect(() => {
    if (!horn || opened.current || theatreOn) return;
    const t = setTimeout(() => { opened.current = true; setTab("box"); }, dim === "3d" && clubs ? 8000 : 800);
    return () => clearTimeout(t);
  }, [horn, theatreOn]); // eslint-disable-line react-hooks/exhaustive-deps
  const enterTheatre = () => {
    setTheatre(true);
    root.current?.requestFullscreen?.().catch(() => { /* not allowed here: it fills the window */ });
  };
  const exitTheatre = () => {
    setTheatre(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  useEffect(() => {
    if (!theatreOn) return;
    // the browser leaving full screen (its Esc, or its own controls) leaves the layout too
    const onChange = () => { if (!document.fullscreenElement) { leftAt.current = Date.now(); setTheatre(false); } };
    // Esc leaves full screen, and only that (a live game closes on Esc otherwise)
    // ...unless a pop-up is over it: then the Esc is the pop-up's (this runs before the pop-up hears it)
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".scrim, .photo")) { e.stopImmediatePropagation(); if (!e.repeat) exitTheatre(); } };
    document.addEventListener("fullscreenchange", onChange);
    window.addEventListener("keydown", onKey, true);
    const unlock = lockScroll();
    return () => { document.removeEventListener("fullscreenchange", onChange); window.removeEventListener("keydown", onKey, true); unlock(); };
  }, [theatreOn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // the Esc that took the browser out of full screen can still arrive after it: don't let it close the game
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && Date.now() - leftAt.current < 600) e.stopImmediatePropagation(); };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  useEffect(() => { if (theatre && !theatreOn) exitTheatre(); }, [theatre, theatreOn]); // eslint-disable-line react-hooks/exhaustive-deps
  // a card that asks for your changes (an intermission) brings the bench back if you'd hidden it
  useEffect(() => { if (notice && aside) setPanel(true); }, [!!notice]); // eslint-disable-line react-hooks/exhaustive-deps
  const arenaSound = useArenaSound({ revealed: state.revealed, running: state.running, done: state.done, speed: state.speed, won: state.cup?.winner }, homeTri, sound && view === "watch");

  // who scored, over the rink while play is held on a goal (the 3D view has its own graphic, once it's loaded)
  const goalCard = state.goal && (() => {
    const g = state.goal;
    const home = g.team === homeTri;
    const club = home ? homeMeta : awayMeta;
    const how = g.x != null && g.shotType && !g.emptyNet ? `${SHOT_TYPE_LABEL[g.shotType]} from ${ZONE_LABEL[zoneOf({ x: g.x, y: g.y ?? 0 })]}, ${Math.round(shotDistance({ x: g.x, y: g.y ?? 0 }))} ft${g.net ? `, ${NET_LABEL[g.net]}` : ""}` : g.emptyNet ? "into the empty net" : "";
    const tags = [g.awarded ? "Awarded goal" : g.penaltyShot ? "Penalty shot" : g.rebound ? "Rebound" : g.rush ? "Off the rush" : "", g.strength === "PP" ? "Power play" : g.strength === "PK" ? "Short-handed" : "", g.emptyNet && !g.awarded ? "Empty net" : ""].filter(Boolean).join(", ");
    return (
      <div className="goal-flash" role="status" aria-live="assertive" style={{ ["--flash" as string]: home ? hb : ab }}>
        <span className="goal-flash-word">Goal</span>
        <span className="goal-flash-club">{club.name}{tags ? <span className="goal-flash-tag">{tags}</span> : null}</span>
        <span className="goal-flash-who">{nameOf(g.scorer)}{how ? <span className="goal-flash-how">, {how}</span> : null}</span>
        <span className="goal-flash-assist">{g.awarded ? "Hauled down on a breakaway with the goalie pulled" : g.assists.length ? `Assists: ${g.assists.map(nameOf).join(", ")}` : "Unassisted"}</span>
        <span className="goal-flash-score">{awayMeta.short} {state.awayGoals}, {homeMeta.short} {state.homeGoals}</span>
      </div>
    );
  })();

  return (
    <div ref={root} className={theatreOn ? "stack gp-theatre" : "stack"}>
      {notice && <div className="gp-notice">{notice}</div>}
      <div className="gp-score"><Scoreboard home={{ tri: homeTri, name: homeMeta.name }} away={{ tri: awayTri, name: awayMeta.name }} homeColor={hb} awayColor={ab} state={state} otLength={otLength} /></div>

      <div className="row-wrap gp-controls">
        {state.running
          ? <button className="btn" onClick={controls.pause}>Pause</button>
          : live && state.done ? <span className="badge">Final</span>
          : live && live.onBreak && state.clock >= (live.liveEvents.at(-1)?.clock ?? 0) ? null // at the break: the intermission card starts the next period (the sim runs ahead, so not before you're there)
          : <button className="btn btn-primary" onClick={state.done ? controls.restart : controls.play}>{state.done ? "Replay" : "Play"}</button>}
        <div className="seg" role="radiogroup" aria-label="Playback speed">
          {SPEEDS.map((v) => <button key={v} type="button" role="radio" aria-checked={state.speed === v} aria-label={v === 1 ? "1×, real time" : `${v}×`} title={speedTitle(v)} onClick={() => controls.setSpeed(v)}>{v === 1 ? "1× real time" : `${v}×`}</button>)}
        </div>
        {left && <span className="gp-left" title="An estimate for the rest of regulation, with a usual number of stoppages and goals">{left}</span>}
        <button className="btn btn-quiet" onClick={controls.skipToEnd} disabled={state.done && !state.cup} title={state.cup ? undefined : live ? "Plays out the rest of the game with things as they are" : undefined}>{state.cup ? "Skip the celebration" : live ? "Sim to the end" : "Skip to the end"}</button>
        <span className="spacer" />
        <button type="button" className="btn btn-quiet" aria-pressed={sound} onClick={() => setSound(!sound)} title="The goal horn, the whistle, the shots and the hits">{sound ? "Sound on" : "Sound off"}</button>
        {theatreOn && <button type="button" className="btn btn-quiet" aria-pressed={panel} onClick={() => setPanel(!panel)}>{aside ? (panel ? "Hide the bench" : "Show the bench") : (panel ? "Hide play by play" : "Play by play")}</button>}
        {dim === "3d" && clubs && view === "watch" && (theatreOn
          ? <button type="button" className="btn" onClick={exitTheatre} title="Esc also leaves full screen">Exit full screen</button>
          : <button type="button" className="btn btn-quiet" onClick={enterTheatre} title="The 3D view on the whole screen, with these controls and your bench over it">Full screen</button>)}
        <div className="seg gp-show" role="radiogroup" aria-label="Show">
          <button type="button" role="radio" aria-checked={view === "watch" && dim === "2d"} onClick={() => { setTab("watch"); setDim("2d"); }}>Rink 2D</button>
          {clubs && <button type="button" role="radio" aria-checked={view === "watch" && dim === "3d"} onClick={() => { setTab("watch"); setDim("3d"); }}>3D</button>}
          <button type="button" role="radio" aria-checked={view === "box"} disabled={boxLocked} title={boxLocked ? "Available at the final horn" : undefined} onClick={() => setTab("box")}>Box score</button>
          {clubs && over && <button type="button" role="radio" aria-checked={view === "reel"} onClick={() => { opened.current = true; setTab("reel"); }}>Highlights</button>}
        </div>
      </div>

      {view === "reel" && tape ? <ReelView tape={tape} outdoor={season?.outdoor} jerseys={jerseys} /> : view === "watch" ? (
        <div className="cols cols-main gp-watch">
          <div className="stack">
            <section className="sheet sheet-pad gp-rinksheet">
              <div className="rink-wrap">
                {dim === "3d" && clubs
                  ? <Match3D events={events} homeTri={homeTri} awayTri={awayTri} show={state.show} speed={state.speed} running={state.running} held={!!state.goal && !state.stoppage} stoppage={state.stoppage} homeGoals={state.homeGoals} awayGoals={state.awayGoals} bug={bug}
                      clock={state.clock} goal={state.goal} goalCard={goalCard} revealed={state.revealed} season={season} nameOf={nameOf} sound={arenaSound} jerseys={jerseys} cupNight={cupNight} cup={state.cup} onPhoto={(on) => { if (on) { shooting.current = state.running; controls.pause(); } else if (shooting.current) controls.play(); }} />
                  : <Rink recentShots={state.recentShots} events={events} clock={state.clock} show={state.show} speed={state.speed} period={state.period} shootout={!!state.shootout} homeTri={homeTri} awayTri={awayTri} homeColor={hc} awayColor={ac} nameOf={nameOf} jerseys={jerseys} />}
                {!(dim === "3d" && clubs) && goalCard}
              </div>
              <div className="row small muted gp-ends" style={{ justifyContent: "space-between", marginTop: "var(--sp-2)" }}>
                {/* the 2D rink always has the home side going right; in 3D the clubs switch ends each period (a shootout is shot at the third period's ends) */}
                {dim !== "3d" || state.shootout || state.period % 2 === 1
                  ? <><span>{awayMeta.short} attack left</span><span>{homeMeta.short} attack right</span></>
                  : <><span>{homeMeta.short} attack left</span><span>{awayMeta.short} attack right</span></>}
              </div>
            </section>
            {aside && <div className="gp-pbp"><PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={hb} awayColor={ab} otLength={otLength} /></div>}
          </div>
          <div className={theatreOn && !panel ? "gp-aside gp-aside-hidden" : "gp-aside"}>
            {aside ?? <PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={hb} awayColor={ab} otLength={otLength} />}
          </div>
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
