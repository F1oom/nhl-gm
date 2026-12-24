/**
 * A game's highlights in the 3D view: every goal (then again in slow motion) and the biggest saves, back to back, with
 * the score as it stood. Cut from the game's tape (tapes.ts) by engine/choreo/reel.ts; it's the same play a coached
 * game shows, in the building it was played in.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import { ReelMaker, type Reel, type ReelMoment } from "../engine/choreo/reel.ts";
import { IceSounds, type IceSound } from "../engine/choreo/iceSounds.ts";
import { arenaFor, arenaForUnity } from "../engine/arenas.ts";
import type { StadiumForUnity } from "../engine/stadiums.ts";
import { useArenaSound, useSoundPref } from "./arenaSound.ts";
import { Bar, Crest, Row, Slot, howScored, tvStyle } from "./Broadcast.tsx";
import { No3D, putAway3D, show3D, type UnityInstance } from "./engine3d.ts";
import { USUAL, kitFor3D, standsFor, type Jerseys } from "./kitRoom.ts";
import { teamByTri } from "./league.ts";
import Arena, { FullScreenButton, SoundButton } from "./Arena.tsx";
import PhotoMode from "./PhotoMode.tsx";
import { playerInfo } from "./playerInfo.ts";
import { bannersFor, clubFor3D, prepLogos, roleFor3D } from "./scene3d.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { outdoorOf } from "./marqueeOffice.ts";
import { useGm } from "./store.ts";
import { hasTape, readTape, type Tape } from "./tapes.ts";
import { goalTitle, mmss, periodName, tally } from "./tvGraphics.ts";

const FLIGHT = 0.35; // the puck's in the net by then

export function ReelView({ tape, outdoor, jerseys = USUAL, tail }: { tape: Tape; outdoor?: StadiumForUnity; jerseys?: Jerseys; tail: ReactNode /* the rest of the bar: where else to go, and out */ }) {
  const { home, away } = tape;
  const view = useRef<HTMLDivElement>(null), inst = useRef<UnityInstance | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "offline" | "error">("loading");
  const [progress, setProgress] = useState(0);
  const [reel, setReel] = useState<Reel | null>(null);
  const [t, setT] = useState(0), [run, setRun] = useState(true), [n, setN] = useState(0); // (n: jumps made)
  const [sound, setSound] = useSoundPref();
  const [heard, setHeard] = useState<GameEvent[]>([]); // what's happened as it was watched (a jump doesn't set off everything it passed)
  const name = (id: number) => playerInfo(id)?.name ?? "";

  // cut it, a little at a time
  useEffect(() => {
    const m = new ReelMaker({ home, away, events: tape.events, info: playerInfo, otLength: tape.otLength });
    let id = 0; const go = () => { if (m.step(14) >= 1) setReel(m.reel); else id = requestAnimationFrame(go); };
    id = requestAnimationFrame(go); return () => cancelAnimationFrame(id);
  }, [tape]); // eslint-disable-line react-hooks/exhaustive-deps
  const ice = useMemo<IceSound[]>(() => (reel ? new IceSounds().read(reel.frames, reel.roles) : []), [reel]);

  // the building and the clubs; then from the first one
  useLayoutEffect(() => {
    if (!reel) return;
    const el = view.current!; let dead = false; setStatus("loading");
    (async () => {
      try {
        const [u, h, a] = await Promise.all([show3D(el, `Highlights from ${arenaFor(home).name}`, (p) => { if (!dead) setProgress(p); }), kitFor3D(home, jerseys.home).catch(() => undefined), kitFor3D(away, jerseys.away).catch(() => undefined), prepLogos([home, away])]);
        if (dead) return;
        inst.current = u;
        const crowd = standsFor(home, away, jerseys);
        u.SendMessage("Bridge", "LoadMatch", JSON.stringify({ arena: arenaForUnity(home, bannersFor(home), outdoor), wear: crowd.wear, home: clubFor3D(home, h), away: clubFor3D(away, a), roles: reel.roles.map((r) => roleFor3D(r, home)) }));
        u.SendMessage("Bridge", "SetCamera", "broadcast"); u.SendMessage("Bridge", "Hold", "");
        u.SendMessage("Bridge", "Calm", window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "1" : "0");
        void crowd.url().then((sheet) => { if (inst.current === u && !dead) u.SendMessage("Bridge", "Stands", sheet); }).catch(() => { /* plain sweaters, then */ });
        load(0);
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        if (!dead) setStatus("ready");
      } catch (e) { if (!(e instanceof No3D)) console.error(e); if (!dead) setStatus(e instanceof No3D ? e.why : "error"); }
    })();
    return () => { dead = true; inst.current = null; putAway3D(el); };
  }, [reel]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Hand the engine everything from a time on. */
  function load(from: number) {
    const u = inst.current; if (!u || !reel) return;
    u.SendMessage("Bridge", "Rewind", "");
    u.SendMessage("Bridge", "SetClock", `${from.toFixed(2)}|1|1|0|1`); // (first: it drops what's long before its clock, which may still be another game's)
    u.SendMessage("Bridge", "PushFrames", JSON.stringify({ frames: reel.frames.filter((f) => f.t >= from - 1e-6), roles: [] }));
    u.SendMessage("Bridge", "Replay", JSON.stringify({ clips: reel.clips.filter((c) => c.to > from) }));
    u.SendMessage("Bridge", "Stops", JSON.stringify({ stops: reel.stops.filter((s) => s.to > from) }));
  }
  const ms = reel?.moments ?? [], done = !!reel && t >= reel.length - 0.05;
  const k = Math.max(0, ms.filter((x) => t >= x.from - 1e-6).length - 1), m: ReelMoment | undefined = ms[k];
  const jump = (i: number) => { const to = ms[Math.max(0, Math.min(ms.length - 1, i))]; if (!to) return; setPhoto(false); load(to.from); setT(to.from); setN((x) => x + 1); setRun(true); };

  const running = run && !done && status === "ready";
  useEffect(() => {
    if (!running || !reel) return;
    let id = 0, last = performance.now(), at = t;
    const go = (now: number) => {
      // (a tab in the background: it waits)
      const was = at; at = Math.min(reel.length, at + Math.min(0.25, (now - last) / 1000)); last = now; setT(at);
      const got = reel.moments.filter((x) => x.at > was && x.at <= at); if (got.length) setHeard((h) => [...h, ...got.map((x) => x.e)]);
      id = requestAnimationFrame(go);
    };
    id = requestAnimationFrame(go); return () => cancelAnimationFrame(id);
  }, [running, reel, n]); // eslint-disable-line react-hooks/exhaustive-deps

  const inReplay = !!m?.replay && t >= m.replay[0], scored = !!m && t >= m.at + FLIGHT;
  const goals = m ? (scored ? m.after : m.before) : [0, 0], shown = done && reel ? reel.final : goals;
  const len = m && m.period > 3 ? tape.otLength ?? 300 : 1200;
  const left = m ? Math.min(len, m.remaining + Math.max(0, m.at - t)) : 0;
  const shots = m ? (scored || !reel ? m.shots : [m.shots[0] - (m.kind !== "attempt" && m.e.team === home ? 1 : 0), m.shots[1] - (m.kind !== "attempt" && m.e.team === away ? 1 : 0)]) : [0, 0];
  const bug = { period: m?.period ?? 1, remaining: left, shots: { home: shots[0], away: shots[1] }, pp: null, so: null, skaters: { home: 5, away: 5 }, done };

  const [photo, setPhoto] = useState(false);
  const tell = (method: string, arg: string) => { if (status === "ready") inst.current?.SendMessage("Bridge", method, arg); };
  useEffect(() => { tell("SetClock", `${t.toFixed(2)}|1|${running ? 0 : 1}|${Math.min(1, bug.period <= 3 ? 1 - left / 1200 : 0.45 + 0.1 * (bug.period - 3)).toFixed(2)}|${bug.period}`); }, [t, running, status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { tell("SetScore", `${goals[0]}|${goals[1]}`); }, [goals[0], goals[1], status]); // eslint-disable-line react-hooks/exhaustive-deps
  const board = `${bug.period}|${m?.kind === "attempt" ? "SO" : mmss(left)}|${shots[0]}|${shots[1]}||`;
  useEffect(() => { tell("SetBoard", board); }, [board, status]); // eslint-disable-line react-hooks/exhaustive-deps

  const snd = useArenaSound({ revealed: heard, running, done: false, speed: 1 }, home, sound);
  const heardTo = useRef(0);
  useEffect(() => {
    const was = heardTo.current; heardTo.current = t;
    if (!running || inReplay || t <= was || t - was > 0.5) return;
    for (const e of ice) if (e.t > was && e.t <= t) snd.current?.ice(e, 0);
  }, [t]); // eslint-disable-line react-hooks/exhaustive-deps

  const headline = (x: ReelMoment) => x.kind === "save" ? `${name((x.e as { goalie: number }).goalie)} stops ${name((x.e as { shooter: number }).shooter)}` : x.e.type === "goal" ? name(x.e.scorer) : x.e.type === "shootout" ? `${name(x.e.shooter)} ${x.e.scored ? "wins the shootout" : "is stopped, and that settles the shootout"}` : "";
  const when = (x: ReelMoment) => x.kind === "attempt" ? "Shootout" : `${periodName(x.period)}, ${mmss(x.remaining)} left`;
  const card = m && !done && !inReplay && t >= m.at + (m.kind === "save" ? 0.5 : 0.9) ? (
    m.e.type === "goal" ? <Row tri={m.team} id={m.e.scorer} name={name(m.e.scorer)} title={goalTitle(m.e, tally(tape.events, m.e, m.e.scorer, "g").tonight)}>{m.e.assists.length ? `Assists: ${m.e.assists.map(name).join(", ")}` : howScored(m.e)}</Row>
      : m.e.type === "shootout" ? <Row tri={m.e.team} id={m.e.shooter} name={name(m.e.shooter)} title={m.e.scored ? "The shootout winner" : "Stopped"}>{m.e.scored ? `Beats ${name(m.e.goalie)}` : `${name(m.e.goalie)} settles it`}</Row>
        : <Row tri={m.team} id={m.e.goalie} name={name(m.e.goalie)} title="Save">{`On ${name(m.e.shooter)}`}</Row>) : null;
  const short = (tri: string) => teamByTri(tri)?.short ?? tri;

  if (reel && !ms.length) return <div className="arena-grid"><div className="arena-view"><p className="empty">Nothing to show: no goals, and nobody had to make a big save.</p></div><div className="arena-bar"><span className="spacer" />{tail}</div></div>;
  return (
    <div className="arena-grid with-side">
      <div className="arena-view"><div className="match3d">
        <div ref={view} className="match3d-canvas" />
        {status !== "ready" && (
          <div className="match3d-cover">
            {status === "loading" && <span role="status">{!reel ? "Cutting the highlights…" : `Loading the arena${progress > 0 && progress < 1 ? ` (${Math.round(progress * 100)}%)` : ""}…`}</span>}
            {status === "offline" && <span>The 3D view can’t be downloaded right now: you’re offline, or the game’s server isn’t answering. Once it has loaded online, it works offline after that.</span>}
            {status === "missing" && <span>Highlights are shown in the 3D view, which isn’t built yet. Build it with <code>scripts/build-unity.ps1</code>.</span>}
            {status === "error" && <span>The 3D view couldn’t start in this browser, so the highlights can’t be shown.</span>}
          </div>
        )}
        {photo && inst.current && <PhotoMode engine={inst.current} name={`${away} at ${home}`} onClose={() => setPhoto(false)} />}
        {status === "ready" && m && !photo && (
          <div className="tv"><div className="tv-area">
            <Bar home={home} away={away} goals={{ home: shown[0], away: shown[1] }} bug={bug} tab={null} scored={m.kind !== "save" && scored && !done ? m.team : null} />
            <div role="status"><Slot k={inReplay && !done ? `r${k}.${n}` : null} className="tv-replay"><span style={tvStyle(m.team)}><Crest tri={m.team} /></span><div className="tv-say"><small className="tv-title">Replay</small><b>{headline(m)}</b></div></Slot></div>
            <div role="status"><Slot k={card ? `c${k}.${n}` : null} className="tv-lower">{card}</Slot></div>
          </div></div>
        )}
        {done && !photo && status === "ready" && (
          <div className="reel-over"><p>{short(shown[0] > shown[1] ? home : away)} win {Math.max(...shown)} to {Math.min(...shown)}</p><button type="button" className="btn btn-primary" onClick={() => jump(0)}>Watch it again</button></div>
        )}
      </div></div>
      <div className="arena-side"><div className="arena-panel">
      <ol className="reel-list" aria-label="The highlights">
        {ms.map((x, i) => (
          <li key={i}><button type="button" aria-current={i === k && !done ? "true" : undefined} disabled={status !== "ready"} onClick={() => jump(i)}>
            <span className="reel-when num">{when(x)}</span><span className="reel-what"><b>{x.kind === "save" ? "Save" : x.kind === "goal" ? "Goal" : "Shootout"}</b> {headline(x)}</span>
            <span className="reel-score num">{x.kind === "save" ? "" : `${away} ${x.after[1]}, ${home} ${x.after[0]}`}</span>
          </button></li>
        ))}
      </ol>
      </div></div>
      <div className="arena-bar">
        <button type="button" className="btn btn-primary arena-play" disabled={status !== "ready"} onClick={() => { setPhoto(false); if (done) jump(0); else setRun(!run); }}>{done ? "Watch again" : run ? "Pause" : "Play"}</button>
        <button type="button" className="btn" disabled={status !== "ready" || k === 0} onClick={() => jump(k - 1)}>Previous</button>
        <button type="button" className="btn" disabled={status !== "ready" || k >= ms.length - 1} onClick={() => jump(k + 1)}>Next</button>
        <span className="spacer" />
        <button type="button" className="btn btn-quiet" disabled={status !== "ready" || photo} onClick={() => { setRun(false); setPhoto(true); }}>Photo mode</button>
        <SoundButton on={sound} onChange={setSound} />
        {tail}
      </div>
    </div>
  );
}

/** "Highlights" for one of your games this season, when there's a tape of it. `game` is its box score's key. */
export default function HighlightsButton({ game, className = "btn btn-sm btn-quiet" }: { game: string; className?: string }) {
  const epoch = useGm((s) => s.seasonEpoch), season = peekSeason();
  const [tape, setTape] = useState<Tape | null>(null), [lost, setLost] = useState(false);
  if (!season || lost || !hasTape(epoch, season.year, game)) return null;
  const g = game.startsWith("R") ? season.schedule.find((x) => x.id === Number(game.slice(1))) : undefined;
  return (
    <>
      <button type="button" className={className} onClick={() => { void readTape(epoch, season.year, game).then((x) => (x ? setTape(x) : setLost(true))); }}>Highlights</button>
      {tape && (
        <Arena title={`Highlights: ${teamByTri(tape.away)?.name ?? tape.away} at ${teamByTri(tape.home)?.name ?? tape.home}`} onLeave={() => setTape(null)}>
          <ReelView tape={tape} outdoor={g && outdoorOf(season, g)} jerseys={tape.jerseys} tail={<><FullScreenButton /><button type="button" className="btn" onClick={() => setTape(null)}>Close</button></>} />
        </Arena>
      )}
    </>
  );
}
