import { useEffect, useMemo, useRef, useState } from "react";
import { boxAt } from "../engine/sim/penaltyBox.ts";
import type { SimResult, GameEvent } from "../engine/sim/events.ts";
import type { GameSim } from "../engine/sim/engine.ts";
import { PS, SHOOTOUT, brawlAt, deadBefore, timeoutAt, timeoutFrom, penaltyShotAt, penaltyShotTimes, shootoutDecided, shootoutOver, shootoutPlan, totalDead } from "../engine/choreo/choreo.ts";
import { CUP, cupWonBy, type CupNight } from "../engine/choreo/cup.ts";
import type { PregameTimes } from "../engine/choreo/pregame.ts";
import { GOAL_HOLD_MS, GOAL_LAG, savedSpeed, saveSpeed, type PlaybackView } from "./playbackSpeed.ts";

/** How far a live game is simmed ahead of what you see, in game seconds: your calls land about a shift later. */
const LIVE_LEAD = 15;
/** ...and further through a quiet stretch, so there's always a play coming for the men on the ice to be moving toward (a view with none left has nothing to show). */
const QUIET = 6, QUIET_MOST = 60;
export function playAhead(sim: GameSim, clock: number) {
  sim.advance(clock + LIVE_LEAD);
  while (!sim.done && !sim.onBreak && (sim.liveEvents.at(-1)?.clock ?? 0) < clock + QUIET && sim.gameClock < clock + QUIET_MOST) sim.advance(sim.gameClock + 1);
}

/** How long, in game seconds, a shot stays on the rink: a couple of real seconds at any speed (longer for a goal). */
export const shotLife = (speed: number, goal: boolean) => Math.min(goal ? 180 : 120, Math.max(goal ? 4.5 : 3.5, speed * (goal ? 4 : 2.2)));

export interface ActivePenalty { team: string; offender: number; endsAt: number }
/** Play is dead: why (a whistle's reason, a goal, a period about to start, a fight or scrum, a penalty shot) and the club responsible for a whistle. */
export interface Stoppage {
  cause: "frozen" | "icing" | "offside" | "out" | "penalty" | "goal" | "period" | "shootout" | "fight" | "scrum" | "penaltyShot" | "cup" | "pregame" | "other";
  team?: string; who?: number[] /* a fight's or a scrum's two */;
  /** A timeout taken at it: whose, and when it gets going on the show's clock. */
  timeout?: { team: string; from: number };
  /** A penalty shot: when the stoppage began on the show's clock (the attempt runs on PS), who takes it, on whom, the foul, and whether it went in. */
  ps?: { start: number; shooter: number; goalie: number; fouler: number; infraction: string; scored: boolean };
}

/** A shootout as it's shown: each club's attempts so far (scored or not), the one under way, and the winner once it's over. */
export interface ShootoutView {
  phase: "intro" | "attempt" | "outro";
  home: boolean[]; away: boolean[];
  current: { round: number; team: string; shooter: number; goalie: number; scored?: boolean; at: number /* seconds into the attempt */ } | null; // scored: once it's decided
  winner?: string;
}

export interface PlaybackState {
  clock: number;
  period: number;
  running: boolean;
  speed: number;
  done: boolean;
  homeGoals: number;
  awayGoals: number;
  periodElapsed: number; // seconds into the current period
  revealed: GameEvent[]; // events with clock <= current
  recentShots: GameEvent[]; // shot/goal events still on the rink (a couple of real seconds at any speed)
  goal: Extract<GameEvent, { type: "goal" }> | null; // a goal just scored: play stops on it for a moment
  flying: boolean; // a goal's shot is on its way: it counts in a moment
  /** The show's clock: game seconds plus the dead time of every stoppage so far (what the 3D view plays to). */
  show: number;
  stoppage: Stoppage | null; // play is dead (the game clock is stopped) until the faceoff
  penalties: { home: ActivePenalty[]; away: ActivePenalty[] };
  cup: { winner: string; at: number } | null; // the Cup's just been won, and it's being celebrated: by whom, and how many seconds since the horn
  shootout: ShootoutView | null; // under way or over (null before it, and in games without one)
  pregame: number | null; // the pre-game show is on: how many seconds into it (null: it isn’t)
  skaters: { home: number; away: number }; // on the ice now (each club's last change): 3-on-3 in overtime, an extra attacker for a pulled goalie
}

