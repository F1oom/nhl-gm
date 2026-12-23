/**
 * What the 3D view's timeline sounds like between the shots: a stick on the puck as it's passed, the blade that takes
 * it, the puck off the boards, and a skater near the play stopping hard. (Shots, saves, hits, whistles and goals have
 * their own sounds, from the game's events: src/ui/arenaSound.ts.)
 */
import { Act, RINK, type Frame, type Role } from "./choreo.ts";

export type IceKind = "pass" | "catch" | "boards" | "stop";
/** When (on the show's clock), what, how hard (0 to 1), and how far to one side of the rink (-1 to 1). */
export interface IceSound { t: number; kind: IceKind; hard: number; side: number }

const SHOTS = new Set<number>([Act.Shoot, Act.Slap, Act.Tip, Act.Backhand]);
const LIVE = new Set<number>([Act.Glide, Act.Skate, Act.Check, Act.Poke, Act.Pass]);
const GAP: Record<IceKind, number> = { pass: 0.25, catch: 0.25, boards: 0.3, stop: 2.5 }; // no two of a kind closer than this, in seconds
const NEAR = 35; // feet from the puck

/** Reads the frames as they come, a batch at a time. */
export class IceSounds {
  private last: Frame | null = null;
  private lastV: [number, number] = [0, 0];
  private off: { t: number } | null = null; // the puck's just left a stick, and not on a shot: a pass, if it gets going
  private speeds = new Map<number, { at: number; v: number }[]>(); // each skater's speed over the last half second
  private heard: Record<IceKind, number> = { pass: -9, catch: -9, boards: -9, stop: -9 };

  read(frames: readonly Frame[], roles: readonly Role[]): IceSound[] {
    const out: IceSound[] = [];
    for (const f of frames) {
      const a = this.last; this.last = f;
      const dt = a ? f.t - a.t : 0;
      if (!a || f.cut || dt <= 0 || dt > 1) { this.lastV = [0, 0]; this.off = null; this.speeds.clear(); continue; }
      const side = Math.max(-1, Math.min(1, f.puck[0] / RINK.halfLength));
      const add = (kind: IceKind, hard: number, t = f.t) => { if (t - this.heard[kind] < GAP[kind]) return; this.heard[kind] = t; out.push({ t, kind, hard: Math.max(0.2, Math.min(1, hard)), side }); };
      const v: [number, number] = [(f.puck[0] - a.puck[0]) / dt, (f.puck[1] - a.puck[1]) / dt], fast = Math.hypot(...v);
      if (f.c !== a.c && a.c >= 0) this.off = SHOTS.has(actOf(a, a.c)) || SHOTS.has(actOf(f, a.c)) ? null : { t: a.t };
      if (this.off && f.t - this.off.t > 0.35) this.off = null;
      if (this.off && fast > 25) { add("pass", fast / 70, this.off.t); this.off = null; }
      if (f.c >= 0 && a.c !== f.c && Math.hypot(...this.lastV) > 15) add("catch", Math.hypot(...this.lastV) / 70);
      if (f.c < 0 && !f.n && Math.hypot(...this.lastV) > 15) {
        const [x, y] = f.puck, [vx, vy] = this.lastV;
        if ((Math.abs(y) > RINK.halfWidth - 3 && vy * y > 0 && v[1] * y <= 0) || (Math.abs(x) > RINK.halfLength - 4 && vx * x > 0 && v[0] * x <= 0)) add("boards", Math.hypot(vx, vy) / 80);
      }
      this.lastV = v;
      for (let i = 0; i + 4 < f.p.length; i += 5) {
        const r = f.p[i], k = roles[r]?.kind; if (k !== "F" && k !== "D") continue;
        const j = f.p[i] === a.p[i] ? i : find(a, r); if (j < 0 || !LIVE.has(f.p[i + 4])) { this.speeds.delete(r); continue; }
        const s = this.speeds.get(r) ?? []; if (!s.length) this.speeds.set(r, s);
        s.push({ at: f.t, v: Math.hypot(f.p[i + 1] - a.p[j + 1], f.p[i + 2] - a.p[j + 2]) / dt }); while (s.length && f.t - s[0].at > 0.5) s.shift();
        const from = s[0].v, now = s[s.length - 1].v;
        if (from > 17 && from < 45 && now < from * 0.45 && Math.hypot(f.p[i + 1] - f.puck[0], f.p[i + 2] - f.puck[1]) < NEAR) add("stop", from / 32);
      }
    }
    return out.sort((x, y) => x.t - y.t); // (a pass is known a moment after it is made)
  }
}
const find = (f: Frame, role: number) => { for (let i = 0; i < f.p.length; i += 5) if (f.p[i] === role) return i; return -1; };
const actOf = (f: Frame, role: number) => { const i = find(f, role); return i < 0 ? -1 : f.p[i + 4]; };
