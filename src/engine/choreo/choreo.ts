/**
 * The position layer for the 3D match view: turns a game's event stream into
 * where every skater, both goalies, the four officials and the puck are, ten
 * times a game-second, with what each is doing (skating, shooting, passing,
 * checking, saving, taking a faceoff, heading to the bench or the box).
 *
 * The game engine simulates possessions, not positions, so this fills in the
 * movement the way a broadcast would show it:
 *  - The puck is a thing on the ice: carried on a stick, passed or shot
 *    through the air, or loose, sliding and coming off the boards (round the
 *    corners). Nobody gets it without skating to it: a possession starts with
 *    its nearest man going for the puck (the taker of a takeaway skates in and
 *    lifts it off the carrier's stick; a puck given away is shot around the
 *    boards or a pass goes astray), a won faceoff goes back to a defenceman.
 *  - Each possession is a rush up ice (when it was won in open play), a
 *    carry-in or a dump-in (forecheckers chase it into the corner and win a
 *    battle for it along the boards), then play in the offensive zone. A rush
 *    with no shot coming doesn't drive the net: it pulls up wide.
 *  - The man with the puck reads the ice (`route`): of the ways he could skate
 *    he takes the one with the most room, help nearby and the least of a turn,
 *    and he keeps out of the prime scoring area (`house`) unless the engine
 *    has a shot coming. He keeps it a second or two and there's a reason when
 *    he moves it (`read`, `touch`; `reason` says it in words): pressed, to
 *    the most open man with a clear lane; a man free in a better spot; hounded
 *    with nobody open, off the boards to where a mate gets there first. Some
 *    are poked away or broken up: the club the engine says has the puck wins
 *    it back, often after a battle on the wall. When the engine's shot comes
 *    he gets it to the shooter as soon as that man is at his spot and open (a
 *    catch-and-shoot); the shooter with the puck takes it there himself. A tip
 *    is a point shot redirected by the man in front. How open the shooter is
 *    follows the engine's danger: on a good chance his man is beaten, on a
 *    middling one there's a stick in the lane, on a poor one he shoots through
 *    traffic.
 *  - The puck has to be over the line in time for the shooter to get to where
 *    the engine has him shoot from (`inBy`): coming up ice he times his run at
 *    the line to it, onside, and if the man with it won't be there he's sprung
 *    with a pass. The man who gets the second chance goes in with him.
 *  - Shots: a save the goalie covers stays in his glove; the rest kick out as
 *    rebounds (to the man who takes the rebound shot, when there is one); a
 *    shot wide rims round the boards behind the net; a blocked one comes off
 *    the defender who stepped into the lane (the one the engine names).
 *  - Hits: the hitter skates at the man the engine says he hit and knocks him
 *    off his line.
 *  - The other attackers have jobs that follow the puck (`deal`): in front of
 *    the net, near enough to help, high in case it comes back, the points;
 *    the lanes coming up ice. The jobs are dealt again when it changes hands,
 *    and round his place each man looks for open ice a pass could reach
 *    (`support`). On a point shot the net-front man screens the goalie.
 *  - The defenders take a man each, goal-side (`cover`): the nearest pressures
 *    the puck with his stick out, the others sag toward the net the farther
 *    it is from their man, a stick in the lane, and somebody's home in front.
 *    They see a pass a beat after it's made, and switch: whoever's nearest
 *    goes to it. Around the crease both sides battle for loose pucks.
 *  - The net is solid: skaters go round it and loose pucks come off it.
 *  - Goalies come out to cut down a long shot and back in on a close one,
 *    push across with a pass, set as the shot comes, react to every shot on
 *    goal (beaten or not) and go down on a loose puck in the crease; the
 *    referees and linesmen follow play along the boards and the blue lines.
 *  - Play stops the way it does on television: at a whistle (a frozen puck,
 *    icing, offside, a puck out of play, a penalty), a goal or the start of a
 *    period the game clock stops, and the show runs on through the dead time
 *    (`DEAD`): players coast to a stop (a goal's scorers celebrate), changes
 *    are made, everyone skates to his place at the right dot, a linesman
 *    fetches the puck and drops it. So the timeline runs on show time: game
 *    seconds plus every stoppage's dead time so far (`showTime`).
 *  - Shift changes skate to and from each club's bench, penalized players to
 *    the box.
 *  - A fight stops play: the two skate together (the willing man comes over
 *    the boards if he wasn't out there), the gloves and sticks come off, they
 *    circle each other trading punches with a fist in the other's sweater, the
 *    loser goes down, the linesmen step in and walk each to the box. Everyone
 *    else stands off to watch. A scrum after the whistle is shoving at the net
 *    until the officials break it up and the two go off for their minors.
 *  - Everyone skates within NHL limits (top speed by skating rating, about 26
 *    to 33 feet a second, with a limit on acceleration).
 *  - Teams switch ends each period (home attacks +x in the 1st, the 3rd and
 *    any odd-numbered overtime: a playoff game goes on until someone scores).
 *
 * It's deterministic (the same game always moves the same way) and streams:
 * `advanceTo(t)` returns the frames up to show-second t, so a long game never
 * has to be held in full. Coordinates are feet from centre ice: x along the
 * rink (goal lines at ±89), y across it (boards at ±42.5; the benches at +y,
 * opposite the main camera, the penalty boxes at -y).
 *
 * A shootout plays on show time after overtime's horn (`SHOOTOUT`): the skaters go to their benches and each goalie to
 * the net he defended in the third period (so the clubs shoot at opposite ends, as in the NHL). Then, one attempt at a
 * time, the shooter skates out to centre ice, an official sets the puck on the dot, and at the whistle he picks it up,
 * skates in and shoots or dekes (a snap shot from the slot, a deke to the backhand, or a shot fake and a deke) while
 * the goalie comes out to challenge and gives ground. The engine says only whether it went in: a save is caught or
 * kicked aside, a miss rings off the post or goes wide. The referee at that end fetches the puck back to the dot. At
 * the end the winners pour off their bench to their goalie.
 *
 * A penalty shot plays out in the stoppage it causes (`PS`): the fouled man breaks in alone with the man who fouls him
 * chasing from behind, is hooked or slashed down, and the whistle goes. Everyone else lines up in front of his bench (as
 * the rules have it), the referee takes the puck to centre ice, and the shooter goes in alone the way a shootout attempt
 * does. Then the stoppage goes on as after a goal or any other whistle, with the faceoff at centre after a goal or at a
 * dot in that end after a save.
 */
import type { GameEvent } from "../sim/events.ts";
import { NET_SPOTS, type NetSpot } from "../sim/net.ts";
import type { Position, TeamId } from "../types.ts";
import { CUP, CupShow, cupScorer, cupWonBy, type CupNight, type CupStage } from "./cup.ts";
import { PregameShow, introOrder, startersOf, type PregameTimes } from "./pregame.ts";

export const RINK = { halfLength: 100, halfWidth: 42.5, goalLine: 89, blueLine: 25, dotX: 69, dotY: 22 };
export const Act = { Glide: 0, Skate: 1, Shoot: 2, Pass: 3, Check: 4, Save: 5, Faceoff: 6, Bench: 7, Celebrate: 8, Box: 9, Fight: 10, Down: 11, Slap: 12, Tip: 13, Poke: 14, Lineup: 15, Hit: 16, Beaten: 17,
  // the officials' signals: a goal, an arm up (a delayed call, icing, offside), icing, offside, no goal; and what the penalty's for (SigBox: the rest)
  SigGoal: 18, SigArm: 19, SigIcing: 20, SigOffside: 21, SigWashout: 22, SigTrip: 23, SigHook: 24, SigSlash: 25, SigHigh: 26, SigHold: 27, SigInterfere: 28, SigRough: 29, SigCross: 30, SigBoard: 31, SigElbow: 32, SigBox: 33, Backhand: 34, Deke: 35, DekeR: 36, Scrum: 37, Shove: 38, Part: 39,
  // the Cup's been won (cup.ts): arms up and all over each other, gloves off; a hand out in the handshake line; the Cup over his head; beaten, bent over his stick; and for the picture, standing and down on one knee
  Party: 40, Shake: 41, Lift: 42, Slump: 43, Pose: 44, Kneel: 45 } as const; // (Scrum: a hold of a man after the whistle; Shove: giving him one; Part: a linesman getting in between. Deke: he sells it one way and pulls the puck across the other, to his left; DekeR: to his right. Lineup: closing on a man to hit him; Hit: the man who takes it; Beaten: a goalie going for one that gets by him)
export type Act = (typeof Act)[keyof typeof Act];
/** Where a slap shot meets the puck, from him: feet toward the net, and out to his stick side (ModelSkater.cs has the same). */
const STRIKE = [1.1, 3.3];
/** How a shot's taken: a slap shot, a tip, off the backhand, or a wrist or snap shot. */
const shotAct = (ty: string | undefined): Act => ty === "slap" ? Act.Slap : ty === "tip" || ty === "deflected" ? Act.Tip : ty === "backhand" ? Act.Backhand : Act.Shoot;
export interface Role { id: number; team: TeamId | "REF"; kind: "F" | "D" | "G" | "ref" | "lines"; pos?: Position; name: string; number?: number | null }
/** One moment: the puck (x, y, height) and every entity on the ice as [role index, x, y, heading in degrees, act]. `cut`: play stopped and everyone reset (a faceoff): no motion to blend across. */
/** `c` is the role carrying the puck (-1 when nobody has it: a pass or shot in flight, a loose puck). */
/** (b: the roles sat in a penalty box; g: the ones thrown out of the game. Left out when there's nobody.) */
export interface Frame { t: number; puck: [number, number, number]; p: number[]; c: number; cut?: true; b?: number[]; g?: number[]; n?: true /* it's in the net: a goal */; k?: number /* the Stanley Cup, once it's out: 1 on the ice for the picture, 2 on its table, or the role who has it + 3 */ }
export interface PlayerInfo { pos: Position; skating: number; name: string; number?: number | null }
export interface ChoreoSetup { home: TeamId; away: TeamId; events: readonly GameEvent[]; info: (id: number) => PlayerInfo | undefined; otLength?: number; cup?: CupNight /* a win tonight wins the Cup */; pregame?: PregameTimes | null /* the starters are introduced first: the timeline starts that far below 0 */ }

/**
 * The dead time the show plays out before a faceoff, in seconds (the game clock is stopped): a real stoppage runs
 * half a minute or more, so this is the broadcast's version of it, long enough to see the whistle, the changes and
 * the players skating to the dot. A goal's runs longest (the celebration, then the replay), a period's start is
 * short (the teams come out from their benches) plus the last period's highlights, a fight's or a scrum's in between.
 */
export const DEAD = { goal: 26, period: 9, whistle: 10, other: 12, fight: 46, scrum: 20 } as const;

/**
 * Replays: each shows the moment from `before` seconds ahead of it to `after` past it, in slow motion. A goal's plays
 * `goalAt` seconds into the stoppage after it (once the celebration has had its moment); a period's highlights (its
 * goals, then its best saves: `reelMax` at most) play one after another at the start of the next.
 */
export const REPLAY = { before: 4.2, after: 1.4, goalSpeed: 0.5, reelSpeed: 0.6, goalAt: 6, reelAt: 1.5, gap: 0.6, reelMax: 3 } as const;
/** How long one replay runs on the show's clock. */
export const replayLength = (speed: number) => (REPLAY.before + REPLAY.after) / speed;

/**
 * A penalty shot on show time, from the foul (the stoppage starts there): the shooter goes in alone at `go` and lets it
 * go at `release` (as long as a shootout attempt takes), and the rest come back on `back` seconds after.
 */
export const PS = { go: 9, release: 14.4, back: 2.4 } as const;

type PsShot = Extract<GameEvent, { type: "shot" | "goal" }>;
/** A penalty shot just before the faceoff at events[i]: the call and the shot (a goal or a save). */
export function penaltyShotAt(events: readonly GameEvent[], i: number): { pen: Extract<GameEvent, { type: "penalty" }>; shot: PsShot } | null {
  const c = events[i].clock;
  let shot: PsShot | undefined;
  for (let j = i - 1; j >= 0 && events[j].clock === c; j--) {
    const e = events[j];
    if (e.type === "faceoff") break;
    if ((e.type === "shot" || e.type === "goal") && e.penaltyShot) shot = e;
    else if (e.type === "penalty" && e.kind === "ps" && shot) return { pen: e, shot };
  }
  return null;
}

/** Each penalty shot's release on show time, by the shot's index in events (a reveal waits for it). */
export function penaltyShotTimes(events: readonly GameEvent[]): Map<number, number> {
  const out = new Map<number, number>();
  let dead = 0;
  events.forEach((e, i) => {
    if ((e.type === "shot" || e.type === "goal") && e.penaltyShot) out.set(i, e.clock + dead + PS.release);
    if (e.type === "faceoff") dead += deadBefore(events, i);
  });
  return out;
}

/** What stopped play before the faceoff at events[i]. */
export function stopCause(events: readonly GameEvent[], i: number): "goal" | "period" | "whistle" | "fight" | "scrum" | "other" {
  const b = brawlAt(events, i);
  if (b) return b.kind;
  const c = events[i].clock;
  for (let j = i - 1; j >= 0 && events[j].clock === c; j--) {
    const t = events[j].type;
    if (t === "goal") return "goal";
    if (t === "periodStart") return "period";
    if (t === "whistle") return "whistle";
  }
  return "other";
}

type PenaltyEvent = Extract<GameEvent, { type: "penalty" }>;
/** A fight (two fighting majors) or a scrum (matching minors after the whistle) just before the faceoff at events[i]: the penalties. */
export function brawlAt(events: readonly GameEvent[], i: number): { kind: "fight" | "scrum"; pens: PenaltyEvent[] } | null {
  const c = events[i].clock;
  const fights: PenaltyEvent[] = [], minors: PenaltyEvent[] = [];
  for (let j = i - 1; j >= 0 && events[j].clock === c; j--) {
    const e = events[j];
    if (e.type === "faceoff") break; // an earlier stoppage at the same moment
    if (e.type === "penalty" && e.kind === "fight") fights.unshift(e);
    else if (e.type === "penalty" && e.offsetting) minors.unshift(e);
  }
  if (fights.length >= 2) return { kind: "fight", pens: fights.slice(0, 2) };
  if (minors.length >= 2) return { kind: "scrum", pens: minors.slice(0, 2) };
  return null;
}

/** The moments worth showing again from the period before the one starting at events[i]: its goals, then its best saves. */
export function highlightsBefore(events: readonly GameEvent[], i: number): Extract<GameEvent, { type: "goal" | "shot" }>[] {
  const per = events[i].period - 1;
  if (per < 1) return [];
  const goals: Extract<GameEvent, { type: "goal" | "shot" }>[] = [], saves: Extract<GameEvent, { type: "goal" | "shot" }>[] = [];
  for (let j = i - 1; j >= 0 && events[j].period >= per; j--) {
    const e = events[j];
    if (e.period !== per) continue;
    if (e.type === "goal") goals.push(e);
    else if (e.type === "shot" && e.result === "save" && e.danger === "high") saves.push(e);
  }
  return [...goals, ...saves].slice(0, REPLAY.reelMax).sort((a, b) => a.clock - b.clock);
}

/** A timeout: how much longer it makes the stoppage, and how long before the drop they leave the benches for the faceoff. */
export const TIMEOUT = { extra: 20, back: 8.5 } as const;
/** The club whose timeout is taken before the faceoff at events[i]: called since the last one, at the first plain whistle or goal after it. */
export function timeoutAt(events: readonly GameEvent[], i: number): TeamId | null {
  const plain = (k: number) => stopCause(events, k) !== "period" && !brawlAt(events, k) && !penaltyShotAt(events, k);
  if (!plain(i)) return null;
  for (let j = i - 1; j >= 0; j--) {
    const e = events[j];
    if (e.type === "coach" && e.text === "calls a timeout") return e.team;
    if (e.type === "faceoff" && plain(j)) return null;
  }
  return null;
}
/** When a timeout's under way in a stoppage of this length, from its start: they're at the benches, and the graphic's up. */
export const timeoutFrom = (dead: number) => dead - TIMEOUT.extra - DEAD.whistle + 2;

/** The dead time before the faceoff at events[i], by what stopped play. */
export function deadBefore(events: readonly GameEvent[], i: number): number {
  const cause = stopCause(events, i);
  if (cause === "period") {
    const n = highlightsBefore(events, i).length;
    return DEAD.period + (n ? REPLAY.reelAt + n * (replayLength(REPLAY.reelSpeed) + REPLAY.gap) : 0);
  }
  return DEAD[cause] + (penaltyShotAt(events, i) ? PS.release : 0) + (timeoutAt(events, i) ? TIMEOUT.extra : 0); // (a penalty shot: the attempt first)
}

/** Every faceoff's dead time added up: how far the show runs past the game clock by the end. */
export function totalDead(events: readonly GameEvent[]): number {
  let d = 0;
  events.forEach((e, i) => { if (e.type === "faceoff") d += deadBefore(events, i); });
  return d;
}

/**
 * A shootout on show time (it starts at overtime's horn, after all the stoppages' dead time): the walk to the benches
 * and nets (`intro`), then each attempt in turn (`attempt` seconds: the whistle at `go`, the puck in or stopped at
 * `release`), then the winners' celebration (`outro`).
 */
export const SHOOTOUT = { intro: 16, attempt: 15, go: 3.4, release: 8.8, outro: 10 } as const;

/** The shootout in a game's events, if it went to one: the attempts' indexes and how long it runs on show time. */
export interface ShootoutPlan { attempts: number[]; length: number }
export function shootoutPlan(events: readonly GameEvent[]): ShootoutPlan | null {
  const attempts: number[] = [];
  events.forEach((e, i) => { if (e.type === "shootout") attempts.push(i); });
  return attempts.length ? { attempts, length: SHOOTOUT.intro + attempts.length * SHOOTOUT.attempt + SHOOTOUT.outro } : null;
}
/** When the shootout's attempt k is decided, in show seconds from the start of the shootout. */
export const shootoutDecided = (k: number) => SHOOTOUT.intro + k * SHOOTOUT.attempt + SHOOTOUT.release;
/** When the last of n attempts is over (the result is final), in show seconds from the start of the shootout. */
export const shootoutOver = (n: number) => SHOOTOUT.intro + n * SHOOTOUT.attempt;

const DT = 0.1;
const OUT_EVERY = 1; // a frame every step (10 a second)
const BENCH: Record<"home" | "away", [number, number]> = { home: [-17, 44], away: [17, 44] };
const DOOR = 2.6; // how far apart men go over the boards
const BOX: Record<"home" | "away", [number, number]> = { home: [-8, -44], away: [8, -44] };
const REFS: Role[] = [
  { id: -1, team: "REF", kind: "ref", name: "Referee" }, { id: -2, team: "REF", kind: "ref", name: "Referee" },
  { id: -3, team: "REF", kind: "lines", name: "Linesman" }, { id: -4, team: "REF", kind: "lines", name: "Linesman" },
];

/** An official's signal: who, what and when, and the spot he turns to face for it (without one he's still in the play). */
interface Signal { p: Ent; act: Act; from: number; until: number; face?: [number, number] }
/** The sign for a penalty. */
const SIGN: Record<string, Act> = { Tripping: Act.SigTrip, Hooking: Act.SigHook, Slashing: Act.SigSlash, "High-sticking": Act.SigHigh, Holding: Act.SigHold, "Holding the stick": Act.SigHold, Interference: Act.SigInterfere, "Goaltender interference": Act.SigInterfere, Roughing: Act.SigRough, "Cross-checking": Act.SigCross, Boarding: Act.SigBoard, Charging: Act.SigBoard, Elbowing: Act.SigElbow };
/** How long a man's down when he falls: down, a slide, and up on one knee (ModelSkater gets him the rest of the way up). */
const DOWN = 2;
/** The fouls that put a man on the ice: a trip always, a shove from behind, the odd hook. */
const felled = (e: PenaltyEvent) => e.drawnBy != null && !e.offsetting && e.kind !== "bench" && e.kind !== "ps" && e.kind !== "awarded" && e.kind !== "fight"
  && (["Tripping", "Boarding", "Cross-checking", "Charging", "Illegal check to the head"].includes(e.infraction) || (["Hooking", "Interference"].includes(e.infraction) && hash(e.clock + e.offender) < 0.4));
const ROOM = 3, BODY = 2.2; // how wide a berth a goalie gets, and how close anybody can be to him (ft, centre to centre)
const SECOND = 0.75; // from a shot to the second chance off its save (longer for a man following up his own shot from further out)
const ARM_UP = 2.2; // how long the referee's arm is up before the whistle, a penalty on the way
interface Ent { x0: number; y0: number; role: number; x: number; y: number; vx: number; vy: number; h: number; act: Act; vmax: number; on: boolean; leaving: "bench" | "box" | null; side: "home" | "away" | "ref" }
interface Plan {
  team: "home" | "away"; start: number; end: number; rush: boolean;
  touches: { t: number; id: number }[]; // who's meant to have the puck from when (passes go to them)
  ti: number; // the next touch to play
  rebs: { t: number; id: number; x: number; y: number }[]; // the second chances off that shot: who gets each, and where
  pin?: boolean; // they don't get it out of their own end: it's turned over there, and a shot comes straight back
  shot?: { t: number; id: number; x: number; y: number; result: "goal" | "save" | "miss" | "block"; danger: "low" | "med" | "high"; kind: "shot" | "slap" | "tip"; one?: boolean /* a one-timer, if the pass is there for it */; one0?: number /* when the man with it was last waiting to feed him for it */ };
  held: number; // when the man with it got it
  maxHold: number; // how long he'll keep it with nothing on before he resets it
  entry: "rush" | "carry" | "dump" | "zone"; // how the puck gets into the zone (zone: it's there already)
  got: number | null; // when one of them got the puck (null: still going for it)
  g0: [number, number]; // where he got it
  setAt: number | null; // when the set play in the zone began
  dumped: boolean; // the dump-in is away (the forecheckers go after it)
  chaser: number | null; // who's going for a loose puck
  taker?: number; // a takeaway: who lifts it off the carrier's stick
  ps?: { t: number; id: number; fouler: number }; // it ends in a penalty shot (or an awarded goal): the foul, the man fouled, the man who fouls him
}

/** Where the man with the puck is taking it: the spot, his top pace on the way, and the reason (what a viewer would say he's doing). */
interface Route { x: number; y: number; pace: number; why: string }

/** A job's place without the puck, in the attacked end's frame: feet up ice (from the puck if rel, up the wall ahead of it if wall) and across. */
interface Spot { a: number; b: number; rel?: boolean; wall?: boolean }

/** The prime scoring area, in the attacked end's frame: from the posts out to the dots, up to the top of the circles (a couple of feet to spare). */
const house = (u: number, v: number) => u > 52 && u < 91 && Math.abs(v) < (u <= 69 ? 24 : 24 - ((u - 69) / 20) * 17);

/** Feet: the rink's boards, with corners rounded at 28 feet. */
const CORNER = 28;
/** A point kept inside the boards (by `m` feet). */
function inRink(x: number, y: number, m: number): [number, number] {
  const hx = RINK.halfLength - m, hy = RINK.halfWidth - m, r = CORNER - m;
  x = clamp(x, -hx, hx); y = clamp(y, -hy, hy);
  const cx = RINK.halfLength - CORNER, cy = RINK.halfWidth - CORNER;
  const dx = Math.abs(x) - cx, dy = Math.abs(y) - cy;
  if (dx > 0 && dy > 0) {
    const d = Math.hypot(dx, dy);
    if (d > r) { x = Math.sign(x) * (cx + (dx / d) * r); y = Math.sign(y) * (cy + (dy / d) * r); }
  }
  return [x, y];
}

/**
 * A man on his way off, after a step: the boards stop him like anybody else (they take what he had going into them, and
 * he slides along them), right up to them only in front of the spot where he goes over or through the door (`dest`).
 */
function headOff(p: Ent, dest: [number, number]) {
  const m = clamp(0.5 + (Math.abs(p.x - dest[0]) - 2.5) / 5, 0.5, 1.5);
  const [x, y] = inRink(p.x, p.y, m), nx = x - p.x, ny = y - p.y, q = Math.hypot(nx, ny);
  if (q < 1e-9) return;
  const into = Math.min(0, (p.vx * nx + p.vy * ny) / q);
  p.vx -= (into * nx) / q; p.vy -= (into * ny) / q;
  p.x = x; p.y = y;
}

/** How long a skater takes to get to a spot, in seconds, with the way he's going now (he has to turn round first if it's behind him). */
function reach(p: Ent, x: number, y: number): number {
  const X = x - p.x, Y = y - p.y, q = Math.sqrt(X * X + Y * Y);
  if (q < 2.4) return 0;
  // the least time in which he can make up the ground between where he'd coast to and the spot
  let t = q / 30;
  for (; t < 6; t += 0.1) { const a = X - p.vx * t, b = Y - p.vy * t, r = 9 * t * t + 2; if (a * a + b * b <= r * r) break; }
  return t;
}

/** The net is solid: a point inside its frame is moved out to the nearest side of it (by `m` feet), or null if it's clear of it. */
function offNet(x: number, y: number, m: number): [number, number] | null {
  const u = Math.abs(x), s = Math.sign(x), a = RINK.goalLine - m, b = RINK.goalLine + 3.4 + m, w = 3 + m;
  if (u <= a || u >= b || Math.abs(y) >= w) return null;
  const front = u - a, back = b - u, side = w - Math.abs(y);
  return side <= front && side <= back ? [x, (y >= 0 ? 1 : -1) * w] : front < back ? [s * a, y] : [s * b, y];
}

/** Whether the straight way between two spots goes through the net (its frame and some room round it: the same box as NET_WAY's corners). */
const NET_BOX = [RINK.goalLine - 1, RINK.goalLine + 4.4, 4.2] as const;
function throughNet(x0: number, y0: number, x1: number, y1: number, s: number): boolean {
  const u0 = x0 * s, du = x1 * s - u0, dv = y1 - y0; let a = 0, b = 1;
  for (const [p, d, lo, hi] of [[u0, du, NET_BOX[0], NET_BOX[1]], [y0, dv, -NET_BOX[2], NET_BOX[2]]]) {
    if (Math.abs(d) < 1e-9) { if (p <= lo || p >= hi) return false; continue; }
    const k0 = (lo - p) / d, k1 = (hi - p) / d; a = Math.max(a, Math.min(k0, k1)); b = Math.min(b, Math.max(k0, k1));
  }
  return b - a > 1e-6;
}
/** How far along the way from one spot to another (0 to 1) a puck on the ice hits the net's frame, or null if it's clear. */
function netOnWay(x0: number, y0: number, x1: number, y1: number): number | null {
  if (Math.max(Math.abs(x0), Math.abs(x1)) < RINK.goalLine - 1) return null;
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.4);
  for (let i = 1; i <= n; i++) if (offNet(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, 0.15)) return (i - 1) / n;
  return null;
}
/** Which way a puck comes off the net it's just met, going (vx, vy): off the side of it, or off the front or back. */
function offFrame(x: number, y: number, vx: number, vy: number): [number, number] {
  const q = Math.hypot(vx, vy) || 1, inside = offNet(x + (vx / q) * 0.5, y + (vy / q) * 0.5, 0.15);
  return inside && Math.abs(inside[0] - x - (vx / q) * 0.5) < 1e-6 ? [vx * 0.5, vy * -0.3] : [vx * -0.3, vy * 0.5];
}

/** A stoppage being played out: from the whistle (`start`) to the drop of the puck (`drop`). */
interface Stop {
  start: number; drop: number; form: number; // form: when everyone heads for his faceoff place
  cause: "goal" | "period" | "whistle" | "fight" | "scrum" | "other"; reason?: string; by?: "home" | "away";
  zone: "DZ" | "NZ" | "OZ"; winner: "home" | "away"; taker: number;
  fx: number; fy: number; // the dot
  scorer?: number; linesman: number; fetched: boolean;
  relay?: number; // the other linesman, when it's he who gets the puck (it's a long way off) and throws it to the one at the dot
  toss?: [number, number, number, number]; // where he let go of it for the drop, and how long it takes to get there
  brawl?: Brawl;
  ps?: PsPlay;
  timeout?: true; // both clubs go to their benches first
  cheer?: { spot: [number, number]; ring: Map<Ent, number> }; // a goal: where the scorer glides to, and the side of him each of the others gets to (an angle)
}

/** A penalty shot being played out at a stoppage: the attempt (run as a shootout attempt is), until it hands back to the stoppage. */
interface PsPlay { a: SoAttempt; so: SoState; fouler: Ent | null; until: number; done: boolean }

/** A scrum: how far apart its pairs are (ft), how often one of them gives a shove (s), and how long they're held apart at the end. */
const KNOT = 3.7, SHOVE = 1.25, PARTED = 1.5;
const smooth = (u: number) => { const k = clamp(u, 0, 1); return k * k * (3 - 2 * k); };

/** A fight or a scrum being played out at a stoppage. */
interface Brawl {
  kind: "fight" | "scrum";
  men: Ent[]; // a fight: the two fighters; a scrum: in pairs, who's got hold of whom: the two penalized, then their teammates
  side: number; // a scrum: which side of the first pair the others are on (away from the net)
  pen: Ent[]; // who goes to the box
  spot: [number, number]; // where it happens
  ang: number; // the line between them (radians)
  t0: number; t1: number; // fists (or shoving) from t0 to t1
  loser?: Ent;
  sent: boolean; // off to the box
  fetchFrom: number; // when a linesman can go for the puck
}

