/**
 * The Stanley Cup, won: what everybody on the ice does after the final horn of the game that wins it, on the show's clock.
 *
 *  - The winners' gloves and sticks go up in the air and everyone goes over the boards to the man who did it: the goalie,
 *    or the scorer if it was won in overtime. The other side can only watch.
 *  - The handshake line: both clubs in single file through each other at centre ice, right hands out, every man shaking
 *    every other man's hand once.
 *  - The losers go off, and the winners stand round the Cup on its table. The captain comes out for it, lifts it and takes it
 *    for a skate; he hands it on to the next man, and he to one more.
 *  - Then everybody round it on the ice for the picture.
 *
 * `Choreographer` runs it (it owns the skating); this says only where each man is going and what he's doing.  The camera's
 * shots are in unity/Assets/Scripts/Director.cs (its "cup" stoppage) and go by the same times.
 */
import type { GameEvent } from "../sim/events.ts";
import type { TeamId } from "../types.ts";
import { Act, type Role } from "./choreo.ts";

/** When each part starts, in show seconds after the horn (Director.cs has the same). */
export const CUP = {
  mob: 2, // the horn's still going: whatever was in the air lands
  line: 17, meet: 24, met: 46.5, // to centre for the handshakes; the two lines start through each other; the last hand's been shaken
  table: 49, take: 52.5, lift: 56, // the Cup's there on its table; the captain goes for it; it's in his hands and on its way up
  laps: [60, 72, 84] as readonly number[], lap: 9.4, hand: 1.6, // each man's skate with it, how long that takes, and the hand-over after it
  photo: 95, posed: 100, length: 112,
} as const;

/** Where the Cup is: on its table (-1), on the ice for the picture (-2), or the role who has it. */
export type CupAt = number;
/** A night the Cup could be won: the clubs a win tonight would win it for, and whose hands it would go to in each room, in order (the captain first). */
export interface CupNight { wins: readonly TeamId[]; hands: Readonly<Record<TeamId, readonly number[]>> }

/** Whoever's just won the Cup, once the game's over (null: nobody yet, or it goes to another game). */
export function cupWonBy(events: readonly GameEvent[], night: CupNight | undefined): TeamId | null {
  if (!night || events[events.length - 1]?.type !== "gameEnd") return null;
  const n = new Map<TeamId, number>();
  for (const e of events) if (e.type === "goal") n.set(e.team, (n.get(e.team) ?? 0) + 1);
  const won = [...n].sort((a, b) => b[1] - a[1])[0]?.[0];
  return won && night.wins.includes(won) ? won : null;
}
/** The man who won it in overtime, if that's how it was won. */
export function cupScorer(events: readonly GameEvent[]): number | undefined {
  const g = events.filter((e): e is Extract<GameEvent, { type: "goal" }> => e.type === "goal").at(-1);
  return g && g.period > 3 ? g.scorer : undefined;
}

interface Body { role: number; x: number; y: number; vx: number; vy: number; h: number; act: Act; on: boolean; leaving: "bench" | "box" | null; side: "home" | "away" | "ref" }
/** What the choreographer lends it. */
export interface CupStage<T extends Body> {
  ents: readonly T[]; roles: readonly Role[];
  move(p: T, to: [number, number] | undefined, rush?: boolean, by?: number): void;
  comeOn(p: T, side: "home" | "away", spread: number): void;
  act(p: T, act: Act): void;
}

const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const deg = (y: number, x: number) => (Math.atan2(y, x) * 180) / Math.PI;
const GAP = 4.7, HEAD = 6, SIDE = 1.75; // between men in a line; where the first man waits; how far each line is from the middle

/** A place `u` feet back from centre in a line waiting on the +x side: straight out to the blue line and past, then curling away up the boards' side so nobody waits in a net. */
export function inLine(u: number): [number, number] {
  const straight = 54, r = 13;
  if (u <= straight) return [u, -SIDE];
  const a = Math.min(Math.PI / 2, (u - straight) / r), on = u - straight - r * (Math.PI / 2);
  return [straight + r * Math.sin(a), -SIDE - r * (1 - Math.cos(a)) - Math.max(0, on)];
}

