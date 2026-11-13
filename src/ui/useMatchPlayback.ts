import { useEffect, useMemo, useRef, useState } from "react";
import type { SimResult, GameEvent } from "../engine/sim/events.ts";
import type { GameSim } from "../engine/sim/engine.ts";

/** How far a live game is simmed ahead of what you see, in game seconds: your calls land about a shift later. */
const LIVE_LEAD = 20;

/** Playback speeds, in game seconds per real second. */
export const SPEEDS = [
  { label: "Watch", v: 6, title: "A period takes about three and a half minutes" },
  { label: "Slow", v: 15, title: "A period takes about a minute and a half" },
  { label: "Normal", v: 45, title: "A period takes about half a minute" },
  { label: "Fast", v: 120, title: "A period takes about ten seconds" },
];
const SPEED_KEY = "nhl-gm-playback-speed";
/** The speed you last picked (remembered in this browser), else Normal. */
function savedSpeed(): number {
  try { const v = Number(localStorage.getItem(SPEED_KEY)); return SPEEDS.some((s) => s.v === v) ? v : 45; } catch { return 45; }
}
/** How long play stops on a goal, in real milliseconds, so you see who scored. */
export const GOAL_HOLD_MS = 2600;
/** How long, in game seconds, a shot stays on the rink: a couple of real seconds at any speed (longer for a goal). */
export const shotLife = (speed: number, goal: boolean) => Math.min(goal ? 180 : 120, Math.max(goal ? 4.5 : 3.5, speed * (goal ? 4 : 2.2)));

export interface ActivePenalty { team: string; offender: number; endsAt: number }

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
  penalties: { home: ActivePenalty[]; away: ActivePenalty[] };
}

export interface PlaybackControls {
  play: () => void;
  pause: () => void;
  restart: () => void;
  skipToEnd: () => void;
  setSpeed: (s: number) => void;
}

/**
 * Drives an animated game clock over a SimResult's event stream. The clock
 * advances at `speed` game-seconds per real second; everything the viewer shows
 * (score, play-by-play, rink markers, penalties) is derived from the clock.
 *
 * A live game (`live`) is simmed as it's watched, a little ahead of the clock,
 * and the clock stops at each intermission (`onBreak`) until the game resumes.
 */
export function useMatchPlayback(
  result: SimResult | null,
  homeTri: string,
  awayTri: string,
  live?: { sim: GameSim; onBreak: () => void },
): [PlaybackState, PlaybackControls] {
  const [clock, setClock] = useState(0);
  const [running, setRunning] = useState(false);
  const [speed, setSpeedState] = useState(savedSpeed);
  const setSpeed = (v: number) => { setSpeedState(v); try { localStorage.setItem(SPEED_KEY, String(v)); } catch { /* not saved: fine */ } };
  const raf = useRef(0);
  const last = useRef(0);
  const clockRef = useRef(0); // the clock the loop works from (the state follows it)
  const holdUntil = useRef(0); // play stopped on a goal until this time (performance.now)
  const lastHeld = useRef(-1); // the game clock of the last goal play stopped on
  const [goal, setGoal] = useState<PlaybackState["goal"]>(null);
  const moveTo = (c: number) => { clockRef.current = c; setClock(c); };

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
    setRunning(!!result || !!sim);
  }, [result, sim]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running) return;
    last.current = performance.now();
    const loop = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      raf.current = requestAnimationFrame(loop);
      // stopped on a goal: hold until the moment has passed
      if (holdUntil.current) {
        if (now < holdUntil.current) return;
        holdUntil.current = 0; setGoal(null);
      }
      const c = clockRef.current;
      let nc = c + dt * speed;
      let stop = false;
      if (sim) {
        sim.advance(nc + LIVE_LEAD);
        const cap = sim.done ? sim.liveEvents.at(-1)?.clock ?? 0 : sim.gameClock;
        if (nc >= cap) {
          nc = cap; stop = true;
          if (!sim.done && sim.onBreak) queueMicrotask(() => onBreak.current?.());
        }
      } else if (nc >= maxClock) { nc = maxClock; stop = true; }
      // a goal in this step: stop the clock on it and show who scored
      const evs = sim ? sim.liveEvents : result?.events ?? [];
      const g = evs.find((e): e is Extract<GameEvent, { type: "goal" }> => e.type === "goal" && e.clock > c && e.clock <= nc && e.clock > lastHeld.current);
      if (g) {
        nc = g.clock; stop = false;
        lastHeld.current = g.clock;
        holdUntil.current = now + GOAL_HOLD_MS;
        setGoal(g);
      }
      moveTo(nc);
      if (stop) setRunning(false);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [running, speed, maxClock, result, sim]); // eslint-disable-line react-hooks/exhaustive-deps

  const state = useMemo<PlaybackState>(() => {
    const revealed = events.filter((e) => e.clock <= clock);
    let homeGoals = 0, awayGoals = 0, period = 1, periodStartClock = 0;
    for (const e of revealed) {
      period = Math.max(period, e.period);
      if (e.type === "periodStart") periodStartClock = e.clock;
      if (e.type === "goal") {
        if (e.team === homeTri) homeGoals++;
        else awayGoals++;
      }
    }
    const recentShots = revealed.filter(
      (e) => (e.type === "shot" || e.type === "goal") && clock - e.clock <= shotLife(speed, e.type === "goal"),
    );

    // active penalties: within 120s, not negated by an opponent PP goal
    const pen = { home: [] as ActivePenalty[], away: [] as ActivePenalty[] };
    for (const e of revealed) {
      if (e.type !== "penalty") continue;
      const endsAt = e.clock + e.minutes * 60;
      if (clock >= endsAt) continue;
      const opp = e.team === homeTri ? awayTri : homeTri;
      const negated = revealed.some(
        (g) => g.type === "goal" && g.team === opp && g.strength === "PP" && g.clock > e.clock && g.clock <= clock,
      );
      if (negated) continue;
      (e.team === homeTri ? pen.home : pen.away).push({ team: e.team, offender: e.offender, endsAt });
    }

    return {
      clock, period, running, speed,
      done: sim ? sim.done && clock >= maxClock : clock >= maxClock && maxClock > 0,
      homeGoals, awayGoals, periodElapsed: clock - periodStartClock,
      revealed, recentShots, penalties: pen, goal,
    };
  }, [clock, result, homeTri, awayTri, running, speed, maxClock, events, evLen, sim, goal]);

  const controls: PlaybackControls = {
    play: () => setRunning(true),
    pause: () => setRunning(false),
    restart: () => { if (!sim) { lastHeld.current = -1; holdUntil.current = 0; setGoal(null); moveTo(0); setRunning(true); } },
    skipToEnd: () => {
      holdUntil.current = 0; setGoal(null);
      if (sim) { while (!sim.done) { sim.resume(); sim.advance(Infinity); } const end = sim.liveEvents.at(-1)?.clock ?? 0; lastHeld.current = end; moveTo(end); setRunning(false); return; }
      lastHeld.current = maxClock; moveTo(maxClock); setRunning(false);
    },
    setSpeed,
  };

  return [state, controls];
}
