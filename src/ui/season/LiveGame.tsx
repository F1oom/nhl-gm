/**
 * One of your games, coached from the bench in the arena: the jerseys first, then it's simmed as you watch, your calls
 * land about a shift later, and it stops at each intermission for the bench's read.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { usePlayerPool, useGm } from "../store.ts";
import { allPlayers, playerById, teamByTri, shortNames } from "../league.ts";
import { cupNight, finishLiveGame, leaveLiveGame, seasonBefore, talkBefore, noteLiveClock, otherBenchAtBreak, type LiveGame as Live } from "./seasonSession.ts";

let mountedLive = 0; // live game screens on the page
import { aiAtBreak, benchRead } from "../../engine/liveCoach.ts";
import { TACTIC_LABELS, type Style, type Forecheck, type Deployment } from "../../engine/tactics.ts";
import GamePlayback from "../GamePlayback.tsx";
import { Seg } from "../kit.tsx";
import JerseyPicker from "../JerseyPicker.tsx";
import ShootoutCard from "./ShootoutCard.tsx";
import Matchup from "../Matchup.tsx";
import Arena, { FullScreenButton } from "../Arena.tsx";
import { arenaFor } from "../../engine/arenas.ts";
import Modal, { ModalClose } from "../Modal.tsx";
import { USUAL, keepJerseys, pickedJerseys } from "../kitRoom.ts";
import { REVIEW_LABEL } from "../../engine/sim/review.ts";

type Ctl = { play: () => void; pause: () => void; running: boolean; clock: number; period: number; periodElapsed: number; over: boolean };
const ordinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

export default function LiveGame({ game, onClose }: { game: Live; onClose: () => void }) {
  const { sim, home, away, you } = game;
  const opp = you === "home" ? "away" : "home";
  const pool = usePlayerPool();
  const prospects = useGm((s) => s.prospects);
  const lastNames = useMemo(() => {
    const everyone = [...allPlayers(pool), ...prospects];
    const m = new Map<number, string>();
    for (const p of everyone) m.set(p.id, p.name.split(" ").slice(1).join(" ") || p.name);
    // tonight's two clubs: a shared surname gets an initial
    for (const [id, n] of shortNames(everyone.filter((p) => p.team === home || p.team === away))) m.set(id, n);
    return m;
  }, [pool, prospects, home, away]);
  const nameOf = (id: number) => lastNames.get(id) ?? playerById(id)?.name ?? `#${id}`;
  const [, setTick] = useState(0);
  const redraw = () => setTick((t) => t + 1);
  const ctl = useRef<Ctl | null>(null);
  const [breakCard, setBreakCard] = useState<{ period: number; read: string[] } | null>(null);
  const [late, setLate] = useState<"unseen" | "open" | "seen">("unseen");
  const [review, setReview] = useState<NonNullable<typeof sim.pendingReview> | null>(null);
  const [picking, setPicking] = useState(false); // your shooters, before a shootout
  const recorded = useRef(false);
  const cup = useMemo(() => cupNight(game), []); // eslint-disable-line react-hooks/exhaustive-deps -- before this game counts
  const league = useMemo(() => talkBefore(game), []); // eslint-disable-line react-hooks/exhaustive-deps -- before this game counts
  const season = useMemo(() => seasonBefore(game), []); // eslint-disable-line react-hooks/exhaustive-deps -- before this game counts

  // the jerseys: picked before the opening faceoff, and changed whenever you like after it
  const gameKey = `${game.label}, ${away} at ${home}`;
  const [jerseys, setJerseysState] = useState(() => pickedJerseys(gameKey, home, away) ?? USUAL);
  const setJerseys = (j: typeof jerseys) => { setJerseysState(j); keepJerseys(gameKey, j); };
  const [dressing, setDressing] = useState(!game.resumeAt);
  const inRoom = useRef(dressing); inRoom.current = dressing;
  const [changing, setChanging] = useState(false);
  const wasOn = useRef(false); // (the game was running: it goes on when they've changed)
  const openRoom = () => { wasOn.current = !!ctl.current?.running; ctl.current?.pause(); setChanging(true); };
  // leaving a game that's on plays the rest out, so it's asked first
  const [leaving, setLeaving] = useState(false);
  const askToLeave = () => { if (inRoom.current || sim.done) { close(); return; } wasOn.current = !!ctl.current?.running; ctl.current?.pause(); setLeaving(true); };
  const stay = () => { setLeaving(false); if (wasOn.current) ctl.current?.play(); };
  const closeRoom = () => { setChanging(false); if (wasOn.current) ctl.current?.play(); };

  // (nothing has been played yet in the dressing room: leaving it keeps the game for later)
  const close = () => { if (inRoom.current) leaveLiveGame(game); else finishLiveGame(); onClose(); };
  useEffect(() => { useGm.getState().onboard({ step: "live" }); }, []); // the first-week checklist
  useEffect(() => {
    mountedLive++;
    return () => {
      // gone without being closed (the browser's Back): the game is left as a reload leaves it, saved to pick up, not
      // played out the next time anything sims (beta review B-69). After a beat, since React's development double mount
      // unmounts and mounts again at once
      mountedLive--;
      setTimeout(() => { if (mountedLive === 0) leaveLiveGame(game); }, 0);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // the game is over: it counts now, even if you keep watching the final
  useEffect(() => {
    if (sim.done && !recorded.current) { recorded.current = true; finishLiveGame(); }
  });

  const onBreak = () => {
    if (sim.pendingReview) { setReview(sim.pendingReview); return; } // a goal against you, and your video coach saw something
    if (sim.beforeShootout) { setPicking(true); return; } // overtime settled nothing: who shoots?
    otherBenchAtBreak(sim.currentPeriod, () => aiAtBreak(sim, opp)); // the other bench makes its adjustments
    setBreakCard({ period: sim.currentPeriod, read: benchRead(sim, you) });
  };
  const startNext = () => { sim.resume(); setBreakCard(null); setPicking(false); ctl.current?.play(); };
  const callIt = (challenge: boolean) => { sim.decideChallenge(challenge); setReview(null); redraw(); ctl.current?.play(); };

  // late in a close 3rd: stop once for a decision
  // the bench follows the game as you see it (the sim runs a few seconds ahead of the picture)
  const [shownClock, setShownClock] = useState(0);
  const [over, setOver] = useState(false); // the final horn has gone, as you see it
  const onControls = (c: Ctl) => {
    ctl.current = c;
    if (c.over !== over) setOver(c.over);
    noteLiveClock(c.clock); // how far you've watched, for a reload
    if (Math.floor(c.clock) !== shownClock) setShownClock(Math.floor(c.clock));
    if (late === "unseen" && c.period === 3 && c.periodElapsed >= 900 && !sim.onBreak) {
      const sc = sim.scoreNow;
      if (Math.abs(sc.home - sc.away) <= 2) { c.pause(); setLate("open"); }
      else setLate("seen");
    }
  };

  const yourTri = you === "home" ? home : away;
  const oppTri = you === "home" ? away : home;
  const breakName = (p: number) => (p < 3 ? `${ordinal(p)} intermission` : p === 3 ? "Before overtime" : "Overtime intermission");
  const nextName = (p: number) => (p < 3 ? `Start the ${ordinal(p + 1)} period` : "Start overtime");

  const names = `${teamByTri(away)?.short} at ${teamByTri(home)?.short}`;
  return (
    <Arena title={dressing ? `${names}, before the game` : `${names}, live`} full={!dressing} onLeave={askToLeave}>
      {dressing ? (
        <div className="arena-grid">
          <div className="arena-view"><div className="arena-page before">
            <header className="pregame"><h1>{names}</h1><p>{game.label}, {game.venue ? "outdoors" : `at ${arenaFor(home).name}`}. Pick what both clubs wear, then drop the puck.</p></header>
            <Matchup home={home} away={away} you={you} value={jerseys} onChange={setJerseys} note={(tri) => season?.records[tri]} />
          </div></div>
          <div className="arena-bar">
            <button type="button" className="btn" onClick={close}>Not yet</button>
            <span className="spacer" />
            <FullScreenButton />
            <button type="button" className="btn btn-primary arena-go" onClick={() => { keepJerseys(gameKey, jerseys); setDressing(false); }}>Start the game</button>
          </div>
        </div>
      ) : <>
        <Modal open={changing} onClose={closeRoom} title="Jerseys" className="dialog arena-dark">
          <div className="dialog-head"><h2 className="dialog-title">Jerseys</h2><ModalClose>Done</ModalClose></div>
          <div className="dialog-body"><JerseyPicker home={home} away={away} you={you} value={jerseys} onChange={setJerseys} /></div>
        </Modal>
        <Modal open={leaving} onClose={stay} title="Leave the game?" className="dialog arena-dark arena-ask">
          <h2>Leave the game?</h2>
          <p>The rest is simmed with things as they stand, and the result counts.</p>
          <div className="row-wrap"><button type="button" className="btn btn-primary" onClick={stay}>Keep coaching</button><button type="button" className="btn" onClick={close}>Leave and sim the rest</button></div>
        </Modal>

        <GamePlayback jerseys={jerseys} live={sim} resumeAt={game.resumeAt} onBreak={onBreak} onControls={onControls} homeTri={home} awayTri={away} nameOf={nameOf} hideBoxUntilDone season={season} league={league} cupNight={cup}
          onLeave={askToLeave} leaveLabel={over ? "Back to the office" : "Leave"} tools={over ? undefined : <button type="button" className="btn btn-quiet" onClick={openRoom}>Jerseys</button>}
          aside={over ? undefined : <BenchPanel game={game} redraw={redraw} clock={sim.done ? Infinity : shownClock} />} notice={!sim.done && (breakCard || picking || review || late === "open") ? <>
        {picking && <ShootoutCard sim={sim} side={you} onStart={startNext} />}
        {breakCard && !sim.done && (
          <section className="sheet live-break" aria-live="polite">
            <div className="sheet-head"><h2>{breakName(breakCard.period)}</h2><span className="note">{teamByTri(yourTri)?.short} {you === "home" ? sim.scoreNow.home : sim.scoreNow.away}, {teamByTri(oppTri)?.short} {you === "home" ? sim.scoreNow.away : sim.scoreNow.home}. Shots {sim.bench(you).shots}-{sim.bench(opp).shots}</span></div>
            <div className="sheet-body">
              <h3 className="gp-h">The bench’s read</h3>
              <ul className="live-read">{breakCard.read.map((r, i) => <li key={i}>{r}</li>)}</ul>
              {sim.liveEvents.filter((e) => e.type === "coach" && e.team === oppTri && e.clock === sim.gameClock).map((e, i) => <p key={i} className="small gp-warn">{teamByTri(oppTri)?.short} {e.type === "coach" ? e.text : ""}.</p>)}
              <p className="small muted">Make your changes in the bench panel, then start the period.</p>
              <button className="btn btn-primary" style={{ marginTop: "var(--sp-3)" }} onClick={startNext}>{nextName(breakCard.period)}</button>
            </div>
          </section>
        )}
        {review && !sim.done && (
          <section className="sheet live-break" aria-live="assertive">
            <div className="sheet-head"><h2>Goal against: challenge it?</h2><span className="note">{teamByTri(review.team)?.short}, {nameOf(review.scorer)}</span></div>
            <div className="sheet-body">
              <p>Your video coach thinks it may be <strong>{REVIEW_LABEL[review.kind]}</strong>. He’s {review.sure >= 0.85 ? "all but certain" : review.sure >= 0.6 ? "fairly sure" : review.sure >= 0.35 ? "not sure" : "doubtful, but it’s worth a look"}: about {Math.round(review.sure * 100)}% it comes back.</p>
              <p className="small muted">If the goal stands, you take a delay-of-game {review.failed ? "double minor (you’ve already lost one challenge tonight)" : "minor"} and they go on the power play.</p>
              <div className="row" style={{ gap: "var(--sp-2)", marginTop: "var(--sp-3)" }}>
                <button className="btn btn-primary" onClick={() => callIt(true)}>Challenge</button>
                <button className="btn" onClick={() => callIt(false)}>Let it stand</button>
              </div>
            </div>
          </section>
        )}
        {late === "open" && !sim.done && (
          <section className="sheet live-break">
            <div className="sheet-head"><h2>Five minutes left</h2><span className="note">a close game</span></div>
            <div className="sheet-body">
              <p>{(() => { const sc = sim.scoreNow; const lead = you === "home" ? sc.home - sc.away : sc.away - sc.home; return lead > 0 ? "You’re ahead. Lock it down, or keep pushing?" : lead < 0 ? "You’re behind. When do you pull the goalie, and is it time for your timeout?" : "Tied. Play for the point, or go for the win?"; })()}</p>
              <button className="btn btn-primary" style={{ marginTop: "var(--sp-3)" }} onClick={() => { setLate("seen"); ctl.current?.play(); }}>Back to the game</button>
            </div>
          </section>
        )}
        </> : undefined} />
      </>}
    </Arena>
  );
}

function BenchPanel({ game, redraw, clock }: { game: Live; redraw: () => void; clock: number }) {
  const { sim, you, home, away } = game;
  const b = sim.bench(you);
  // tonight's line for your goalie and whether he's pulled, from what's been shown so far (beta review B-51, B-52)
  const myTri = you === "home" ? home : away;
  const shown = sim.liveEvents.filter((e) => e.clock <= clock);
  let saves = 0, shots = 0, pulledNow = false;
  for (const e of shown) {
    if ((e.type === "shot" || e.type === "goal") && e.team !== myTri && e.goalie === b.goalie.id) { if (e.type === "goal") { if (!e.emptyNet) shots++; } else if (e.result === "save") { saves++; shots++; } }
    if (e.type === "lineChange" && e.team === myTri && e.goalie !== undefined) pulledNow = e.goalie === null;
  }
  const t = b.tactics;
  const oppTri = you === "home" ? away : home;
  const plan = useGm((s) => s.gamePlans[oppTri]);
  const done = sim.done;
  const act = (f: () => void) => { if (!done) { f(); redraw(); } };
  const tiredBar = (v: number) => <div className={`meter${v >= 3 ? " over" : ""}`} title={`${v.toFixed(1)} rating points lost to fatigue`}><span style={{ width: `${Math.min(100, v * 25)}%` }} /></div>;
  const shadow = b.shadow ?? { fwd: null, def: null };
  const toNum = (v: string) => (v === "off" ? null : Number(v));
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Your bench</h2><span className="note">calls land about a shift later</span></div>
      <div className="sheet-body stack live-bench" style={{ gap: "var(--sp-3)" }}>
        <div>
          <h3 className="gp-h">System</h3>
          <Seg label="Style" disabled={done} value={t.style} onChange={(v: Style) => act(() => sim.setTactics(you, { style: v }, v === "offensive" ? "opens the game up" : v === "defensive" ? "goes into a trap" : "goes back to a balanced game"))}
            options={[{ v: "offensive", label: "Offensive" }, { v: "balanced", label: "Balanced" }, { v: "defensive", label: "Trap" }]} />
          <div style={{ height: 6 }} />
          <Seg label="Forecheck" disabled={done} value={t.forecheck} onChange={(v: Forecheck) => act(() => sim.setTactics(you, { forecheck: v }, `switches to a${v === "aggressive" ? "n aggressive" : ` ${v}`} forecheck`))}
            options={(["passive", "normal", "aggressive"] as Forecheck[]).map((f) => ({ v: f, label: TACTIC_LABELS.forecheck[f] }))} />
          <label className="row small" style={{ marginTop: 6, gap: 6, cursor: "pointer" }}>
            <input type="checkbox" checked={t.adaptive} disabled={done} onChange={(e) => act(() => sim.setTactics(you, { adaptive: e.target.checked }))} /> Adapt to the score late in the 3rd
          </label>
        </div>
        <div>
          <h3 className="gp-h">Ice time</h3>
          <Seg label="Ice time" disabled={done} value={t.deployment} onChange={(v: Deployment) => act(() => sim.setTactics(you, { deployment: v }, v === "ride" ? "shortens the bench" : v === "roll" ? "rolls four lines" : undefined))}
            options={[{ v: "ride", label: "Shorten bench" }, { v: "balanced", label: "Balanced" }, { v: "roll", label: "Roll four" }]} />
          <div className="live-legs">
            {b.lines.map((v, i) => <div key={`f${i}`}><span className="small">Line {i + 1}</span>{tiredBar(v)}</div>)}
            {b.pairs.map((v, i) => <div key={`d${i}`}><span className="small">Pair {i + 1}</span>{tiredBar(v)}</div>)}
          </div>
          <p className="small faint">Red is legs going: rating lost to fatigue.</p>
        </div>
        <div>
          <h3 className="gp-h">Line matching</h3>
          <div className="gp-match">
            <span className="small">Forwards</span>
            <Seg label="Forward line against their top line" disabled={done} value={shadow.fwd == null ? "off" : String(shadow.fwd)} onChange={(v) => act(() => sim.setShadow(you, { fwd: toNum(v), def: shadow.def }))}
              options={[{ v: "off", label: "Off" }, ...[0, 1, 2, 3].map((i) => ({ v: String(i), label: `L${i + 1}` }))]} />
            <span className="small">Defence</span>
            <Seg label="Pair against their top line" disabled={done} value={shadow.def == null ? "off" : String(shadow.def)} onChange={(v) => act(() => sim.setShadow(you, { fwd: shadow.fwd, def: toNum(v) }))}
              options={[{ v: "off", label: "Off" }, ...[0, 1, 2].map((i) => ({ v: String(i), label: `P${i + 1}` }))]} />
          </div>
          {plan?.shadow && <p className="small faint" style={{ marginTop: 4 }}>From your game plan for {teamByTri(oppTri)?.short}.</p>}
        </div>
        <div>
          <h3 className="gp-h">In goal</h3>
          <p className="small">{b.goalie.name}: {saves} {saves === 1 ? "save" : "saves"} on {shots} {shots === 1 ? "shot" : "shots"}{shots ? ` (${(saves / shots).toFixed(3).replace(/^0/, "")})` : ""}{pulledNow ? <strong className="warn-t">, on the bench for an extra attacker</strong> : null}</p>
          <div className="row-wrap" style={{ gap: 6, marginTop: 6 }}>
            <button className="btn btn-sm" disabled={done || !b.backup} onClick={() => act(() => sim.changeGoalie(you))}>{b.backup ? `Put in ${b.backup.name.split(" ").slice(1).join(" ") || b.backup.name}` : "No backup available"}</button>
          </div>
          <div style={{ marginTop: 6 }}>
            <Seg label="Pulling the goalie" disabled={done} value={b.pullCall === null ? "book" : b.pullCall ? "pull" : "keep"} onChange={(v) => act(() => sim.callGoalie(you, v === "book" ? null : v === "pull"))}
              options={[{ v: "book", label: "By the book" }, { v: "pull", label: "Pull now" }, { v: "keep", label: "Keep him in" }]} />
          </div>
          <p className="small faint" style={{ marginTop: 4 }}>By the book follows your pulling plan ({TACTIC_LABELS.goaliePull[t.goaliePull ?? "normal"].toLowerCase()}). After any goal the goalie goes back by the book.</p>
        </div>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div>
            <h3 className="gp-h">Timeout</h3>
            <p className="small faint">One a game: a couple of minutes of fresher legs. Most coaches save it for the last five minutes when they’re behind, or to stop a run of goals.</p>
          </div>
          <button className="btn" disabled={done || b.timeoutUsed} onClick={() => act(() => sim.callTimeout(you))}>{b.timeoutUsed ? "Used" : "Call timeout"}</button>
        </div>
      </div>
    </section>
  );
}