export class CupShow<T extends Body> {
  readonly winners: T[]; readonly losers: T[];
  /** Whose hands it goes to, in order. */
  readonly hands: T[];
  /** Whoever they all go to at the horn. */
  readonly hero: T | undefined;
  /** The first of the losers in line (their captain, if he played). */
  get first(): T | undefined { return this.lined.l[0]; }
  /** The end the winners line up at (the one they've been celebrating in). */
  private end: 1 | -1 = 1;
  private crew: T[]; private lined: { w: T[]; l: T[] };

  constructor(private s: CupStage<T>, readonly start: number, readonly winner: "home" | "away", hands: readonly number[], captainLost: number | undefined, hero: number | undefined) {
    const of = (side: "home" | "away") => s.ents.filter((p) => p.side === side);
    this.winners = of(winner); this.losers = of(winner === "home" ? "away" : "home");
    const byId = (id: number | undefined) => (id == null ? undefined : this.winners.find((p) => s.roles[p.role].id === id));
    const goalies = this.winners.filter((p) => s.roles[p.role].kind === "G");
    this.hero = byId(hero) ?? goalies.find((p) => p.on) ?? goalies[0] ?? this.winners[0];
    // the captain, then whoever's next (anybody who didn't dress is passed over), then whoever's left
    const named = hands.map((id) => byId(id)).filter((p): p is T => !!p);
    this.hands = [...new Set([...named, ...this.winners.filter((p) => s.roles[p.role].kind !== "G"), ...this.winners])].slice(0, 3);
    // a line has its captain at the front and its goalies at the back
    const file = (men: T[], first: T | undefined) => { const g = (p: T) => (p === first ? 0 : s.roles[p.role].kind === "G" ? 2 : 1); return [...men].sort((a, b) => g(a) - g(b) || a.role - b.role); };
    this.lined = { w: file(this.winners, this.hands[0]), l: file(this.losers, this.losers.find((p) => s.roles[p.role].id === captainLost)) };
    this.crew = this.lined.w;
  }

  /** Who has it (or where it is), once it's out. */
  cupAt(now: number): CupAt | undefined {
    const t = now - this.start;
    if (t < CUP.table) return undefined;
    if (t < CUP.lift) return -1;
    if (t >= CUP.photo + 1.2) return -2;
    let k = 0;
    while (k < this.hands.length - 1 && t >= CUP.laps[k] + CUP.lap + CUP.hand * 0.5) k++;
    return this.hands[k].role;
  }

  /** One man on his skate with it: round in front of the rest of them and back, or undefined when he isn't on it. */
  private lap(k: number, t: number): [number, number] | undefined {
    const u = (t - CUP.laps[k]) / CUP.lap;
    if (u < 0 || u > 1) return undefined;
    const e = u * u * (3 - 2 * u) * 0.35 + u * 0.65, a = Math.PI / 2 + (k % 2 ? 1 : -1) * e * Math.PI * 2;
    return [Math.cos(a) * 27, -12.5 + Math.sin(a) * 14];
  }

