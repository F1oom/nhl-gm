/**
 * Auto-generates a sensible lineup from a rated roster: four forward lines,
 * three defense pairs, a starter/backup, and a top power-play and penalty-kill
 * unit. Talent is concentrated top-down (line 1 = best players), the way a real
 * depth chart works. The GM can override any of this later.
 */
import type {
  Lineup, PlayerId, Position, Handedness,
  SkaterAttributes, GoalieAttributes, LineF, PairD,
} from "./types.ts";
import { skaterOffense, skaterDefense } from "./playerPower.ts";

export interface RosterPlayer {
  id: PlayerId;
  pos: Position;
  overall: number;
  shoots?: Handedness;
  skater?: SkaterAttributes;
  goalie?: GoalieAttributes;
}

const byOverall = (a: RosterPlayer, b: RosterPlayer) => b.overall - a.overall;

export function buildAutoLineup(roster: RosterPlayer[]): Lineup {
  const forwards = roster.filter((p) => p.pos === "C" || p.pos === "LW" || p.pos === "RW").sort(byOverall);
  const defense = roster.filter((p) => p.pos === "D").sort(byOverall);
  const goalies = roster.filter((p) => p.pos === "G").sort(byOverall);

  // --- forwards: 4 lines, each with a true center where possible ---
  const top12 = forwards.slice(0, 12);
  const centers: RosterPlayer[] = [];
  const usedIds = new Set<PlayerId>();
  for (let i = 0; i < 4; i++) {
    const c =
      top12.find((p) => p.pos === "C" && !usedIds.has(p.id)) ??
      top12.find((p) => !usedIds.has(p.id));
    if (c) { centers.push(c); usedIds.add(c.id); }
  }
  const wings = top12.filter((p) => !usedIds.has(p.id)); // best-first order preserved

  const forwardLines = [0, 1, 2, 3].map((i): LineF => {
    const lw = wings[i * 2] ?? null;
    const rw = wings[i * 2 + 1] ?? null;
    const c = centers[i] ?? null;
    // put the right-shot on RW, left-shot on LW when the pair is one of each
    let L = lw, R = rw;
    if (lw && rw && lw.shoots === "R" && rw.shoots === "L") { L = rw; R = lw; }
    return [L?.id ?? null, c?.id ?? null, R?.id ?? null];
  }) as [LineF, LineF, LineF, LineF];

  // --- defense: 3 pairs, L/R by handedness when possible ---
  const top6 = defense.slice(0, 6);
  const defensePairs = [0, 1, 2].map((i): PairD => {
    const a = top6[i * 2] ?? null;
    const b = top6[i * 2 + 1] ?? null;
    let L = a, R = b;
    if (a && b && a.shoots === "R" && b.shoots === "L") { L = b; R = a; }
    return [L?.id ?? null, R?.id ?? null];
  }) as [PairD, PairD, PairD];

  // --- special teams ---
  // Special teams draw from the dressed 18 skaters: PP units by offense, PK units by defense,
  // each unit with a D-man on the point / back end where possible.
  const dressed = new Set([...forwardLines.flat(), ...defensePairs.flat()].filter((id): id is PlayerId => id != null));
  const skaters = roster.filter((p) => p.skater && (dressed.size < 10 || dressed.has(p.id)));
  const byOff = [...skaters].sort((a, b) => skaterOffense(b.skater!) - skaterOffense(a.skater!));
  const byDef = [...skaters].sort((a, b) => skaterDefense(b.skater!) - skaterDefense(a.skater!));
  // a unit of `size` with exactly `nD` defensemen (forwards fill the rest; any position if short)
  const unit = (ranked: RosterPlayer[], size: number, nD: number, exclude: Set<PlayerId>) => {
    const pool = ranked.filter((p) => !exclude.has(p.id));
    const d = pool.filter((p) => p.pos === "D").slice(0, nD);
    const f = pool.filter((p) => p.pos !== "D").slice(0, size - d.length);
    const fill = pool.filter((p) => !d.includes(p) && !f.includes(p)).slice(0, size - d.length - f.length);
    return [...f, ...fill, ...d].map((p) => p.id);
  };
  const powerPlay1 = unit(byOff, 5, 1, new Set()); // 4F + 1D
  const powerPlay2 = unit(byOff, 5, 2, new Set(powerPlay1)); // 3F + 2D
  const penaltyKill1 = unit(byDef, 4, 2, new Set()); // 2F + 2D
  const penaltyKill2 = unit(byDef, 4, 2, new Set(penaltyKill1));
  // the odd-man situations
  const byBoth = [...skaters].sort((a, b) => skaterOffense(b.skater!) + skaterDefense(b.skater!) - (skaterOffense(a.skater!) + skaterDefense(a.skater!)));
  const penaltyKill3 = unit(byDef, 3, 2, new Set()); // 1F + 2D killing a 5-on-3
  const fourOnFour = unit(byBoth, 4, 2, new Set()); // 2F + 2D, two-way players
  const fourOnThree = unit(byOff, 4, 1, new Set()); // 3F + 1D on a 4-on-3 power play
  // 3-on-3 overtime: skill and speed, two forwards and a defenceman a unit
  const skate = (p: RosterPlayer) => skaterOffense(p.skater!) + ((p.skater!.speed + p.skater!.acceleration + p.skater!.agility) / 3) * 0.6;
  const byOT = [...skaters].sort((a, b) => skate(b) - skate(a));
  const overtime1 = unit(byOT, 3, 1, new Set());
  const overtime2 = unit(byOT, 3, 1, new Set(overtime1));
  // the shootout: the best hands first
  const hands = (p: RosterPlayer) => p.skater!.finishing * 1.2 + p.skater!.puckHandling + p.skater!.shooting * 0.6;
  const shootout = [...skaters].sort((a, b) => hands(b) - hands(a)).slice(0, 5).map((p) => p.id);

  return {
    forwardLines,
    defensePairs,
    starter: goalies[0]?.id ?? null,
    backup: goalies[1]?.id ?? null,
    powerPlay1,
    penaltyKill1,
    powerPlay2,
    penaltyKill2,
    penaltyKill3,
    fourOnFour,
    fourOnThree,
    overtime1,
    overtime2,
    shootout,
  };
}
