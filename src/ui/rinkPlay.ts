/**
 * The play on the 2D rink: the same skaters and puck the 3D view shows (engine/choreo), worked out a little ahead of the
 * show's clock and looked down on from above, in the rink's own feet (0 to 200 by 0 to 85). The home side always goes
 * right here, so the picture is turned round for the periods it goes the other way. The faster the game is watched the
 * more the moves are smoothed together: at sixteen times real speed a stride is over before you could see it.
 */
import type { GameEvent } from "../engine/sim/events.ts";
import type { PregameTimes } from "../engine/choreo/pregame.ts";
import { Choreographer, deadBefore, type Frame, type PlayerInfo, type Role } from "../engine/choreo/choreo.ts";

const AHEAD = 12, KEEP = 6; // show seconds of play worked out ahead of the clock, and kept behind it
const [CX, CY] = [100, 42.5];

export interface Man { role: number; side: "home" | "away" | "ref"; kind: Role["kind"]; id: number; number: number | null; x: number; y: number; /* the way he faces, in radians, as drawn */ face: number; act: number }
export interface Picture { men: Man[]; puck: { x: number; y: number; z: number }; trail: [number, number][]; carrier: Man | null; inNet: boolean }

export class RinkPlay {
  private c: Choreographer; private frames: Frame[] = []; private done = 0; private seen = 0; private turns: { from: number; turned: boolean }[] = [];
  private first: GameEvent | undefined;
  constructor(private s: { home: string; away: string; events: readonly GameEvent[]; info: (id: number) => PlayerInfo | undefined; pregame?: PregameTimes | null }) {
    this.c = new Choreographer({ home: s.home as never, away: s.away as never, events: s.events, info: s.info, pregame: s.pregame }); this.done = this.c.made; this.first = s.events[0];
  }
  /** Whether it can still show this moment of these events (not another game's, nor one before those it has kept). */
  holds(events: readonly GameEvent[], show: number) { return events === this.s.events && events[0] === this.first && !(this.frames.length && show < this.frames[0].t - 0.5); }

  /** Work the play out up to the show's clock and a bit past it, for no more than `ms`: false if it's still catching up. */
  feed(show: number, ms = 12): boolean {
    const until = performance.now() + ms;
    while (this.done < show + AHEAD / 2) {
      const to = Math.min(this.done + 4, show + AHEAD), got = this.c.advanceTo(to), was = this.done; this.done = this.c.made;
      if (to > show - KEEP) this.frames.push(...got);
      if (this.done <= was + 1e-6) return true; // (a live game: that's all there is so far)
      if (performance.now() > until) break;
    }
    const old = this.frames.findIndex((f) => f.t >= show - KEEP); if (old > 200) this.frames.splice(0, old);
    for (; this.seen < this.s.events.length; this.seen++) {
      // the sides change ends as a period's stoppage begins (engine/choreo: home goes right in the odd ones)
      const e = this.s.events[this.seen]; if (e.type !== "faceoff") continue; const drop = this.c.showTime(e); if (drop == null) break;
      let period = 1; for (let i = this.seen; i >= 0; i--) { const p = this.s.events[i]; if (p.type === "periodStart") { period = p.period; break; } }
      const turned = period % 2 === 0; if (turned !== (this.turns[this.turns.length - 1]?.turned ?? false)) this.turns.push({ from: drop - deadBefore(this.s.events, this.seen), turned });
    }
    return this.done >= show;
  }
  private turnedAt(t: number, so: boolean) { if (so) return false; let on = false; for (const x of this.turns) { if (x.from > t + 1e-6) break; on = x.turned; } return on; }
  private at(t: number) { let lo = 0, hi = this.frames.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.frames[m].t <= t) lo = m; else hi = m - 1; } return lo; }

  private puckAt(t: number, wide: number): [number, number, number] {
    const f = this.frames, k = this.at(t); let w = 0; const p: [number, number, number] = [0, 0, 0];
    const add = (i: number) => { const u = 1 - Math.abs(f[i].t - t) / wide; if (u <= 0) return false; w += u; p[0] += f[i].puck[0] * u; p[1] += f[i].puck[1] * u; p[2] += f[i].puck[2] * u; return true; };
    for (let i = k; i >= 0 && add(i); i--) if (f[i].cut) break;
    for (let i = k + 1; i < f.length && !f[i].cut && add(i); i++);
    return w > 0 ? [p[0] / w, p[1] / w, p[2] / w] : [...f[k].puck];
  }

  /** The rink at a moment of the show, watched at a speed (`so`: in the shootout, which is shot at the third period's ends). */
  picture(show: number, speed: number, so = false): Picture | null {
    const f = this.frames; if (!f.length || show < f[0].t - 0.2 || show > f[f.length - 1].t + 3) return null;
    const k = this.at(show), here = f[k], turn = this.turnedAt(here.t, so) ? -1 : 1;
    const X = (x: number) => CX + x * turn, Y = (y: number) => CY - y * turn;
    // each man where he is on average over a moment either side, a cut never looked across
    const wide = Math.max(0.1, speed * 0.05), sum = new Map<number, { w: number; x: number; y: number; c: number; s: number }>();
    for (let i = 0; i < here.p.length; i += 5) sum.set(here.p[i], { w: 0, x: 0, y: 0, c: 0, s: 0 });
    const add = (fr: Frame) => {
      const u = 1 - Math.abs(fr.t - show) / wide; if (u <= 0) return false;
      for (let i = 0; i < fr.p.length; i += 5) { const m = sum.get(fr.p[i]); if (!m) continue; const h = (fr.p[i + 3] * Math.PI) / 180; m.w += u; m.x += fr.p[i + 1] * u; m.y += fr.p[i + 2] * u; m.c += Math.cos(h) * u; m.s += Math.sin(h) * u; }
      return true;
    };
    for (let i = k; i >= 0 && add(f[i]); i--) if (f[i].cut) break;
    for (let i = k + 1; i < f.length && !f[i].cut && add(f[i]); i++);
    const men: Man[] = [];
    for (let i = 0; i < here.p.length; i += 5) {
      const role = here.p[i], r = this.c.roles[role], m = sum.get(role)!; const got = m.w > 0, x = got ? m.x / m.w : here.p[i + 1], y = got ? m.y / m.w : here.p[i + 2], h = (here.p[i + 3] * Math.PI) / 180;
      men.push({ role, side: r.team === "REF" ? "ref" : r.team === this.s.home ? "home" : "away", kind: r.kind, id: r.id, number: r.number ?? null, x: X(x), y: Y(y), face: Math.atan2(-(got ? m.s : Math.sin(h)) * turn, (got ? m.c : Math.cos(h)) * turn), act: here.p[i + 4] });
    }
    const quick = Math.max(0.1, speed * 0.02), p = this.puckAt(show, quick), trail: [number, number][] = [];
    for (let j = 1; j <= 7; j++) { const t = show - j * Math.max(0.035, speed * 0.012); if (t < f[0].t || this.frames.slice(this.at(t) + 1, k + 1).some((q) => q.cut)) break; const q = this.puckAt(t, quick); trail.push([X(q[0]), Y(q[1])]); }
    return { men, puck: { x: X(p[0]), y: Y(p[1]), z: p[2] }, trail, carrier: here.c >= 0 ? men.find((m) => m.role === here.c) ?? null : null, inNet: !!here.n };
  }
}