export interface PlaybackControls {
  play: () => void;
  pause: () => void;
  restart: () => void;
  skipToEnd: () => void;
  skipPregame: (to?: number) => void; // on to the opening faceoff, or to that many seconds into the show
  setSpeed: (s: number) => void;
}

/**
 * Drives an animated game clock over a SimResult's event stream. The clock
 * advances at `speed` game-seconds per real second; everything the viewer shows
 * (score, play-by-play, rink markers, penalties) is derived from the clock.
 *
 * At every faceoff after the opening one play is dead first (a whistle, a goal,
 * a period about to start): the game clock stops while the show's clock runs on
 * through the stoppage's dead time (`DEAD`, in show seconds, so a few seconds at
 * 1× and a blink at 16×), the way a broadcast shows the whistle, the change
 * and the line-up before the puck drops.
 *
 * A shootout runs on the show's clock after overtime's horn (engine/choreo
 * SHOOTOUT): its attempts are revealed one at a time, as each is decided, and the
 * final score counts the winner's extra goal once it's over.
 *
 * A live game (`live`) is simmed as it's watched, a little ahead of the clock,
 * and the clock stops at each intermission (`onBreak`) until the game resumes.
 */
export function useMatchPlayback(
  result: SimResult | null,
  homeTri: string,
  awayTri: string,
  live?: { sim: GameSim; onBreak: () => void; startAt?: number },
  view: PlaybackView = "2d", // each view keeps its own speed
  cupNight?: CupNight, // a win tonight wins the Cup: the 3D view plays on through the celebration
  pregame?: { times: PregameTimes | null; hold: { readonly current: boolean } }, // a pre-game show first (in real time, whatever the speed), held while there’s no picture yet
): [PlaybackState, PlaybackControls] {
  const [clock, setClock] = useState(0);
  const [running, setRunning] = useState(false);
  const [speeds, setSpeeds] = useState(() => ({ "2d": savedSpeed("2d"), "3d": savedSpeed("3d") }));
  const speed = speeds[view];
  const setSpeed = (v: number) => { setSpeeds((s) => ({ ...s, [view]: v })); saveSpeed(view, v); };
  const raf = useRef(0);
  const last = useRef(0);
  const clockRef = useRef(0); // the clock the loop works from (the state follows it)
  const holdUntil = useRef(0); // play stopped on a goal until this time (performance.now)
  const lastHeld = useRef(-1); // the game clock of the last goal play stopped on
  const [goal, setGoal] = useState<PlaybackState["goal"]>(null);
  const goalUntil = useRef(0); // the goal banner shows until this time (performance.now)
  const goalShow = useRef(-1); // the show's clock when the last goal was scored: the shot leaves the stick then, and is in a moment later
  // stoppages: the last faceoff whose dead time has started, the dead time played out so far, and the one under way
  const stopIdx = useRef(-1);
  const deadDone = useRef(0);
  const stopRef = useRef<{ dead: number; elapsed: number } | null>(null);
  const soPlayed = useRef(false); // the shootout's dead time has begun
  const cupAt = useRef<number | null>(null); // when the Cup was won, on the show's clock
  const psGoal = useRef<{ g: Extract<GameEvent, { type: "goal" }>; at: number } | null>(null); // a penalty shot that goes in: the show time it's shot at
  const preAt = useRef(0); // the show before the game, on the show’s clock: below 0 till it’s over
  const [show, setShow] = useState(0);
  const [stoppage, setStoppage] = useState<Stoppage | null>(null);
  const moveTo = (c: number) => { clockRef.current = c; setClock(c); };
  const resetStops = (dead = 0, idx = -1) => { stopIdx.current = idx; deadDone.current = dead; stopRef.current = null; setStoppage(null); goalUntil.current = 0; soPlayed.current = false; psGoal.current = null; cupAt.current = null; };

  const sim = live?.sim;
  const events = sim ? sim.liveEvents : result?.events ?? [];
  const evLen = events.length;
  const maxClock = sim ? (sim.done ? sim.liveEvents.at(-1)?.clock ?? 0 : Infinity) : result?.events.at(-1)?.clock ?? 0;
  const onBreak = useRef(live?.onBreak);
  onBreak.current = live?.onBreak;

  // reset whenever a new game is loaded
  useEffect(() => {
    moveTo(0);
    lastHeld.current = -1; holdUntil.current = 0; setGoal(null);
    resetStops(); setShow(0); preAt.current = 0;
    // a live game picked up after a reload: from the last faceoff you'd seen (the stoppage before it, a goal or a penalty shot, was seen too)
    const at = sim && live?.startAt ? live.startAt : 0;
    if (sim && at > 0) {
      const evs = sim.liveEvents;
      let fi = -1;
      for (let i = 0; i < evs.length && evs[i].clock <= at; i++) if (evs[i].type === "faceoff") fi = i;
      if (fi >= 0) {
        let dead = 0;
        for (let i = 0; i <= fi; i++) if (evs[i].type === "faceoff") dead += deadBefore(evs, i);
        const fc = evs[fi].clock;
        resetStops(dead, fi);
        lastHeld.current = fc; // the goals before it were seen
        moveTo(fc); setShow(fc + dead);
      }
    }
    if (pregame?.times && !(at > 0)) {
      if (sim) playAhead(sim, 0); // (the opening lineups are in)
      preAt.current = -pregame.times.length; setShow(preAt.current); setStoppage({ cause: "pregame" });
    }
    setRunning(!!result || (!!sim && !(at > 0))); // picked up: paused, to get your bearings
  }, [result, sim]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running) return;
    last.current = performance.now();
    const loop = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      raf.current = requestAnimationFrame(loop);
      // the show before the game
      if (preAt.current < 0) {
        if (pregame?.hold.current) return;
        preAt.current = Math.min(0, preAt.current + Math.min(dt, 0.25)); setShow(preAt.current);
        if (preAt.current === 0) setStoppage(null);
        return;
      }
      if (goalUntil.current && now >= goalUntil.current) { goalUntil.current = 0; setGoal(null); }
      // play is dead: the show runs through the stoppage while the game clock waits
      if (stopRef.current) {
        const st = stopRef.current;
        st.elapsed = cupAt.current != null && view === "2d" ? st.dead : Math.min(st.dead, st.elapsed + dt * speed); // (the 2D rink has no celebration)
        const at = clockRef.current + deadDone.current + st.elapsed;
        setShow(at);
        // a penalty shot that goes in: the goal's on once he shoots
        const pg = psGoal.current;
        if (pg && at >= pg.at) {
          psGoal.current = null; lastHeld.current = pg.g.clock;
          goalUntil.current = now + GOAL_HOLD_MS + GOAL_LAG * 1000; goalShow.current = pg.at;
          setGoal(pg.g);
        }
        if (st.elapsed < st.dead || goalUntil.current) return;
        deadDone.current += st.dead; stopRef.current = null; setStoppage(null);
      }
      // stopped on a goal: hold until the moment has passed
      if (holdUntil.current) {
        if (now < holdUntil.current) return;
        holdUntil.current = 0; setGoal(null);
      }
      const c = clockRef.current;
      let nc = c + dt * speed;
      let stop = false;
      if (sim) {
        playAhead(sim, nc);
        const cap = sim.done ? sim.liveEvents.at(-1)?.clock ?? 0 : sim.gameClock;
        if (nc >= cap) {
          nc = cap; stop = true;
          if (!sim.done && sim.onBreak) queueMicrotask(() => onBreak.current?.());
        }
      } else if (nc >= maxClock) { nc = maxClock; stop = true; }
      const evs = sim ? sim.liveEvents : result?.events ?? [];
      // the game's over: if it went to a shootout, the show plays that out first
      if (stop && (!sim || sim.done) && !soPlayed.current) {
        const plan = shootoutPlan(evs);
        if (plan) { soPlayed.current = true; stop = false; stopRef.current = { dead: plan.length, elapsed: 0 }; setStoppage({ cause: "shootout" }); moveTo(nc); return; }
      }
      const over = stop && (!sim || sim.done);
      // a goal in this step: stop the clock on it and show who scored
      const g = evs.find((e): e is Extract<GameEvent, { type: "goal" }> => e.type === "goal" && !e.penaltyShot && e.clock >= c && e.clock <= nc && e.clock > lastHeld.current); // (>= c: a goal let stand after a challenge lands at the clock we stopped on; a penalty shot's waits for the attempt)
      // a faceoff in this step: play is dead before it
      let fi = -1;
      for (let i = stopIdx.current + 1; i < evs.length && evs[i].clock <= nc; i++) if (evs[i].type === "faceoff") { fi = i; break; }
      const fc = fi >= 0 ? evs[fi].clock : Infinity, gc = g ? g.clock : Infinity;
      if (g && gc <= fc) {
        nc = gc; stop = false;
        lastHeld.current = gc;
        goalUntil.current = now + GOAL_HOLD_MS + GOAL_LAG * 1000;
        goalShow.current = nc + deadDone.current;
        setGoal(g);
        if (fc !== gc && !(view === "3d" && cupWonBy(evs, cupNight)) /* (it's won: straight on into the celebration) */) holdUntil.current = now + GOAL_HOLD_MS; // no faceoff after it (the game's over): just stop on it
      }
      if (fi >= 0 && fc <= gc) {
        nc = fc; stop = false;
        stopIdx.current = fi;
        stopRef.current = { dead: deadBefore(evs, fi), elapsed: 0 };
        // what stopped play
        let why: Stoppage = { cause: "other" };
        const br = brawlAt(evs, fi);
        const ps = br ? null : penaltyShotAt(evs, fi);
        if (br) why = { cause: br.kind, who: br.pens.map((p) => p.offender) };
        else if (ps) {
          const start = nc + deadDone.current, s = ps.shot;
          why = { cause: "penaltyShot", team: s.team, ps: { start, shooter: s.type === "goal" ? s.scorer : s.shooter, goalie: s.goalie, fouler: ps.pen.offender, infraction: ps.pen.infraction, scored: s.type === "goal" } };
          if (s.type === "goal") psGoal.current = { g: s, at: start + PS.release };
        }
        else for (let j = fi - 1; j >= 0 && evs[j].clock === fc; j--) {
          const e = evs[j];
          if (e.type === "goal") { why = { cause: "goal", team: e.team }; break; }
          if (e.type === "periodStart") { why = { cause: "period" }; break; }
          if (e.type === "whistle") { why = { cause: e.reason, team: e.team }; break; }
        }
        const called = timeoutAt(evs, fi);
        if (called) why.timeout = { team: called, from: nc + deadDone.current + timeoutFrom(stopRef.current.dead) };
        setStoppage(why);
      }
      // the Cup's won: the celebration runs on the show's clock (3D only; the 2D rink has nothing to show of it)
      if (over && stop && view === "3d" && cupAt.current == null && cupWonBy(evs, cupNight)) {
        stop = false; cupAt.current = nc + deadDone.current;
        stopRef.current = { dead: CUP.length, elapsed: 0 }; setStoppage({ cause: "cup" });
        if (speed > 1) setSpeeds((s) => ({ ...s, [view]: 1 })); // in real time, however fast the game was watched (not remembered: the next game's back at yours)
      }
      moveTo(nc);
      if (!stopRef.current) setShow(nc + deadDone.current);
      if (stop) setRunning(false);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [running, speed, maxClock, result, sim, view, cupNight]); // eslint-disable-line react-hooks/exhaustive-deps

  // the shootout, if there was one: its attempts, and when it starts on the show's clock
  const so = useMemo(() => {
    const plan = shootoutPlan(events);
    return plan ? { plan, start: (events.at(-1)?.clock ?? 0) + totalDead(events), first: plan.attempts[0] } : null;
  }, [events, evLen]); // eslint-disable-line react-hooks/exhaustive-deps

  // penalty shots: each shows once it's taken (on the show's clock)
  const psTimes = useMemo(() => penaltyShotTimes(events), [events, evLen]); // eslint-disable-line react-hooks/exhaustive-deps

  const state = useMemo<PlaybackState>(() => {
    // the shootout's attempts show as each is decided, the final horn once it's over
    const soT = so ? show - so.start : -1;
    const revealed = events.filter((e, i) => {
      if (e.clock > clock) return false;
      const pt = psTimes.get(i);
      if (pt != null && show < pt) return false;
      if (!so || i < so.first) return true;
      const k = so.plan.attempts.indexOf(i);
      return k >= 0 ? soT >= shootoutDecided(k) + 0.3 : soT >= shootoutOver(so.plan.attempts.length);
    });
    let homeGoals = 0, awayGoals = 0, period = 1, periodStartClock = 0;
    const skaters = { home: 5, away: 5 };
    for (const e of revealed) {
      if (e.type === "lineChange" && e.ids) skaters[e.team === homeTri ? "home" : "away"] = e.ids.length;
      period = Math.max(period, e.period);
      if (e.type === "periodStart") periodStartClock = e.clock;
      if (e.type === "goal") {
        if (e.team === homeTri) homeGoals++;
        else awayGoals++;
      }
    }
    // the puck is on its way: the goal counts (and the banner shows) once it's crossed the line
    const flying = !!goal && show < goalShow.current + GOAL_LAG;
    if (flying && goal) { if (goal.team === homeTri) homeGoals--; else awayGoals--; }
    const recentShots = revealed.filter(
      (e) => (e.type === "shot" || e.type === "goal") && clock - e.clock <= shotLife(speed, e.type === "goal"),
    );

    // penalties that have a side short right now (fights, misconducts and offsetting minors don't)
    const pen = { home: [] as ActivePenalty[], away: [] as ActivePenalty[] };
    for (const p of boxAt(revealed, clock)) {
      if (!p.counts) continue;
      (p.team === homeTri ? pen.home : pen.away).push({ team: p.team, offender: p.offender, endsAt: p.endsAt });
    }

    let shootout: ShootoutView | null = null;
    if (so && soT >= 0 && clock >= maxClock) {
      const n = so.plan.attempts.length;
      const sv: ShootoutView = { phase: soT < SHOOTOUT.intro ? "intro" : soT < shootoutOver(n) ? "attempt" : "outro", home: [], away: [], current: null };
      so.plan.attempts.forEach((i, k) => {
        const e = events[i] as Extract<GameEvent, { type: "shootout" }>;
        const shown = soT >= shootoutDecided(k) + 0.3;
        if (shown) (e.team === homeTri ? sv.home : sv.away).push(e.scored);
        if (sv.phase === "attempt" && Math.floor((soT - SHOOTOUT.intro) / SHOOTOUT.attempt) === k) sv.current = { round: Math.floor(k / 2) + 1, team: e.team, shooter: e.shooter, goalie: e.goalie, at: soT - SHOOTOUT.intro - k * SHOOTOUT.attempt, ...(shown ? { scored: e.scored } : {}) };
      });
      if (sv.phase === "outro") {
        const h = sv.home.filter(Boolean).length, a = sv.away.filter(Boolean).length;
        sv.winner = h > a ? homeTri : awayTri;
        if (h > a) homeGoals++; else awayGoals++; // the shootout's winner gets the deciding goal
      }
      shootout = sv;
    }

    const won = cupAt.current != null && stoppage?.cause === "cup" ? cupWonBy(events, cupNight) : null;
    return {
      cup: won ? { winner: won, at: show - cupAt.current! } : null,
      clock, period, running, speed,
      done: (sim ? sim.done && clock >= maxClock : clock >= maxClock && maxClock > 0) && (!so || soT >= so.plan.length - 1e-6),
      homeGoals, awayGoals, periodElapsed: clock - periodStartClock,
      pregame: show < 0 && pregame?.times ? show + pregame.times.length : null,
      revealed, recentShots, penalties: pen, goal: flying ? null : goal, flying, show, stoppage, shootout, skaters,
    };
  }, [clock, result, homeTri, awayTri, running, speed, maxClock, events, evLen, sim, goal, show, stoppage, so, psTimes]);

  const controls: PlaybackControls = {
    play: () => setRunning(true),
    pause: () => setRunning(false),
    restart: () => { if (!sim) { lastHeld.current = -1; holdUntil.current = 0; setGoal(null); resetStops(); setShow(0); preAt.current = 0; moveTo(0); setRunning(true); } },
    skipPregame: (to) => { if (preAt.current < 0) { preAt.current = to === undefined ? 0 : Math.min(0, to - (pregame?.times?.length ?? 0)); setShow(preAt.current); if (preAt.current === 0) setStoppage(null); setRunning(true); } },
    skipToEnd: () => {
      holdUntil.current = 0; setGoal(null); preAt.current = 0;
      if (sim) { while (!sim.done) { sim.resume(); sim.advance(Infinity); } }
      const evs = sim ? sim.liveEvents : result?.events ?? [];
      const end = sim ? evs.at(-1)?.clock ?? 0 : maxClock;
      const dead = totalDead(evs) + (shootoutPlan(evs)?.length ?? 0) + (cupWonBy(evs, cupNight) ? CUP.length : 0);
      resetStops(dead, evs.length - 1); soPlayed.current = true; setShow(end + dead);
      lastHeld.current = end; moveTo(end); setRunning(false);
    },
    setSpeed,
  };

  return [state, controls];
}
