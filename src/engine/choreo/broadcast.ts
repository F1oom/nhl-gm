/**
 * What the 3D view's director needs to know about each stoppage before it happens: when it starts and when the puck is
 * dropped (on the show's clock), why play stopped, and who it's about.  The shots themselves are chosen in Unity
 * (unity/Assets/Scripts/Director.cs).  Nothing here changes the timeline.
 */
import type { GameEvent } from "../sim/events.ts";
import type { TeamId } from "../types.ts";
import { REPLAY, deadBefore, highlightsBefore, penaltyShotAt, replayLength, stopCause, timeoutAt, timeoutFrom } from "./choreo.ts";

export interface StopPlan { from: number; to: number; replay: number; replayEnd: number; cause: string; team: "home" | "away" | ""; who: number[] }

/** The stoppage before the faceoff at events[i], dropped at `drop`; `showTime` gives an event's time on the show's clock. */
export function stopPlan(events: readonly GameEvent[], i: number, drop: number, home: TeamId, showTime: (e: GameEvent) => number | undefined): StopPlan {
  const f = events[i], from = drop - deadBefore(events, i), cause = stopCause(events, i);
  const plan: StopPlan = { from, to: drop, replay: 0, replayEnd: 0, cause, team: "", who: [] };
  const side = (t: TeamId): "home" | "away" => (t === home ? "home" : "away");
  if (penaltyShotAt(events, i)) return { ...plan, cause: "penaltyShot" };
  const called = timeoutAt(events, i);
  const before: GameEvent[] = [];
  for (let j = i - 1; j >= 0 && events[j].clock === f.clock; j--) before.push(events[j]);
  if (cause === "goal") {
    const g = before.find((e) => e.type === "goal");
    if (g?.type === "goal") {
      const at = showTime(g) ?? from;
      Object.assign(plan, { from: at, replay: at + REPLAY.goalAt, replayEnd: at + REPLAY.goalAt + replayLength(REPLAY.goalSpeed), team: side(g.team), who: g.emptyNet ? [g.scorer] : [g.scorer, g.goalie] });
    }
  } else if (cause === "period") {
    const n = highlightsBefore(events, i).length;
    if (n) { plan.replay = from + REPLAY.reelAt; plan.replayEnd = plan.replay + n * replayLength(REPLAY.reelSpeed) + (n - 1) * REPLAY.gap; }
  } else {
    // whoever it's about: the man penalized, the goalie who froze it (and the man he stopped), or whoever had the puck last
    const pen = before.find((e) => e.type === "penalty"), w = before.find((e) => e.type === "whistle");
    if (pen?.type === "penalty") { plan.team = side(pen.team); plan.who = [pen.offender]; }
    else if (w?.type === "whistle") plan.team = side(w.team);
    for (let j = i - 1; j >= 0 && f.clock - events[j].clock < 25 && plan.who.length < 2; j--) {
      const e = events[j];
      if (e.type === "faceoff") break;
      const ids = e.type === "shot" ? (e.result === "save" ? [e.goalie, e.shooter] : [e.shooter]) : e.type === "zoneEntry" ? [e.carrier] : e.type === "takeaway" ? [e.byPlayer] : e.type === "hit" && e.big ? [e.byPlayer] : [];
      for (const id of ids) if (!plan.who.includes(id) && plan.who.length < 2) plan.who.push(id);
    }
  }
  if (called && cause !== "goal") return { ...plan, from: from + timeoutFrom(drop - from), cause: "timeout", team: side(called) }; // (after a goal, the goal's own shots)
  return plan;
}
