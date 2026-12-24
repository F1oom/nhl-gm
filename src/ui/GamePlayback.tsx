/**
 * Plays a simulated game back, on the whole of the arena (Arena.tsx): the 3D view or the 2D rink, a side panel (your
 * bench, or the play by play), and one bar along the bottom to run it with. Once it's over: the final score with the
 * three stars and the box score, and the highlights. Used by the games you coach, exhibitions and the tournaments.
 */
import { cupWonBy, type CupNight } from "../engine/choreo/cup.ts";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GameSim } from "../engine/sim/engine.ts";
import type { SimResult } from "../engine/sim/events.ts";
import { useMatchPlayback } from "./useMatchPlayback.ts";
import { SPEEDS, speedTitle, timeLeft } from "./playbackSpeed.ts";
import { teamColor, darkAccent } from "./teamColors.ts";
import { teamByTri } from "./league.ts";
import { nationName } from "../engine/intl.ts";
import FinalPage from "./FinalPage.tsx";
import { Bar } from "./Broadcast.tsx";
import { FullScreenButton, SoundButton } from "./Arena.tsx";
import Rink from "./Rink.tsx";
import Match3D from "./Match3D.tsx";
import type { ScoreBug, SeasonSoFar } from "./tvGraphics.ts";
import type { Topic } from "./leagueTalk.ts";
import PlayByPlay from "./PlayByPlay.tsx";
import { SHOT_TYPE_LABEL, ZONE_LABEL, zoneOf, shotDistance } from "../engine/sim/shotLoc.ts";
import { NET_LABEL } from "../engine/sim/net.ts";
import { saveStorage } from "./saveStore.ts";
import { soundPref, useArenaSound, useSoundPref } from "./arenaSound.ts";
import type { Jerseys } from "./kitRoom.ts";
import { ReelView } from "./HighlightReel.tsx";
import Broadcast from "./Broadcast.tsx";
import { pregameShow, showsBefore, usePregame } from "./pregame.ts";
import { pregameTimes } from "../engine/choreo/pregame.ts";
import { anthemFor, useAnthems } from "./anthems.ts";
import { useAnthemSound } from "./anthemSound.ts";
import { findPlayer } from "./playerInfo.ts";
import { DEAD } from "../engine/choreo/choreo.ts";
import { mmss } from "./tvGraphics.ts";
import Captions, { CaptionsButton } from "./Captions.tsx";
import { useCaptionPref } from "./captionPref.ts";
import { useCommentary } from "./useCommentary.ts";
import VoiceControl from "./VoiceControl.tsx";
import { useVoicePref } from "./commentaryVoice.ts";


