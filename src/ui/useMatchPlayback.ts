import { useEffect, useMemo, useRef, useState } from "react";
import type { SimResult, GameEvent } from "../engine/sim/events.ts";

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
  recentShots: GameEvent[]; // shot/goal events within the last few game-seconds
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
 */
export function useMatchPlayback(
  result: SimResult | null,
  homeTri: string,
  awayTri: string,
): [PlaybackState, PlaybackControls] {
  const [clock, setClock] = useState(0);
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(90);
  const raf = useRef(0);
  const last = useRef(0);

  const maxClock = result?.events.at(-1)?.clock ?? 0;

  // reset whenever a new game is loaded
  useEffect(() => {
    setClock(0);
    setRunning(!!result);
  }, [result]);

  useEffect(() => {
    if (!running) return;
    last.current = performance.now();
    const loop = (now: number) => {
      const dt = (now - last.current) / 1000;
      last.current = now;
      setClock((c) => {
        const nc = c + dt * speed;
        if (nc >= maxClock) {
          setRunning(false);
          return maxClock;
        }
        return nc;
      });
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [running, speed, maxClock]);

  const state = useMemo<PlaybackState>(() => {
    const events = result?.events ?? [];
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
      (e) => (e.type === "shot" || e.type === "goal") && clock - e.clock <= 4.5,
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
      done: clock >= maxClock && maxClock > 0,
      homeGoals, awayGoals, periodElapsed: clock - periodStartClock,
      revealed, recentShots, penalties: pen,
    };
  }, [clock, result, homeTri, awayTri, running, speed, maxClock]);

  const controls: PlaybackControls = {
    play: () => setRunning(true),
    pause: () => setRunning(false),
    restart: () => { setClock(0); setRunning(true); },
    skipToEnd: () => { setClock(maxClock); setRunning(false); },
    setSpeed,
  };

  return [state, controls];
}
