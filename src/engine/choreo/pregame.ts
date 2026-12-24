/**
 * The pre-game show: what everybody does before the opening faceoff, on the show's clock below zero (the game itself
 * starts at 0 as it always has, so nothing after it moves).
 *
 *  - The house lights go down on an empty sheet of ice, with the officials at the boards.
 *  - The visitors' starters come out together and line up along their blue line.
 *  - The home side's are introduced one at a time: each comes over the boards, through centre ice and into his place on the
 *    other blue line, the defence first, then the wings and the centre, and the goalie last.
 *  - The anthem, if there's to be one: they stand where they are.
 *  - The two men to watch, where they stand; then the lights come up and the goalies go to their nets.
 *
 * `Choreographer` runs it (it owns the skating); this says only where each man is going. The camera's shots are in
 * unity/Assets/Scripts/Director.cs (its "pregame" stoppage) and the graphics in ui/pregame.ts, by the same times.
 */
import type { GameEvent } from "../sim/events.ts";
import type { TeamId } from "../types.ts";
import type { CupStage } from "./cup.ts";
import { Act, type Role } from "./choreo.ts";

/** When each part starts, in seconds from the top of the show, and how long one man's introduction takes (Director.cs has the same), with no anthem. */
export const PREGAME = { away: 7, home: 21, each: 4.6, anthem: 49, watch: 49, lights: 60, length: 64 } as const;
export type PregameTimes = Record<keyof typeof PREGAME, number>;
/** The same with that many seconds left for the anthem: what comes after it is that much later. */
export const pregameTimes = (anthem = 0): PregameTimes => ({ ...PREGAME, watch: PREGAME.watch + anthem, lights: PREGAME.lights + anthem, length: PREGAME.length + anthem });

/** A side's opening six: the skaters as the lineup has them (left wing, centre, right wing, the two on defence), and the goalie. */
export interface Starters { skaters: number[]; goalie: number | null }
export function startersOf(events: readonly GameEvent[], team: TeamId): Starters | null {
  for (const e of events) {
    if (e.clock > 0) break;
    if (e.type === "lineChange" && e.team === team && e.ids?.length) return { skaters: [...e.ids], goalie: e.goalie ?? null };
  }
  return null;
}
/** The order they're introduced in: the defence, the wings, the centre, and the goalie last. */
export function introOrder(s: Starters): number[] {
  const [lw, c, rw, ...d] = s.skaters;
  return [...d, lw, rw, c, s.goalie].filter((id): id is number => id != null);
}

/** Whose introduction is on, that many seconds into the show (-1: nobody's). */
export function introAt(t: number, n: number): number {
  const k = Math.floor((t - PREGAME.home) / PREGAME.each);
  return t >= PREGAME.home && k < n ? k : -1;
}

interface Body { role: number; x: number; y: number; vx: number; vy: number; h: number; act: Act; on: boolean; leaving: "bench" | "box" | null; side: "home" | "away" | "ref" }
const LINE = 25, GAP = 5.2, NET = 85; // the blue lines, how far apart they stand, and where a goalie waits
/** Where the i-th man out stands on his blue line: the first goes to the far end, so nobody has to get by him. */
export const placeInLine = (side: "home" | "away", i: number, n: number): [number, number] => [side === "home" ? -LINE : LINE, (i - (n - 1) / 2) * GAP];

export class PregameShow<T extends Body> {
  private through = new Set<T>(); // whoever's been by centre ice
  private set = new Set<T>(); // and in front of his place in the line
  private begun = false;
  constructor(private s: CupStage<T>, private home: readonly T[], private away: readonly T[], private roles: readonly Role[], private times: PregameTimes = PREGAME) {}

  /** `t`: seconds into the show; `now`: the same on the show's own clock. */
  step(t: number, now: number): void {
    const { s } = this;
    const turn = (p: T, x: number, y: number) => { if (Math.hypot(p.vx, p.vy) < 3) p.h = (Math.atan2(y - p.y, x - p.x) * 180) / Math.PI; };
    // the officials wait along the near boards, out of the picture
    s.ents.forEach((p, i) => { if (p.side === "ref") { const x = -9 + i * 6; if (!this.begun) { p.x = x; p.y = -39.4; } s.move(p, [x, -39.4], false, now + 4); turn(p, p.x, 0); } });
    this.begun = true;
    const line = (men: readonly T[], side: "home" | "away", from: (i: number) => number) => men.forEach((p, i) => {
      const start = from(i), goalie = this.roles[p.role].kind === "G";
      if (t < start) return;
      s.comeOn(p, side, 0);
      if (t >= this.times.lights && goalie) { s.move(p, [side === "home" ? -NET : NET, 0], true); s.act(p, Act.Glide); return; }
      const at = placeInLine(side, i, men.length);
      // (the home side by way of centre ice, for the building to see him)
      if (side === "home" && !this.through.has(p)) {
        if (Math.hypot(p.x + 7, p.y - 13) < 8 || t > start + PREGAME.each * 0.55) this.through.add(p);
        else { s.move(p, [-7, 13], true); s.act(p, Act.Glide); return; }
      }
      // (then to the ice in front of it, and back into the line: nobody cuts through the men already there)
      if (!this.set.has(p)) { if (Math.hypot(p.x - at[0] * 0.76, p.y - at[1]) < 2.2) this.set.add(p); else { s.move(p, [at[0] * 0.76, at[1]]); s.act(p, Act.Glide); return; } }
      s.move(p, at); s.act(p, Act.Glide);
      turn(p, 0, p.y);
    });
    line(this.away, "away", (i) => PREGAME.away + i * 0.55);
    line(this.home, "home", (i) => PREGAME.home + i * PREGAME.each);
  }
}