  step(now: number): void {
    const { s } = this, t = now - this.start, L = this.losers, W = this.winners;
    const turn = (p: T, at: [number, number]) => { if (Math.hypot(p.vx, p.vy) < 3) p.h = deg(at[1] - p.y, at[0] - p.x); };
    // the officials keep out of the picture
    s.ents.forEach((p, i) => { if (p.side === "ref") { s.move(p, [-9 + i * 6, -39.4], false, now + 4); turn(p, [0, 0]); } });

    if (t < CUP.line) {
      const h = this.hero!;
      // out he comes to meet them
      s.move(h, [h.x + (Math.abs(h.x) > 74 ? -Math.sign(h.x) * 6 : 0), h.y * 0.9]); s.act(h, Act.Party);
      const mid = (men: T[]) => men.reduce((n, p) => n + p.x, 0) / Math.max(1, men.length);
      this.end = Math.abs(h.x) > 12 ? (h.x > 0 ? 1 : -1) : mid(L.filter((p) => p.on)) > h.x ? -1 : 1;
      let i = 0;
      for (const p of W) {
        if (p === h) continue;
        const late = p.on ? 0 : hash(p.role) * 1.6; // (they can't all go over the boards at once)
        if (!p.on && t < CUP.mob + late) continue;
        s.comeOn(p, this.winner, (hash(p.role + 9) - 0.5) * 20);
        const n = i++, ring = n < 6 ? 0 : n < 14 ? 1 : 2, a = n * 2.39996 + 0.25 * Math.sin(t * 0.7 + n), r = [3.1, 5.9, 8.6][ring] + 0.35 * Math.sin(t * 2.1 + n * 1.7);
        s.move(p, [h.x + Math.cos(a) * r, h.y + Math.sin(a) * r], true);
        s.act(p, Act.Party); turn(p, [h.x, h.y]);
      }
      for (const p of L) if (p.on) {
        const to: [number, number] = [p.x + p.vx * 0.5, p.y + p.vy * 0.5];
        s.move(p, Math.hypot(p.vx, p.vy) > 4 ? to : undefined); s.act(p, Act.Slump);
        // (not in the middle of it: round the outside of them, and slowly away up the ice)
        const by = Math.hypot(p.x - h.x, p.y - h.y), e = this.end, rim = 38 * Math.sign(p.y - h.y || 1);
        if (by < 20) s.move(p, [h.x + ((p.x - h.x) / (by || 1)) * 27 - e * 6, Math.max(-38, Math.min(38, h.y + ((p.y - h.y) / (by || 1)) * 27))]);
        else if (t > 5 && (p.x - h.x) * e > -22) s.move(p, [h.x - e * 30, Math.abs(p.y - h.y) < 18 && (p.x - h.x) * e > -8 ? rim : p.y], false, this.start + 15);
        else if (t > 9 && p.x * e > -14) s.move(p, [-e * (16 + 22 * hash(p.role + 4)), p.y], false, this.start + CUP.line + 1);
      }
      return;
    }

    if (t < CUP.met) {
      const n = Math.max(this.lined.w.length, this.lined.l.length), back = HEAD + GAP * (n - 1), gone = Math.max(0, t - CUP.meet) * (back / (CUP.met - CUP.meet - 0.6));
      const file = (men: T[], sign: 1 | -1, side: "home" | "away") => men.forEach((p, i) => {
        const late = (i % 10) * 0.16;
        if (!p.on && t < CUP.line + late) return;
        s.comeOn(p, side, (hash(p.role + 9) - 0.5) * 20);
        // the winners wait on the +x side and go -x; the losers the other way round (right hands on the inside)
        const u = HEAD + GAP * i - gone - (t >= CUP.meet ? 1.4 : 0);
        const at = u >= 0 ? inLine(u) : ((q): [number, number] => [-q[0], q[1]])(inLine(-u));
        s.move(p, [at[0] * sign, at[1] * sign], false);
        s.act(p, Act.Shake); // (his hand comes out as somebody gets to him: the picture sees to that)
        turn(p, [p.x - sign * 10, p.y]);
      });
      file(this.lined.w, this.end, this.winner); file(this.lined.l, this.end === 1 ? -1 : 1, this.winner === "home" ? "away" : "home");
      return;
    }

    // the losers go off
    for (const p of L) { if (p.on && !p.leaving && t > CUP.met + hash(p.role) * 0.5) p.leaving = "bench"; s.move(p, undefined); if (!p.leaving) s.act(p, Act.Slump); }

    if (t < CUP.photo) {
      const has = this.cupAt(now), carrier = has != null && has >= 0 ? this.hands.find((p) => p.role === has) : undefined;
      const watch: [number, number] = carrier ? [carrier.x, carrier.y] : [0, -4];
      const rest = this.crew.filter((p) => !this.hands.includes(p) || p !== this.hands[0]);
      this.crew.forEach((p) => {
        const k = this.hands.indexOf(p);
        // on his way to it, with it, or handing it on
        if (k === 0 && t >= CUP.take && t < CUP.laps[0]) { s.move(p, [0, -0.6], false, this.start + CUP.lift - 0.8); if (t >= CUP.lift) { s.act(p, Act.Lift); } if (Math.hypot(p.vx, p.vy) < 3) p.h = -90; return; }
        const before = k > 0 ? CUP.laps[k - 1] + CUP.lap : -1, after = k >= 0 && k < this.hands.length - 1 ? CUP.laps[k] + CUP.lap : -1;
        const round = k >= 0 ? this.lap(k, t) : undefined;
        if (round) { s.move(p, this.lap(k, Math.min(CUP.laps[k] + CUP.lap, t + 0.35)), true); s.act(p, Act.Lift); return; }
        if (k >= 0 && carrier === p) { const at: [number, number] = after > 0 && t >= after - 0.1 ? [-1.35, 1.5] : [0, 1.5]; s.move(p, at); s.act(p, Act.Lift); const o = this.hands[k + 1]; if (o && after > 0 && t >= after) turn(p, [o.x, o.y]); else if (Math.hypot(p.vx, p.vy) < 3) p.h = -90; return; }
        if (k > 0 && t >= before - 2.6 && t < before + CUP.hand) { s.move(p, [1.35, 1.5], false, this.start + before); turn(p, [-2, 1.5]); s.act(p, t > before - 1 ? Act.Party : Act.Glide); return; }
        // everyone else round it in two rows, open on the side the camera's on
        const i = rest.indexOf(p), row = i % 2, n = Math.ceil(rest.length / 2), j = i < 0 ? n - 1 : (i - row) / 2;
        const a = ((24 + (132 * (j + (row ? 0.5 : 0))) / Math.max(1, n - 0.5)) * Math.PI) / 180, r = row ? 18.5 : 14.2;
        const by = t < CUP.table + 1 && L.some((l) => l.on && Math.hypot(l.x - p.x, l.y - p.y) < 8 && Math.abs(l.y) < 39); // (letting the last of the others by, on their way off)
        s.move(p, by ? undefined : [Math.cos(a) * r, 2.5 + Math.sin(a) * r], false, this.start + CUP.table + 2.5); turn(p, watch);
        s.act(p, t >= CUP.lift + 0.4 && (t < CUP.laps[0] + 3 || hash(p.role + Math.floor(t / 3.5) * 13) < 0.55) ? Act.Party : Act.Glide);
      });
      return;
    }

    // the picture: a row down on one knee round it, the rest standing behind them
    const order = [this.hands[0], ...this.crew.filter((p) => p !== this.hands[0])], front = Math.min(8, Math.floor(order.length / 2));
    order.forEach((p, i) => {
      const low = i < front, n = low ? front : order.length - front, j = low ? i : i - front;
      // (the captain in the middle; then one each side of him, and so on out)
      const slot = (j % 2 ? 1 : -1) * Math.ceil(j / 2) + (low ? 0 : 0.5), wide = low ? 3.5 : 24 / Math.max(6, n - 1);
      const at: [number, number] = [slot * wide + (low ? 1.2 : 0), low ? -5 + Math.abs(slot) * 0.28 : -1.6 + (j % 2) * 0.3];
      s.move(p, at, false, this.start + CUP.posed - 1.2);
      const there = Math.hypot(p.x - at[0], p.y - at[1]) < 1.5 && Math.hypot(p.vx, p.vy) < 3;
      if (there) p.h = -90 - slot * 1.5;
      s.act(p, !there ? Act.Glide : low ? Act.Kneel : Act.Pose);
    });
  }
}