type SoEvent = Extract<GameEvent, { type: "shootout" }>;
/** One shootout attempt as the timeline plays it. Points are in the shooter's frame: the net he shoots at is at +x. */
interface SoAttempt {
  e: SoEvent; start: number; // when it begins on show time
  side: "home" | "away"; d: number; // d: the end he shoots at (+1: +x)
  shooter: Ent; goalie: Ent | null;
  move: "snap" | "deke" | "fake"; s: number; // s: the lane he comes down (+1: to his left)
  stop: "catch" | "kick" | "post" | "wide"; // how it's kept out (when it is)
  segs: { u0: number; u1: number; p: [number, number][] }[]; // his path from the dot, u over go..release (u = f^1.35: he builds up speed)
  target: [number, number, number]; // where the puck goes
  speed: number; // how hard it's let go (feet a second)
  away?: [number, number]; // a puck that comes off the goalie, the post or the boards: how it slides away
  fakeAt?: number;
  from?: [number, number]; // where he was at the whistle
}
interface SoState {
  attempts: SoAttempt[];
  goalies: Record<"home" | "away", Ent | null>;
  puck: "rest" | "stick" | "flight" | "slide" | "net" | "held" | "hand" | "toss";
  v: [number, number]; // a sliding puck
  flight: { from: [number, number, number]; to: [number, number, number]; t0: number; t1: number; arc: number; then: "net" | "held" | "slide"; v: [number, number] } | null;
  holder: Ent | null; // the goalie who covered it, the official carrying it
  fetcher: Ent | null; fetched: number; // the official sent for the puck; the attempt he fetched it after (-1: the one from overtime)
  toss: { from: [number, number]; t0: number } | null;
  winner: "home" | "away";
}
const FACE = 2.9; // how far each centre stands from the dot
const SO_BASE: [number, number][] = [[86, -32], [-86, -32], [-4, -40], [4, 40]]; // the referees at the goal lines, the linesmen at centre