export default function GamePlayback({ result, live, resumeAt, onBreak, aside, notice, onControls, homeTri, awayTri, nameOf, autoplay = true, hideBoxUntilDone = false, season, jerseys, cupNight, league, tools, onLeave, leaveLabel = "Leave", again }: {
  result?: SimResult;
  live?: GameSim; // a game being coached: simmed as it's watched
  resumeAt?: number; // picked up after a reload: the game clock to start from
  onBreak?: () => void; // a live game reached an intermission
  aside?: ReactNode; // the coaching panel, beside the rink
  notice?: ReactNode; // a card to answer (an intermission, a challenge), over the game
  onControls?: (c: { play: () => void; pause: () => void; running: boolean; clock: number; period: number; periodElapsed: number; over: boolean /* the final horn has gone, as you see it */ }) => void;
  homeTri: string;
  awayTri: string;
  nameOf: (id: number) => string;
  autoplay?: boolean;
  hideBoxUntilDone?: boolean; // no peeking at the final while a live game plays
  season?: SeasonSoFar; // the season before this game, for the 3D view's graphics (a game that counts)
  league?: readonly Topic[]; // what the commentators could say about the season
  jerseys?: Jerseys; // what the clubs wear in the 3D view (left out: the usual home and road ones)
  tools?: ReactNode; // more buttons for the bar (the jerseys)
  onLeave: () => void; // back to the office
  leaveLabel?: string;
  again?: ReactNode; // another button on the final page (another game)
  cupNight?: CupNight; // a win tonight wins the Stanley Cup: the 3D view plays on through the celebration
}) {
  const [tab, setTab] = useState<"watch" | "box" | "reel">("watch");
  // the 2D rink or the 3D view (remembered in this browser); national teams have no arena, so 2D only
  const [dim, setDimState] = useState<"2d" | "3d">(() => { try { return saveStorage.getItem("nhl-gm-rink-dim") === "3d" ? "3d" : "2d"; } catch { return "2d"; } });
  const setDim = (d: "2d" | "3d") => { setDimState(d); try { saveStorage.setItem("nhl-gm-rink-dim", d); } catch { /* not saved: fine */ } };
  const clubs = !!teamByTri(homeTri) && !!teamByTri(awayTri); // (the break's tournaments are between nations)
  // the pre-game show, unless you’re picking a game back up; in 3D it waits for the arena to load
  const [showFirst] = useState(() => clubs && !resumeAt && showsBefore(usePregame.getState().when, season));
  const noPicture = useRef(dim === "3d" && clubs);
  // (no anthem with the sound off: it'd only be a wait)
  const [anthemHow] = useState(() => (soundPref() ? useAnthems.getState().how : "off"));
  const pregame = useMemo(() => { const anthem = showFirst ? anthemFor(homeTri, anthemHow) : null; return { anthem, times: showFirst ? pregameTimes(anthem?.seconds) : null, hold: noPicture }; }, [showFirst, homeTri, anthemHow]);
  const [state, controls] = useMatchPlayback(result ?? null, homeTri, awayTri, live ? { sim: live, onBreak: onBreak ?? (() => {}), startAt: resumeAt } : undefined, dim === "3d" && clubs ? "3d" : "2d", cupNight, pregame);
  useEffect(() => { if (autoplay && !resumeAt) controls.play(); }, [result, live]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onControls?.({ play: controls.play, pause: controls.pause, running: state.running, clock: state.clock, period: state.period, periodElapsed: state.periodElapsed, over: state.done && (!state.running || !!state.cup) }); }); // eslint-disable-line react-hooks/exhaustive-deps
  const events = live ? live.liveEvents : result?.events ?? [];
  const showing = useMemo(() => (pregame.times ? pregameShow(events, homeTri, awayTri, season, findPlayer, pregame.anthem, pregame.times) : null), [events, events.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const intro = showing && state.pregame != null ? { show: showing, at: state.pregame } : null;
  const final = live ? live.result : result ?? null;
  const otLength = live ? live.otLength : result?.otLength;

  const homeMeta = teamByTri(homeTri) ?? { name: nationName(homeTri), short: nationName(homeTri) };
  const awayMeta = teamByTri(awayTri) ?? { name: nationName(awayTri), short: nationName(awayTri) };
  const hc = teamColor(homeTri).primary;
  const ac = teamColor(awayTri).primary;
  const hb = darkAccent(homeTri), ab = darkAccent(awayTri); // read on the arena's dark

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
  // the game's over: on to the final page, once the 3D view's own graphic (or the last caption) has been up a while
  const three = dim === "3d" && clubs;
  useEffect(() => { if (!three) noPicture.current = false; }, [three]);
  const onStage = (is: "loading" | "ready" | "none") => { noPicture.current = is === "loading"; if (is === "none") controls.skipPregame(); };
  const captions = useCaptionPref();
  const opened = useRef(false);
  const talking = useRef(false); // someone in the booth is, out loud
  const shooting = useRef(false); // photo mode stopped play: it goes on after
  const horn = state.done && !state.running && !boxLocked;
  // the building's sound (horns, whistle, shots, hits), for the game as it's watched
  const [sound, setSound] = useSoundPref();
  useEffect(() => {
    if (!horn) { opened.current = false; return; }
    if (opened.current) return;
    let t = 0, more = 24; // (out loud, the last word's let finish: six more seconds at most)
    const open = () => { if (talking.current && more-- > 0) { t = window.setTimeout(open, 250); return; } opened.current = true; setTab("box"); };
    t = window.setTimeout(open, three ? 8000 : !captions.on ? 1500 : cupNight ? 11000 : 7500 /* (the call, and a word after it) */);
    return () => clearTimeout(t);
  }, [horn]); // eslint-disable-line react-hooks/exhaustive-deps

  // the side panel: the bench starts open (as does the play by play on a phone, where it goes under the picture)
  const [panel, setPanel] = useState(() => !!aside || window.matchMedia("(max-aspect-ratio: 1/1)").matches);
  const [sideTab, setSideTab] = useState<"bench" | "pbp">("bench");
  // a card that asks for your changes (an intermission) brings the bench back if you'd hidden it
  useEffect(() => { if (notice && aside) { setPanel(true); setSideTab("bench"); } }, [!!notice]); // eslint-disable-line react-hooks/exhaustive-deps
  const arenaSound = useArenaSound({ revealed: state.revealed, running: state.running, done: state.done, speed: state.speed, won: state.cup?.winner }, homeTri, sound && view === "watch");
  useAnthemSound(arenaSound, pregame.anthem, anthemHow === "full" ? "full" : "short", intro ? intro.at - intro.show.times.anthem : null, state.running);
  const standing = !!intro?.show.anthem && intro.at >= intro.show.times.anthem && intro.at < intro.show.times.watch; // the anthem's on

  // the commentary: written out under the 2D rink, said in the 3D view (the building drops back under it)
  const breakNow = !!live && live.onBreak && state.clock >= (live.liveEvents.at(-1)?.clock ?? 0); // at the break: the intermission card starts the next period (the sim runs ahead, so not before you're there)
  const clubName = (tri: string) => (teamByTri(tri) ? `the ${teamByTri(tri)!.short}` : nationName(tri));
  const aloud = useVoicePref((s) => s.on) && three && view === "watch";
  const air = useCommentary({ state, aloud, league, names: { home: homeTri, away: awayTri, player: nameOf, club: clubName }, on: captions.on && !three && view === "watch", cup: cupWonBy(events, cupNight), startAt: resumeAt, atBreak: breakNow });
  useEffect(() => { talking.current = aloud && !!air; arenaSound.current?.duck(talking.current); });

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

  const pbp = <PlayByPlay revealed={state.revealed} periodStartClocks={periodStartClocks} nameOf={nameOf} homeTri={homeTri} homeColor={hb} awayColor={ab} otLength={otLength} />;
  const sideOn = view === "watch" && state.pregame == null && panel && (!!aside || three); // (in 2D the play by play runs under the rink)
  const show = !clubs && !over ? null : (
    <div className="seg" role="radiogroup" aria-label="Show">
      <button type="button" role="radio" aria-checked={view === "watch" && !three} onClick={() => { setTab("watch"); setDim("2d"); }}>2D</button>
      {clubs && <button type="button" role="radio" aria-checked={view === "watch" && three} onClick={() => { setTab("watch"); setDim("3d"); }}>3D</button>}
      {over && <button type="button" role="radio" aria-checked={view === "box"} onClick={() => { opened.current = true; setTab("box"); }}>Box score</button>}
      {clubs && over && <button type="button" role="radio" aria-checked={view === "reel"} onClick={() => { opened.current = true; setTab("reel"); }}>Highlights</button>}
    </div>
  );
  const leave = <button type="button" className={over ? "btn btn-primary" : "btn"} onClick={onLeave}>{leaveLabel}</button>;
  if (view === "reel" && tape) return <ReelView tape={tape} outdoor={season?.outdoor} jerseys={jerseys} tail={<>{show}<FullScreenButton />{leave}</>} />;

  const watchAgain = () => { opened.current = false; setTab("watch"); controls.restart(); };
  return (
    <div className={`arena-grid${sideOn ? " with-side" : ""}`}>
      {view === "watch" ? (
        <div className={three ? "arena-view" : `arena-view arena-2d${captions.on ? " captioned" : ""}${intro ? " before-game" : ""}`}>
          {three ? <Match3D events={events} homeTri={homeTri} awayTri={awayTri} show={state.show} speed={state.speed} running={state.running} held={!!state.goal && !state.stoppage} stoppage={state.stoppage} homeGoals={state.homeGoals} awayGoals={state.awayGoals} bug={bug}
              clock={state.clock} goal={state.goal} goalCard={goalCard} revealed={state.revealed} season={season} nameOf={nameOf} sound={arenaSound} jerseys={jerseys} cupNight={cupNight} cup={state.cup} pregame={pregame.times} intro={intro} onStage={onStage} onPhoto={(on) => { if (on) { shooting.current = state.running; controls.pause(); } else if (shooting.current) controls.play(); }} />
            : <>
              <div className="tv"><div className="tv-area"><Bar home={homeTri} away={awayTri} goals={{ home: state.homeGoals, away: state.awayGoals }} bug={bug} tab={intro ? "Before the game" : null} scored={state.goal?.team ?? null} /></div></div>
              <div className="rink-wrap">
                <Rink recentShots={state.recentShots} events={events} clock={state.clock} show={state.show} speed={state.speed} period={state.period} shootout={!!state.shootout} homeTri={homeTri} awayTri={awayTri} homeColor={hc} awayColor={ac} nameOf={nameOf} jerseys={jerseys} pregame={pregame.times} intro={intro} />
                {intro && <div className="rink-show"><Broadcast home={homeTri} away={awayTri} goals={{ home: 0, away: 0 }} bug={bug} show={state.show} clock={state.clock} speed={1} stoppage={state.stoppage} goal={null} revealed={state.revealed} sent={[]} season={season} nameOf={nameOf} pregame={intro} bar={false} /></div>}
                {goalCard}
                <div className="row small muted arena-ends"><span>{awayMeta.short} attack left</span><span>{homeMeta.short} attack right</span></div>
              </div>
              {captions.on && <Captions air={air} colorOf={(tri) => (tri === homeTri ? hb : ab)} />}
              <div className="arena-pbp">{pbp}</div>
            </>}
          {notice && <div className="arena-notice">{notice}</div>}
        </div>
      ) : final ? (
        <div className="arena-view"><FinalPage result={final} homeColor={hb} awayColor={ab} nameOf={nameOf} actions={<>
          {clubs && <button type="button" className="btn btn-primary" onClick={() => setTab("reel")}>Watch the highlights</button>}
          {!live && <button type="button" className="btn" onClick={watchAgain}>Watch it again</button>}
          {again}
        </>} /></div>
      ) : null}

      {sideOn && (
        <div className="arena-side">
          {aside && three && (
            <div className="seg arena-tabs" role="radiogroup" aria-label="Side panel">
              <button type="button" role="radio" aria-checked={sideTab === "bench"} onClick={() => setSideTab("bench")}>Bench</button>
              <button type="button" role="radio" aria-checked={sideTab === "pbp"} onClick={() => setSideTab("pbp")}>Play by play</button>
            </div>
          )}
          <div className="arena-panel">{aside && (sideTab === "bench" || !three) ? aside : pbp}</div>
        </div>
      )}

      <div className="arena-bar">
        {view === "watch" && <>
          {state.running
            ? <button className="btn btn-primary arena-play" onClick={controls.pause}>Pause</button>
            : live && state.done ? <span className="badge">Final</span>
            : breakNow ? null
            : <button className="btn btn-primary arena-play" onClick={state.done ? watchAgain : controls.play}>{state.done ? "Watch it again" : "Play"}</button>}
          {state.pregame != null && <><button type="button" className="btn" onClick={() => controls.skipPregame()}>Skip to the faceoff</button>{standing && <button type="button" className="btn btn-quiet" onClick={() => controls.skipPregame(intro!.show.times.watch)}>Skip the anthem</button>}<span className="gp-left num">Puck drops in {mmss(DEAD.period - state.show)}</span></>}
          {!over && state.pregame == null && <div className="seg" role="radiogroup" aria-label="Playback speed">
            {SPEEDS.map((v) => <button key={v} type="button" role="radio" aria-checked={state.speed === v} aria-label={v === 1 ? "1×, real time" : `${v}×`} title={speedTitle(v)} onClick={() => controls.setSpeed(v)}>{`${v}×`}</button>)}
          </div>}
          {left && state.pregame == null && <span className="gp-left" title="An estimate for the rest of regulation, with a usual number of stoppages and goals">{left}</span>}
          {(!state.done || state.cup) && state.pregame == null && <button className="btn btn-quiet" onClick={controls.skipToEnd} title={state.cup ? undefined : live ? "Plays out the rest of the game with things as they are" : undefined}>{state.cup ? "Skip the celebration" : live ? "Sim to the end" : "Skip to the end"}</button>}
        </>}
        <span className="spacer" />
        {view === "watch" && <>
          {(aside || three) && state.pregame == null && <button type="button" className="btn btn-quiet" aria-pressed={panel} onClick={() => setPanel(!panel)}>{aside ? (panel ? "Hide the bench" : "Show the bench") : (panel ? "Hide play by play" : "Play by play")}</button>}
          {tools}
          {three ? <VoiceControl /> : <CaptionsButton on={captions.on} onChange={captions.set} />}
          <SoundButton on={sound} onChange={setSound} />
        </>}
        {show}
        <FullScreenButton />
        {leave}
      </div>
    </div>
  );
}