const hash = (n: number) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Choreographer {
  readonly roles: Role[] = [...REFS];
  private index = new Map<number, number>(); // player id -> role index
  private ents: Ent[] = [];
  private t = 0;
  private ev = 0; // next event to apply
  private onIce: Record<"home" | "away", number[]> = { home: [], away: [] };
  private goalie: Record<"home" | "away", number | null> = { home: null, away: null };
  private plan: Plan | null = null;
  private flight: { from: [number, number]; to: [number, number, number]; t0: number; t1: number; hold?: number; z?: number /* how high it starts */; shot?: true; then?: { vx: number; vy: number; rim?: true }; next?: [number, number]; due?: number /* when it's shot from there */; goal?: "home" | "away"; who?: Ent /* a pass: the man it's for */; one?: true /* for a one-timer: it's hit as it gets to him */ } | null = null;
  private puck: [number, number, number] = [0, 0, 0];
  private carry = -1; // the role with the puck on his stick
  private has: Ent | null = null; // who has it
  private loose: { vx: number; vy: number; drag?: number /* feet a second lost each second (a chip that dies on the wall) */; rim?: true /* fired in along the boards: it goes round them, and doesn't come back out in front */ } | null = null; // sliding free (off the boards, round the corners)
  private battle = 0; // seconds of a fight for a loose puck along the boards
  private lastDrop = -9; // when the last faceoff was dropped
  private drawAt = -9; // when the winner's stick gets it out of there: till then it's under both of theirs
  private dropper: [number, number] = [-1, 1]; // the linesman who dropped it, and which side of the dot he's on
  private hitQ: { at: number; by: number; on: number; big?: true; done: boolean }[] = [];
  /** What the timeline has shown so far (for the checks). */
  /** Who has which job without the puck, and where each has found open ice for now (support). */
  private jobs: { key: string; at: number; c: number; of: Map<Ent, Spot> } | null = null;
  private spots = new Map<Ent, { x: number; y: number; until: number }>();
  private strong = 1;
  /** Each defender's man, and the man they take to have the puck (they notice a change a beat late) (cover). */
  private guards = new Map<Ent, Ent>();
  private watch: { plan: number; man: Ent | null; next: Ent | null; by: number; at: number; n: number } = { plan: NaN, man: null, next: null, by: 0, at: -1, n: 0 };
  /** Why the last man moved it (until the next one has it). */
  private said: string | null = null;
  /** How long the battle for a loose puck will go on (0: none yet). */
  private fight = 0;
  private wait: Route | null = null; // holding up outside the line for his mates to clear it
  /** The way the man with the puck has chosen to go, and until when he keeps to it. */
  private going: (Route & { who: Ent; at: number; until: number }) | null = null;
  readonly tally = { hits: 0, landed: 0, dumps: 0, battles: 0, steals: 0, rebounds: 0, rims: 0, blocks: 0, passes: 0, chips: 0, broken: 0 };
  private faceoffUntil = -1;
  private stop: Stop | null = null;
  readonly brawls: { kind: "fight" | "scrum"; ids: number[]; t0: number; t1: number }[] = []; // what the timeline has shown (for the checks)
  private period = 1;
  // the events in show order (the changes made at a stoppage moved ahead of its faceoff), and when each happens on show time
  private evs: GameEvent[] = [];
  private showT: number[] = [];
  private stopAt = new Map<GameEvent, number>(); // a faceoff -> when its stoppage starts
  private deadSum = 0;
  private showOf = new Map<GameEvent, number>();
  private centres = new Set<Ent>();
  private launches: { at: number; e: Extract<GameEvent, { type: "shot" | "goal" }>; whistle?: string }[] = [];
  private flightEnd = -1;
  private cutNext = false;
  private netted = false; // a goal's puck, in the net (any other stays out of it)
  private serving = new Map<Ent, { side: "home" | "away"; end: number; minor: boolean; double: boolean; from: number }>(); // who's in the box (or on his way), till when on the game clock, and not before when on the show's
  private held: Extract<GameEvent, { type: "lineChange" }>[] = []; // changes waiting for a goal's celebration to end
  private gone: number[] = []; // thrown out of the game (roles)
  private lag = 0; private stopClock = Infinity; // the show's clock less the game's, and the game's while play's stopped
  private signals: Signal[] = [];
  private deked = 0; // no more dekes till then
  private tipAt: { p: Ent; h: number; until: number } | null = null; // a shot on its way to the man in front, to be tipped: which way he's stood for it
  private tipping(p: Ent, now: number) { return this.tipAt?.p === p && now <= this.tipAt.until; }
  private fallen = new Map<Ent, number>(); // the men down on the ice, and till when: they slide, and nothing else moves them
  private foul: { e: PenaltyEvent; at: number; done: boolean } | null = null; // the next one that'll put a man down
  private armed: { e: GameEvent; p: Ent } | null = null; // the referee with his arm up, and what for
  private acts = new Map<number, { act: Act; until: number }>();
  private end = 0;
  private seen = 0; // events looked at for the end of the timeline
  private lastShow = 0;
  private over = false;
  // the shootout: its attempts, when it starts on show time, and how it's going
  private so: Extract<GameEvent, { type: "shootout" }>[] = [];
  private soStart: number | null = null;
  private soState: SoState | null = null;
  // the Cup: when it was won on show time, and what comes after
  private cupFrom: number | null = null;
  private show: CupShow<Ent> | null = null;
  private intro: PregameShow<Ent> | null = null; // the pre-game show, before 0
  /** The Cup, once the celebration's been worked out: when it was won (show time), who by, and who it's about: the man they all go to, whose hands it goes to in order, and the other side's captain. */
  get cup(): { from: number; team: "home" | "away"; hero: number; hands: number[]; beaten: number } | null {
    const c = this.show, id = (p: Ent | undefined) => (p ? this.roles[p.role].id : -1);
    return c && { from: c.start, team: c.winner, hero: id(c.hero), hands: c.hands.map(id), beaten: id(c.first) };
  }

  constructor(private s: ChoreoSetup) {
    REFS.forEach((_r, i) => this.ents.push({ role: i, x: [30, -30, 25, -25][i], y: [-39, 39, -39.6, 39.6][i], vx: 0, vy: 0, h: 0, act: Act.Glide, vmax: 24, on: true, leaving: null, x0: NaN, y0: NaN, side: "ref" }));
    if (s.pregame) this.t = -s.pregame.length;
    this.refreshEnd();
  }

  /** How far the events go: a live game's grow as it's played (the timeline stays a moment behind them until the game ends). */
  private refreshEnd() {
    const raw = this.s.events;
    for (let i = this.seen; i < raw.length; i++) {
      const e = raw[i];
      if (e.type === "gameEnd") this.over = true;
      let at = e.clock + this.deadSum;
      if ((e.type === "shot" || e.type === "goal") && e.penaltyShot) at += PS.release; // (the attempt plays in the stoppage)
      else if (e.type === "shot") {
        // a shot with a second chance off it (the game has them at one moment) goes in a beat early: time for the save, and for the puck to get out to the next man
        let n = 0, off = e.shooter, ox = Math.max(e.x ?? 60, RINK.blueLine + 3.5), oy = e.y ?? 0;
        for (let j = i + 1; j < raw.length && raw[j].clock === e.clock; j++) { const r = raw[j]; if ((r.type === "shot" || r.type === "goal") && r.rebound) { const who = r.type === "goal" ? r.scorer : r.shooter; n += who === off ? clamp(Math.hypot((r.x ?? 80) - ox, (r.y ?? 0) - oy) / 24 + 0.4, SECOND, 2.3) : SECOND; off = who; ox = r.x ?? 80; oy = r.y ?? 0; } else if (r.type === "faceoff" || r.type === "possession") break; }
        if (n) at = Math.max(at - n, this.showT.length ? this.showT[this.showT.length - 1] : 0);
      }
      if (e.type === "shootout") {
        this.soStart ??= at;
        at = this.soStart + shootoutDecided(this.so.length);
        this.so.push(e);
      } else if (e.type === "gameEnd" && this.soStart != null) {
        at = this.soStart + shootoutOver(this.so.length);
        this.lastShow = Math.max(this.lastShow, at + SHOOTOUT.outro);
      }
      if (e.type === "gameEnd" && cupWonBy(raw, this.s.cup)) { this.cupFrom = at; this.lastShow = Math.max(this.lastShow, at + CUP.length); }
      if (e.type === "faceoff") {
        const dead = deadBefore(raw, i);
        this.stopAt.set(e, at);
        this.deadSum += dead;
        at += dead;
      }
      // a change at a stoppage is made before the faceoff, not just after the puck drops
      if (e.type === "lineChange") {
        // (everyone who'll play is known from the start: the picture has him on the bench till then)
        for (const id of [...(e.ids ?? []), ...(e.goalie != null ? [e.goalie] : [])]) this.roleOf(id, this.sideOf(e.team));
        let k = this.evs.length - 1;
        while (k >= this.ev && this.evs[k].type === "lineChange" && this.evs[k].clock === e.clock) k--;
        const f = this.evs[k];
        if (k >= this.ev && f && f.type === "faceoff" && f.clock === e.clock) {
          const st = this.stopAt.get(f)!;
          const t = st + Math.min(2.5, (this.showT[k] - st) * 0.25);
          this.evs.splice(k, 0, e); this.showT.splice(k, 0, t); this.showOf.set(e, t);
          continue;
        }
      }
      this.evs.push(e); this.showT.push(at); this.showOf.set(e, at);
      if (e.type !== "shootout") this.lastShow = Math.max(this.lastShow, at);
    }
    this.seen = raw.length;
    this.end = this.over ? this.lastShow + 2 : Math.max(this.end, this.lastShow - (raw[raw.length - 1]?.type === "periodEnd" ? 0 : 1)); // (right to the horn, which nothing comes before) // a moment past the last play once it's over, so a winner at the horn reaches the net
  }

  /** Show seconds the timeline covers (regulation and overtime, with every stoppage's dead time). */
  get length() { return this.end; }
  /** How far it has been worked out: in a live game that can be short of what was asked for, as the events aren't there yet. */
  get made() { return this.t; }
  /** When an event happens on the show's clock (undefined until the timeline has seen it). */
  showTime(e: GameEvent): number | undefined { return this.showOf.get(e); }

  private sideOf(team: TeamId): "home" | "away" { return team === this.s.home ? "home" : "away"; }
  /** Which way a side attacks in a period: home +x in the 1st and 3rd, -x in the 2nd and overtime. */
  private dir(side: "home" | "away", period: number) { const homeDir = period % 2 === 1 ? 1 : -1; return side === "home" ? homeDir : -homeDir; }

  private roleOf(id: number, side: "home" | "away"): number {
    let i = this.index.get(id);
    if (i != null) return i;
    const info = this.s.info(id);
    const goalie = info?.pos === "G";
    this.roles.push({ id, team: side === "home" ? this.s.home : this.s.away, kind: goalie ? "G" : info?.pos === "D" ? "D" : "F", pos: info?.pos, name: info?.name ?? `#${id}`, number: info?.number ?? null });
    i = this.roles.length - 1;
    this.index.set(id, i);
    const [bx, by] = BENCH[side];
    const vmax = goalie ? 14 : 24 + clamp(((info?.skating ?? 70) - 50) / 40, 0, 1) * 9; // 24 to 33 ft/s by skating
    this.ents.push({ role: i, x: bx, y: by, vx: 0, vy: 0, h: 270, act: Act.Glide, vmax, on: false, leaving: null, x0: NaN, y0: NaN, side });
    return i;
  }
  private ent(id: number) { const i = this.index.get(id); return i != null ? this.ents[i] : undefined; }

  /** Frames from where the timeline is now up to game-second `t`. */
  advanceTo(t: number): Frame[] {
    this.refreshEnd();
    const out: Frame[] = [];
    const stop = Math.min(t, this.end);
    let n = 0;
    while (this.t < stop - 1e-9) {
      if (this.t < -1e-9) this.stepPregame(this.t); else
      if (this.soStart != null && this.t >= this.soStart - 1e-9) this.stepShootout(this.t);
      else if (this.cupFrom != null && this.t >= this.cupFrom + CUP.mob - 1e-9) this.stepCup(this.t);
      else {
        this.applyEvents(this.t);
        if (this.stop?.ps && !this.stop.ps.done) this.stepPenaltyShot(this.t, this.stop);
        else this.step(this.t);
      }
      if (n++ % OUT_EVERY === 0) out.push(this.frame());
      this.t = Math.round((this.t + DT) * 1000) / 1000;
    }
    return out;
  }

  private frame(): Frame {
    const p: number[] = [];
    for (const e of this.ents) {
      if (!e.on) continue;
      p.push(e.role, Math.round(e.x * 10) / 10, Math.round(e.y * 10) / 10, Math.round(e.h), e.act);
    }
    const f: Frame = { t: this.t, puck: [Math.round(this.puck[0] * 10) / 10, Math.round(this.puck[1] * 10) / 10, Math.round(this.puck[2] * 10) / 10], p, c: this.carry };
    if (this.cutNext) { f.cut = true; this.cutNext = false; }
    const sat = [...this.serving.keys()].filter((e) => !e.on).map((e) => e.role);
    if (sat.length) f.b = sat;
    if (this.gone.length) f.g = [...this.gone];
    if (this.scored()) f.n = true;
    const k = this.show?.cupAt(this.t);
    if (k != null) f.k = k + 3;
    return f;
  }

  /** The goalie at an end of the ice (in his net, not on his way off). */
  private goalieAt(s: number): Ent | null {
    if (this.soState || this.stop?.ps) return this.findGoalie(s); // (they change ends and places there)
    if (this.netmenT === this.t) return s > 0 ? this.netmen[1] : this.netmen[0];
    this.netmen = [this.findGoalie(-1), this.findGoalie(1)]; this.netmenT = this.t;
    return s > 0 ? this.netmen[1] : this.netmen[0];
  }
  private netmen: [Ent | null, Ent | null] = [null, null]; private netmenT = -1; // (looked up once a step)
  private findGoalie(s: number): Ent | null {
    const so = this.soState?.goalies ?? (this.stop?.ps && !this.stop.ps.done ? this.stop.ps.so.goalies : null);
    for (const side of ["home", "away"] as const) { const g = so ? so[side] : this.goalie[side] != null ? this.ent(this.goalie[side]!) : undefined; if (g && g.on && !g.leaving && g.x * s > 60) return g; }
    return null;
  }
  /** The way there for a man on skates: round the net and round the goalie, not through them. The spot to head for now, as far off as the whole way is. */
  private around(p: Ent, tg: [number, number]): [number, number] {
    if (Math.abs(p.x) < 80 && Math.abs(tg[0]) < 80) return tg; // (nowhere near a net: most of the time)
    if (p.x * tg[0] < 0 && Math.abs(p.x) < 80) return tg;
    const s = Math.sign(Math.abs(p.x) > Math.abs(tg[0]) ? p.x : tg[0]) || 1;
    let [x, y] = tg, more = 0;
    if (Math.max(p.x * s, x * s) > NET_BOX[0] && throughNet(p.x, p.y, x, y, s)) {
      // by the corner of it that makes the shortest way, of those he can get to
      let best = Infinity, at: [number, number] | null = null;
      for (const u of [NET_BOX[0] - 0.4, NET_BOX[1] + 0.4]) for (const v of [-NET_BOX[2] - 0.6, NET_BOX[2] + 0.6]) {
        const q = Math.hypot(u * s - p.x, v - p.y);
        if (q < 1 || throughNet(p.x, p.y, u * s, v, s)) continue;
        const on = Math.hypot(x - u * s, y - v) + (throughNet(u * s, v, x, y, s) ? 8 : 0);
        if (q + on < best) { best = q + on; at = [u * s, v]; more = on; }
      }
      if (at) [x, y] = at;
    }
    const g = this.goalieAt(s);
    if (g && g !== p) {
      const X = x - p.x, Y = y - p.y, L = Math.hypot(X, Y), gx = g.x - p.x, gy = g.y - p.y, near = Math.hypot(gx, gy);
      if (L > 0.5) {
        const along = (gx * X + gy * Y) / L, off = (gx * Y - gy * X) / L; // how far on he is, and to which side of the line (his right: more than nothing)
        if (along > 0 && along < L + 1 && Math.abs(off) < ROOM && near < 16) {
          // by the side that's nearer, but in front of him rather than between him and the net
          const side = (k: number): [number, number] => [g.x + (Y / L) * k * (ROOM + 0.8), g.y - (X / L) * k * (ROOM + 0.8)];
          const cost = (k: number) => (off * k > 0 ? 1.5 : 0) + (side(k)[0] * s > RINK.goalLine - 1.5 && Math.abs(side(k)[1]) < 4.4 ? 9 : 0) + Math.max(0, side(k)[0] * s - g.x * s) * 0.6;
          const a = side(cost(1) <= cost(-1) ? 1 : -1);
          if (Math.hypot(tg[0] - g.x, tg[1] - g.y) > ROOM || along < L - 0.5) { more += Math.hypot(x - a[0], y - a[1]); [x, y] = a; }
        }
      }
    }
    if (!more) return tg;
    const q = Math.hypot(x - p.x, y - p.y) || 1, k = (q + more) / q;
    return [p.x + (x - p.x) * k, p.y + (y - p.y) * k];
  }
  /** Nobody stands where a goalie is: a man who gets to him is stopped by him, and slides off round him. */
  private offGoalies() {
    for (const s of [-1, 1]) {
      const g = this.goalieAt(s);
      if (!g) continue;
      for (const p of this.ents) {
        if (p === g || !p.on || Math.abs(p.x - g.x) >= BODY || Math.abs(p.y - g.y) >= BODY) continue;
        let dx = p.x - g.x, dy = p.y - g.y; const q = Math.hypot(dx, dy);
        if (q >= BODY) continue;
        if (dx * s > 0 && Math.abs(p.y) < 4.4) { dy = dy || 0.1; dx = -s * Math.abs(dy) * 0.5; } // (never in between him and the net)
        const m = Math.hypot(dx, dy) || 1, ux = m > 0.05 ? dx / m : -s, uy = m > 0.05 ? dy / m : 0, by = Math.min(BODY - q, 1.2), x0 = p.x0, y0 = p.y0;
        p.x += ux * by; p.y += uy * by;
        if (x0 === x0) { const far = Math.hypot(p.x - x0, p.y - y0); if (far > 3) { p.x = x0 + ((p.x - x0) * 3) / far; p.y = y0 + ((p.y - y0) * 3) / far; } } // (he's stopped, not thrown)
        const into = Math.min(0, p.vx * ux + p.vy * uy);
        p.vx -= into * ux; p.vy -= into * uy;
        const o = offNet(p.x, p.y, 0.8); if (o && Math.hypot(o[0] - p.x, o[1] - p.y) < 0.6) [p.x, p.y] = o;
      }
    }
  }
  /** Whether the puck's in the net for a goal (or over the line on its way in). */
  private scored(): boolean {
    const so = this.soState ?? (this.stop?.ps && !this.stop.ps.done ? this.stop.ps.so : null), over = Math.abs(this.puck[0]) > RINK.goalLine;
    return over && (so ? so.puck === "net" || so.flight?.then === "net" : this.netted || !!this.flight?.goal);
  }
  /** The net's solid: unless it's in for a goal, the puck stays out of the frame. */
  private keepOut() {
    if (this.netted && !offNet(this.puck[0], this.puck[1], 0)) this.netted = false; // (it's been taken out)
    if (this.netted || this.flight?.goal || this.scored() || this.puck[2] > 4.1) return;
    const o = offNet(this.puck[0], this.puck[1], 0.2);
    if (o) { this.puck[0] = o[0]; this.puck[1] = o[1]; }
  }
  /** A pass or a shot that meets the net on its way stops there and drops off it. */
  private offIron() {
    const f = this.flight;
    if (!f || f.goal || f.to[2] > 4) return;
    const k = netOnWay(f.from[0], f.from[1], f.to[0], f.to[1]);
    if (k == null) return;
    const T = f.t1 - f.t0, vx = (f.to[0] - f.from[0]) / T, vy = (f.to[1] - f.from[1]) / T, x = f.from[0] + (f.to[0] - f.from[0]) * k, y = f.from[1] + (f.to[1] - f.from[1]) * k;
    const [bx, by] = offFrame(x, y, vx, vy), slow = Math.min(1, 24 / (Math.hypot(bx, by) || 1));
    this.flight = { from: f.from, to: [x, y, Math.min(f.to[2], 3)], t0: f.t0, t1: f.t0 + Math.max(0.05, T * k), ...(f.z != null ? { z: f.z } : {}), ...(f.shot ? { shot: true as const } : {}), then: { vx: bx * slow, vy: by * slow } };
  }

  // --- events -----------------------------------------------------------------------------

  private applyEvents(now: number) {
    const evs = this.evs;
    if (this.held.length && (this.stop?.cause !== "goal" || now >= this.stop.form - replayLength(REPLAY.goalSpeed) + 1)) for (const e of this.held.splice(0)) this.shift(this.sideOf(e.team), e.ids ?? [], e.goalie ?? null);
    while (this.ev < evs.length && this.showT[this.ev] <= now + DT / 2) {
      const e = evs[this.ev];
      const t = this.showT[this.ev];
      if (e.type !== "shootout") this.period = Math.max(this.period, e.period);
      this.ev++;
      if (e.type === "shootout") continue;
      switch (e.type) {
        case "review": {
          // the referee nearer the net has the answer: it's in, or arms swept out, no goal
          const p = this.refBy(e.x ?? this.puck[0], e.y ?? this.puck[1]);
          this.signals.push({ p, act: e.overturned ? Act.SigWashout : Act.SigGoal, from: t + 0.3, until: t + 2.9, face: e.overturned ? [0, 0] : [RINK.goalLine * Math.sign(p.x || 1), 0] });
          break;
        }
        case "faceoff": this.lag = t - e.clock; this.dropPuck(now); break;
        case "lineChange":
          // (after a goal nobody goes off till they've celebrated it: the replay's on by then)
          if (this.stop?.cause === "goal" && now < this.stop.form - replayLength(REPLAY.goalSpeed) + 1) { this.held.push(e); break; }
          this.shift(this.sideOf(e.team), e.ids ?? [], e.goalie ?? null); break;
        case "possession": this.newPlan(this.sideOf(e.team), t, !!e.rush); break;
        case "shot": case "goal": {
          if (e.type === "goal" && e.strength === "PP") {
            // a power-play goal lets the first of their minors out (a double's first half, if it was in it), as the engine has it
            const out = [...this.serving.values()].filter((s) => s.minor && s.end > e.clock && s.side !== this.sideOf(e.team)).sort((u, v) => u.end - v.end)[0];
            if (out) { out.end = out.double && out.end - e.clock > 120 ? e.clock + 120 : e.clock; if (out.end === e.clock) out.from = t + 3; }
          }
          if (e.penaltyShot) break; // played out in its stoppage (stepPenaltyShot)
          // a rebound follows the save it came off
          const prev = this.launches.length ? this.launches[this.launches.length - 1].at : this.flightEnd;
          // did the referee blow it dead (the goalie covered it, it went out of play)?
          let whistle: string | undefined;
          for (let j = this.ev; j < evs.length && evs[j].clock === e.clock; j++) { const w = evs[j]; if (w.type === "whistle") { whistle = w.reason; break; } if (w.type === "shot" || w.type === "goal") break; }
          this.launches.push({ at: Math.max(t, prev + 0.05), e, whistle });
          break;
        }
        case "penalty": {
          const p = this.ent(e.offender);
          if (p && e.minutes > 0 && e.kind !== "bench") {
            // (a game misconduct: off to his bench and down the tunnel, and he's not seen again)
            if (e.ejected) { this.gone.push(p.role); if (p.on) p.leaving = "bench"; break; }
            if (p.on) p.leaving = "box";
            this.serving.set(p, { side: this.sideOf(e.team), end: e.clock + e.minutes * 60, minor: !e.offsetting && e.kind !== "major" && e.minutes < 5, double: e.minutes === 4, from: 0 });
          }
          break;
        } // (a fight's or a scrum's men wait: beginStop)
        case "hit": {
          // the engine counts a possession's hits at its start: spread them through it
          const room = this.plan ? this.plan.end - t : 4;
          const at = room > 3 ? t + 1.5 + hash(e.byPlayer + Math.round(t * 10)) * Math.min(8, room - 3) : t + Math.max(0.3, room * 0.5);
          this.hitQ.push({ at, by: e.byPlayer, on: e.onPlayer, big: e.big, done: false });
          break;
        }
        default: break;
      }
      // the whistle's events are in: if the next faceoff's dead time has begun, play has stopped
      if (!this.stop) this.beginStop(now);
    }
    if (!this.stop) this.beginStop(now);
  }

  /** Play has stopped if the next faceoff's dead time has begun: everything about the stoppage is settled now. */
  private beginStop(now: number) {
    let fi = this.ev;
    while (fi < this.evs.length && this.evs[fi].type !== "faceoff") fi++;
    const f = this.evs[fi];
    if (!f || f.type !== "faceoff") return;
    const start = this.stopAt.get(f)!;
    if (start > now + DT / 2) return;
    // events still to come before the stoppage starts (the whistle itself, a goal): not yet
    for (let j = this.ev; j < fi; j++) if (this.showT[j] <= start + 1e-6 && this.evs[j].type !== "lineChange") return;
    // what stopped play: the events at the faceoff's clock just before it
    const raw = this.s.events;
    let cause: Stop["cause"] = "other", reason: string | undefined, by: "home" | "away" | undefined, scorer: number | undefined;
    for (let j = raw.indexOf(f) - 1; j >= 0 && raw[j].clock === f.clock; j--) {
      const e = raw[j];
      if (e.type === "goal") { cause = "goal"; scorer = e.scorer; break; }
      if (e.type === "periodStart") { cause = "period"; break; }
      if (e.type === "whistle") { cause = "whistle"; reason = e.reason; by = this.sideOf(e.team); break; }
    }
    const br = brawlAt(raw, raw.indexOf(f));
    if (br) cause = br.kind;
    const psAt = br ? null : penaltyShotAt(raw, raw.indexOf(f));
    const t0 = psAt ? start + PS.release : start; // a penalty shot: the stoppage as such goes on once it's taken
    this.stopClock = f.clock;
    this.period = Math.max(this.period, f.period);
    const winner = this.sideOf(f.winner);
    const d = this.dir(winner, f.period);
    const dotY = hash(Math.round(f.clock * 7) + 3) < 0.5 ? RINK.dotY : -RINK.dotY;
    let fx = 0, fy = 0;
    if (f.zone !== "NZ") { fx = (f.zone === "OZ" ? RINK.dotX : -RINK.dotX) * d; fy = dotY; }
    else if (reason === "offside" && by) { fx = (RINK.blueLine - 5) * this.dir(by, f.period); fy = dotY; } // outside the blue line they crossed
    const drop = this.showT[fi];
    const brawl = br ? this.startBrawl(br.kind, br.pens, start, f.clock) : undefined;
    const form = brawl ? brawl.t1 + (brawl.kind === "fight" ? 3.5 : 1.5) : cause === "goal" ? t0 + REPLAY.goalAt + replayLength(REPLAY.goalSpeed) - 1 : cause === "period" ? Math.max(start + 0.5, drop - DEAD.period + 0.5) : psAt ? t0 + 3 : start + 1.8;
    // the linesman nearer the dot drops it
    const ls = [2, 3].sort((a, b) => Math.hypot(this.ents[a].x - fx, this.ents[a].y - fy) - Math.hypot(this.ents[b].x - fx, this.ents[b].y - fy))[0];
    const ps = psAt ? this.startPenaltyShot(psAt.shot, psAt.pen, start) : undefined;
    this.stop = { start, drop, form, cause, reason, by, zone: f.zone, winner, taker: f.byPlayer, fx, fy, scorer, linesman: ls, fetched: false, ...(brawl ? { brawl } : {}), ...(ps ? { ps } : {}), ...(timeoutAt(raw, raw.indexOf(f)) ? { timeout: true as const } : {}) };
    this.signalStop(this.stop, raw.filter((e): e is PenaltyEvent => e.type === "penalty" && e.clock === f.clock && e.period <= f.period));
    this.plan = null;
    if (this.has) { this.loose = { vx: this.has.vx * 0.8, vy: this.has.vy * 0.8 }; this.has = null; }
    if (reason === "icing" && by && !this.flight) {
      // iced: fired down the ice from behind the red line
      const dd = this.dir(by, f.period);
      const tx = (RINK.halfLength - 2) * dd, ty = clamp(this.puck[1] * 0.5 + (hash(start) - 0.5) * 30, -30, 30);
      const dist = Math.hypot(tx - this.puck[0], ty - this.puck[1]) || 1;
      this.loose = { vx: ((tx - this.puck[0]) / dist) * 85, vy: ((ty - this.puck[1]) / dist) * 85 };
    }
    if (cause === "period") {
      // the teams come out from their benches, the goalies are in their creases (each club at its new end)
      const introduced = !!this.intro && start <= 0; // (out there already: straight from their blue lines to the dot)
      if (!introduced) for (const side of ["home", "away"] as const) {
        const ids = [...this.onIce[side], ...(this.goalie[side] != null ? [this.goalie[side]!] : [])];
        ids.forEach((id, k) => {
          const p = this.ent(id); if (!p || !p.on) return;
          if (this.roles[p.role].kind === "G") { const sd = this.dir(side, f.period); p.x = -RINK.goalLine * sd + 4 * sd; p.y = 0; }
          else { p.x = BENCH[side][0] + (k - 2) * 2.5; p.y = RINK.halfWidth - 2; }
          p.vx = 0; p.vy = 0; p.leaving = null;
        });
      }
      this.puck = [0, 0, 0]; this.flight = null; this.launches = []; this.loose = null; this.has = null; this.netted = false;
      this.cutNext = !introduced;
    }
  }

  /** A goal: the scorer glides away toward the boards on his side, and the others on the ice come to him from where they are, spread round him. */
  private cheer(sc: Ent): NonNullable<Stop["cheer"]> {
    const sx = Math.sign(sc.x || 1), sy = Math.abs(sc.y) > 3 ? Math.sign(sc.y) : hash(sc.role + Math.round(sc.x * 10)) < 0.5 ? -1 : 1;
    const spot = inRink(clamp(sc.x + sx * 12, -RINK.goalLine + 7, RINK.goalLine - 7), sy * Math.min(RINK.halfWidth - 9, Math.abs(sc.y) + 24), 9);
    const men = this.onIce[sc.side as "home" | "away"].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p !== sc && p.on && !p.leaving);
    const ring = men.map((p) => ({ p, a: Math.atan2(p.y - spot[1], p.x - spot[0]) })).sort((u, v) => u.a - v.a);
    const room = Math.min(1.25, (Math.PI * 2) / Math.max(1, ring.length));
    for (let n = 0; n < 40; n++) for (let k = 0; k < ring.length && ring.length > 1; k++) {
      const u = ring[k], v = ring[(k + 1) % ring.length], gap = v.a - u.a + (k + 1 === ring.length ? Math.PI * 2 : 0);
      if (gap < room) { u.a -= (room - gap) / 2; v.a += (room - gap) / 2; }
    }
    return { spot, ring: new Map(ring.map((r) => [r.p, r.a])) };
  }

  // --- the officials' signals (labels for the picture: nothing else reads them) -------------------------------

  /** The referee nearer a spot. */
  private refBy(x: number, y: number): Ent { const [a, b] = this.ents; return Math.hypot(a.x - x, a.y - y) <= Math.hypot(b.x - x, b.y - y) ? a : b; }

  /** Down he goes. */
  private fell(p: Ent, now: number) { this.fallen.set(p, now + DOWN); }
  /** Whether the play needs him on his feet: he has the puck, it's on its way to him, or he's about to be the one doing something with it. */
  private needed(p: Ent, now: number, soon = 4.5): boolean {
    const id = this.roles[p.role].id, pl = this.plan;
    if (this.has === p || this.flight?.who === p) return true;
    if (!pl) return false;
    return pl.chaser === id || pl.taker === id || (!!pl.shot && pl.shot.id === id && pl.shot.t < now + soon) || pl.touches.some((x, i) => i >= pl.ti && x.id === id && x.t < now + soon);
  }
  /** A foul that puts a man down: the one who does it gets to him, and down he goes: as the arm goes up, or at the whistle if he has the puck. */
  private foulStep(now: number, st: Stop | null, targets: Map<Ent, [number, number]>, rush: Set<Ent>) {
    if (!st) for (let i = this.ev; i < this.evs.length && this.showT[i] <= now + ARM_UP + 1.6; i++) {
      const e = this.evs[i];
      if (e.type === "whistle" || e.type === "faceoff" || e.type === "goal" || e.type === "shootout") break;
      if (e.type === "penalty" && felled(e) && this.foul?.e !== e) { this.foul = { e, at: this.showT[i], done: false }; break; }
    }
    const f = this.foul;
    if (!f || f.done) return;
    const V = this.ent(f.e.drawnBy!), O = this.ent(f.e.offender);
    if (!V || !O || !V.on || !O.on || V.leaving || now > f.at + 1) { f.done = true; return; }
    const dist = Math.hypot(V.x - O.x, V.y - O.y);
    if (st || (now >= f.at - ARM_UP && dist < 6 && !this.needed(V, now, 2.5))) {
      f.done = true;
      if (dist > 9) return; // (he never got to him: it's only the call)
      this.fell(V, now);
      if (!O.leaving) this.acts.set(f.e.offender, { act: f.e.infraction === "Tripping" || f.e.infraction === "Hooking" ? Act.Poke : Act.Check, until: now + 0.4 });
      return;
    }
    if (O !== this.has && dist < 60) { targets.set(O, [V.x + V.vx * 0.25, V.y + V.vy * 0.25]); rush.add(O); }
  }

  /** A penalty's on its way: his arm goes up a couple of seconds before the whistle. */
  private armUp(now: number) {
    for (let i = this.ev; i < this.evs.length && this.showT[i] <= now + ARM_UP; i++) {
      const e = this.evs[i];
      if (e.type === "whistle" || e.type === "faceoff" || e.type === "goal" || e.type === "shootout") return;
      if (e.type !== "penalty" || e.kind === "bench" || !this.signed(e) || this.armed?.e === e || brawlAt(this.s.events, this.s.events.indexOf(e))) continue;
      if (this.foul?.e === e && !this.foul.done) return; // (not till he's done it)
      const p = this.refBy(this.puck[0], this.puck[1]);
      this.armed = { e, p };
      this.signals.push({ p, act: Act.SigArm, from: now, until: this.showT[i] + 0.9 });
      return;
    }
  }
  private signed(e: PenaltyEvent) { return e.infraction !== "Fighting" && e.infraction !== "Misconduct"; }

  /** What stopped play, and so who signals what. */
  private signalStop(st: Stop, pens: PenaltyEvent[]) {
    const s = st.start, add = (p: Ent, act: Act, from: number, until: number, face?: [number, number]) => { this.signals = this.signals.filter((g) => g.p !== p || g.until <= from || g.act === Act.SigArm); this.signals.push({ p, act, from, until, face }); };
    if (st.cause === "goal") {
      const net: [number, number] = [RINK.goalLine * Math.sign(this.flight?.to[0] || this.puck[0] || 1), 0], t = Math.max(s, this.flight?.t1 ?? s) + 0.15;
      add(this.refBy(...net), Act.SigGoal, t, t + 2.6, net);
      return;
    }
    if (st.reason === "icing") {
      const p = this.ents[st.linesman === 2 ? 3 : 2];
      add(p, Act.SigArm, s + 0.2, s + 2.2);
      add(p, Act.SigIcing, s + 2.2, s + 4.2, [0, 0]);
      return;
    }
    if (st.reason === "offside" && st.by) {
      // the linesman on that line: up, then along it
      const p = this.ents[this.dir(st.by, this.period) > 0 ? 2 : 3];
      add(p, Act.SigArm, s, s + 0.8);
      add(p, Act.SigOffside, s + 0.8, s + 2.3, [p.x, p.y > 0 ? -60 : 60]);
      return;
    }
    const called = pens.filter((e) => e.kind !== "ps" && e.kind !== "awarded" && this.signed(e)).slice(0, 2);
    if (!called.length || st.brawl?.kind === "fight" || st.ps) return;
    const p = this.armed && pens.includes(this.armed.e as PenaltyEvent) ? this.armed.p : this.refBy(this.puck[0], this.puck[1]);
    let t = (st.brawl ? st.brawl.t1 : s) + 0.9;
    if (this.armed?.p !== p) add(p, Act.SigArm, s, t);
    const first = SIGN[called[0].infraction];
    for (const e of called) { const act = SIGN[e.infraction] ?? Act.SigBox; if (e !== called[0] && act === first) continue; add(p, act, t, t + 2.1, [0, -60]); t += 2.1; }
    this.signals.push({ p, act: Act.SigBox, from: t, until: t + 1, face: [0, -60] }); // (and off you go)
  }

  /** Each player's place for the faceoff: the centres at the dot, wingers on the hash marks, the defence behind. */
  private formation(st: Stop): Map<Ent, [number, number]> {
    const out = new Map<Ent, [number, number]>();
    this.centres.clear();
    for (const side of ["home", "away"] as const) {
      const sd = this.dir(side, this.period);
      const ids = this.onIce[side];
      const cid = ids.find((id) => id === st.taker) ?? ids.find((id) => this.roles[this.roleOf(id, side)].pos === "C") ?? ids.find((id) => this.roles[this.roleOf(id, side)].kind === "F") ?? ids[0];
      let w = 0, dd = 0;
      for (const id of ids) {
        const p = this.ents[this.roleOf(id, side)];
        if (!p.on || p.leaving) continue;
        const kind = this.roles[p.role].kind;
        let x: number, y: number;
        if (id === cid) { x = st.fx - FACE * sd; y = st.fy; }
        else if (kind === "D") { x = st.fx - 14 * sd; y = st.fy + (dd++ % 2 ? -9 : 9); }
        else { x = st.fx - 3 * sd; y = st.fy + (w++ % 2 ? -14 : 14); }
        out.set(p, [clamp(x, -RINK.goalLine + 2, RINK.goalLine - 2), clamp(y, -RINK.halfWidth + 3, RINK.halfWidth - 3)]);
        if (id === cid) this.centres.add(p);
      }
    }
    return out;
  }

  /** The linesman drops the puck: the faceoff is on. */
  private dropPuck(now: number) {
    const st = this.stop;
    if (!st) return;
    const places = this.formation(st);
    // anyone still well short of his place is put there (a long skate the dead time didn't cover)
    for (const [p, [x, y]] of places) {
      if (Math.hypot(p.x - x, p.y - y) > 10) { p.x = x; p.y = y; p.vx = 0; p.vy = 0; this.cutNext = true; }
      if (this.centres.has(p)) { p.h = p.x < st.fx ? 0 : 180; this.acts.set(this.roles[p.role].id, { act: Act.Faceoff, until: now + 0.55 }); }
    }
    this.puck = [st.fx, st.fy, 0]; this.netted = false;
    this.flight = null; this.loose = null; this.has = null;
    this.faceoffUntil = now + 0.4;
    this.lastDrop = now;
    this.drawAt = now + 0.2;
    this.dropper = [st.linesman, st.fy >= 0 ? -1 : 1];
    this.stop = null;
  }

  /** Where a man who's leaving gets off: over the boards at his own bench (side by side), or the door of the box. */
  private wayOff(p: Ent, side: "home" | "away"): [number, number] {
    return p.leaving === "box" ? BOX[side] : [BENCH[side][0] + (((p.role * 3) % 5) - 2) * DOOR, BENCH[side][1]];
  }

  /** A new set of skaters: those leaving head for the bench, those coming on start at the bench door. */
  private shift(side: "home" | "away", ids: number[], goalie: number | null) {
    const was = new Set([...this.onIce[side], ...(this.goalie[side] != null ? [this.goalie[side]!] : [])]);
    const now = new Set([...ids, ...(goalie != null ? [goalie] : [])]);
    const busy = this.stop?.brawl && !this.stop.brawl.sent ? this.stop.brawl.men : [];
    for (const id of was) if (!now.has(id)) { const p = this.ent(id); if (p && p.on && !p.leaving && !busy.includes(p)) p.leaving = "bench"; }
    let k = 0;
    for (const id of now) {
      const r = this.roleOf(id, side);
      const p = this.ents[r];
      if (!p.on) {
        p.on = true; p.leaving = null;
        if (this.roles[r].kind === "G") { const d = this.dir(side, this.period); p.x = -RINK.goalLine * d + 4 * d; p.y = 0; }
        else if (this.serving.has(p)) { p.x = BOX[side][0]; p.y = BOX[side][1] + 3; } // (straight out of the box)
        else { p.x = BENCH[side][0] + ((k++ % 5) - 2) * DOOR; p.y = BENCH[side][1] - 2; } // (over the boards side by side)
        p.vx = 0; p.vy = 0;
      } else p.leaving = null;
      this.serving.delete(p);
    }
    this.onIce[side] = ids;
    this.goalie[side] = goalie;
  }

  /** Plan a possession: how long it runs, who's meant to touch the puck when, how it gets into the zone, and the shot if there is one. */
  private newPlan(side: "home" | "away", start: number, rush: boolean) {
    const evs = this.evs;
    let end = this.end;
    let shot: Plan["shot"];
    let ps: Plan["ps"], at = -1, next = false;
    const rebs: Plan["rebs"] = [];
    for (let i = this.ev; i < evs.length; i++) {
      const e = evs[i];
      if (e.type === "possession") {
        if (next) break;
        end = this.showT[i]; next = true;
        if (shot || ps || this.sideOf(e.team) !== side) break;
        continue; // (theirs again: a shot right after it is one to get ready for now)
      }
      if (next && this.showT[i] > end + 5) break;
      if (e.type === "faceoff") { if (!next) end = this.stopAt.get(e) ?? this.showT[i]; break; }
      // a penalty shot called at the end of it: a breakaway, and the man fouled is hauled down from behind (an awarded goal too)
      if (e.type === "penalty" && (e.kind === "ps" || e.kind === "awarded") && e.drawnBy != null && this.sideOf(e.team) !== side && !ps) {
        ps = { t: this.showT[i], id: e.drawnBy, fouler: e.offender };
        if (e.kind === "ps" && !shot) { const d = this.dir(side, e.period); shot = { t: ps.t, id: e.drawnBy, x: 76 * d, y: (hash(e.drawnBy + Math.round(ps.t)) - 0.5) * 12, result: "save", danger: "high", kind: "shot" }; }
      }
      if ((e.type === "shot" || e.type === "goal") && e.rebound && shot && e.clock === at) { const rd = this.dir(side, e.period); rebs.push({ t: this.showT[i], id: e.type === "goal" ? e.scorer : e.shooter, x: (e.x ?? 80) * rd, y: (e.y ?? 0) * rd }); }
      if ((e.type === "shot" || e.type === "goal") && this.sideOf(e.team) === side && !shot && !e.penaltyShot) {
        at = e.clock;
        const id = e.type === "goal" ? e.scorer : e.shooter;
        const d = this.dir(side, e.period);
        const sx = e.x != null && e.x > RINK.blueLine - 1 ? Math.max(e.x, RINK.blueLine + 3.5) : e.x ?? 60, sy = e.y ?? 0; // (a point shot: a stride inside the line, where the puck can come to him)
        const ty = e.shotType;
        shot = { t: this.showT[i], id, x: sx * d, y: sy * d, result: e.type === "goal" ? "goal" : e.result, danger: (e as { danger?: "low" | "med" | "high" }).danger ?? "med", kind: ty === "slap" ? "slap" : ty === "tip" || ty === "deflected" ? "tip" : "shot" };
        // most big slap shots are hit straight off the pass, and now and then a quick one from closer in
        shot.one = shot.kind !== "tip" && sx > RINK.blueLine && ty !== "backhand" && ty !== "wrap" && hash(id * 7 + Math.round(this.showT[i] * 10)) < (shot.kind === "slap" ? 0.85 : 0.14);
      }
    }
    end = Math.max(end, start + 0.5);
    const pin = end - start < 10 && this.turnedOver(side, end);
    const d = this.dir(side, this.period);
    const seed = Math.round(start * 10);
    // a takeaway just now: its taker lifts the puck off the carrier's stick
    let taker: number | undefined;
    const c0 = this.evs[this.ev - 1]?.clock;
    for (let j = this.ev - 2; j >= 0 && this.evs[j].clock === c0; j--) { const e = this.evs[j]; if (e.type === "takeaway") { if (this.sideOf(e.team) === side) taker = e.byPlayer; break; } }
    const men = this.onIce[side].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G");
    const near = (x: number, y: number) => men.slice().sort((u, v) => Math.hypot(u.x - x, u.y - y) - Math.hypot(v.x - x, v.y - y))[0];
    const tk = taker != null ? this.ent(taker) : undefined;
    let first: Ent | undefined;
    if (this.has && this.has.side === side) first = this.has; // he has it already
    else if (tk && tk.on) first = tk;
    else if (start - this.lastDrop < 0.6 && !this.flight) {
      // a faceoff won: the centre draws it back to a defenceman
      const back = men.filter((p) => this.roles[p.role].kind === "D").sort((u, v) => Math.hypot(u.x - this.puck[0], u.y - this.puck[1]) - Math.hypot(v.x - this.puck[0], v.y - this.puck[1]))[0];
      first = back ?? near(this.puck[0], this.puck[1]);
      if (first) { const dist = Math.hypot(first.x - this.puck[0], first.y - this.puck[1]) || 1; this.loose = { vx: ((first.x - this.puck[0]) / dist) * Math.min(40, dist * 2.5), vy: ((first.y - this.puck[1]) / dist) * Math.min(40, dist * 2.5) }; }
    } else first = near(this.puck[0], this.puck[1]);
    // the other side had it with no takeaway: they gave it away (shot it round the boards in their end of the ice, else a pass astray)
    if (this.has && this.has.side !== side && !(first === tk && tk && this.has)) {
      const opp = this.has, od = -d;
      let tx: number, ty: number, sp: number;
      if (this.puck[0] * od > RINK.blueLine - 10) { tx = (RINK.halfLength - 3) * od; ty = (this.puck[1] >= 0 ? -1 : 1) * 30; sp = 60; } // around the boards
      else if (first) { tx = first.x + (hash(seed + 3) - 0.5) * 16; ty = first.y + (hash(seed + 4) - 0.5) * 16; sp = 45; } // picked off
      else { tx = 0; ty = 0; sp = 30; }
      const dist = Math.hypot(tx - this.puck[0], ty - this.puck[1]) || 1;
      this.loose = { vx: ((tx - this.puck[0]) / dist) * sp, vy: ((ty - this.puck[1]) / dist) * sp };
      this.acts.set(this.roles[opp.role].id, { act: Act.Pass, until: start + 0.3 });
      this.has = null;
    }
    const touches: Plan["touches"] = [];
    const ids = men.map((p) => this.roles[p.role].id);
    if (first) touches.push({ t: start, id: this.roles[first.role].id }); // after that, the man with it reads the ice (read)
    void ids;
    const inZone = this.puck[0] * d > RINK.blueLine;
    const room = !shot || shot.t - start > 13; // a dump-in and the battle for it take time
    const entry: Plan["entry"] = rush ? "rush" : inZone ? "zone" : room && hash(seed + 11) < 0.42 ? "dump" : "carry";
    const got = this.has && this.has.side === side ? start : null;
    this.plan = { team: side, start, end, rush, touches, ti: 1, held: start, maxHold: 5 + hash(seed + 21) * 3, ...(shot ? { shot } : {}), ...(ps ? { ps } : {}), rebs, pin, entry, got, g0: [this.puck[0], this.puck[1]], setAt: got != null && entry === "zone" ? start : null, dumped: false, chaser: first ? this.roles[first.role].id : null, ...(first === tk && tk ? { taker } : {}) };
  }

  /** Whether the other side wins it back at `end` and shoots so soon that it can't have left this side's end (they'd all be offside). */
  private turnedOver(side: "home" | "away", end: number): boolean {
    let won = false;
    for (let i = this.ev; i < this.evs.length && this.showT[i] < end + 6; i++) {
      const e = this.evs[i];
      if (e.type === "faceoff") return false;
      if (e.type === "possession" && this.showT[i] >= end - 0.05) { if (won || this.sideOf(e.team) === side) return false; won = true; }
      if (won && (e.type === "shot" || e.type === "goal")) return !e.penaltyShot;
    }
    return false;
  }
  /** When the puck has to be over the line for the shooter (and whoever gets a second chance off him) to be at his spot in time. */
  private inBy(pl: Plan, d: number): number {
    let t = pl.shot!.t - Math.max(0, pl.shot!.x * d - RINK.blueLine) / 27 - 0.9;
    for (const r of pl.rebs) t = Math.min(t, r.t - Math.max(0, r.x * d - RINK.blueLine) / 27 - 0.7);
    return t;
  }
  /** A shot due soon from outside the zone (at an empty net, mostly). */
  private fromOut(now: number, pl: Plan, d: number): boolean { return !!pl.shot && !pl.ps && pl.shot.x * d < RINK.blueLine && pl.shot.t - now < 7; }
  /** Pinned: he has it deep in his own end, and it isn't coming out. */
  private pinned(pl: Plan, d: number): boolean { return !!pl.pin && this.puck[0] * d < -RINK.blueLine - 2; }
  /** Their men still over the blue line with the puck out of the zone: till they're back out, nobody can take it in. */
  private caughtIn(pl: Plan, d: number): Ent[] {
    return this.puck[0] * d > RINK.blueLine ? [] : this.skaters(pl.team).filter((p) => p !== this.has && p.x * d > RINK.blueLine + 0.5);
  }

  // --- motion -----------------------------------------------------------------------------

  /** That club's skaters on the ice (not on their way off it). */
  private skaters(side: "home" | "away"): Ent[] {
    return this.onIce[side].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G");
  }

  /**
   * Where the play is now (feet), and where the man with the puck is taking it (go: where, how fast at most, and why);
   * dump: time to dump it in. With the shot coming the shooter takes it to his spot, in stride. Otherwise he reads the
   * ice (route): the shot is the only thing that sends a man into a prime scoring spot.
   */
  private anchor(now: number): { x: number; y: number; d: number; go?: Route; dump?: true } | null {
    const pl = this.plan;
    if (!pl) return null;
    const d = this.dir(pl.team, this.period);
    const C = this.has && this.has.side === pl.team ? this.has : null;
    const at = this.flight && !this.flight.shot ? { x: this.flight.to[0], y: this.flight.to[1], d } : { x: this.puck[0], y: this.puck[1], d };
    const mine = !!C && !!pl.shot && this.roles[C.role].id === pl.shot.id;
    if (pl.shot && now >= pl.shot.t - (pl.ps ? 4.5 : mine ? this.shotLead(pl, C!) : 3) && now <= pl.shot.t + 0.4) {
      if (!C || (pl.ps && !mine)) return pl.ps ? { x: pl.shot.x, y: pl.shot.y, d } : at;
      if (mine) return { ...at, go: { x: pl.shot.x, y: pl.shot.y, pace: this.shotPace(now, pl, C), why: "shot" } };
    }
    if (pl.got == null || !C || (pl.entry === "dump" && pl.dumped && pl.setAt == null)) return at;
    // picked up already in the zone (a rebound, a puck that came off the boards), or it's in: the set play, never back out
    if (pl.setAt == null && this.puck[0] * d > RINK.blueLine + (now - pl.got < 0.15 ? 4 : 12)) pl.setAt = now;
    if (pl.setAt == null && pl.entry === "dump" && !pl.dumped && pl.shot && !pl.ps && now > this.inBy(pl, d) - 5) pl.entry = "carry"; // (too late to fire it in and go and get it)
    if (pl.setAt == null && pl.entry === "dump" && !this.pinned(pl, d)) {
      // carried to the red line, then fired in
      if (C.x * d > 0 && !this.caughtIn(pl, d).length) return { ...at, dump: true, go: { x: C.x + 10 * d, y: C.y, pace: 20, why: "dump" } };
      return { ...at, go: { x: 6 * d, y: C.y * 0.8, pace: this.entryPace(now, pl, 6 - C.x * d, 20), why: "dump" } };
    }
    if (pl.setAt == null && pl.entry === "zone") pl.setAt = now;
    return { ...at, go: this.route(now, pl, C, d) };
  }

  /** How long before the shot its taker sets off for his spot: three seconds, or as long as it takes him from further away. */
  private shotLead(pl: Plan, p: Ent): number {
    const lead = Math.max(3, Math.hypot(pl.shot!.x - p.x, pl.shot!.y - p.y) / 24 + 1.4), d = this.dir(pl.team, this.period);
    return p === this.has || pl.ps || p.x * d > RINK.blueLine ? lead : Math.max(lead, pl.shot!.t - this.inBy(pl, d) + 2.2); // (with a run at the blue line)
  }

  /** The shooter's pace to his spot: there just before the shot, in stride (not standing in the slot waiting for it). */
  private shotPace(now: number, pl: Plan, p: Ent): number {
    if (pl.ps) { const F = this.ent(pl.ps.fouler), back = F && F.on ? Math.hypot(F.x - p.x, F.y - p.y) : 0; return back > 9 && p.x * this.dir(pl.team, this.period) > -20 ? Math.max(18, p.vmax - 9) : p.vmax; } // (no faster than lets the man who fouls him get to him)
    return clamp(Math.hypot(pl.shot!.x - p.x, pl.shot!.y - p.y) / Math.max(0.2, pl.shot!.t - (p === this.has ? 0.7 : 1.3) - now), 8, p.vmax);
  }

  /** How fast to cover this much ice on the way in: easy, or as fast as it takes to be set up a few seconds before the shot. */
  private entryPace(now: number, pl: Plan, dist: number, easy: number): number {
    return clamp(pl.shot ? (dist + 6) / Math.max(0.5, pl.shot.t - 4.2 - now) : 0, easy, 33);
  }

  /**
   * The man with the puck reads the ice: where he skates next, how fast, and why. He looks a second or so ahead at the ways
   * he could go and takes the one with the most room, away from the men on him, where a mate can help, without a hard turn
   * for nothing. Coming up ice he picks the open lane. He keeps to it till he's there, a man steps in his way, or it's time
   * for another look. Never into a prime scoring spot (the house) with no shot coming, and never through the net.
   */
  private route(now: number, pl: Plan, C: Ent, d: number): Route {
    const g = this.going;
    const opps = this.skaters(pl.team === "home" ? "away" : "home"), mates = this.skaters(pl.team).filter((p) => p !== C);
    const u0 = C.x * d, v0 = C.y;
    let press = Infinity;
    for (const o of opps) press = Math.min(press, Math.hypot(o.x - C.x, o.y - C.y));
    // mates still over the line with the puck out: he can't take it in till they've cleared it (with a shot due any moment there's no time to wait)
    if (u0 > RINK.blueLine - 22 && u0 < RINK.blueLine + 2 && !(pl.shot && pl.shot.t - now < 2.2) && this.caughtIn(pl, d).length)
      return this.wait = { x: (RINK.blueLine - 9) * d, y: clamp(v0 + (v0 > 0 ? -14 : 14), -30, 30), pace: 12, why: "holds up at the line till they’re back onside" };
    // the shot's coming from outside the zone: it's brought to where he'll take it, not past there
    if (this.fromOut(now, pl, d)) {
      const x = pl.shot!.x - 5 * d, y = pl.shot!.y * 0.5 + v0 * 0.3, q = Math.hypot(x - C.x, y - C.y);
      return { x, y, pace: clamp(q / Math.max(0.4, pl.shot!.t - 1.4 - now), 8, 24), why: "brings it to the man with the open net" };
    }
    if (g && g.who === C && now < g.until && !this.wait) {
      const left = Math.hypot(g.x - C.x, g.y - C.y), age = now - g.at;
      const cut = age > 0.5 && opps.some((o) => { const k = ((o.x - C.x) * (g.x - C.x) + (o.y - C.y) * (g.y - C.y)) / (left || 1); return k > 1 && k < Math.min(left, 9) && Math.hypot(o.x - C.x - ((g.x - C.x) / (left || 1)) * k, o.y - C.y - ((g.y - C.y) / (left || 1)) * k) < 2.5; });
      if (left > 4 && !cut) return g;
    }
    if (this.going === g && this.wait) { this.going = null; this.wait = null; } // (they're out: a fresh look)
    const seed = Math.round(now * 10) + C.role * 31;
    // the lanes' room: the nearest of them to the line he'd skate, and to where it ends
    const room = (u: number, v: number): [number, number] => {
      let line = 30, end = 30;
      const x = u * d - C.x, y = v - C.y, L2 = x * x + y * y || 1;
      for (const o of opps) {
        const ox = o.x + o.vx * 0.3 - C.x, oy = o.y + o.vy * 0.3 - C.y, k = clamp((ox * x + oy * y) / L2, 0.15, 1);
        line = Math.min(line, Math.hypot(ox - x * k, oy - y * k)); end = Math.min(end, Math.hypot(ox - x, oy - y));
      }
      return [line, end];
    };
    const set = (x: number, y: number, pace: number, why: string, secs: number): Route => { this.going = { x, y, pace, why, who: C, at: now, until: now + secs }; return this.going; };
    if (pl.setAt == null) {
      // up ice and over the line. A rush with the shot coming straight off it goes at the net where he'll shoot from;
      // with none coming he comes in wide and pulls up inside the line, looking for help
      if (pl.entry === "rush" && pl.shot && this.roles[C.role].id === pl.shot.id && pl.shot.t - now - Math.hypot(pl.shot.x - C.x, pl.shot.y - C.y) / 25 < 3.5)
        return set(Math.max(RINK.blueLine + 8, pl.shot.x * d - 6) * d, pl.shot.y, C.vmax, "drives the net: the shot’s coming", 0.6);
      const pinned = this.pinned(pl, d);
      const u = pinned ? clamp(u0 + 8, -78, -RINK.blueLine - 9) : Math.min(u0 + 26, RINK.blueLine + 22), lanes = [-31, -20, -8, 8, 20, 31];
      let best = v0, bs = -Infinity;
      for (const v of lanes) {
        const [line, end] = room(u, v);
        const s = Math.min(line, 12) + Math.min(end, 16) * 0.5 - Math.abs(v - v0) * 0.22 - (u > RINK.blueLine && Math.abs(v) < 12 ? 6 : 0) + hash(seed + v) * 1.5;
        if (s > bs) { bs = s; best = v; }
      }
      if (pinned) return set(u * d, best, 15, "can't get it out", 0.9);
      return set(u * d, best, this.entryPace(now, pl, RINK.blueLine + 14 - u0, pl.entry === "rush" ? 25 : 20), Math.abs(best - v0) > 9 ? "cuts to the open lane" : "carries it up his lane", 1.2);
    }
    // in the zone
    const here = house(u0, v0), sp = Math.hypot(C.vx, C.vy), S = pl.shot && !pl.ps && pl.shot.t > now && pl.shot.t - now < 5.5 && this.roles[C.role].id !== pl.shot.id ? pl.shot : undefined; // (a shot due off a pass from him: he stays where he can make it)
    let pick: [number, number] | null = null, bs = -Infinity, open = 0;
    for (let i = 0; i < 24; i++) {
      const ang = (i % 12) * (Math.PI / 6) + 0.13, r = i < 12 ? 10 : 18;
      const [px, py] = inRink((u0 + Math.cos(ang) * r) * d, v0 + Math.sin(ang) * r, 3.5), u = px * d, v = py;
      if (u < RINK.blueLine + 6 || Math.hypot(u - u0, v - v0) < 5) continue;
      let bad = 0;
      for (const k of [0.25, 0.5, 0.75, 1]) {
        const a = u0 + (u - u0) * k, b = v0 + (v - v0) * k;
        if (a > 83 && a < 94 && Math.abs(b) < 6.5) { bad = 99; break; } // through the crease or the net
        if (house(a, b)) bad += here ? k * 3 : 25; // out of there by the shortest way, or not in at all
      }
      const [line, end] = room(u, v);
      let help = 0;
      for (const m of mates) { const q = Math.hypot(m.x * d - u, m.y - v); if (q > 13 && q < 38) help++; }
      const turn = sp > 4 ? 1 - ((u - u0) * C.vx * d + (v - v0) * C.vy) / (sp * Math.hypot(u - u0, v - v0)) : 0;
      const s = Math.min(line, 10) * 1.1 + Math.min(end, 18) * 0.7 + Math.min(help, 3) * 1.4 - turn * Math.min(sp, 20) * 0.22
        - (u < 34 ? 2.5 : 0) - (u > 90 ? 2 : 0) - (Math.abs(v) > 36 ? 1.5 : 0) - (S ? (this.acrossNet(px, py, S.x, S.y) ? 14 : 0) + (u > 87 ? 6 : 0) : 0) - bad + hash(seed + i) * 1.5;
      if (s > bs) { bs = s; pick = [u, v]; open = end; }
    }
    if (!pick) return set(C.x, C.y, 6, "protects it", 0.6);
    // hounded he goes hard, with room he glides and looks
    const why = here ? "nothing on there: takes it out wide" : press < 8 ? "skates away from pressure" : open > 14 ? "takes the open ice" : "holds it, waiting for help";
    return set(pick[0] * d, pick[1], here || press < 8 ? Math.min(C.vmax, 22) : 13, why, 1.1);
  }

  /**
   * What each man without the puck is there for, and where that takes him now. The jobs follow the puck: with it in deep,
   * somebody's in front of the net, somebody's near enough to help, somebody's high in case it comes back, and the defence
   * holds the line behind them; coming up ice they fill the lanes. A new man has it: the jobs are dealt again (the nearest
   * man takes each). Round his job's place a man keeps finding the open ice, where the puck could get to him.
   */
  private deal(now: number, pl: Plan, d: number, attackers: Ent[]) {
    const C = this.has && this.has.side === pl.team ? this.has : null, u = this.puck[0] * d, v = this.puck[1], inZone = u > RINK.blueLine;
    if (Math.abs(v) > 8 || !this.jobs) this.strong = v >= 0 ? 1 : -1; // the side the puck's on (it has to get well across to change)
    const s = this.strong, where = inZone ? (u > 72 ? "low" : u < 46 ? "high" : "mid") : u < -RINK.blueLine ? "own" : "up";
    const sh = pl.shot && now > pl.shot.t - 3.2 && now < pl.shot.t ? this.ent(pl.shot.id) ?? null : null; // he's off to his spot: the jobs are the others'
    const key = `${pl.start}|${C ? C.role : this.jobs?.c ?? -1}|${where}|${s}|${attackers.map((m) => m.role).join()}|${sh ? 1 : 0}`;
    if (!this.jobs || (this.jobs.key !== key && now - this.jobs.at > 0.5)) {
      // the places, in the attacked end's frame: the defence's first, then the forwards' in order of need
      const D = C && this.roles[C.role].kind === "D";
      const back: Spot[] = where === "own" ? [[-0, -20], [-14, -4]].map(([a, b]) => ({ a, b: b * s, rel: true })) : where === "up" ? [{ a: -20, b: 13 * s, rel: true }, { a: -24, b: -13 * s, rel: true }]
        : D ? [{ a: 37, b: -13 * s }, { a: 36, b: 8 * s }] : [{ a: where === "low" ? 40 : 35, b: 20 * s }, { a: 38, b: -10 * s }];
      const up: Spot[] = where === "own" ? [{ a: 22, b: 35 * s, wall: true }, { a: 14, b: 2 * s, rel: true }, { a: 36, b: -26 * s, rel: true }]
        : where === "up" ? [{ a: 9, b: -27 * s, rel: true }, { a: -7, b: -3 * s, rel: true }, { a: 7, b: 28 * s, rel: true }]
        : where === "low" ? [{ a: 81, b: -4 * s }, { a: 57, b: 10 * s }, { a: 66, b: -25 * s }]
        : where === "mid" ? [{ a: 83, b: -3 * s }, { a: 84, b: 29 * s }, { a: 64, b: -22 * s }] : [{ a: 82, b: 2 * s }, { a: 62, b: 31 * s }, { a: 66, b: -24 * s }];
      const of = new Map<Ent, Spot>(), men = attackers.filter((m) => m !== C && m !== sh && this.roles[m.role].kind !== "G");
      const at = (q: Spot): [number, number] => [(q.wall ? Math.max(u + q.a, -62) : q.rel ? u + q.a : q.a) * d, q.b];
      const deal = (spots: Spot[], who: Ent[]) => { for (const q of spots) { const [x, y] = at(q); const m = who.filter((w) => !of.has(w)).sort((e, f) => Math.hypot(e.x - x, e.y - y) - Math.hypot(f.x - x, f.y - y))[0]; if (m) of.set(m, q); } };
      deal(back, men.filter((m) => this.roles[m.role].kind === "D"));
      deal(up, men.filter((m) => this.roles[m.role].kind !== "D"));
      // whatever's left over (a power play's fifth man, three-on-three)
      deal([...up, ...back].filter((q) => ![...of.values()].includes(q)), men);
      this.jobs = { key, at: now, c: C ? C.role : this.jobs?.c ?? -1, of };
      this.spots.clear();
    }
  }

  /**
   * Who takes whom. The man with the puck (or the one it's going to) gets the nearest checker; the rest take the others,
   * the most dangerous first. They see a pass a beat after it's made, each keeps his man while he sensibly can, and when
   * the puck changes hands they switch: whoever's nearest goes to it and the man he left is picked up.
   */
  private cover(now: number, pl: Plan, defenders: Ent[], attackers: Ent[], holding: Ent | null) {
    const chaser = pl.chaser != null ? this.ent(pl.chaser) ?? null : null;
    const on = holding ?? (this.flight && !this.flight.shot ? this.flight.who ?? null : chaser), W = this.watch;
    if (W.plan !== pl.start) { W.plan = pl.start; W.man = on; W.next = null; W.at = -1; }
    else if (on && on !== W.man) {
      if (W.next !== on) { W.next = on; W.by = now + 0.25 + hash(Math.round(now * 10) + 5) * 0.2; } // the beat it takes to read it
      if (now >= W.by) { W.man = on; W.next = null; W.at = -1; }
    } else W.next = null;
    const men = attackers.filter((p) => this.roles[p.role].kind !== "G"), backs = defenders.filter((p) => this.roles[p.role].kind !== "G");
    const stale = [...this.guards].some(([p, m]) => !backs.includes(p) || !men.includes(m)) || backs.length !== W.n;
    if (W.at >= 0 && now - W.at < 0.8 && !stale) return;
    W.at = now; W.n = backs.length;
    const d = this.dir(pl.team, this.period), gx = RINK.goalLine * d, was = new Map(this.guards), left = new Set(backs);
    const threat = (m: Ent) => (m === W.man ? -1000 : Math.hypot(m.x + m.vx * 0.5 - gx, m.y + m.vy * 0.5));
    this.guards.clear();
    for (const m of men.sort((u, v) => threat(u) - threat(v))) {
      let best: Ent | null = null, bc = Infinity;
      for (const p of left) {
        // how far he has to go to get goal-side of the man; the man he already has is worth a few strides
        const gl = Math.hypot(gx - m.x, m.y) || 1, c = Math.hypot(m.x + ((gx - m.x) / gl) * 4 - p.x - p.vx * 0.3, m.y - (m.y / gl) * 4 - p.y - p.vy * 0.3) - (was.get(p) === m ? 9 : 0);
        if (c < bc) { bc = c; best = p; }
      }
      if (!best) break;
      left.delete(best); this.guards.set(best, m);
    }
  }

  /** Where a man's job (deal) takes him now. */
  private support(now: number, pl: Plan, d: number, p: Ent, attackers: Ent[]): { x: number; y: number } {
    const u = this.puck[0] * d, job = this.jobs!.of.get(p) ?? { a: -28, b: ((p.role % 3) - 1) * 14, rel: true };
    const bu = clamp(job.wall ? Math.max(u + job.a, -62) : job.rel ? u + job.a : job.a, -93, 93), bv = job.b;
    if (job.rel) { const [x, y] = inRink(bu * d, bv, 3); return { x, y }; } // up ice the lanes move with the puck
    const was = this.spots.get(p);
    if (was && now < was.until) return was;
    // the open ice round there: away from the men on him, where the puck could get through to him, and not where he's standing already
    const opps = this.skaters(pl.team === "home" ? "away" : "home"), seed = Math.round(now * 10) + p.role * 17;
    let best: [number, number] = inRink(bu * d, bv, 3), bs = -Infinity;
    for (let i = 0; i < 9; i++) {
      const r = i ? 9 : 0, a = i * (Math.PI / 4) + 0.3, [x, y] = inRink((bu + Math.cos(a) * r) * d, bv + Math.sin(a) * r, 3);
      if (x * d < RINK.blueLine + 4 || (x * d > 84 && Math.abs(y) < 8)) continue;
      let open = 14, lane = 10;
      const X = x - this.puck[0], Y = y - this.puck[1], L2 = X * X + Y * Y || 1;
      for (const o of opps) {
        open = Math.min(open, Math.hypot(o.x - x, o.y - y));
        const k = clamp(((o.x - this.puck[0]) * X + (o.y - this.puck[1]) * Y) / L2, 0, 1); if (k > 0.1) lane = Math.min(lane, Math.hypot(o.x - this.puck[0] - X * k, o.y - this.puck[1] - Y * k));
      }
      let crowd = 0; for (const m of attackers) if (m !== p) { const o = this.spots.get(m) ?? m; const q = Math.hypot(o.x - x, o.y - y); if (q < 14) crowd += 14 - q; }
      if (pl.shot && now > pl.shot.t - 3.2 && now < pl.shot.t) { const q = Math.hypot(pl.shot.x - x, pl.shot.y - y); if (q < 18) crowd += (18 - q) * 1.5; } // out of the shooter's way
      const s2 = open * 0.6 + lane * 0.7 - crowd * 0.5 - (Math.hypot(x - p.x, y - p.y) < 6 ? 3 : 0) + hash(seed + i) * 2;
      if (s2 > bs) { bs = s2; best = [x, y]; }
    }
    const spot = { x: best[0], y: best[1], until: now + 1.1 + hash(seed) * 1.3 };
    this.spots.set(p, spot);
    return spot;
  }

  /** What the man with the puck is up to and why, for the pictures and checks (scripts/play-map.ts). */
  get reason(): string | null { return !this.has ? this.said : this.doing?.who === this.has ? this.doing.why : null; }
  private doing: { who: Ent; why: string } | null = null;

  private step(now: number) {
    const st = this.stop;
    const a = st ? null : this.anchor(now);
    const pl = this.plan;
    const holding = pl && this.has && this.has.side === pl.team ? this.has : undefined;
    if (holding) this.doing = a?.go ? { who: holding, why: a.go.why === "shot" ? "heads for his shot" : a.go.why === "dump" ? "skates it up to dump it in" : a.go.why } : null;
    const targets = new Map<Ent, [number, number]>();
    const pace = new Map<Ent, number>(); // no faster than this
    if (holding && a?.go) pace.set(holding, a.go.pace);
    const after = new Set<Ent>(); // after a loose puck: flat out, but pulling up in time to play it
    const rush = new Set<Ent>(); // going flat out (a hit, a loose puck): no easing into the spot

    if (pl && a) {
      const att = pl.team, def = att === "home" ? "away" : "home";
      const d = a.d;
      const net: [number, number] = [RINK.goalLine * d, 0]; // the net being attacked
      const inZone = a.x * d > RINK.blueLine;
      // attackers
      const attackers = this.onIce[att].map((id) => this.ent(id)!).filter((p) => p && p.on && !p.leaving);
      // onside: nobody else crosses the blue line ahead of the puck
      const puckIn = this.puck[0] * d > RINK.blueLine;
      const onside = (t: [number, number]): [number, number] => (puckIn || t[0] * d < RINK.blueLine - 4 ? t : [(RINK.blueLine - 4) * d, t[1]]);
      this.deal(now, pl, d, attackers);
      for (const p of attackers) {
        if (p === holding) { targets.set(p, a.go ? [a.go.x, a.go.y] : [a.x, a.y]); continue; }
        const sp = this.support(now, pl, d, p, attackers);
        targets.set(p, onside([sp.x, sp.y]));
        pace.set(p, Math.hypot(sp.x - p.x, sp.y - p.y) > 22 || !inZone ? p.vmax : 12);
      }
      if (pl.shot && now <= pl.shot.t) { const sh = this.ent(pl.shot.id); if (sh && sh !== holding && sh.on && !sh.leaving && sh.side === att && now >= pl.shot.t - this.shotLead(pl, sh)) { targets.set(sh, [pl.shot.x, pl.shot.y]); pace.set(sh, this.shotPace(now, pl, sh)); } }
      // up ice he comes back for it no further than he has the time for (the man who gets the second chance too)
      if (pl.shot && !pl.ps && !puckIn && !this.fromOut(now, pl, d) && now > this.inBy(pl, d) - 5 && now < pl.shot.t) {
        const least = Math.min(RINK.blueLine - 6, RINK.blueLine - 22 * (this.inBy(pl, d) - now - 1.2));
        for (const id of [pl.shot.id, ...pl.rebs.map((r) => r.id)]) { const p = this.ent(id), t = p && targets.get(p); if (p && t && p !== holding && p.side === att && t[0] * d < least) { targets.set(p, [least * d, t[1]]); pace.set(p, p.vmax); } }
      }
      // a second chance off it: the man who gets it goes to the net for it (once the puck's in the zone)
      for (const r of pl.rebs) {
        const p = this.ent(r.id);
        if (!p || p === holding || !p.on || p.leaving || p.side !== att || (pl.shot && r.id === pl.shot.id && now <= pl.shot.t) || now > r.t + 0.3) continue;
        const q = Math.hypot(r.x - p.x, r.y - p.y);
        if (now >= r.t - Math.max(2.5, q / 22 + 1.4)) { targets.set(p, onside([r.x, r.y])); pace.set(p, clamp(q / Math.max(0.2, r.t - 0.6 - now), 8, p.vmax)); }
      }
      // a breakaway: he goes in once he has the puck (until then he waits for the pass, meets it, or goes for a loose puck)
      if (pl.ps && now >= pl.ps.t - 4.5 && now <= pl.ps.t) {
        const sh = this.ent(pl.ps.id);
        if (sh && sh.on && !sh.leaving && sh.side === att && this.has !== sh) {
          if (this.flight) targets.set(sh, [this.flight.to[0], this.flight.to[1]]);
          // a mate has it: he waits where he can take the pass (with the puck in the zone, well inside the line, or it's offside)
          else if (this.has) targets.set(sh, puckIn && sh.x * d < RINK.blueLine + 6 ? [(RINK.blueLine + 8) * d, sh.y] : [sh.x, sh.y]);
          else { targets.set(sh, [this.puck[0], this.puck[1]]); rush.add(sh); }
        }
      }
      // a shot from out there: the man nearest the net gets in front of the goalie (a screen)
      if (pl.shot && pl.shot.kind !== "tip" && now >= pl.shot.t - 1.8 && now <= pl.shot.t + 0.2) {
        const sd = Math.hypot(pl.shot.x - net[0], pl.shot.y);
        if (sd > 30) {
          const scr = attackers.filter((p) => this.roles[p.role].id !== pl.shot!.id && p !== holding).sort((u, v) => Math.hypot(u.x - net[0], u.y) - Math.hypot(v.x - net[0], v.y))[0];
          if (scr) targets.set(scr, [net[0] + ((pl.shot.x - net[0]) * 7) / sd, (pl.shot.y * 7) / sd]);
        }
      }
      // defenders: a man each, goal-side; the nearest to the puck pressures it, and they switch when it moves (cover)
      const defenders = this.onIce[def].map((id) => this.ent(id)!).filter((p) => p && p.on && !p.leaving);
      const shooterE = pl.shot && now >= pl.shot.t - 2.5 && now <= pl.shot.t + 0.3 ? this.ent(pl.shot.id) : undefined;
      this.cover(now, pl, defenders, attackers, holding ?? null);
      for (const p of defenders) {
        if (this.roles[p.role].kind === "G") continue;
        const man = this.guards.get(p);
        if (!man) { targets.set(p, [net[0] - 12 * d, clamp(this.puck[1] * 0.2, -5, 5)]); pace.set(p, Math.hypot(net[0] - p.x, p.y) > 40 ? p.vmax : 14); continue; } // nobody to take: home, in front
        // where he sees his man going (not where the man's decided to go)
        const m: [number, number] = [man.x + man.vx * 0.3, man.y + man.vy * 0.3];
        const gx = net[0] - m[0], gy = -m[1], gl = Math.hypot(gx, gy) || 1, side = m[1] >= 0 ? 1 : -1;
        const px = this.puck[0] - m[0], py = this.puck[1] - m[1], pq = Math.hypot(px, py);
        let tx: number, ty: number;
        if (man === shooterE && pl.shot) {
          const ux = gx / gl, uy = gy / gl;
          if (pl.shot.danger === "high") { tx = m[0] - ux * 8 + side * 2; ty = m[1] - uy * 8 + side * 5; } // beaten: well behind him
          else if (pl.shot.danger === "med") {
            tx = m[0] + ux * 2 - uy * 4.5 * side; ty = m[1] + uy * 2 + ux * 4.5 * side; // to one side, a stick in the lane
            if (now >= pl.shot.t - 0.6) this.acts.set(this.roles[p.role].id, { act: Act.Poke, until: pl.shot.t + 0.2 });
          } else { tx = m[0] + ux * 2.5; ty = m[1] + uy * 2.5; } // right in front of him: he shoots through traffic
        } else if (man === this.watch.man) {
          // the puck's his: he closes to a stick's length in the zone, and gives ground in front of a rush
          const gap = inZone ? 3.5 : 9;
          tx = m[0] + (gx / gl) * gap; ty = m[1] + (gy / gl) * gap;
          // coming at him with speed he may try to go round him: a deke, away from whichever side of him the man's on (for the picture only)
          if (man === this.has && now > this.deked) {
            const ex = p.x - man.x, ey = p.y - man.y, far = Math.hypot(ex, ey) || 1, sp = Math.hypot(man.vx, man.vy), id = this.roles[man.role].id;
            if (sp > 13 && far > 3.5 && far < 11 && (ex * man.vx + ey * man.vy) / (far * sp) > 0.75 && (this.acts.get(id)?.until ?? 0) < now && !(pl.shot && pl.shot.t - now < 1.4) && hash(Math.floor(now * 2) * 13 + man.role) < 0.22) {
              this.acts.set(id, { act: man.vx * ey - man.vy * ex > 0 ? Act.DekeR : Act.Deke, until: now + 0.75 }); this.deked = now + 12;
            }
          }
          if (man === this.has && Math.hypot(p.x - man.x, p.y - man.y) < 5 && hash(Math.floor(now * 1.5) * 11 + p.role) < 0.35) this.acts.set(this.roles[p.role].id, { act: Act.Poke, until: now + 0.3 });
        } else if (gl < 14) {
          // the net-front man: tight between him and the net, leaning on him
          tx = m[0] + gx * 0.15; ty = m[1] + gy * 0.15;
          if (Math.hypot(man.x - p.x, man.y - p.y) < 3.6 && hash(Math.floor(now * 2) * 7 + p.role) < 0.4) this.acts.set(this.roles[p.role].id, { act: Act.Check, until: now + 0.3 });
        } else {
          // the others: the farther the puck is from his man, the more he sags off toward the net, a stick in the lane between
          const sag = !inZone ? 0.2 : clamp(0.1 + (pq - 18) * 0.008, 0.12, 0.42), lane = inZone ? clamp(4 + pq * 0.08, 4, 8) : 5;
          tx = m[0] + gx * sag + (px / (pq || 1)) * lane; ty = m[1] + gy * sag + (py / (pq || 1)) * lane;
          pace.set(p, Math.hypot(tx - p.x, ty - p.y) > 14 || !inZone ? p.vmax : 17);
        }
        targets.set(p, [tx, ty]);
      }
      // nobody home: with the puck in their end, the man whose check is farthest from it drops in front of the net
      if (inZone && !defenders.some((p) => { const t = targets.get(p); return this.roles[p.role].kind !== "G" && this.guards.get(p) !== this.watch.man && t && Math.hypot(t[0] - net[0], t[1]) < 13; })) {
        const free = defenders.filter((p) => this.roles[p.role].kind !== "G" && this.guards.get(p) !== this.watch.man && this.guards.get(p) !== shooterE);
        const far = (p: Ent) => { const m = this.guards.get(p); return m ? Math.hypot(m.x - this.puck[0], m.y - this.puck[1]) + Math.hypot(m.x - net[0], m.y) * 0.5 - Math.hypot(p.x - net[0], p.y) * 0.5 : 99; };
        const home = free.sort((u, v) => far(v) - far(u))[0];
        if (home) { targets.set(home, [net[0] - 9 * d, clamp(this.puck[1] * 0.25, -6, 6)]); pace.delete(home); }
      }
      // a loose puck (or a pass on its way): their man goes for it, and the nearest opponent comes to fight him for it
      const shotInAir = !!this.flight?.shot;
      // the shot's coming: the shooter heads for his spot, and the man nearest a loose puck gets it to him
      const shooter = pl.shot ? this.ent(pl.shot.id) : undefined;
      const shotSoon = !!pl.shot && now >= pl.shot.t - Math.max(3.2, shooter && !pl.ps && !this.fromOut(now, pl, d) ? this.shotLead(pl, shooter) : 0) && now < pl.shot.t;
      if (!this.has && shotSoon && pl.chaser === pl.shot!.id && !pl.ps && !(this.flight && this.flight.who === shooter)) { // (a pass to him is his to take)
        const tgt0 = this.flight ? [this.flight.to[0], this.flight.to[1]] : [this.puck[0], this.puck[1]], me = this.ent(pl.shot!.id);
        // (close enough to pick it up himself, he does)
        const own = me && Math.hypot(me.x - tgt0[0], me.y - tgt0[1]) < 7;
        const mate = attackers.filter((p) => this.roles[p.role].kind !== "G" && this.roles[p.role].id !== pl.shot!.id).sort((u, v) => Math.hypot(u.x - tgt0[0], u.y - tgt0[1]) - Math.hypot(v.x - tgt0[0], v.y - tgt0[1]))[0];
        if (mate && !own) pl.chaser = this.roles[mate.role].id;
      }
      // somebody always goes for it: if the man who was going has gone off, or a mate's a good deal nearer now, he does
      if (!this.has && !this.flight && !(pl.taker != null && pl.got == null && now < pl.start + 3)) {
        const at = new Map(this.skaters(att).map((p) => [p, this.meet(p).t])), q = (p: Ent) => at.get(p) ?? 9, was = pl.chaser != null ? this.ent(pl.chaser) : undefined;
        const near = this.skaters(att).filter((p) => !shotSoon || this.roles[p.role].id !== pl.shot!.id || p === was).sort((u, v) => q(u) - q(v))[0];
        if (near && near !== was && (!was || !was.on || was.leaving || q(near) < q(was) - 0.35)) pl.chaser = this.roles[near.role].id;
      }
      if (!this.has && !shotInAir) {
        const ch = pl.chaser != null ? this.ent(pl.chaser) : undefined;
        const pv = this.loose ?? { vx: 0, vy: 0 };
        const tgt = this.flight ? this.flight.next ?? [this.flight.to[0], this.flight.to[1]] : [this.puck[0], this.puck[1]];
        const lead = (p: Ent): [number, number] => { if (!this.flight) { const m = this.meet(p); return [m.x, m.y]; } const t = Math.min(1.2, Math.hypot(p.x - tgt[0], p.y - tgt[1]) / 28); return inRink(tgt[0] + pv.vx * t * 0.6, tgt[1] + pv.vy * t * 0.6, 1.5); };
        if (ch && ch.on && (!ch.leaving || (pl.taker != null && pl.chaser === pl.taker && pl.got == null && now < pl.start + 3))) { targets.set(ch, lead(ch)); rush.add(ch); if (!this.flight) after.add(ch); }
        const opp = defenders.filter((p) => this.roles[p.role].kind !== "G").sort((u, v) => Math.hypot(u.x - tgt[0], u.y - tgt[1]) - Math.hypot(v.x - tgt[0], v.y - tgt[1]))[0];
        if (opp && Math.hypot(opp.x - tgt[0], opp.y - tgt[1]) < 40) { targets.set(opp, lead(opp)); rush.add(opp); if (!this.flight) after.add(opp); }
        // a loose puck round the crease: a man from each side crashes it too, and they lean on each other
        if (Math.abs(tgt[0]) > 68 && Math.abs(tgt[1]) < 22) {
          const crash = (ps: Ent[], skip: (Ent | undefined)[]) => ps.filter((p) => this.roles[p.role].kind !== "G" && !skip.includes(p)).sort((u, v) => Math.hypot(u.x - tgt[0], u.y - tgt[1]) - Math.hypot(v.x - tgt[0], v.y - tgt[1]))[0];
          const a2 = crash(attackers, [ch]), d2 = crash(defenders, [opp]);
          for (const q of [a2, d2]) if (q && Math.hypot(q.x - tgt[0], q.y - tgt[1]) < 30) { targets.set(q, inRink(tgt[0] + (q === a2 ? -2 : 2) * d, tgt[1] + (q === a2 ? 2 : -2), 1.5)); rush.add(q); }
          if (a2 && d2 && Math.hypot(a2.x - d2.x, a2.y - d2.y) < 3.5 && hash(Math.floor(now * 2) * 13 + a2.role) < 0.5) { this.acts.set(this.roles[a2.role].id, { act: Act.Check, until: now + 0.3 }); this.acts.set(this.roles[d2.role].id, { act: Act.Check, until: now + 0.3 }); }
        }
      }
      // a takeaway: the taker skates in on the carrier
      if (this.has && this.has.side !== att && pl.taker != null) {
        const tk = this.ent(pl.taker);
        if (tk && tk.on) { targets.set(tk, [this.has.x, this.has.y]); rush.add(tk); targets.set(this.has, [this.has.x, this.has.y]); }
      }
    }
    // goalies: square to the puck at the top of the crease
    for (const side of ["home", "away"] as const) {
      const g = this.goalie[side];
      if (g == null) continue;
      const p = this.ent(g)!;
      const d = this.dir(side, this.period);
      const nx = -RINK.goalLine * d;
      // where to look: the puck, or where a pass across is going (he pushes over with it)
      const pass = this.flight && !this.flight.shot ? this.flight : null;
      const lx = pass ? pass.to[0] : this.puck[0], ly = pass ? pass.to[1] : this.puck[1];
      const ang = Math.atan2(ly, lx - nx);
      const far = Math.hypot(lx - nx, ly);
      const depth = clamp((far - 10) / 9, 1.2, 4.5); // out to cut down a long one, back in on a close one
      targets.set(p, [nx + Math.cos(ang) * depth, clamp(Math.sin(ang) * depth, -3.5, 3.5)]);
      if (Math.sign(Math.cos(ang)) !== Math.sign(d) && Math.abs(Math.cos(ang)) > 0.05) targets.set(p, [nx + d * 1.5, 0]);
      if (pass && Math.abs(lx - nx) < 45) rush.add(p);
      // set: still and square as the shot comes at him
      const nl = this.launches[0];
      if (nl && this.sideOf(nl.e.team) !== side && nl.at - now < 0.3 && nl.at - now > -0.05) targets.set(p, [p.x, p.y]);
      // a loose puck in the crease: he goes down on it
      if (this.loose && !this.has && !this.flight && Math.hypot(this.puck[0] - nx, this.puck[1]) < 9 && (this.puck[0] - nx) * d > -1) {
        targets.set(p, [nx + (this.puck[0] - nx) * 0.6, clamp(this.puck[1] * 0.6, -3.5, 3.5)]);
        this.acts.set(this.roles[p.role].id, { act: Act.Save, until: now + 0.3 });
      }
    }
    // a breakaway that ends in a penalty shot: the man who fouls him has been marking him tight, goal-side; then he's beaten
    // (they all are) and chases him down from behind, and the man fouled goes down
    let chaser: Ent | undefined, chaseCap = 0;
    if (pl && a && pl.ps && now >= pl.ps.t - 9 && now <= pl.ps.t + 0.3) {
      const D = this.ent(pl.ps.id), F = this.ent(pl.ps.fouler), d = a.d, left = pl.ps.t - now;
      if (D && D.on && !D.leaving && D.side === pl.team) {
        const def = pl.team === "home" ? "away" : "home";
        let k = 0;
        for (const id of this.onIce[def]) {
          const p = this.ent(id);
          if (!p || !p.on || p.leaving || this.roles[p.role].kind === "G") continue;
          if (p === F) {
            chaser = p; rush.add(p); chaseCap = Math.min(33, Math.hypot(D.vx, D.vy) + 4 + Math.max(0, Math.hypot(D.x - p.x, D.y - p.y) - 5)); // (as quick as he has to be to catch him, within NHL top speed)
            if (left > 4.5) { const gx = RINK.goalLine * d - D.x, gy = -D.y, gl = Math.hypot(gx, gy) || 1; targets.set(p, [D.x + (gx / gl) * 4, D.y + (gy / gl) * 4]); }
            else {
              const gap = clamp(left * 2.2, 2.4, D.vx * d < 12 && left > 2 ? 3.5 : 9); // (close till he's away)
              targets.set(p, [D.x + D.vx * 0.3 - d * gap, D.y + D.vy * 0.3 + (D.y >= 0 ? 1.6 : -1.6)]);
              if (p.vx * d < 0) chaseCap = Math.min(chaseCap, Math.sqrt(2 * 14 * Math.max(0, (p.x - D.x) * d + gap))); // (getting in behind him: he doesn't go flying on past)
              if (left < 0.6) this.acts.set(id, { act: Act.Poke, until: pl.ps.t + 0.4 });
            }
          } else if (left <= 4.5 && (p.x - D.x) * d > -6) { targets.set(p, [D.x - d * (10 + 6 * k), D.y * 0.5 + (k % 2 ? 12 : -12)]); rush.add(p); k++; }
        }
        if (now >= pl.ps.t - 0.05) this.acts.set(pl.ps.id, { act: Act.Down, until: pl.ps.t + DOWN });
      }
    }
    // officials, one of each to an end: a referee goes in deep there and trails the play out of it, a linesman holds the blue
    // line and comes up toward the middle when they're all down the other end
    const px = this.puck[0];
    const refAt = (d: number) => { const u = px * d; return d * clamp(u + 40 - 26 * clamp((u + 10) / 60, 0, 1), -18, 80); };
    const lineAt = (d: number) => d * clamp(26 + Math.min(0, px * d + 20) * 0.45, 3, 26);
    const off = [[refAt(1), -39], [refAt(-1), 39], [lineAt(1), -39.6], [lineAt(-1), 39.6]];
    for (let i = 0; i < 4; i++) targets.set(this.ents[i], off[i] as [number, number]);
    if (this.dropper[0] >= 0 && now < this.lastDrop + 1.4) { const L = this.ents[this.dropper[0]]; targets.set(L, [L.x, L.y + 8 * this.dropper[1]]); } // (he's just dropped it: back out of the way first)
    // a stoppage: coast to a stop (a goal's scorers celebrate), then everyone to his place for the faceoff
    const easy = new Set<Ent>(); // skating to a place they've seconds to reach: at the pace the time left calls for
    if (st) {
      if (now < st.form) {
        for (const p of this.ents) if (p.side !== "ref" && this.roles[p.role].kind !== "G") targets.delete(p);
        if (st.cause === "goal" && st.scorer != null && (!this.flight || now > this.flight.t1)) { // (once it's in)
          const sc = this.ent(st.scorer);
          if (sc && sc.side !== "ref") {
            const ch = (st.cheer ??= this.cheer(sc));
            targets.set(sc, ch.spot); pace.set(sc, 15);
            // (theirs leave them to it)
            for (const p of this.ents) if (p.on && !p.leaving && p.side !== "ref" && p.side !== sc.side && this.roles[p.role].kind !== "G") {
              const ax = p.x - ch.spot[0], ay = p.y - ch.spot[1], m = Math.hypot(ax, ay) || 1;
              if (m < 17) { targets.set(p, inRink(ch.spot[0] + (m > 1 ? ax / m : -Math.sign(sc.x || 1)) * 20 - Math.sign(sc.x || 1) * 6, ch.spot[1] + (ay / m) * 20, 4)); pace.set(p, 9); }
            }
            for (const [p, ang] of ch.ring) if (p.on && !p.leaving) {
              // to his own side of him, wherever he's got to; up close, no faster than he's going
              const lead = Math.min(0.8, Math.hypot(sc.x - p.x, sc.y - p.y) / 40), at = inRink(sc.x + sc.vx * lead + Math.cos(ang) * 2.7, sc.y + sc.vy * lead + Math.sin(ang) * 2.7, 2);
              targets.set(p, at); rush.add(p);
            }
          }
        }
      } else if (st.timeout && now < st.drop - TIMEOUT.back) {
        // a timeout: the skaters stand in a half ring at their bench, round the coach
        for (const side of ["home", "away"] as const) {
          const men = this.skaters(side).sort((u, v) => u.x - v.x);
          men.forEach((p, k) => { const a = men.length > 1 ? (k / (men.length - 1) - 0.5) * 2 : 0; targets.set(p, [BENCH[side][0] + a * 8, 39 - (1 - a * a) * 4.5]); pace.set(p, 16); });
        }
      } else {
        for (const [p, tg] of this.formation(st)) { targets.set(p, tg); easy.add(p); }
        // the centres crouch over the dot for the last couple of seconds
        if (now > st.drop - 2.2) for (const p of this.centres) { const tg = targets.get(p)!; if (Math.hypot(tg[0] - p.x, tg[1] - p.y) < 3) this.acts.set(this.roles[p.role].id, { act: Act.Faceoff, until: st.drop + 0.2 }); }
      }
      // the linesman fetches the puck and skates it to the dot; his partner and the referees go to their places
      const L = this.ents[st.linesman];
      if (now >= (st.brawl ? st.brawl.fetchFrom : st.start + (st.reason === "offside" ? 2.3 : 1.2)) && !this.flight) {
        const [qx, qy] = this.puck, dot: [number, number] = [st.fx, st.fy + (st.fy >= 0 ? -3 : 3)];
        if (st.relay == null && !st.fetched) st.relay = (Math.hypot(L.x - qx, L.y - qy) + Math.hypot(qx - st.fx, qy - st.fy)) / 20 + 3 > st.drop - now ? (st.linesman === 2 ? 3 : 2) : -1;
        const G = st.relay! >= 0 ? this.ents[st.relay!] : L;
        if (!st.fetched) {
          const at: [number, number] = this.netted ? [(RINK.goalLine - 1.6) * Math.sign(qx), qy * 0.8] : inRink(qx, qy, 2); // (out of the net from in front of it)
          targets.set(G, at); rush.add(G);
          if (Math.hypot(G.x - at[0], G.y - at[1]) < (this.goalieAt(Math.sign(qx)) && Math.abs(qx) > 80 ? 4 : 3)) { st.fetched = true; this.loose = null; }
        }
        if (st.fetched || G !== L) { targets.set(L, dot); easy.add(L); }
      } else targets.delete(L);
      const other = this.ents[st.linesman === 2 ? 3 : 2];
      if (st.fetched || this.roles[other.role] !== this.roles[st.relay ?? -1]) { targets.set(other, [clamp(Math.sign(st.fx || 1) * RINK.blueLine, -27, 27), st.fy >= 0 ? -39.6 : 39.6]); easy.add(other); }
      targets.set(this.ents[0], [clamp(st.fx + 18 * Math.sign(st.fx || 1), -82, 82), -39]); easy.add(this.ents[0]);
      targets.set(this.ents[1], [clamp(st.fx - 30 * Math.sign(st.fx || 1), -60, 60), 39]); easy.add(this.ents[1]);
      if (st.brawl) this.brawlTargets(st, st.brawl, now, targets, rush, easy);
    }
    // the officials' signals: he pulls up for one, unless it's he who's getting the puck
    this.foulStep(now, st, targets, rush);
    if (!st) this.armUp(now);
    if (this.signals.length) {
      this.signals = this.signals.filter((g) => g.until > now);
      for (const g of this.signals) if (g.from <= now && g.face && !rush.has(g.p)) { targets.set(g.p, [g.p.x + g.p.vx * 0.3, g.p.y + g.p.vy * 0.3]); easy.delete(g.p); }
    }
    // the shooter winds up just before the puck leaves his stick; a blocker steps into the lane
    const next = this.launches[0] ?? this.coming(now);
    if (next && next.at - now > 0) {
      const id = next.e.type === "goal" ? next.e.scorer : next.e.shooter;
      // the wind-up: a slap shot's big backswing, a wrist or snap shot loaded on the back foot, a tip the blade out for it
      const ty = next.e.shotType;
      const act = this.oneTimer(id, now) ? Act.Slap : shotAct(ty); // (a one-timer: his stick's up as the pass comes)
      const wind = act === Act.Slap ? 0.95 : act === Act.Tip ? 0.6 : 0.5;
      const by = this.ent(id), his = !!by && (act === Act.Tip ? this.tipping(by, now) || Math.hypot(by.x - this.puck[0], by.y - this.puck[1]) < 9 : by === this.has || (act !== Act.Shoot && act !== Act.Backhand) || Math.hypot(by.x - this.puck[0], by.y - this.puck[1]) < 5); // (a wrist shot: once the puck's got to him)
      const up = this.acts.get(id);
      if (his && next.at - now <= wind && !(up?.act === act && up.until >= next.at)) this.acts.set(id, { act, until: next.at + 0.6 }); // (and holds the follow-through)
      if (next.e.type === "shot" && next.e.result === "block" && next.at - now <= 1.2) {
        const b = this.blockerFor(next.e), sh = this.ent(id);
        if (b && sh) {
          const d = this.dir(this.sideOf(next.e.team), this.period);
          const lane = inRink(sh.x + (RINK.goalLine * d - sh.x) * 0.3, sh.y * 0.7, 2);
          targets.set(b, lane); rush.add(b);
          if (next.at - now < 0.5) this.acts.set(this.roles[b.role].id, { act: Act.Save, until: next.at + 0.5 });
        }
      }
    }
    // hits: the hitter goes and gets his man (if he's anywhere near), and knocks him off his line
    if (st) for (const h of this.hitQ) { if (!h.done && h.at < st.drop + 2) h.at = st.drop + 2 + hash(h.by) * 4; }
    if (!st) {
      for (const h of this.hitQ) {
        if (h.done) continue;
        if (now > h.at + 1.5) { h.done = true; this.tally.hits++; continue; }
        if (now < h.at - 2.5) continue;
        const H = this.ent(h.by), V = this.ent(h.on);
        if (!H || !V || !H.on || !V.on || H.leaving || V.leaving) { h.done = true; continue; }
        const dist = Math.hypot(V.x - H.x, V.y - H.y);
        if (dist > 65) { if (now >= h.at) { h.done = true; this.tally.hits++; } continue; }
        targets.set(H, [V.x + V.vx * 0.2, V.y + V.vy * 0.2]); rush.add(H);
        if (now >= h.at - 0.9 && V !== this.has) targets.set(V, [V.x + V.vx * 0.15, V.y + V.vy * 0.15]);
        // (labels for the picture only, and never over something he's already doing)
        const free = (id: number) => { const s = this.acts.get(id); return !s || s.until < now || s.act === Act.Lineup; };
        if (dist < 11 && free(h.by)) this.acts.set(h.by, { act: Act.Lineup, until: now + 0.15 });
        if (dist < 3.4) {
          // contact: he's knocked away, the hitter stops short
          const ux = (V.x - H.x) / (dist || 1), uy = (V.y - H.y) / (dist || 1);
          V.vx += ux * 10; V.vy += uy * 10;
          const vs = Math.hypot(V.vx, V.vy); if (vs > 30) { V.vx *= 30 / vs; V.vy *= 30 / vs; }
          H.vx *= 0.35; H.vy *= 0.35;
          this.acts.set(h.by, { act: Act.Check, until: now + 0.5 });
          if (h.big && free(h.on) && !this.needed(V, now)) this.fell(V, now); // (a big one puts him on his back, if the play can do without him)
          else if (free(h.on)) this.acts.set(h.on, { act: Act.Hit, until: now + 0.9 });
          h.done = true; this.tally.hits++; this.tally.landed++;
          if (this.has === V && pl && V.side !== pl.team) { /* he keeps it: the engine says the possession goes on */ }
        }
      }
      if (this.hitQ.length > 40) this.hitQ = this.hitQ.filter((h) => !h.done);
    }
    // onside: nobody of theirs but the man with the puck crosses the blue line ahead of it (whatever else he's up to)
    if (pl && a) {
      const d = a.d;
      const L = this.has ? null : this.loose, sp = L ? Math.hypot(L.vx, L.vy) : 0, slides = L && sp > 0 && L.vx * d < 0 ? (L.vx * d * Math.min(1.5, sp / 9)) * (1 - Math.min(1.5, sp / 9) / (2 * (sp / 9))) : 0; // (one sliding back out: they see it coming)
      if (this.puck[0] * d + slides <= RINK.blueLine + 3) { // until it's clearly in (a carrier stickhandling along the line doesn't count)
        for (const id of this.onIce[pl.team]) {
          const p = this.ent(id); const tg = p ? targets.get(p) : undefined;
          if (!p || !tg || p === this.has || tg[0] * d < RINK.blueLine - 6) continue;
          if (!this.has && pl.chaser === this.roles[p.role].id && (this.puck[0] * d > RINK.blueLine || !this.flight)) continue; // going for a loose puck: that's fine
          const u = p.x * d, puckU = this.puck[0] * d;
          if (puckU > RINK.blueLine + 3 && u > RINK.blueLine) continue; // (still in, and so is he)
          if (puckU <= RINK.blueLine && u > RINK.blueLine) { targets.set(p, [(RINK.blueLine - 6) * d, tg[1]]); rush.add(p); continue; } // caught over it: back out, quick
          const runs = !!pl.shot && !pl.ps && !this.fromOut(now, pl, d) && now >= this.inBy(pl, d) - 2.2 && now < pl.shot.t + 1 && (this.roles[p.role].id === pl.shot.id || pl.rebs.some((r) => r.id === this.roles[p.role].id));
          if (runs && u < RINK.blueLine) {
            // the shooter, on his way to his spot: he hangs back, then hits the line in stride just as the puck's due there
            if (this.flight?.who === p) { const f = this.flight; targets.set(p, [f.to[0], f.to[1]]); rush.delete(p); pace.set(p, clamp((Math.hypot(f.to[0] - p.x, f.to[1] - p.y) - 1) / Math.max(0.1, f.t1 - now), 3, p.vmax)); continue; } // (he meets the pass there, no sooner)
            const left = this.inBy(pl, d) - now;
            if (left > 1.7) { targets.set(p, [-4 * d, tg[1] * 0.8]); pace.set(p, p.vmax); continue; }
            // (held up, it isn't coming on time by a pass or on a stick: he holds up too)
            const v = this.has ? this.has.vx * d : 0, pass = Math.hypot((RINK.blueLine - 1) * d - this.puck[0], p.y - this.puck[1]) / 90;
            const eta = left > pass + 0.1 ? left : Math.max(0.1, left, (RINK.blueLine - puckU) / Math.max(10, v));
            if (u < RINK.blueLine - 1) { pace.set(p, clamp((RINK.blueLine - 1 - u) / eta, 3, p.vmax)); continue; }
          } else if (pl.shot && now >= pl.shot.t - 3 && this.roles[p.role].id === pl.shot.id && puckU > RINK.blueLine - 40) {
            // over the line as the puck is
            const v = this.has ? this.has.vx * d : this.flight ? ((this.flight.to[0] - this.flight.from[0]) * d) / (this.flight.t1 - this.flight.t0) : (this.loose?.vx ?? 0) * d;
            const eta = puckU > RINK.blueLine ? 0 : (RINK.blueLine - puckU) / Math.max(6, v);
            if (u < RINK.blueLine - 1) { pace.set(p, clamp((RINK.blueLine - 1 - u) / Math.max(0.1, eta), 3, p.vmax)); continue; }
          }
          targets.set(p, [(RINK.blueLine - 6) * d, tg[1]]);
          if (u < RINK.blueLine && p.vx * d > 8) { rush.delete(p); pace.set(p, Math.min(pace.get(p) ?? p.vmax, Math.sqrt(9 + 26 * Math.max(0, RINK.blueLine - 3 - u)))); } // (pulling up in time)
        }
      }
    }
    // time served: out of the door, and across to his bench (unless he's straight into the play: shift)
    const clock = st ? Math.min(this.stopClock, now - this.lag) : now - this.lag;
    for (const [p, s] of this.serving) {
      if (p.on || clock < s.end || now < s.from) continue;
      this.serving.delete(p);
      p.on = true; p.leaving = "bench"; p.x = BOX[s.side][0]; p.y = BOX[s.side][1] + 3; p.vx = 0; p.vy = 0;
    }
    // a man whose place somebody else has taken heads off too (the ones in a scrum are changed while they're still in it)
    if (Math.round(now * 10) % 5 === 0) for (const p of this.ents) if (p.on && !p.leaving && p.side !== "ref" && !(st?.brawl && !st.brawl.sent && st.brawl.men.includes(p)) && this.goalie[p.side] !== this.roles[p.role].id && !this.onIce[p.side].includes(this.roles[p.role].id)) p.leaving = "bench";
    // leaving for the bench or the box
    for (const p of this.ents) {
      if (!p.on || !p.leaving || p.side === "ref") continue;
      if (pl && pl.taker != null && pl.got == null && now < pl.start + 3 && this.roles[p.role].id === pl.taker) continue; // he takes the puck first
      const dest = this.wayOff(p, p.side);
      targets.set(p, dest);
      if (Math.hypot(dest[0] - p.x, dest[1] - p.y) < 2.5) { p.on = false; p.leaving = null; }
    }

    // the men who are down: they slide to a stop where they are
    for (const [p, until] of this.fallen) { if (now >= until || !p.on) this.fallen.delete(p); else { targets.delete(p); rush.delete(p); } }

    // move everyone toward their target: a top speed, a limit on acceleration, slowing on arrival
    const frozen = now < this.faceoffUntil;
    const fb = st?.brawl, fighting = fb && now >= fb.t0 && now < fb.t1 ? fb.men : [];
    for (const p of this.ents) {
      if (!p.on || fighting.includes(p)) continue;
      const to = targets.get(p), tg = to && (Math.abs(p.x) >= 80 || Math.abs(to[0]) >= 80) && this.roles[p.role].kind !== "G" ? this.around(p, to) : to; // (nowhere near a net, most of the time)
      let dvx = 0, dvy = 0;
      let acc = p.vmax > 20 ? 20 : 12;
      const brings = !!st && (st.fetched || (st.relay ?? -1) >= 0) && p === this.ents[st.linesman]; // the linesman who'll drop it, on his way to the dot
      if (st && !tg) acc = 7; // coasting to a stop after the whistle
      if (this.fallen.has(p)) acc = 13;
      if (p === chaser) acc = 30; // on the man he's about to haul down
      if (tg && !frozen) {
        const dx = tg[0] - p.x, dy = tg[1] - p.y;
        const dist = Math.hypot(dx, dy);
        // at a stoppage they skate to their places at the pace the time left calls for (a goalie a long way off hurries)
        const cap = brings ? 28 : st && easy.has(p) ? clamp((dist / Math.max(0.6, st.drop - 1.2 - now)) * 1.3, 5, Math.max(p.vmax, 24)) : p.side === "ref" && rush.has(p) ? 28 : p === chaser ? Math.max(p.vmax, chaseCap) : rush.has(p) ? p.vmax : Math.min(p.vmax, pace.get(p) ?? Infinity);
        const want = after.has(p) ? Math.min(cap, Math.sqrt(32 * dist) + 5 + (this.loose ? Math.hypot(this.loose.vx, this.loose.vy) * 0.6 : 0)) : rush.has(p) || (p === holding && !!a?.go && a.go.why !== "shot") ? Math.min(cap, Math.max(dist * 3, 8)) : Math.min(cap, Math.sqrt(2 * acc * 0.8 * dist), dist * 3); // brake in time to stop at the spot (unless going flat out)
        dvx = (dist > 0.01 ? (dx / dist) * want : 0) - p.vx;
        dvy = (dist > 0.01 ? (dy / dist) * want : 0) - p.vy;
      } else { dvx = -p.vx; dvy = -p.vy; }
      const dv = Math.hypot(dvx, dvy), lim = acc * DT;
      if (dv > lim) { dvx *= lim / dv; dvy *= lim / dv; }
      p.vx += dvx; p.vy += dvy;
      // with it in the zone he keeps it in: he pulls up at the blue line, and works along it
      if (pl && a && (p === holding || (this.flight?.who === p && !this.flight.shot)) && p.side === pl.team && !this.wait && !this.fromOut(now, pl, a.d) && p.x * a.d > RINK.blueLine && this.puck[0] * a.d > RINK.blueLine) {
        const most = Math.sqrt(40 * Math.max(0, p.x * a.d - RINK.blueLine - 2.4));
        if (-p.vx * a.d > most) p.vx = -most * a.d;
      }
      const x0 = p.x, y0 = p.y; p.x0 = x0; p.y0 = y0;
      p.x += p.vx * DT; p.y += p.vy * DT;
      if (p.leaving && p.side !== "ref") headOff(p, this.wayOff(p, p.side));
      else {
        if (p.side !== "ref") [p.x, p.y] = inRink(p.x, p.y, 1.5);
        const clear = Math.abs(p.x) > 86 && this.roles[p.role].kind !== "G" ? offNet(p.x, p.y, 0.8) : null;
        if (clear) { p.x = clear[0]; p.y = clear[1]; }
        const q = Math.hypot(p.x - x0, p.y - y0); // (the boards turn him; they don't speed him up)
        if (q > 3.3) { p.x = x0 + ((p.x - x0) * 3.3) / q; p.y = y0 + ((p.y - y0) * 3.3) / q; }
      }
      const sp = Math.hypot(p.vx, p.vy);
      if (sp > 3) p.h = (Math.atan2(p.vy, p.vx) * 180) / Math.PI;
      else p.h = (Math.atan2(this.puck[1] - p.y, this.puck[0] - p.x) * 180) / Math.PI;
      if (sp <= 3 && st?.timeout && now >= st.form && now < st.drop - TIMEOUT.back && p.side !== "ref" && this.roles[p.role].kind !== "G") p.h = (Math.atan2(46 - p.y, BENCH[p.side][0] - p.x) * 180) / Math.PI; // listening to the coach
      if (sp <= 3 && brings) p.h = (Math.atan2(st.fy - p.y, st.fx - p.x) * 180) / Math.PI; // over the dot, facing it
      if (this.tipping(p, now)) p.h = this.tipAt!.h; // in front, turned to the shot that's coming
      const role = this.roles[p.role];
      const special = role.id >= 0 ? this.acts.get(role.id) : undefined;
      p.act = this.fallen.has(p) ? Act.Down : p.leaving === "box" ? Act.Box : p.leaving === "bench" && !(special && special.until >= now && (special.act === Act.Slap || special.act === Act.Shoot)) /* (he hits it, then goes) */ ? Act.Bench : special && special.until >= now ? special.act : sp > 6 ? Act.Skate : Act.Glide;
      if (p.side === "ref" && !brings) {
        const g = this.signals.find((x) => x.p === p && x.from <= now && x.until > now);
        if (g) { p.act = g.act; if (g.face && sp < 9) p.h = (Math.atan2(g.face[1] - p.y, g.face[0] - p.x) * 180) / Math.PI; }
      }
      // the linesman bends over the dot with it, and drops it
      const drops = p === this.ents[this.dropper[0]] && now < this.lastDrop + 1.2;
      if (drops) p.h = -90 * this.dropper[1]; // (backing out of there, still facing it)
      if ((brings && now > st!.drop - 1.7 && Math.hypot(st!.fx - p.x, st!.fy - p.y) < 4.5) || (drops && now < this.lastDrop + 0.2)) p.act = Act.Faceoff;
      if (p.act === Act.Faceoff && p.side !== "ref") p.h = this.dir(p.side, this.period) > 0 ? 0 : 180; // the centres: face to face
      if (p.act === Act.Save && role.kind !== "G") p.h = (Math.atan2(this.puck[1] - p.y, this.puck[0] - p.x) * 180) / Math.PI; // blocking one: square to it
      // shooting: square to the net he's shooting at
      if ((p.act === Act.Shoot || p.act === Act.Backhand || p.act === Act.Slap || p.act === Act.Tip) && p.side !== "ref" && !this.tipping(p, now)) { const nx = RINK.goalLine * this.dir(p.side, this.period); p.h = (Math.atan2(-p.y, nx - p.x) * 180) / Math.PI; }
    }

    this.offGoalies();
    if (st?.brawl) this.brawlStep(st.brawl, now);
    // the puck: carried, passed, shot, loose (at a stoppage, in the linesman's hand on his way to the dot)
    this.movePuck(now, a?.dump ?? false);
    if (st && !this.flight && st.fetched) {
      const L = this.ents[st.linesman];
      // (at his side while he skates; held out over the dot for the last second and a half)
      const lx = st.fx - L.x, ly = st.fy - L.y, lq = Math.hypot(lx, ly) || 1, over = lq < 4.5 ? clamp((now - (st.drop - 1.5)) / 0.5, 0, 1) : 0, out = lq < 4.5 ? Math.min(lq, 0.8 + 1.8 * over) : 0.8;
      const hand = inRink(L.x + (lx / lq) * out, L.y + (ly / lq) * out, 0.3), high = 3.2 - 0.5 * over;
      // (a long way short of the dot, he throws it the rest of the way, to his partner there)
      const throwT = clamp(Math.hypot(hand[0] - st.fx, hand[1] - st.fy) / 70, 0.35, 1.6);
      if (st.toss || now > st.drop - throwT) {
        st.toss ??= [this.puck[0], this.puck[1], throwT, this.puck[2]];
        const k = clamp(1 - (st.drop - now) / st.toss[2], 0, 1);
        const over = netOnWay(st.toss[0], st.toss[1], st.fx, st.fy) != null ? 5 * Math.sin(Math.PI * Math.min(1, k * 1.6)) : 0; // (over the net, if it's in the way)
        this.puck = [st.toss[0] + (st.fx - st.toss[0]) * k, st.toss[1] + (st.fy - st.toss[1]) * k, Math.max(0, st.toss[3] * (1 - k * k) + Math.max(0, over))];
      } else {
        // in his hand (thrown to him, if his partner went for it)
        const dx = hand[0] - this.puck[0], dy = hand[1] - this.puck[1], q = Math.hypot(dx, dy), k = Math.min(1, (65 * DT) / (q || 1));
        this.puck = [this.puck[0] + dx * k, this.puck[1] + dy * k, q < 3 ? high : clamp(q * 0.12, 3.2, 7)];
      }
    }
    this.keepOut();
  }

  /** The next shot, if it's about to go: known a moment ahead, so a man can wind up for it and another can get in front of it. */
  private coming(now: number): { at: number; e: Extract<GameEvent, { type: "shot" | "goal" }> } | undefined {
    for (let i = this.ev; i < this.evs.length && this.showT[i] <= now + 1.3; i++) {
      const e = this.evs[i];
      if (e.type === "faceoff" || e.type === "shootout") return undefined; // (a penalty called on the play: he shoots all the same)
      if (e.type === "shot" || e.type === "goal") return e.penaltyShot ? undefined : { at: Math.max(this.showT[i], this.flightEnd + 0.05), e };
    }
    return undefined;
  }

  /** Who blocks a shot: the man the engine names if he's out there, else the defender nearest the shooter. */
  private blockerFor(e: Extract<GameEvent, { type: "shot" }>): Ent | undefined {
    const named = e.blocker != null ? this.ent(e.blocker) : undefined;
    if (named && named.on && !named.leaving) return named;
    const def = this.sideOf(e.team) === "home" ? "away" : "home";
    const sh = this.ent(e.shooter);
    return this.onIce[def].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving).sort((u, v) => (sh ? Math.hypot(u.x - sh.x, u.y - sh.y) - Math.hypot(v.x - sh.x, v.y - sh.y) : 0))[0];
  }

  /** The puck is loose with this velocity (feet a second). */
  /**
   * The man with the puck reads the ice: who to pass to now, if anyone. The shot's coming: to the man who takes it (for a
   * tip, the point man who'll fire it at him) as soon as he's at his spot and open, and nobody else once it's set up; the
   * shooter keeps it himself. Otherwise he moves it when he's pressed or a man is free; hounded, he may chip it off the
   * boards, force it into traffic or have it poked away ("loose": it's gone, and his club gets to it first). Never back out
   * of the zone to a man outside it.
   */
  private read(now: number, pl: Plan, d: number): Ent | "loose" | undefined {
    const C = this.has!;
    const mates = this.onIce[pl.team].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && p !== C && this.roles[p.role].kind !== "G");
    const opps = this.onIce[pl.team === "home" ? "away" : "home"].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G");
    const inZone = this.puck[0] * d > RINK.blueLine;
    // onside, and not standing in the house with no shot coming (that's a pass to a man who'd have to shoot)
    const pinned = this.pinned(pl, d);
    const legal = (m: Ent) => (!inZone || (!!pl.shot && this.roles[m.role].id === pl.shot.id) || !house((m.x + m.vx * 0.4) * d, m.y + m.vy * 0.4)) && (inZone || m.x * d < RINK.blueLine + 1) && (!pinned || m.x * d < -RINK.blueLine - 4) && (!inZone || m.x * d > RINK.blueLine + (pl.shot && this.roles[m.role].id === pl.shot.id ? 0.3 : 2) || (this.fromOut(now, pl, d) && this.roles[m.role].id === pl.shot!.id)) && ((!!pl.shot && this.roles[m.role].id === pl.shot.id) || !house(m.x * d, m.y));
    // how open a man is: the closest any of them is to him, or to the lane to him
    const open = (m: Ent) => {
      const ax = this.puck[0], ay = this.puck[1], bx = m.x, by = m.y, L2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
      let best = Infinity;
      for (const o of opps) {
        const t = clamp(((o.x - ax) * (bx - ax) + (o.y - ay) * (by - ay)) / L2, 0, 1);
        best = Math.min(best, Math.hypot(o.x - (ax + (bx - ax) * t), o.y - (ay + (by - ay) * t)));
      }
      return best;
    };
    if (pl.shot) {
      const S = this.ent(pl.shot.id);
      // still outside, and it has to be in: he hits the shooter with it as he gets to the line in stride (unless he's about to take it in himself)
      if (!inZone && !pl.ps && S && S !== C && S.on && !S.leaving && !this.fromOut(now, pl, d) && S.x * d < RINK.blueLine) {
        const by = this.inBy(pl, d), T = Math.hypot((RINK.blueLine - 1) * d - this.puck[0], S.y - this.puck[1]) / 90, own = (RINK.blueLine - C.x * d) / Math.max(4, C.vx * d);
        if (now >= by - 1.6 && now < pl.shot.t - 0.3 && own > by - now + 0.15) {
          if (now < by - T - 0.1) return undefined;
          if (pl.shot.kind === "tip") pl.shot.kind = "shot"; // (no time to set one up from the point)
          this.said = "springs him at the line";
          return S;
        }
      }
      const to = pl.shot.kind === "tip"
        ? [C, ...mates].filter((m) => this.roles[m.role].kind === "D" && m !== S).sort((u, v) => u.x * d - v.x * d)[0]
        : S;
      const left = pl.shot.t - now;
      if (pl.shot.kind === "tip" && inZone && left < 1.9 && to !== C && S && S.on) { pl.shot.kind = "shot"; return S !== C && !S.leaving && legal(S) && !this.acrossNet(this.puck[0], this.puck[1], S.x, S.y) ? (this.said = "finds him in front", S) : undefined; } // (too late to work it back to the point)
      if (pl.shot.one && S && to === S && S !== C && left <= 2.4 && inZone && this.canOne(S, C, d) && legal(S)) {
        const T = this.oneTime(S, d);
        const ready = pl.shot.one0 != null && now - pl.shot.one0 < DT * 1.5; // (his stick's up already; with no time left to get it up, he takes the pass and shoots)
        if (left > 0.2 && (ready || left >= 0.65)) { pl.shot.one0 = now; if (left > T + DT / 2) return undefined; this.said = "feeds him for the one-timer"; return S; } // (he waits, and it gets there as the stick comes down)
      }
      const [early, late] = pl.shot.kind === "tip" ? [2.6, 1.0] : pl.ps ? [4.8, 3] : [2.4, 1.1]; // (a breakaway: sprung early)
      if (to === C) { if (left <= Math.max(early + 0.4, C === S && !pl.ps ? this.shotLead(pl, C) + 0.5 : 0)) return undefined; } // he takes it there himself (or fires the point shot for the tip)
      else if (to && to.on && !to.leaving && left <= early && left > 0.25 && legal(to)) {
        const through = this.acrossNet(this.puck[0], this.puck[1], to.x, to.y); // the net's in the way: he comes out from behind it first
        if (through ? left <= 0.5 : open(to) > 4 || left <= late) { this.said = pl.ps ? "springs him behind the defence" : "sets up the shot"; return to; } // he's there and open (or it's now or never)
        return undefined;
      } else if (left <= early + 0.4) return undefined; // the play's set: keep it for him
    }
    // Otherwise a touch is a second or two: he moves it when he's hounded or a man is free, and the reason shows
    const held = now - pl.held, u0 = C.x * d;
    // the second chance off it is his: he gives it to the shooter and goes to the net
    if (inZone && pl.shot && pl.rebs.some((r) => r.id === this.roles[C.role].id && now > r.t - 5) && this.roles[C.role].id !== pl.shot.id) { const S = this.ent(pl.shot.id); if (S && S.on && !S.leaving && legal(S) && !this.acrossNet(this.puck[0], this.puck[1], S.x, S.y)) { this.said = "gives it up and goes to the net"; return S; } }
    const stray = house(u0, C.y); // it came to him in the house with no shot coming: straight out of there
    let pressure = Infinity, on: Ent | undefined;
    for (const o of opps) { const q = Math.hypot(o.x - C.x, o.y - C.y); if (q < pressure) { pressure = q; on = o; } }
    const pressed = pressure < 6.5;
    if (held < (stray ? 0.2 : pressed ? Math.min(pl.maxHold, 0.6 + pl.maxHold * 0.4) : pl.maxHold)) return undefined;
    // time for the puck to be loose for a bit before it's needed for the shot (or before the breakaway)?
    const spare = Math.min(pl.shot ? pl.shot.t - now : Infinity, pl.ps ? pl.ps.t - 4 - now : Infinity);
    const roll = hash(Math.round(pl.held * 10) * 7 + C.role);
    const opts = mates
      .filter((m) => legal(m) && (!pl.shot || this.roles[m.role].id !== pl.shot.id || pl.shot.t - now < 4 || inZone) && !(pl.shot?.one && this.roles[m.role].id === pl.shot.id && pl.shot.t - now < 8) && !this.acrossNet(this.puck[0], this.puck[1], m.x, m.y))
      .map((m) => { const q = Math.hypot(m.x - C.x, m.y - C.y); return { m, o: open(m), v: Math.min(open(m), 12) * 0.6 + (inZone ? 0 : (m.x - C.x) * d * 0.09) - Math.abs(q - 28) * 0.05 + (Math.abs(m.y) < 36 ? 0.5 : 0) + hash(Math.round(pl.held * 10) + m.role * 5) * 2 }; })
      .sort((u, v) => v.v - u.v);
    const free = opts.find((o) => o.o > (pressed ? 3.4 : 5));
    // hounded, with time to win it back: now and then it's chipped past them, forced through a crowd, or knocked off his stick
    if (pressed && spare > 6 && (inZone || u0 < RINK.blueLine - 22) && (!free || roll < 0.8)) {
      const way = !free ? roll : roll / 0.8;
      if (pressure < 4 && way < 0.38 && on) {
        const to = this.wins(pl, d, [[9, 9], [9, -9], [-9, 9], [-9, -9], [13, 0], [-13, 0], [0, 13], [0, -13]].map(([a, b]) => [C.x + a, C.y + b]));
        if (to) { this.acts.set(this.roles[on.role].id, { act: Act.Poke, until: now + 0.3 }); this.release(now, C, to, 13, "poked off his stick", Act.Skate); return "loose"; }
      }
      if (way > 0.68) {
        // a pass through traffic: a stick in the lane gets a piece of it
        const x = opts.find((o) => o.o < 3.4);
        const cut = x && opps.map((o) => { const X = x.m.x - this.puck[0], Y = x.m.y - this.puck[1], L2 = X * X + Y * Y || 1, k = ((o.x - this.puck[0]) * X + (o.y - this.puck[1]) * Y) / L2; return { o, k, off: Math.hypot(o.x - this.puck[0] - X * k, o.y - this.puck[1] - Y * k), at: [this.puck[0] + X * k, this.puck[1] + Y * k] as [number, number] }; }).filter((c) => c.k > 0.25 && c.k < 0.9 && c.off < 3.4 && !house(c.at[0] * d, c.at[1])).sort((u, v) => u.k - v.k)[0];
        if (x && cut) {
          const to = this.wins(pl, d, [[10, 8], [10, -8], [-10, 8], [-10, -8], [0, 14], [0, -14]].map(([a, b]) => [cut.at[0] + a, cut.at[1] + b]), cut.at);
          if (to) {
            const q = Math.hypot(cut.at[0] - this.puck[0], cut.at[1] - this.puck[1]), l = Math.hypot(to[0] - cut.at[0], to[1] - cut.at[1]) || 1, t1 = now + Math.max(0.15, q / 80);
            this.acts.set(this.roles[C.role].id, { act: Act.Pass, until: now + 0.3 }); this.acts.set(this.roles[cut.o.role].id, { act: Act.Poke, until: t1 + 0.3 });
            this.has = null; this.said = "forces it through traffic: a stick breaks it up";
            this.flight = { from: [this.puck[0], this.puck[1]], to: [cut.at[0], cut.at[1], 0], t0: now, t1, then: { vx: ((to[0] - cut.at[0]) / l) * 17, vy: ((to[1] - cut.at[1]) / l) * 17 }, next: to };
            this.tally.broken++;
            return "loose";
          }
        }
      }
      // off the boards or down into the corner, to where one of theirs gets there first (himself, past the man on him)
      const spots: [number, number][] = inZone ? [[84, 37], [84, -37], [97, 14], [97, -14], [60, 40], [60, -40], [44, 40], [44, -40]].map(([a, b]) => [a * d, b]) : [18, 32].flatMap((k) => [[(u0 + k) * d, 40], [(u0 + k) * d, -40]] as [number, number][]);
      const to = this.wins(pl, d, spots.filter(([x, y]) => { const q = Math.hypot(x - C.x, y - C.y); return q > 14 && q < 62 && Math.abs(y - C.y) < 30 && (!pinned || x * d < -RINK.blueLine - 6) && (inZone || x * d < RINK.blueLine - 6) && !this.acrossNet(C.x, C.y, x, y); }));
      if (to) { this.release(now, C, to, 0, inZone ? "hounded: puts it off the boards for a mate" : "hounded: chips it up the wall", Act.Pass); this.tally.chips++; return "loose"; }
    }
    if (stray && !free) {
      const to = this.wins(pl, d, [[86, 30], [86, -30], [62, 34], [62, -34]].map(([a, b]) => [a * d, b]).filter(([x, y]) => !this.acrossNet(C.x, C.y, x, y)) as [number, number][]) ?? [84 * d, 32 * (C.y >= 0 ? 1 : -1)];
      this.release(now, C, to as [number, number], 0, "sweeps it out to the corner", Act.Pass); this.tally.chips++; return "loose";
    }
    // nobody on him: he only gives it up for a man in a better place, or once he's had his look
    if (!free || (!pressed && !stray && held < pl.maxHold * 1.6 && free.v < 9)) return undefined;
    this.said = stray ? "nothing on in front: works it back out" : pressed ? "pressed: moves it to the open man" : (free.m.x - C.x) * d > 12 ? "a man free ahead of him" : "a man free: moves it along";
    return free.m;
  }

  /** Would it go through the net (or the goalie) on the way there? */
  private acrossNet(x0: number, y0: number, x1: number, y1: number): boolean {
    for (let k = 0.1; k < 1; k += 0.1) { const x = Math.abs(x0 + (x1 - x0) * k), y = y0 + (y1 - y0) * k; if (x > 83 && x < 94 && Math.abs(y) < 6) return true; }
    return false;
  }

  /** Where a man meets a loose puck soonest, the way it's sliding and the way he's skating, and how long that takes. */
  private meet(p: Ent): { x: number; y: number; t: number } {
    const L = this.loose, s0 = L ? Math.hypot(L.vx, L.vy) : 0, drag = L?.drag ?? 9;
    let x = this.puck[0], y = this.puck[1];
    for (let t = 0.1; t < 4; t += 0.15) {
      if (s0 > 0) { const u = Math.min(t, s0 / drag), k = (s0 * u - (drag * u * u) / 2) / s0; [x, y] = inRink(this.puck[0] + L!.vx * k, this.puck[1] + L!.vy * k, 1.5); }
      const X = x - p.x, Y = y - p.y, far = 30 * t + 2.4; // (out of the question yet: he can't skate that far)
      if (X * X + Y * Y <= far * far && reach(p, x, y) <= t) return { x, y, t };
    }
    return { x, y, t: Math.max(4, reach(p, x, y)) };
  }

  /** Of these spots, the one where the club with the puck gets to a loose puck by most (it keeps the puck: the engine says so); none if they'd lose every race. */
  private wins(pl: Plan, d: number, spots: number[][], from: [number, number] = [this.puck[0], this.puck[1]]): [number, number] | undefined {
    const us = this.skaters(pl.team), them = this.skaters(pl.team === "home" ? "away" : "home"), inZone = this.puck[0] * d > RINK.blueLine;
    const first = (ps: Ent[], x: number, y: number) => Math.min(...ps.map((p) => reach(p, x, y))) * 26;
    let best: [number, number] | undefined, bs = -3;
    for (const [a, b] of spots) {
      const [x, y] = inRink(a, b, 1.5), u = x * d;
      if (house(u, y) || Math.hypot(x - from[0], y - from[1]) < 5 || (inZone ? u < RINK.blueLine + 6 : u > RINK.blueLine - 5)) continue;
      const lead = Math.min(8, first(them, x, y) - first(us, x, y));
      if (lead > bs) { bs = lead; best = [x, y]; }
    }
    return best;
  }

  /** He lets it go toward a spot (speed 0: just enough to get it there), and the nearest of his club goes after it. */
  private release(now: number, C: Ent, to: [number, number], speed: number, why: string, act: Act) {
    const pl = this.plan!, dx = to[0] - this.puck[0], dy = to[1] - this.puck[1], q = Math.hypot(dx, dy) || 1, sp = speed || clamp(Math.sqrt(18 * q) + 8, 22, 48);
    if (act !== Act.Skate) this.acts.set(this.roles[C.role].id, { act, until: now + 0.3 });
    this.loose = { vx: (dx / q) * sp, vy: (dy / q) * sp, drag: Math.max(9, (sp * sp) / (2 * (q + 3))) }; // it dies about there
    this.has = null;
    this.said = why;
    const m = this.skaters(pl.team).filter((p) => p !== C || act === Act.Skate).sort((u, v) => reach(u, to[0], to[1]) - reach(v, to[0], to[1]))[0];
    pl.chaser = m ? this.roles[m.role].id : this.roles[C.role].id;
  }

  /** He has it now: how long he'll look before moving it (a one-touch play, a look round, a carry up ice), if nobody hurries him. */
  private touch(now: number, pl: Plan, C: Ent) {
    const h = hash(Math.round(now * 10) + C.role * 13), inZone = this.puck[0] * this.dir(pl.team, this.period) > RINK.blueLine;
    pl.held = now; this.said = null; this.battle = 0; this.fight = 0;
    pl.maxHold = h < 0.1 ? 0.4 : inZone ? 1.5 + h * 2 : 1.7 + h * 2.6;
  }

  private letGo(vx: number, vy: number) { this.has = null; this.loose = { vx, vy }; }

  /** Where a slap shot's hit: beside his front foot, on his stick side (they all shoot right), as he stands side on to the net. */
  private strike(p: Ent, d: number): [number, number] {
    const h = Math.atan2(-p.y, RINK.goalLine * d - p.x);
    return [p.x + Math.cos(h) * STRIKE[0] + Math.sin(h) * STRIKE[1], p.y + Math.sin(h) * STRIKE[0] - Math.cos(h) * STRIKE[1]];
  }
  /** Whether he can hit one straight off a pass from this man: it comes from in front of him as he opens up to it, not from behind his back. */
  private canOne(S: Ent, C: Ent, d: number): boolean {
    const [x, y] = this.strike(S, d), q = Math.hypot(C.x - S.x, C.y - S.y), h = Math.atan2(-S.y, RINK.goalLine * d - S.x);
    const from = (((Math.atan2(C.y - S.y, C.x - S.x) - h) * 180) / Math.PI + 540) % 360 - 180; // (to his left is more than nothing)
    const [kx, ky] = inRink(x, y, 0.8);
    return q > 11 && q < 60 && from < 35 && from > -150 && kx === x && ky === y && x * d < RINK.goalLine - 3 && !this.acrossNet(this.puck[0], this.puck[1], x, y);
  }
  /** How long the pass for a one-timer takes. */
  private oneTime(S: Ent, d: number): number { const [x, y] = this.strike(S, d); return clamp(Math.hypot(x - this.puck[0], y - this.puck[1]) / 80, 0.25, 0.7); }
  /** Whether the shot that's coming is a one-timer: the man with it is waiting to feed him, or it's on its way. */
  private oneTimer(id: number, now: number): boolean {
    const s = this.plan?.shot;
    return (!!this.flight?.one && !!this.flight.who && this.roles[this.flight.who.role].id === id) || (!!s?.one && s.id === id && s.one0 != null && now - s.one0 < DT * 1.5);
  }

  /** How long a point shot takes to get to the man who'll tip it. */
  private tipTime(id: number): number { const p = this.ent(id); return p ? clamp(Math.hypot(p.x - this.puck[0], p.y - this.puck[1]) / 105, 0.25, 0.9) : 0.4; }

  /** A shot leaves the stick: where it goes, and what happens to it there. */
  private shoot(now: number, l: (typeof this.launches)[number]) {
    const e = l.e;
    const side = this.sideOf(e.team), d = this.dir(side, e.period);
    const id = e.type === "goal" ? e.scorer : e.shooter;
    const result = e.type === "goal" ? ("goal" as const) : e.result;
    const shooter = this.ent(id);
    const ty = e.shotType, one = !!this.flight?.one && this.flight.who === shooter;
    if (one) this.acts.set(id, { act: Act.Slap, until: now + 0.6 });
    else if (shooter && (shotAct(ty) !== Act.Tip || Math.hypot(shooter.x - this.puck[0], shooter.y - this.puck[1]) < 9)) this.acts.set(id, { act: shotAct(ty), until: now + 0.6 }); // (a tip: if it got to him)
    // off his stick if he has it, else from wherever the puck is (a one-timer, a loose puck whacked at)
    const nearStick = shooter && Math.hypot(shooter.x - this.puck[0], shooter.y - this.puck[1]) < 6;
    const from: [number, number] = one ? [this.puck[0], this.puck[1]] : nearStick && shooter && shotAct(ty) !== Act.Tip ? [shooter.x + Math.cos((shooter.h * Math.PI) / 180) * 1.5, shooter.y + Math.sin((shooter.h * Math.PI) / 180) * 1.5] : [this.puck[0], this.puck[1]];
    this.has = null; this.loose = null;
    const g = this.goalie[side === "home" ? "away" : "home"];
    const ge = g != null ? this.ent(g) : undefined;
    const seed = Math.round(now * 10) + id;
    let to: [number, number, number];
    const keeps = this.plan?.team === side && this.plan.end - now > 1.2; // his club has it next
    let then: { vx: number; vy: number; rim?: true } | undefined, hold: number | undefined, next: [number, number] | undefined, due = 0;
    if (result === "goal") {
      to = [90.5 * d, (hash(seed) - 0.5) * 4.5, 0.3 + hash(seed + 1) * 3]; hold = now + 1.2;
      if (ge) {
        // where the engine says he was beaten: his glove side (his left, looking out at the shooter) or his blocker side, high or low, by him and not through him; or between his legs
        const k = clamp((ge.x - from[0]) / (to[0] - from[0] || 1), 0.1, 1), at = (y: number) => from[1] + (y - from[1]) * k - ge.y; // how far to the side of him it goes by
        const glove = from[0] > ge.x ? 1 : -1, a = hash(seed), b = hash(seed + 1);
        const five = e.net === "fh", s = e.net == null ? (Math.abs(at(2.3)) > Math.abs(at(-2.3)) ? 1 : -1) : e.net === "hg" || e.net === "lg" ? glove : -glove;
        const past = five ? 0 : s * (1.5 + a * 0.4), y = from[1] + (ge.y + past - from[1]) / k;
        to[1] = five ? clamp(y, -2.6, 2.6) : s > 0 ? clamp(y, 1, 2.6) : clamp(y, -2.6, -1);
        to[2] = e.net === "hg" || e.net === "hb" ? 2.5 + b * 1.1 : e.net == null ? to[2] : 0.2 + b * 0.8;
        this.acts.set(this.roles[ge.role].id, { act: Act.Beaten, until: now + 0.9 }); // he reacts, beaten
      }
    }
    else if (result === "save") {
      to = ge ? this.savedAt(ge, from, seed, e.net, l.whistle === "frozen") : [88 * d, 0, 1];
      if (ge) this.acts.set(this.roles[ge.role].id, { act: Act.Save, until: now + (l.whistle === "frozen" ? 2.1 : 0.7) });
      if (l.whistle === "frozen") hold = now + 1.2; // covered
      else {
        // a rebound: to the man who takes the rebound shot, else kicked out into the slot or to the corner
        const reb = this.second(e);
        if (reb) {
          if (to[0] * d > 86) to = [86 * d, clamp(to[1], -3, 3), Math.min(to[2], 2)]; // (one from behind the goal line: it's kept out in front of him, not off the post)
          const rd = this.dir(this.sideOf(reb.team), reb.period), who = reb.type === "goal" ? reb.scorer : reb.shooter, p = this.ent(who);
          next = inRink((reb.x ?? 80) * rd, (reb.y ?? 0) * rd, 2);
          // (he goes in after it, and it's there for him: at the spot, or as near to it as he'll have got)
          due = this.launches[0]?.e === reb ? this.launches[0].at : this.showT[this.evs.indexOf(reb)];
          if (p && p.on && !p.leaving) {
            const px = p.x + p.vx * 0.3, py = p.y + p.vy * 0.3, q = Math.hypot(px - next[0], py - next[1]), far = 2 + Math.max(0, due - now - 0.45) * 24;
            if (q > far + 2 && px * rd > RINK.blueLine && px * rd < RINK.goalLine - 2) next = inRink(px + ((next[0] - px) * far) / q, py + ((next[1] - py) * far) / q, 2);
            if (this.plan) this.plan.chaser = who;
          }
        } else {
          // out, away from the net, either side; when they get to it first and don't shoot, he's steered it into a corner (in front, they'd have shot)
          const h2 = hash(seed + 2) - 0.5, ang = Math.PI + (keeps ? Math.sign(h2) * (1.2 + Math.abs(h2) * 0.7) : h2 * 2.4);
          const sp = keeps ? 28 + hash(seed + 3) * 14 : 18 + hash(seed + 3) * 22;
          then = { vx: Math.cos(ang) * sp * d, vy: Math.sin(ang) * sp, ...(keeps ? { rim: true as const } : {}) };
        }
        this.tally.rebounds++;
      }
    } else if (result === "miss") {
      let yw = (hash(seed) < 0.5 ? 1 : -1) * (4 + hash(seed + 2) * 9);
      if (netOnWay(from[0], from[1], (RINK.goalLine + 3) * d, yw) != null && netOnWay(from[0], from[1], (RINK.goalLine + 3) * d, -yw) == null) yw = -yw; // (by the net, not through it)
      if (l.whistle === "out") to = [(RINK.halfLength - 1) * d, yw, 6]; // over the glass
      else {
        // wide: it carries on to the end boards and rims round behind the net
        to = [(RINK.goalLine + 3) * d, yw, hash(seed + 3) * 2];
        const dx = to[0] - from[0], dy = to[1] - from[1], dist = Math.hypot(dx, dy) || 1;
        then = { vx: (dx / dist) * 60, vy: (dy / dist) * 60, rim: true };
        this.tally.rims++;
      }
    } else {
      // blocked: off the man in the lane
      const b = e.type === "shot" ? this.blockerFor(e) : undefined;
      to = b ? [b.x - Math.cos((b.h * Math.PI) / 180) * -0.5, b.y, 0.6] : [from[0] + (89 * d - from[0]) * 0.25, from[1] * 0.75, 0.2];
      const h4 = hash(seed + 4) - 0.5, ang = keeps ? Math.sign(h4) * (1.1 + Math.abs(h4) * 0.8) : h4 * 3.4;
      const sp = keeps ? 30 : 22;
      then = { vx: -Math.cos(ang) * sp * d, vy: Math.sin(ang) * sp };
      this.tally.blocks++;
    }
    const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
    this.flight = { from, to, ...(shooter && shotAct(ty) === Act.Tip && this.puck[2] > 0.3 ? { z: this.puck[2] } : {}), t0: now, t1: now + Math.max(0.12, dist / 130), shot: true, ...(hold != null ? { hold } : {}), ...(then ? { then } : {}), ...(next ? { next, due } : {}), ...(result === "goal" ? { goal: side } : {}) };
    this.offIron();
    this.flightEnd = this.flight.hold ?? this.flight.t1;
  }

  /** The second chance off this shot's save, if there is one. */
  private second(e: GameEvent): Extract<GameEvent, { type: "shot" | "goal" }> | undefined {
    const next = this.launches[0]?.e;
    if (next) return next.rebound && next.clock === e.clock ? next : undefined;
    for (let i = this.ev; i < this.evs.length && this.evs[i].clock === e.clock; i++) { const r = this.evs[i]; if (r.type === "shot" || r.type === "goal") return r.rebound ? r : undefined; if (r.type === "faceoff") return undefined; }
    return undefined;
  }

  /** Where a saved shot hits the goalie, by where the engine says it was going: in his glove (his left), off his blocker or a pad, or into the middle of him. One he holds he catches, or smothers. */
  private savedAt(g: Ent, from: [number, number], seed: number, net: NetSpot | undefined, held: boolean): [number, number, number] {
    const dx = from[0] - g.x, dy = from[1] - g.y, m = Math.hypot(dx, dy) || 1, fx = dx / m, fy = dy / m;
    const a = hash(seed), b = hash(seed + 6), n = net ?? NET_SPOTS[Math.floor(hash(seed + 5) * 5)];
    // (feet to his left, up off the ice, and out in front of him)
    const [left, high, out] = n === "hg" ? [1.7 + a * 0.8, 2.2 + b * 0.9, 1.3]
      : n === "hb" ? (held ? [-0.4 - a * 0.1, 1.9 + b * 0.5, 1.1] : [-(1.5 + a * 0.8), 1.8 + b, 1.3])
      : n === "lg" ? (held ? [1.5 + a * 0.7, 1.35 + b * 0.4, 1.3] : [1.2 + a * 1.2, 0.2 + b * 0.5, 1.1])
      : n === "lb" ? (held ? [-0.5, 0.1, 1.5] : [-(1.2 + a * 1.2), 0.2 + b * 0.5, 1.1])
      : [(a - 0.5) * 0.8, held ? 0.1 : 0.1 + b * 0.3, 1.6];
    const o = Math.min(out, m * 0.5);
    return [g.x + fx * o - fy * left, g.y + fy * o + fx * left, high];
  }

  private movePuck(now: number, dump: boolean) {
    const pl = this.plan;
    this.carry = -1;
    if (this.flight) {
      const f = this.flight;
      // a pass is on his stick: if he's quicker or slower than the passer thought, he reaches for it (a few feet)
      if (f.one && this.launches.length && now >= this.launches[0].at - 1e-9) { this.puck = [f.to[0], f.to[1], 0]; this.shoot(now, this.launches.shift()!); return; } // (hit as it gets there)
      if (f.one && f.who && f.who.on && pl) [f.to[0], f.to[1]] = this.strike(f.who, this.dir(pl.team, this.period));
      else if (f.who && f.who.on && now < f.t1 + DT) {
        const left = Math.max(0, f.t1 - now), dx = f.who.x + f.who.vx * left - f.to[0], dy = f.who.y + f.who.vy * left - f.to[1], q = Math.hypot(dx, dy) || 1, by = Math.min(q, 14 * DT);
        const kept = pl && f.to[0] * this.dir(pl.team, this.period) > RINK.blueLine + 2;
        [f.to[0], f.to[1]] = inRink(f.to[0] + (dx / q) * by, f.to[1] + (dy / q) * by, 1);
        if (kept) { const d = this.dir(pl.team, this.period); f.to[0] = d * Math.max(f.to[0] * d, RINK.blueLine + 2); }
      }
      if (now <= f.t1) {
        const k = (now - f.t0) / (f.t1 - f.t0);
        this.puck = [f.from[0] + (f.to[0] - f.from[0]) * k, f.from[1] + (f.to[1] - f.from[1]) * k, (f.z ?? 0) * (1 - Math.min(1, k)) + f.to[2] * Math.sin((Math.PI / 2) * Math.min(1, k)) * (f.z ? Math.min(1, k) : 1)];
        return;
      }
      this.puck = [f.to[0], f.to[1], f.to[2]];
      // in: now (not when it left his stick) the scorers celebrate
      if (f.goal) { for (const id of this.onIce[f.goal]) this.acts.set(id, { act: Act.Celebrate, until: now + 6 }); f.goal = undefined; this.netted = true; }
      if (f.hold != null && now < f.hold) return; // covered by the goalie, in the net, over the glass
      this.flight = null;
      if (this.puck[2] > 3) this.puck = [...inRink(this.puck[0], this.puck[1], 3), 0]; // out of play: a new puck at the boards
      this.puck[2] = 0;
      if (f.next) {
        // kicked out to the rebound
        const dist = Math.hypot(f.next[0] - this.puck[0], f.next[1] - this.puck[1]);
        this.flight = { from: [this.puck[0], this.puck[1]], to: [f.next[0], f.next[1], 0], t0: now, t1: now + Math.max(0.15, dist / 60, Math.min(dist / 14, (f.due ?? 0) - 0.3 - now)) };
        this.offIron();
        return;
      }
      this.loose = f.then ? { ...f.then } : { vx: 0, vy: 0 };
      // on his stick: he takes it in stride
      if (f.who && f.who.on && !f.who.leaving && Math.hypot(f.who.x - this.puck[0], f.who.y - this.puck[1]) < 5) this.loose = { vx: f.who.vx, vy: f.who.vy };
      return;
    }
    const launch = this.launches.length && now >= this.launches[0].at - 1e-9 ? this.launches.shift()! : null;
    if (launch) { this.shoot(now, launch); return; }
    if (pl && this.has && this.has.side === pl.team && pl.got != null) {
      // a dump-in: fired into the corner, round the boards
      if (dump && pl.entry === "dump" && !pl.dumped) {
        const d = this.dir(pl.team, this.period);
        const ty = (this.puck[1] >= 0 ? -1 : 1) * (hash(pl.start) < 0.5 ? 1 : -1) * 32, tx = (RINK.halfLength - 6) * d;
        const dist = Math.hypot(tx - this.puck[0], ty - this.puck[1]) || 1;
        this.acts.set(this.roles[this.has.role].id, { act: Act.Pass, until: now + 0.3 });
        this.has = null; this.loose = { vx: ((tx - this.puck[0]) / dist) * 75, vy: ((ty - this.puck[1]) / dist) * 75, rim: true };
        pl.dumped = true;
        // the forechecker nearest where it'll end up goes after it
        const fw = this.onIce[pl.team].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind === "F");
        const goTo = fw.sort((u, v) => Math.hypot(u.x - tx, u.y - ty) - Math.hypot(v.x - tx, v.y - ty))[0];
        pl.chaser = goTo ? this.roles[goTo.role].id : pl.chaser;
        this.tally.dumps++;
      } else {
        // bearing down on the blue line he keeps it (a drop pass there leaves him offside): passes wait till he's in
        const d = this.dir(pl.team, this.period);
        const nearLine = this.puck[0] * d > RINK.blueLine - 16 && this.puck[0] * d < RINK.blueLine + 2 && this.has.vx * d > 4;
        // a tip: the point man fires it at the man in front, who redirects it
        const tipT = pl.shot?.kind === "tip" ? this.tipTime(pl.shot.id) : 0; // how long it takes to get to him
        if (pl.shot && pl.shot.kind === "tip" && now >= pl.shot.t - tipT - 0.75 && now < pl.shot.t - tipT && this.roles[this.has.role].id !== pl.shot.id && Math.abs(this.puck[0]) > RINK.blueLine) {
          this.acts.set(this.roles[this.has.role].id, { act: Act.Slap, until: now + 0.15 }); // (he winds up for it)
          const p = this.ent(pl.shot.id);
          if (p && p.on && Math.hypot(p.vx, p.vy) < 12) this.tipAt = { p, h: (Math.atan2(this.puck[1] - p.y, this.puck[0] - p.x) * 180) / Math.PI + 20, until: now + 0.15 };
        }
        if (pl.shot && pl.shot.kind === "tip" && now >= pl.shot.t - tipT - DT / 2 && now < pl.shot.t) {
          const tipper = this.ent(pl.shot.id);
          if (tipper && tipper.on && tipper !== this.has) {
            // to his blade, out to the side of him: he's half turned to it, and off the line of it
            const far = Math.hypot(tipper.x - this.puck[0], tipper.y - this.puck[1]), T = Math.max(0.2, pl.shot.t - now, far / 140), x = tipper.x + tipper.vx * T * 0.6, y = tipper.y + tipper.vy * T * 0.6;
            const h = Math.atan2(this.puck[1] - y, this.puck[0] - x) + 0.35;
            const to = inRink(x + Math.cos(h) * 1.9 + Math.sin(h) * 2.9, y + Math.sin(h) * 1.9 - Math.cos(h) * 2.9, 1);
            this.tipAt = { p: tipper, h: (h * 180) / Math.PI, until: pl.shot.t + 0.35 };
            this.acts.set(this.roles[this.has.role].id, { act: Act.Slap, until: now + 0.6 });
            this.has = null;
            this.flight = { from: [this.puck[0], this.puck[1]], to: [to[0], to[1], hash(Math.round(pl.shot.t * 10) + pl.shot.id) < 0.3 ? 2.1 : 0.35], t0: now, t1: now + T }; // (along the ice, or now and then waist high)
            this.offIron();
            pl.chaser = null;
            return;
          }
        }
        // a pass: only when he reads one (pressed, held long enough, or the shooter's ready), aimed where the man will be
        const tgt = nearLine || (pl.entry === "dump" && pl.setAt == null) ? undefined : this.read(now, pl, d);
        if (tgt === "loose") return;
        if (tgt) {
          let T = Math.max(0.15, Math.hypot(tgt.x - this.puck[0], tgt.y - this.puck[1]) / 90);
          T = Math.max(0.15, Math.hypot(tgt.x + tgt.vx * T - this.puck[0], tgt.y + tgt.vy * T - this.puck[1]) / 90);
          let to = inRink(tgt.x + tgt.vx * T, tgt.y + tgt.vy * T, 2);
          const short = this.puck[0] * d <= RINK.blueLine && tgt.x * d <= RINK.blueLine; // (both outside: it gets to him before the line)
          if (this.puck[0] * d > RINK.blueLine && !this.fromOut(now, pl, d)) to[0] = d * Math.max(to[0] * d, RINK.blueLine + 3); // (kept in at the line)
          // the shooter pulls up at his spot: it's put on his stick there, not past him
          const S = pl.shot && this.roles[tgt.role].id === pl.shot.id && !pl.ps ? pl.shot : undefined;
          const one = !!S && S.one0 === now;
          if (one) { to = this.strike(tgt, d); T = Math.max(0.15, S!.t - now); }
          else if (S) { const l = Math.hypot(S.x - tgt.x, S.y - tgt.y), f = l < 1 ? 1 : Math.min(1, (Math.hypot(tgt.vx, tgt.vy) * T) / l); to = [tgt.x + (S.x - tgt.x) * f, tgt.y + (S.y - tgt.y) * f]; }
          if (short && !pl.ps) to[0] = d * Math.min(to[0] * d, RINK.blueLine - 0.5);
          this.acts.set(this.roles[this.has.role].id, { act: Act.Pass, until: now + 0.3 });
          this.has = null;
          const dx = to[0] - this.puck[0], dy = to[1] - this.puck[1], dist = Math.hypot(dx, dy) || 1;
          const on = Math.max(S ? 4 : 12, (tgt.vx * dx + tgt.vy * dy) / dist + 6); // still sliding on ahead of a man in full stride
          this.flight = { from: [this.puck[0], this.puck[1]], to: [to[0], to[1], 0], t0: now, t1: now + T, then: { vx: (to[0] * d > RINK.blueLine && this.puck[0] * d > RINK.blueLine ? Math.max(0, (dx / dist) * on * d) * d : (dx / dist) * on), vy: (dy / dist) * on }, who: tgt, ...(one ? { one: true as const } : {}) }; // (one inside the line doesn't slide out over it)
          this.offIron();
          pl.chaser = this.roles[tgt.role].id;
          this.tally.passes++;
          return;
        }
      }
    } else if (pl) {
      while (pl.ti < pl.touches.length && pl.touches[pl.ti].t <= now) pl.ti++; // the touches that came up while nobody of theirs had it
    }
    // a takeaway: the taker lifts it off the carrier's stick (or the carrier gives it up if he never gets there)
    if (pl && this.has && this.has.side !== pl.team) {
      const tk = pl.taker != null ? this.ent(pl.taker) : undefined;
      if (tk && tk.on && Math.hypot(tk.x - this.has.x, tk.y - this.has.y) < 3.2) {
        this.acts.set(pl.taker!, { act: Act.Check, until: now + 0.4 });
        this.has = tk; pl.got = now; this.touch(now, pl, tk); pl.g0 = [this.puck[0], this.puck[1]]; if (pl.entry === "zone") pl.setAt = now;
        this.tally.steals++;
      } else if (!tk || !tk.on || now > pl.start + 3) {
        const c = pl.chaser != null ? this.ent(pl.chaser) : undefined;
        const dx = (c?.x ?? 0) - this.puck[0], dy = (c?.y ?? 0) - this.puck[1], dist = Math.hypot(dx, dy) || 1;
        this.letGo((dx / dist) * 35, (dy / dist) * 35);
      }
    }
    if (this.has && (this.has.leaving || !this.has.on)) {
      const mates = pl ? this.onIce[pl.team].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G") : [];
      let m = mates.sort((u, v) => Math.hypot(u.x - this.puck[0], u.y - this.puck[1]) - Math.hypot(v.x - this.puck[0], v.y - this.puck[1]))[0];
      // (on his way off with a shot coming the other way: up to the man who'll take it, if he can get it to him)
      const S = pl?.shot && !pl.ps && pl.shot.t - now < 7.5 && this.has.side === pl.team ? mates.find((p) => this.roles[p.role].id === pl.shot!.id) : undefined, sd = pl ? this.dir(pl.team, this.period) : 1;
      if (S && this.puck[0] * sd < 0 && S.x * sd < RINK.blueLine && S.x * sd > this.puck[0] * sd && !this.acrossNet(this.puck[0], this.puck[1], S.x, S.y)) m = S;
      const far = m ? Math.hypot(m.x - this.puck[0], m.y - this.puck[1]) : 0;
      if (m && pl && this.has.side === pl.team && far > 20 && !this.acrossNet(this.puck[0], this.puck[1], m.x, m.y)) {
        const T = far / 85, up = m === S ? Math.max(0, m.vx * sd) * sd : m.vx, to = inRink(m.x + up * T, m.y + m.vy * T * (m === S ? 0.4 : 1), 2); // (the shooter gets it where he can turn up ice with it)
        this.acts.set(this.roles[this.has.role].id, { act: Act.Pass, until: now + 0.3 });
        this.has = null; pl.chaser = this.roles[m.role].id;
        this.flight = { from: [this.puck[0], this.puck[1]], to: [to[0], to[1], 0], t0: now, t1: now + T, who: m, then: { vx: up, vy: m.vy } };
        this.offIron(); this.tally.passes++;
        return;
      }
      const dx = (m?.x ?? this.puck[0]) - this.puck[0], dy = (m?.y ?? this.puck[1]) - this.puck[1], dist = Math.hypot(dx, dy) || 1;
      this.letGo((dx / dist) * Math.min(35, dist * 2), (dy / dist) * Math.min(35, dist * 2));
      if (pl && m) pl.chaser = this.roles[m.role].id;
    }
    if (this.has) {
      const r = (this.has.h * Math.PI) / 180;
      this.puck = [this.has.x + Math.cos(r) * 1.6, this.has.y + Math.sin(r) * 1.6, 0];
      [this.puck[0], this.puck[1]] = inRink(this.puck[0], this.puck[1], 0.3);
      this.carry = this.has.role;
      return;
    }
    if (now < this.drawAt) return; // a faceoff: it's under the two centres' sticks
    // loose: it slides, slows, and comes off the boards (round the corners)
    if (this.loose) {
      const L = this.loose;
      let sp = Math.hypot(L.vx, L.vy);
      if (sp > 0) { const nsp = Math.max(0, sp - (L.drag ?? 9) * DT); L.vx *= nsp / sp; L.vy *= nsp / sp; sp = nsp; }
      let x = this.puck[0] + L.vx * DT, y = this.puck[1] + L.vy * DT;
      // off the side or the back of the net (it can be going a few feet a step: anywhere on the way)
      const hit = this.netted ? null : netOnWay(this.puck[0], this.puck[1], x, y);
      if (hit != null) { x = this.puck[0] + L.vx * DT * hit; y = this.puck[1] + L.vy * DT * hit; [L.vx, L.vy] = offFrame(x, y, L.vx, L.vy); }
      const [cx, cy] = inRink(x, y, 0.2);
      if (cx !== x || cy !== y) {
        // the boards: the normal from where it went to where it's kept
        let nx = cx - x, ny = cy - y; const n = Math.hypot(nx, ny) || 1; nx /= n; ny /= n;
        const vn = L.vx * nx + L.vy * ny;
        if (vn < 0) { const k = L.rim ? 1.02 : 1.55; L.vx -= k * vn * nx; L.vy -= k * vn * ny; L.vx *= 0.9; L.vy *= 0.9; }
        x = cx; y = cy;
      }
      this.puck = [x, y, 0];
    }
    // the man going for it gets it (in a dump-in, after a battle along the boards with the man who came to fight him for it)
    if (pl && !this.stop) {
      const psp = this.loose ? Math.hypot(this.loose.vx, this.loose.vy) : 0;
      const mine = this.onIce[pl.team].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && this.roles[p.role].kind !== "G");
      const ch = pl.chaser != null ? this.ent(pl.chaser) : undefined;
      const reach = (p: Ent) => !this.fallen.has(p) && Math.hypot(p.x - this.puck[0], p.y - this.puck[1]) < 2.4 && psp < 55;
      const tk = pl.taker != null && pl.got == null && now < pl.start + 3 ? this.ent(pl.taker) : undefined; // a takeaway: it's his to pick up
      const by = tk ? (reach(tk) ? tk : undefined) : ch && mine.includes(ch) && reach(ch) ? ch : mine.find((p) => reach(p) && !(ch && psp > 8 && house(p.x * this.dir(pl.team, this.period), p.y) && !(pl.shot && this.roles[p.role].id === pl.shot.id && pl.shot.t - now < 2.5))); // (going by in front, it's left for the man it's going to)
      if (by) {
        // along the boards, with one of theirs right there: they fight for it (after a dump-in, or when there's time before the shot)
        const forecheck = pl.entry === "dump" && pl.dumped && pl.setAt == null;
        const wall = Math.abs(this.puck[1]) > 34 || Math.abs(this.puck[0]) > 91;
        const fight = forecheck || (this.said && wall && !tk && (!pl.shot || pl.shot.t - now > 5) && (!pl.ps || pl.ps.t - now > 9) && pl.end - now > 1.5)
          ? this.skaters(pl.team === "home" ? "away" : "home").find((q) => Math.hypot(q.x - this.puck[0], q.y - this.puck[1]) < 5)
          : undefined;
        if (fight && !this.fight) this.fight = forecheck ? 1.2 : 0.6 + hash(Math.round(now * 10) + by.role) * 1.4;
        if (fight && this.battle < this.fight) {
          // they lean on each other along the boards, sticks in, before he comes out with it
          if (this.battle === 0) this.tally.battles++;
          this.battle += DT;
          this.acts.set(this.roles[by.role].id, { act: Act.Check, until: now + 0.25 });
          this.acts.set(this.roles[fight.role].id, { act: Act.Check, until: now + 0.25 });
          if (this.loose) { this.loose.vx *= 0.5; this.loose.vy *= 0.5; }
          for (const p of [by, fight]) { p.vx *= 0.55; p.vy *= 0.55; } // dug in there
          return;
        }
        this.has = by; this.loose = null; this.touch(now, pl, by);
        if (pl.taker != null && this.roles[by.role].id === pl.taker && pl.got == null) this.tally.steals++; // picked off
        if (pl.got == null) { pl.got = now; pl.g0 = [this.puck[0], this.puck[1]]; if (pl.entry === "zone") pl.setAt = now; }
        if (pl.entry === "dump" && pl.dumped && pl.setAt == null) pl.setAt = now;
        this.carry = by.role;
      }
    }
  }

  // --- fights and scrums ---------------------------------------------------------------------

  /** Play has stopped for a fight or a scrum: who's in it, where, and for how long. */
  private startBrawl(kind: "fight" | "scrum", pens: PenaltyEvent[], start: number, clock: number): Brawl {
    const pen = pens.map((e) => { this.roleOf(e.offender, this.sideOf(e.team)); return this.ent(e.offender)!; });
    // the willing man comes over the boards if he wasn't out there; nobody heads off until it's over
    pen.forEach((p, k) => {
      if (!p.on) { const side = this.sideOf(pens[k].team); p.on = true; p.x = BENCH[side][0] + (k ? 2 : -2); p.y = RINK.halfWidth - 2; p.vx = 0; p.vy = 0; }
      p.leaving = null;
    });
    const [A, B] = pen;
    const spot: [number, number] = kind === "fight"
      ? [clamp((A.x + B.x) / 2, -60, 60), clamp((A.y + B.y) / 2, -22, 22)]
      : [Math.sign(this.puck[0] || A.x || 1) * 76, clamp(this.puck[1] * 0.3, -6, 6)]; // shoving in front of the net (clear of the goalie)
    const ang = Math.atan2(B.y - A.y, B.x - A.x) || 0;
    const far = Math.max(Math.hypot(A.x - spot[0], A.y - spot[1]), Math.hypot(B.x - spot[0], B.y - spot[1]));
    const h = hash(Math.round(clock * 13) + A.role);
    const t0 = start + clamp(far / 18 + 0.8, kind === "fight" ? 2.2 : 1.5, kind === "fight" ? 5 : 3.5);
    const t1 = kind === "fight" ? t0 + 12 + h * 10 : t0 + 4 + h * 2;
    const men = [...pen];
    if (kind === "scrum") {
      // their teammates pile in: everybody finds a man
      for (let k = 0; k < 2; k++) {
        const two = pens.map((e) => {
          const side = this.sideOf(e.team);
          return this.onIce[side].map((id) => this.ent(id)).filter((p): p is Ent => !!p && p.on && !p.leaving && !men.includes(p) && this.roles[p.role].kind !== "G")
            .sort((u, v) => Math.hypot(u.x - spot[0], u.y - spot[1]) - Math.hypot(v.x - spot[0], v.y - spot[1]))[0];
        });
        if (two[0] && two[1] && two[0] !== two[1]) men.push(two[0], two[1]);
      }
    }
    const px = -Math.sin(ang), py = Math.cos(ang), side = Math.sign(Math.abs(px) > 0.35 ? -px * spot[0] : -py * spot[1]) || 1;
    const loser = kind === "fight" ? (pens[0].won ? B : A) : undefined;
    this.brawls.push({ kind, ids: pens.map((e) => e.offender), t0, t1 });
    return { kind, men, side, pen, spot, ang, t0, t1, loser, sent: false, fetchFrom: t1 + (kind === "fight" ? 5 : 1) };
  }

  /** Where everyone heads while a fight or a scrum goes on, and after it (off to the box, a linesman alongside). */
  private brawlTargets(st: Stop, b: Brawl, now: number, targets: Map<Ent, [number, number]>, _rush: Set<Ent>, easy: Set<Ent>) {
    const [A, B] = b.men;
    const u: [number, number] = [Math.cos(b.ang), Math.sin(b.ang)], perp: [number, number] = [-u[1], u[0]];
    const at = (k: number, j = 0): [number, number] => inRink(b.spot[0] + u[0] * k + perp[0] * j, b.spot[1] + u[1] * k + perp[1] * j, 2);
    const L1 = this.ents[2], L2 = this.ents[3];
    const over = b.t1 + (b.kind === "fight" ? 2.5 : PARTED);
    if (now >= over && !b.sent) { for (const p of b.pen) if (p.on) p.leaving = "box"; b.sent = true; }
    if (now < over) {
      // everyone else stands off and watches a fight; the goalies stay home
      if (b.kind === "fight") for (const p of this.ents) {
        if (!p.on || p.leaving || p.side === "ref" || b.men.includes(p) || this.roles[p.role].kind === "G") continue;
        const dx = p.x - b.spot[0], dy = p.y - b.spot[1], d = Math.hypot(dx, dy) || 1, r = clamp(d, 16, 28);
        targets.set(p, inRink(b.spot[0] + (dx / d) * r, b.spot[1] + (dy / d) * r, 3));
      }
      if (b.kind === "scrum") {
        // the rest drift in and stand round it
        for (const p of this.ents) {
          if (!p.on || p.leaving || p.side === "ref" || b.men.includes(p) || this.roles[p.role].kind === "G") continue;
          const c = at(0, KNOT * b.side), dx = p.x - c[0], dy = p.y - c[1], d = Math.hypot(dx, dy) || 1, r = clamp(d, 10, 15);
          targets.set(p, inRink(c[0] + (dx / d) * r, c[1] + (dy / d) * r, 3)); easy.add(p);
        }
        // each to his man (and backed off him once it's over)
        for (let k = 0; k * 2 < b.men.length; k++) {
          const off = now < b.t1 ? 1.7 : 4.2, j = k * KNOT * b.side;
          b.men.slice(k * 2, k * 2 + 2).forEach((p, i) => { targets.set(p, at(i ? off : -off, j)); if (now >= b.t1) easy.add(p); });
        }
        // a linesman to the first pair and one to the next, from the outside; then in between them
        const last = (b.men.length > 2 ? KNOT : 0) * b.side, near = now < b.t1 - 1.6 ? 5.5 : now < b.t1 ? 2.1 : 0.3;
        targets.set(L1, at(0, -near * b.side)); targets.set(L2, at(0, last + (b.men.length > 4 && now < b.t1 ? KNOT * b.side : 0) + near * b.side)); easy.delete(L1); easy.delete(L2);
      } else {
        if (now < b.t0) { targets.set(A, at(-1.6)); targets.set(B, at(1.6)); } // they come together
        else if (now >= b.t1) { targets.set(A, at(-4.5)); targets.set(B, at(4.5)); } // pulled apart
        // the linesmen close by, then in between them; the referees a little way off
        if (now < b.t1 - 1.5) { targets.set(L1, at(0, 6)); targets.set(L2, at(0, -6)); easy.delete(L1); easy.delete(L2); }
        else { targets.set(L1, [A.x + perp[0] * 0.9, A.y + perp[1] * 0.9]); targets.set(L2, [B.x - perp[0] * 0.9, B.y - perp[1] * 0.9]); easy.delete(L1); easy.delete(L2); }
      }
      targets.set(this.ents[0], at(-15, 3)); targets.set(this.ents[1], at(15, -3));
    } else if (b.kind === "fight" && now < b.fetchFrom) {
      // walked to the box, a linesman alongside each
      b.pen.forEach((p, k) => {
        const L = k ? L2 : L1;
        if (p.on) { easy.add(p); targets.set(L, inRink(p.x + (k ? -1.6 : 1.6), p.y + 1.2, 1.5)); easy.delete(L); }
      });
    }
    void st;
  }

  /** The fighters themselves: circling, fists flying, a hand in the other's sweater (placed, not steered); the scrum's shoves. */
  private brawlStep(b: Brawl, now: number) {
    const place = (p: Ent, x: number, y: number) => {
      let dx = x - p.x, dy = y - p.y;
      const d = Math.hypot(dx, dy), lim = 20 * DT;
      if (d > lim) { dx *= lim / d; dy *= lim / d; }
      p.vx = dx / DT; p.vy = dy / DT; p.x += dx; p.y += dy;
    };
    // the linesmen getting in between, their hands on whoever's nearest
    if (now >= b.t1 - 1.6 && now < b.t1 + (b.kind === "fight" ? 2.5 : PARTED)) for (const L of [this.ents[2], this.ents[3]]) {
      const by = b.men.filter((p) => p.on && !p.leaving && Math.hypot(p.x - L.x, p.y - L.y) < 5);
      if (!by.length || this.signals.some((g) => g.p === L && g.from <= now && g.until > now)) continue;
      const two = by.sort((p, q) => Math.hypot(p.x - L.x, p.y - L.y) - Math.hypot(q.x - L.x, q.y - L.y)).slice(0, 2);
      // (in from the side: toward the two of them; in the middle: he keeps facing the way he came in)
      const mx = two.reduce((s, p) => s + p.x, 0) / two.length - L.x, my = two.reduce((s, p) => s + p.y, 0) / two.length - L.y;
      const from = L === this.ents[2] ? 1 : -1;
      L.h = b.kind === "scrum" && Math.hypot(mx, my) < 1.5 ? (Math.atan2(Math.cos(b.ang) * b.side * from, -Math.sin(b.ang) * b.side * from) * 180) / Math.PI : (Math.atan2(my, mx) * 180) / Math.PI;
      L.act = Act.Part;
    }
    if (b.kind === "scrum") {
      for (let k = 0; k * 2 < b.men.length; k++) {
        const [P, Q] = b.men.slice(k * 2, k * 2 + 2), apart = Math.hypot(P.x - Q.x, P.y - Q.y);
        if (now >= b.t0 && now < b.t1) {
          // hauling each other about, and every so often one of them gives the other a good shove: back he goes, and in again
          const tau = now - b.t0, n = Math.floor(tau / SHOVE), f = tau / SHOVE - n, h = hash(n * 7 + P.role * 3 + k), fits = b.t0 + (n + 1) * SHOVE < b.t1;
          const who = k < 2 && fits && ((n === 0 && k === 0) || h < 0.62) ? (hash(n * 5 + Q.role) < 0.5 ? 0 : 1) : -1;
          const back = who < 0 ? 0 : 1.35 * smooth((f - 0.12) / 0.2) * (1 - smooth((f - 0.42) / 0.5)), th = b.ang + 0.22 * Math.sin(0.8 * tau + k * 1.9);
          const j = k * KNOT * b.side, sway = 0.45 * Math.sin(1.1 * tau + k * 2.3), ux = Math.cos(b.ang), uy = Math.sin(b.ang);
          const cx = b.spot[0] + ux * sway - uy * j, cy = b.spot[1] + uy * sway + ux * j;
          const rp = 1.35 + 0.08 * Math.sin(2.7 * tau + k) + (who === 1 ? back : who === 0 ? -0.2 * back : 0), rq = 1.35 - 0.08 * Math.sin(2.7 * tau + k) + (who === 0 ? back : who === 1 ? -0.2 * back : 0);
          place(P, cx - Math.cos(th) * rp, cy - Math.sin(th) * rp); place(Q, cx + Math.cos(th) * rq, cy + Math.sin(th) * rq);
          [P, Q].forEach((p, i) => {
            if (apart > 5) return; // (still on his way in)
            const act = who === i && f < 0.42 ? Act.Shove : Act.Scrum;
            this.acts.set(this.roles[p.role].id, { act, until: now + 0.15 }); p.act = act;
          });
        }
        // eye to eye, coming in, holding on, and as they're backed off each other
        if (now >= b.t0 - 0.8 && now < b.t1 + PARTED && apart < 12 && apart > 0.1) { P.h = (Math.atan2(Q.y - P.y, Q.x - P.x) * 180) / Math.PI; Q.h = P.h + 180; }
      }
      // (the ones standing round watch it)
      if (now < b.t1 + PARTED) for (const p of this.ents) if (p.on && !p.leaving && p.side !== "ref" && !b.men.includes(p) && this.roles[p.role].kind !== "G" && Math.hypot(p.vx, p.vy) < 5) p.h = (Math.atan2(b.spot[1] - p.y, b.spot[0] - p.x) * 180) / Math.PI;
      return;
    }
    const [A, B] = b.men;
    if (b.loser && now >= b.t1 - 1.2 && now < b.t1 + 1.2) { this.acts.set(this.roles[b.loser.role].id, { act: Act.Down, until: b.t1 + 1.2 }); b.loser.act = Act.Down; }
    if (now < b.t0 || now >= b.t1) return;
    const tau = now - b.t0;
    const th = b.ang + 0.22 * tau + 0.35 * Math.sin(0.6 * tau);
    // (squared off at first, going round each other with their fists up; then one of them gets in close)
    const shut = clamp((tau - 1.7) / 0.6, 0, 1);
    const r = 3.2 + (1.4 + 0.14 * Math.sin(2.1 * tau) - 3.2) * shut * shut * (3 - 2 * shut);
    const c: [number, number] = [b.spot[0] + Math.sin(0.19 * tau) * 2.2, b.spot[1] + (1 - Math.cos(0.15 * tau)) * 1.6];
    place(A, c[0] - Math.cos(th) * r, c[1] - Math.sin(th) * r);
    place(B, c[0] + Math.cos(th) * r, c[1] + Math.sin(th) * r);
    A.h = (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI; B.h = A.h + 180;
    for (const p of [A, B]) {
      const act = p === b.loser && now >= b.t1 - 1.2 ? Act.Down : Act.Fight;
      this.acts.set(this.roles[p.role].id, { act, until: now + 0.15 }); p.act = act;
    }
  }


  // --- the Cup --------------------------------------------------------------------------------

  /** Before the opening faceoff: the lineups are introduced (pregame.ts says who goes where). */
  private stepPregame(now: number) {
    if (!this.intro) {
      const line = (team: TeamId) => {
        const s = startersOf(this.s.events, team), side = this.sideOf(team);
        if (!s) return [];
        this.onIce[side] = s.skaters; this.goalie[side] = s.goalie; // (they're who's out there when the game begins)
        return introOrder(s).map((id) => this.ents[this.roleOf(id, side)]);
      };
      this.intro = new PregameShow<Ent>(this.stage(), line(this.s.home), line(this.s.away), this.roles, this.s.pregame!);
    }
    this.intro.step(now + this.s.pregame!.length, now);
  }
  /** What a show of its own (the Cup, the pre-game) is lent: everybody, and how they skate. */
  private stage(): CupStage<Ent> {
    return {
      ents: this.ents, roles: this.roles,
      move: (p, to, rush, by) => { if (p.on) this.soMove(p, to, this.t, rush, by); },
      comeOn: (p, side, spread) => this.soOn(p, side, spread),
      act: (p, act) => { if (p.on && !p.leaving) p.act = act === Act.Glide && Math.hypot(p.vx, p.vy) > 6 ? Act.Skate : act; },
    };
  }

  /** After the horn of the game that wins it: the celebration, the handshakes, and the Cup (cup.ts says who goes where). */
  private stepCup(now: number) {
    if (!this.show) {
      this.plan = null; this.stop = null; this.flight = null; this.loose = null; this.has = null; this.carry = -1;
      this.launches = []; this.hitQ = []; this.acts.clear(); this.signals = []; this.fallen.clear(); this.serving.clear(); this.gone = []; this.armed = null;
      if (!this.netted) this.puck = [...inRink(this.puck[0], this.puck[1], 0.5), 0];
      const won = cupWonBy(this.s.events, this.s.cup)!, lost = won === this.s.home ? this.s.away : this.s.home;
      this.show = new CupShow<Ent>(this.stage(), this.cupFrom!, this.sideOf(won), this.s.cup!.hands[won] ?? [], this.s.cup!.hands[lost]?.[0], cupScorer(this.s.events));
    }
    this.show.step(now);
  }

  // --- the shootout ------------------------------------------------------------------------

  /** At overtime's horn: who shoots, how, and where everyone goes. */
  private beginShootout(): SoState {
    this.plan = null; this.stop = null; this.flight = null; this.loose = null; this.has = null; this.carry = -1;
    this.launches = []; this.hitQ = []; this.acts.clear(); this.signals = [];
    const S = this.soStart!;
    const goalieOf = (side: "home" | "away"): Ent | null => {
      const e = this.so.find((x) => this.sideOf(x.team) !== side); // the other club's attempts are at him
      const id = e?.goalie ?? this.goalie[side];
      if (id == null) return null;
      this.roleOf(id, side);
      return this.ent(id) ?? null;
    };
    const goalies = { home: goalieOf("home"), away: goalieOf("away") };
    let hg = 0, ag = 0;
    const attempts = this.so.map((e, k): SoAttempt => {
      const side = this.sideOf(e.team);
      if (e.scored) { if (side === "home") hg++; else ag++; }
      return this.soAttempt(e, k, S + shootoutOver(k), side, this.dir(side, 3), goalies[side === "home" ? "away" : "home"], false);
    });
    // whatever was in the air at the horn drops where it is
    this.puck = [...inRink(this.puck[0], this.puck[1], 0.5), 0];
    return { attempts, goalies, puck: "slide", v: [0, 0], flight: null, holder: null, fetcher: null, fetched: -2, toss: null, winner: hg > ag ? "home" : "away" };
  }

  /**
   * One attempt alone on the goalie (a shootout's, or a penalty shot: `onGoal`, the engine's shot was on net), starting at
   * show-second `start` with the shooter heading for centre ice: how he goes in, and how it goes in or is kept out.
   */
  private soAttempt(e: SoEvent, k: number, start: number, side: "home" | "away", d: number, goalie: Ent | null, onGoal: boolean): SoAttempt {
      this.roleOf(e.shooter, side);
      const shooter = this.ent(e.shooter)!;
      const h = hash(e.shooter * 7 + k * 13), s = hash(e.shooter * 3 + 1) < 0.5 ? 1 : -1;
      const move = h < 0.45 ? "snap" : h < 0.8 ? "deke" : "fake";
      const h2 = hash(e.shooter + k * 31 + 5);
      const stop = onGoal ? (h2 < 0.5 ? "catch" : "kick") : h2 < 0.42 ? "catch" : h2 < 0.78 ? "kick" : h2 < 0.89 ? "post" : "wide";
      const lift = 0.5 + hash(e.shooter + k) * 3;
      const a: SoAttempt = { e, start, side, d, shooter, goalie, move, s, stop, segs: [], target: [89.8, -s * 2.4, lift], speed: 100 };
      if (move === "snap") {
        a.segs = [{ u0: 0, u1: 1, p: [[-3, 0], [26, s * 3], [44, s * 16], [69, s * 8]] }];
        a.target = e.scored ? [89.8, -s * 2.4, lift] : stop === "post" ? [89, -s * 3, 1.2] : stop === "wide" ? [99.3, -s * 6.5, 0.6] : [87.5, -s * 0.8, stop === "catch" ? 2.4 : 0.4];
        a.away = stop === "post" ? [-26, s * 9] : stop === "wide" ? [3, -s * 14] : [-20, s * 15];
      } else if (move === "deke") {
        a.segs = [{ u0: 0, u1: 0.8, p: [[-3, 0], [30, s], [56, s * 9], [78, s * 4.5]] }, { u0: 0.8, u1: 1, p: [[78, s * 4.5], [82, s * 3.5], [84.5, s * 0.5], [84.5, -s * 3.5]] }];
        a.speed = 34;
        a.target = e.scored ? [89.8, -s * 2.3, 0.3] : stop === "post" ? [89, -s * 3, 0.3] : stop === "wide" ? [93.5, -s * 5, 0.2] : [87.4, -s * 1.9, 0.2];
        a.away = stop === "post" ? [-18, -s * 7] : stop === "wide" ? [5, -s * 9] : [-14, -s * 16];
      } else {
        a.segs = [{ u0: 0, u1: 0.84, p: [[-3, 0], [28, s * 2], [48, s * 14], [72, s * 7]] }, { u0: 0.84, u1: 1, p: [[72, s * 7], [76, s * 6], [80, s * 2], [81, -s * 1.5]] }];
        a.speed = 85;
        a.fakeAt = a.start + SHOOTOUT.go + (SHOOTOUT.release - SHOOTOUT.go) * Math.pow(0.84, 1 / 1.35);
        a.target = e.scored ? [89.8, -s * 2.5, 2.9] : stop === "post" ? [89, -s * 3, 2.6] : stop === "wide" ? [99.3, -s * 6, 2] : [87.5, -s * 1.4, stop === "catch" ? 2.6 : 0.5];
        a.away = stop === "post" ? [-24, -s * 8] : stop === "wide" ? [3, -s * 12] : [-18, -s * 14];
      }
      if (!e.scored && stop === "catch") a.away = undefined;
      return a;
  }

  /** A point in the shooter's frame (his net at +x) on the ice. */
  private soW(a: SoAttempt, p: [number, number]): [number, number] { return [p[0] * a.d, p[1] * a.d]; }

  /** Where the shooter is on his way in (his frame), u from 0 to 1. */
  private soPath(a: SoAttempt, u: number): [number, number] {
    const g = a.segs.find((x) => u <= x.u1) ?? a.segs[a.segs.length - 1];
    const k = clamp((u - g.u0) / (g.u1 - g.u0), 0, 1), v = 1 - k;
    const p = g === a.segs[0] && a.from ? [a.from, ...g.p.slice(1)] : g.p;
    return [v * v * v * p[0][0] + 3 * v * v * k * p[1][0] + 3 * v * k * k * p[2][0] + k * k * k * p[3][0], v * v * v * p[0][1] + 3 * v * v * k * p[1][1] + 3 * v * k * k * p[2][1] + k * k * k * p[3][1]];
  }

  /** Skate toward a spot: the same top speeds, acceleration and braking as in play (`by`: get there by then, at an easy pace). */
  private soMove(p: Ent, tg: [number, number] | undefined, now: number, rush = false, by?: number) {
    const dest = p.leaving ? (p.leaving === "box" ? BOX : BENCH)[p.side as "home" | "away"] : null;
    if (dest) {
      tg = dest;
      if (Math.hypot(dest[0] - p.x, dest[1] - p.y) < 2.5) { p.on = false; p.leaving = null; return; }
    }
    const acc = p.vmax > 20 ? 20 : 12, skates = this.roles[p.role].kind !== "G", x0 = p.x, y0 = p.y;
    let dvx = -p.vx, dvy = -p.vy;
    if (tg && skates) tg = this.around(p, tg);
    if (tg) {
      const dx = tg[0] - p.x, dy = tg[1] - p.y, dist = Math.hypot(dx, dy);
      const cap = by != null ? clamp((dist / Math.max(0.6, by - now)) * 1.3, 5, Math.max(p.vmax, 24)) : p.side === "ref" && rush ? 28 : p.vmax;
      const want = rush ? Math.min(cap, Math.max(dist * 3, 8)) : Math.min(cap, Math.sqrt(2 * acc * 0.8 * dist), dist * 3);
      dvx = (dist > 0.01 ? (dx / dist) * want : 0) - p.vx;
      dvy = (dist > 0.01 ? (dy / dist) * want : 0) - p.vy;
    }
    const dv = Math.hypot(dvx, dvy), lim = acc * DT;
    if (dv > lim) { dvx *= lim / dv; dvy *= lim / dv; }
    p.vx += dvx; p.vy += dvy;
    p.x += p.vx * DT; p.y += p.vy * DT;
    if (dest) headOff(p, dest);
    else if (p.side !== "ref") [p.x, p.y] = inRink(p.x, p.y, 1.5);
    p.x0 = x0; p.y0 = y0;
    if (skates && !dest) { const o = offNet(p.x, p.y, 0.8); if (o) [p.x, p.y] = o; }
    this.soFace(p, now);
  }

  /** Which way he faces and what he's doing. */
  private soFace(p: Ent, now: number) {
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > 3) p.h = (Math.atan2(p.vy, p.vx) * 180) / Math.PI;
    else p.h = (Math.atan2(this.puck[1] - p.y, this.puck[0] - p.x) * 180) / Math.PI;
    const id = this.roles[p.role].id;
    const special = id >= 0 ? this.acts.get(id) : undefined;
    p.act = p.leaving === "bench" ? Act.Bench : special && special.until >= now ? special.act : sp > 6 ? Act.Skate : Act.Glide;
  }

  /** Bring a man out from his bench (through the door) if he's not on the ice. */
  private soOn(p: Ent, side: "home" | "away", spread = 0) {
    if (p.on && !p.leaving) return;
    if (!p.on) { p.x = BENCH[side][0] + spread; p.y = RINK.halfWidth - 1.5; p.vx = 0; p.vy = 0; }
    p.on = true; p.leaving = null;
  }

  private stepShootout(now: number) {
    const so = (this.soState ??= this.beginShootout());
    const S = this.soStart!, r0 = now - S, n = so.attempts.length;
    const k = Math.floor((r0 - SHOOTOUT.intro) / SHOOTOUT.attempt);
    const cur = r0 >= SHOOTOUT.intro && k < n ? so.attempts[k] : null;
    const outro = r0 >= shootoutOver(n);
    const moved = new Set<Ent>();
    const go = (p: Ent, tg?: [number, number], rush = false, by?: number) => { if (!p.on || moved.has(p)) return; moved.add(p); this.soMove(p, tg, now, rush, by); };

    // the skaters go to their benches (the shooter after his attempt), any other goalie too
    for (const p of this.ents) {
      if (!p.on || p.side === "ref" || p.leaving) continue;
      const role = this.roles[p.role];
      if (role.kind === "G") { if (p !== so.goalies.home && p !== so.goalies.away) p.leaving = "bench"; continue; }
      if (outro) continue;
      if (!cur || cur.shooter !== p) p.leaving = "bench";
    }
    // the shooter: out to centre ice, then in on the goalie, then back to the bench
    if (cur) this.soShooterStep(so, cur, now, go, moved, true);
    // the goalies: on the goal line until the whistle, then out to challenge, giving ground as he comes in
    for (const side of ["home", "away"] as const) {
      const g = so.goalies[side];
      if (!g) continue;
      const d = -this.dir(side, 3); // his net (+x: +1)
      if (outro && so.winner !== side) { if (g.on && !g.leaving) g.leaving = "bench"; go(g); continue; }
      this.soOn(g, side);
      let tg: [number, number] = [88.2 * d, 0];
      const a = cur && cur.goalie === g ? cur : null;
      if (outro) { tg = [76 * d, 0]; this.acts.set(this.roles[g.role].id, { act: Act.Celebrate, until: now + 1 }); }
      else if (a && now >= a.start + SHOOTOUT.go && so.holder !== g) tg = this.soGoalieTarget(a, now);
      go(g, tg);
    }
    // the winners come off their bench to their goalie
    if (outro) {
      const gw = so.goalies[so.winner];
      const gx = gw ? gw.x : -this.dir(so.winner, 3) * 76, gy = gw ? gw.y : 0;
      let i = 0;
      for (const p of this.ents) {
        const role = this.roles[p.role];
        if (role.team !== this.s[so.winner] || role.kind === "G" || p.side === "ref") continue;
        this.soOn(p, so.winner, (hash(p.role) - 0.5) * 10);
        const ang = (i++ * 2.39996) % (Math.PI * 2), rad = 3 + (i % 3) * 1.6;
        this.acts.set(role.id, { act: Act.Celebrate, until: now + 1 });
        go(p, [gx + Math.cos(ang) * rad, gy + Math.sin(ang) * rad], true);
      }
    }
    // the officials: one sent for the puck after each attempt (a linesman for overtime's), the rest at their places
    if (!so.fetcher && so.fetched < k) {
      const sliding = Math.hypot(so.v[0], so.v[1]);
      if (r0 >= 1 && r0 < SHOOTOUT.intro && so.fetched < -1) { so.fetched = -1; if (!(so.puck === "rest" && Math.hypot(this.puck[0], this.puck[1]) < 0.5)) so.fetcher = this.ents[2]; }
      else if (cur && k < n - 1 && now >= cur.start + SHOOTOUT.release + 1 && so.puck !== "flight" && (so.puck !== "slide" || sliding < 12 || now >= cur.start + SHOOTOUT.release + 2)) { so.fetcher = this.ents[cur.d > 0 ? 0 : 1]; so.fetched = k; }
    }
    this.soFetcherStep(so, now, go);
    for (let i = 0; i < 4; i++) go(this.ents[i], outro ? [-6 + i * 4, -39] : SO_BASE[i], false, now + 4);
    // everyone else on the ice drifts or heads off
    for (const p of this.ents) if (p.on && !moved.has(p)) go(p);
    this.offGoalies(); this.soPuckStep(so, cur, now);
  }

  /** The shooter on an attempt: out to centre ice, then in on the goalie with the shot or the deke, then away (to the bench: `off`). */
  private soShooterStep(so: SoState, a: SoAttempt, now: number, go: (p: Ent, tg?: [number, number], rush?: boolean, by?: number) => void, moved: Set<Ent>, off: boolean) {
    {
      const sh = a.shooter, r = now - a.start, rel = a.start + SHOOTOUT.release;
      if (r < SHOOTOUT.go) {
        this.soOn(sh, a.side);
        go(sh, this.soW(a, [-3, 0]), false, a.start + SHOOTOUT.go - 0.5);
      } else if (now < rel + DT / 2) {
        a.from ??= [sh.x * a.d, sh.y * a.d];
        const f = clamp((now - a.start - SHOOTOUT.go) / (SHOOTOUT.release - SHOOTOUT.go), 0, 1);
        const [x, y] = this.soW(a, this.soPath(a, Math.pow(f, 1.35)));
        sh.vx = (x - sh.x) / DT; sh.vy = (y - sh.y) / DT; sh.x = x; sh.y = y;
        moved.add(sh);
        // (a deke: he goes across to his left, and lets it go off his backhand; or to his right, and it's off his forehand. A shot
        // fake first: he loads up for one, then pulls it across)
        if (a.move !== "snap") {
          const from = a.fakeAt != null ? a.fakeAt : rel - 1.1;
          if (a.fakeAt != null && now >= a.fakeAt - 0.4 && now < a.fakeAt) this.acts.set(a.e.shooter, { act: Act.Shoot, until: a.fakeAt });
          else if (now >= from && now < rel - 0.35) this.acts.set(a.e.shooter, { act: a.s > 0 ? Act.DekeR : Act.Deke, until: rel - 0.35 });
        }
        if (now >= rel - 0.35) this.acts.set(a.e.shooter, { act: a.move !== "snap" && a.s < 0 ? Act.Backhand : Act.Shoot, until: rel + 0.35 });
        this.soFace(sh, now);
        // he picks the puck up off the dot
        if (so.puck === "rest" && Math.hypot(sh.x - this.puck[0], sh.y - this.puck[1]) < 2.2) so.puck = "stick";
        // and lets it go
        if (now >= rel - DT / 2 && so.puck === "stick") {
          const to: [number, number, number] = [...this.soW(a, [a.target[0], a.target[1]]), a.target[2]];
          const goal = a.e.scored, stopper = !goal && (a.stop === "catch" || a.stop === "kick");
          if (stopper && a.goalie) { to[0] = a.goalie.x - a.d * 0.6; to[1] = a.goalie.y + (to[1] - a.goalie.y) * 0.3; }
          const dist = Math.hypot(to[0] - this.puck[0], to[1] - this.puck[1]);
          if (a.stop === "wide" && !goal) for (let k = 0; k < 8 && netOnWay(this.puck[0], this.puck[1], to[0], to[1]) != null; k++) to[1] += Math.sign(to[1]) * 1.5; // (by the net, not through it)
          so.flight = { from: [this.puck[0], this.puck[1], this.puck[2]], to, t0: now, t1: now + Math.max(0.15, dist / a.speed), arc: a.speed > 60 ? 0.6 : 0, then: goal ? "net" : a.stop === "catch" ? "held" : "slide", v: a.away ? this.soW(a, a.away) : [0, 0] };
          so.puck = "flight";
          if (goal) this.acts.set(a.e.shooter, { act: Act.Celebrate, until: rel + 2.4 });
        }
      } else {
        // the follow-through, round the net, then off to the bench
        const out: [number, number] = a.move === "snap" ? [84, a.s * 17] : [87, -a.s * 13];
        if (off && now > rel + (a.e.scored ? 2.4 : 1.4) && sh.on && !sh.leaving) sh.leaving = "bench";
        go(sh, this.soW(a, out));
      }
    }
  }

  /** Where the goalie facing an attempt goes once the shooter's away: out to challenge, giving ground, and the save. */
  private soGoalieTarget(a: SoAttempt, now: number): [number, number] {
    const g = a.goalie!;
    let tg: [number, number];
    {
      {
        const rel = a.start + SHOOTOUT.release;
        const P = [this.puck[0] * a.d, this.puck[1] * a.d];
        const dist = Math.hypot(P[0] - 89, P[1]), ang = Math.atan2(P[1], P[0] - 89);
        const depth = clamp((dist - 12) / 7, 0.8, 5);
        let t: [number, number] = [89 + Math.cos(ang) * depth, clamp(Math.sin(ang) * depth, -3.5, 3.5)];
        if (Math.cos(ang) > 0) t = [87.8, clamp(P[1], -3, 3)];
        const deke = a.move !== "snap";
        if (deke && a.e.scored && now >= rel - 0.8 && now < rel + 0.8) t = [86.6, a.s * 2.2]; // he bites on the move
        else if (deke && !a.e.scored && now >= rel - 0.6 && now < rel + 0.8) t = [87.3, -a.s * 2]; // he reads it
        if (now >= rel + 1.2) t = [88.2, 0];
        tg = this.soW(a, t);
        const saveAt = deke ? (a.e.scored ? rel - 0.45 : rel - 0.2) : rel + (a.e.scored ? 0.12 : 0.02);
        if (now >= saveAt && now < rel + 0.9) this.acts.set(this.roles[g.role].id, { act: a.e.scored ? Act.Beaten : Act.Save, until: rel + 0.9 });
      }
    }
    return tg;
  }

  /** The official sent for the puck: to it (reaching into the net for it), then to centre ice with it, and the toss onto the dot. */
  private soFetcherStep(so: SoState, now: number, go: (p: Ent, tg?: [number, number], rush?: boolean, by?: number) => void) {
    if (so.fetcher) {
      const F = so.fetcher;
      if (so.puck === "hand") {
        go(F, [0, -2.2], Math.hypot(F.x, F.y + 2.2) > 12);
        if (Math.hypot(F.x, F.y + 2.2) < 3) { so.puck = "toss"; so.toss = { from: [this.puck[0], this.puck[1]], t0: now }; }
      } else if (so.puck === "toss" || so.puck === "rest") {
        so.fetcher = null;
      } else {
        const inNet = Math.abs(this.puck[0]) > 89 && Math.abs(this.puck[0]) < 93 && Math.abs(this.puck[1]) < 3.5; // reach in, don't skate into the net
        const tp: [number, number] = inRink(inNet ? Math.sign(this.puck[0]) * 87.8 : this.puck[0], this.puck[1], 1.5);
        go(F, tp, true);
        if (so.puck !== "flight" && Math.hypot(F.x - this.puck[0], F.y - this.puck[1]) < (Math.abs(this.puck[0]) > 80 ? 3.6 : 2.6)) { so.puck = "hand"; so.holder = F; so.v = [0, 0]; }
      }
    }
  }

  /** The puck on an attempt: on the shooter's stick, shot, sliding, held, in the official's hand, tossed onto the dot. */
  private soPuckStep(so: SoState, cur: SoAttempt | null, now: number) {
    switch (so.puck) {
      case "stick": {
        const sh = cur?.shooter;
        if (!sh) { so.puck = "slide"; break; }
        const r = (sh.h * Math.PI) / 180, wob = Math.sin(now * 9) * 0.5;
        this.puck = [sh.x + Math.cos(r) * 1.6 - Math.sin(r) * wob, sh.y + Math.sin(r) * 1.6 + Math.cos(r) * wob, 0];
        break;
      }
      case "flight": {
        const fl = so.flight!;
        const q = clamp((now - fl.t0) / (fl.t1 - fl.t0), 0, 1);
        this.puck = [fl.from[0] + (fl.to[0] - fl.from[0]) * q, fl.from[1] + (fl.to[1] - fl.from[1]) * q, fl.from[2] + (fl.to[2] - fl.from[2]) * q + fl.arc * 4 * q * (1 - q)];
        if (q >= 1) {
          if (fl.then === "net") { so.puck = "net"; const d = Math.sign(fl.to[0]) || 1; this.puck = [d * 90.6, clamp(fl.to[1], -2.6, 2.6), 0]; }
          else if (fl.then === "held") { so.puck = "held"; so.holder = cur?.goalie ?? null; }
          else { so.puck = "slide"; so.v = fl.v; }
          so.flight = null;
        }
        break;
      }
      case "slide": {
        const sp = Math.hypot(so.v[0], so.v[1]);
        let [nx, ny] = [this.puck[0], this.puck[1]];
        if (sp > 0.05) {
          const k2 = Math.max(0, sp - 9 * DT) / sp;
          so.v = [so.v[0] * k2, so.v[1] * k2];
          nx += so.v[0] * DT; ny += so.v[1] * DT;
        }
        const hit = netOnWay(this.puck[0], this.puck[1], nx, ny);
        if (hit != null) { nx = this.puck[0] + (nx - this.puck[0]) * hit; ny = this.puck[1] + (ny - this.puck[1]) * hit; so.v = offFrame(nx, ny, so.v[0], so.v[1]); }
        const [cx, cy] = inRink(nx, ny, 0.4);
        if (cx !== nx) so.v[0] *= -0.5;
        if (cy !== ny) so.v[1] *= -0.5;
        this.puck = [cx, cy, Math.max(0, this.puck[2] - 4 * DT)];
        break;
      }
      case "held": case "hand": {
        const H = so.holder;
        if (!H) { so.puck = "slide"; break; }
        if (so.puck === "held") { const r = (H.h * Math.PI) / 180; this.puck = [H.x + Math.cos(r) * 0.9, H.y + Math.sin(r) * 0.9, 0]; }
        else this.puck = [...inRink(H.x + 0.8, H.y, 0.3), 3.2];
        break;
      }
      case "toss": {
        const t = so.toss!;
        const q = clamp((now - t.t0) / 0.35, 0, 1);
        this.puck = [t.from[0] * (1 - q), t.from[1] * (1 - q), 3.2 * (1 - q)];
        if (q >= 1) { so.puck = "rest"; so.toss = null; so.holder = null; this.puck = [0, 0, 0]; }
        break;
      }
      default: break;
    }
    this.carry = so.puck === "stick" && cur ? cur.shooter.role : -1;
    if (so.puck !== "net" && so.flight?.then !== "net") this.keepOut();
  }

  // --- a penalty shot --------------------------------------------------------------------

  /** At the foul: the attempt to come (the engine's shot: a goal or a save), set up as a shootout attempt from centre ice. */
  private startPenaltyShot(shot: PsShot, pen: Extract<GameEvent, { type: "penalty" }>, start: number): PsPlay | undefined {
    const side = this.sideOf(shot.team), gside = side === "home" ? "away" : "home";
    const shooter = shot.type === "goal" ? shot.scorer : shot.shooter;
    this.roleOf(shooter, side);
    this.roleOf(shot.goalie, gside);
    const goalie = this.ent(shot.goalie) ?? null;
    const e: SoEvent = { type: "shootout", clock: shot.clock, period: shot.period, team: shot.team, shooter, goalie: shot.goalie, scored: shot.type === "goal" };
    const a = this.soAttempt(e, Math.round(shot.clock), start + PS.release - SHOOTOUT.release, side, this.dir(side, this.period), goalie, true);
    const other = this.goalie[side] != null ? this.ent(this.goalie[side]!) ?? null : null;
    // the puck squirts away from him as he goes down
    const C = this.has ?? a.shooter;
    const so: SoState = { attempts: [a], goalies: { [gside]: goalie, [side]: other } as SoState["goalies"], puck: "slide", v: [C.vx * 0.7, C.vy * 0.7], flight: null, holder: null, fetcher: null, fetched: -1, toss: null, winner: side };
    this.flight = null; this.loose = null; this.has = null; this.launches = [];
    return { a, so, fouler: this.ent(pen.offender) ?? null, until: a.start + SHOOTOUT.release + PS.back, done: false };
  }

  /**
   * The penalty shot, from the foul: the shooter slides to a stop and gets up, everyone else lines up in front of his
   * bench, the referee takes the puck to centre ice, and the shooter goes in alone. Then play goes back to the stoppage.
   */
  private stepPenaltyShot(now: number, st: Stop) {
    const P = st.ps!, a = P.a, so = P.so, sh = a.shooter;
    const moved = new Set<Ent>();
    const go = (p: Ent, tg?: [number, number], rush = false, by?: number) => { if (!p.on || moved.has(p)) return; moved.add(p); this.soMove(p, tg, now, rush, by); };
    const since = now - st.start;
    // the shooter: down where he was hauled down, sliding to a stop; then up and in alone
    if (since < DOWN) { this.acts.set(a.e.shooter, { act: Act.Down, until: now + 0.15 }); go(sh); }
    else this.soShooterStep(so, a, now, go, moved, false);
    // the puck back on the dot in time for the whistle, whatever happened to it
    if (now >= a.start + SHOOTOUT.go - 0.3 && now < a.start + SHOOTOUT.go && so.puck !== "rest" && so.puck !== "stick") {
      so.puck = "rest"; so.fetcher = null; so.holder = null; so.toss = null; so.v = [0, 0]; this.puck = [0, 0, 0];
    }
    // the goalies: the one he's coming at in his crease and out to challenge; the other at his end
    for (const side of ["home", "away"] as const) {
      const g = so.goalies[side];
      if (!g || !g.on || g.leaving) continue;
      const d = -this.dir(side, this.period);
      let tg: [number, number] = [88.2 * d, 0];
      if (g === a.goalie && now >= a.start + SHOOTOUT.go && so.holder !== g) tg = this.soGoalieTarget(a, now);
      go(g, tg);
    }
    // the rest: coasting to a stop, then lined up along the boards in front of their benches
    for (const side of ["home", "away"] as const) {
      let k = 0;
      for (const id of this.onIce[side]) {
        const p = this.ent(id);
        if (!p || !p.on || p.leaving || p === sh || this.roles[p.role].kind === "G") continue;
        if (since < 1.2) { go(p); continue; }
        go(p, [BENCH[side][0] + (k++ - 2) * 3.4, RINK.halfWidth - 4.5]);
      }
    }
    // the referee at that end goes for the puck once it's stopped sliding, and takes it to centre
    if (!so.fetcher && so.fetched < 0 && since >= 1.2 && so.puck === "slide" && Math.hypot(so.v[0], so.v[1]) < 14) { so.fetcher = this.ents[a.d > 0 ? 0 : 1]; so.fetched = 0; }
    this.soFetcherStep(so, now, go);
    const refs: [number, number][] = [[86 * a.d, -32], [-30 * a.d, -40], [-4, -40], [4, 40]];
    for (let i = 0; i < 4; i++) go(this.ents[i], i < 2 && a.d < 0 ? refs[1 - i] : refs[i], false, now + 4);
    for (const p of this.ents) if (p.on && !moved.has(p)) go(p);
    this.offGoalies();
    this.soPuckStep(so, a, now);
    // done: back to the stoppage (the puck in the net, in the goalie's glove or sliding away)
    if (now >= P.until - DT / 2) {
      P.done = true;
      if (so.puck === "flight" && so.flight) this.puck = [so.flight.to[0], so.flight.to[1], 0];
      this.loose = so.puck === "slide" || so.puck === "flight" ? { vx: so.v[0], vy: so.v[1] } : null;
      this.flight = null; this.has = null; this.carry = -1; this.netted = so.puck === "net" || so.flight?.then === "net";
    }
  }
}

/** The whole game at once (for checks and short games). */
export function choreograph(s: ChoreoSetup): { roles: Role[]; frames: Frame[] } {
  const c = new Choreographer(s);
  const frames = c.advanceTo(c.length + 1);
  return { roles: c.roles, frames };
}
