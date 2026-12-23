import { useMemo } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import { shotLife } from "./useMatchPlayback.ts";
import { Markings } from "./ShotMap.tsx";

interface RinkProps {
  recentShots: GameEvent[];
  events?: readonly GameEvent[]; // the whole stream known so far (a live game's runs a little ahead): the puck heads for the next play
  clock: number;
  speed?: number;
  homeTri: string;
  homeColor: string;
  awayColor: string;
  nameOf: (id: number) => string;
}

// pseudo-random but stable per event, so markers don't jump each frame
function hash(n: number): number {
  const x = Math.sin(n * 999.73) * 43758.5453;
  return x - Math.floor(x);
}

/** A shot's spot on the rink: home attacks right, away left (older games without a spot: a stable spot by danger). */
function spotOf(e: GameEvent, homeTri: string): [number, number] | null {
  if (e.type !== "shot" && e.type !== "goal") return null;
  const isHome = e.team === homeTri;
  if (e.x != null) return isHome ? [100 + e.x, 42.5 - (e.y ?? 0)] : [100 - e.x, 42.5 + (e.y ?? 0)];
  const seed = e.clock * 100 + (e.type === "goal" ? e.scorer : e.shooter);
  const danger = "danger" in e ? e.danger : "med";
  const depth = danger === "high" ? 0.78 : danger === "med" ? 0.6 : 0.42;
  const span = isHome ? [100, 185] : [100, 15];
  return [span[0] + (span[1] - span[0]) * (depth + hash(seed) * 0.18), 16 + hash(seed + 7) * 53];
}

interface Anchor { t: number; x: number; y: number }

/**
 * Where the puck is through the game, from the plays the engine records:
 * centre ice at a faceoff, carried over the blue line before a shot, the
 * shot's spot, then the net (in, saved and covered, or wide), and back up ice
 * after a takeaway. Between plays it glides from one to the next.
 */
function puckPath(events: readonly GameEvent[], homeTri: string): Anchor[] {
  const out: Anchor[] = [];
  let lastT = 0, shotAt = -1;
  let whistle: Extract<GameEvent, { type: "whistle" }> | null = null;
  for (const e of events) {
    if (e.type === "whistle") { whistle = e; continue; }
    if (e.type === "periodStart") { out.push({ t: e.clock, x: 100, y: 42.5 }); lastT = e.clock; continue; }
    if (e.type === "faceoff") {
      // at the dot: an end zone's (the zone is the winner's view; the home club attacks right), centre ice, or after
      // offside the neutral-zone dot outside the blue line the attackers crossed. Once a shot at the same moment has
      // reached the net.
      const homeWon = e.winner === homeTri;
      const side = hash(Math.round(e.clock * 7) + 3) < 0.5 ? -1 : 1;
      let x = 100, y = 42.5;
      if (e.zone !== "NZ") { x = (e.zone === "OZ") === homeWon ? 169 : 31; y = 42.5 + 22 * side; }
      else if (whistle && whistle.clock === e.clock && whistle.reason === "offside") { x = whistle.team === homeTri ? 120 : 80; y = 42.5 + 22 * side; }
      out.push({ t: e.clock + (shotAt === e.clock ? 0.9 : 0), x, y });
      lastT = e.clock; continue;
    }
    if (e.type === "shot" || e.type === "goal") shotAt = e.clock;
    if (e.type === "takeaway") {
      const home = e.team === homeTri, j = hash(e.clock + e.byPlayer);
      out.push({ t: e.clock, x: home ? 38 + 20 * j : 162 - 20 * j, y: 18 + 49 * hash(e.clock * 3 + 1) });
      lastT = e.clock; continue;
    }
    if (e.type !== "shot" && e.type !== "goal") continue;
    const at = spotOf(e, homeTri);
    if (!at) continue;
    const home = e.team === homeTri, netX = home ? 189 : 11;
    // carried over the blue line a few seconds before the shot
    const gap = e.clock - lastT;
    if (gap > 4) out.push({ t: e.clock - Math.min(6, gap / 2), x: home ? 127 : 73, y: Math.max(12, Math.min(73, at[1] + (hash(e.clock) - 0.5) * 20)) });
    out.push({ t: e.clock, x: at[0], y: at[1] });
    const result = e.type === "goal" ? "goal" : e.result;
    if (result === "goal") out.push({ t: e.clock + 0.6, x: home ? 190.5 : 9.5, y: 42.5 });
    else if (result === "save") out.push({ t: e.clock + 0.6, x: home ? netX - 3 : netX + 3, y: 42.5 + (hash(e.clock + 2) - 0.5) * 8 });
    else if (result === "miss") out.push({ t: e.clock + 0.8, x: home ? 195 : 5, y: 42.5 + (hash(e.clock + 4) < 0.5 ? -1 : 1) * (8 + 10 * hash(e.clock + 5)) });
    lastT = e.clock;
  }
  return out.sort((a, b) => a.t - b.t);
}

function puckAt(path: Anchor[], clock: number): [number, number] | null {
  if (!path.length || clock < path[0].t) return null;
  let lo = 0, hi = path.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (path[mid].t <= clock) lo = mid; else hi = mid - 1; }
  const a = path[lo], b = path[lo + 1];
  if (!b) return [a.x, a.y];
  const u = Math.max(0, Math.min(1, (clock - a.t) / Math.max(0.01, b.t - a.t)));
  const s = u * u * (3 - 2 * u); // ease in and out
  return [a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s];
}

interface Held { t: number; id: number | null; home: boolean }

/**
 * Who has the puck through the game, from the plays the engine records: the man who won the faceoff or took it away,
 * then whoever takes the next shot (a goal's first assist has it before the scorer). Nobody once it's shot or play stops.
 */
function holders(events: readonly GameEvent[], homeTri: string): Held[] {
  const out: Held[] = [];
  let from = 0;
  for (const e of events) {
    if (e.type === "faceoff") { out.push({ t: e.clock, id: e.byPlayer, home: e.winner === homeTri }); from = e.clock; }
    else if (e.type === "takeaway") { out.push({ t: e.clock, id: e.byPlayer, home: e.team === homeTri }); from = e.clock; }
    else if (e.type === "shot" || e.type === "goal") {
      const home = e.team === homeTri, gap = e.clock - from;
      const at = e.clock - Math.min(8, gap / 2);
      if (e.type === "goal" && e.assists.length && gap > 2) out.push({ t: at, id: e.assists[0], home }, { t: Math.max(at, e.clock - 2), id: e.scorer, home });
      else out.push({ t: at, id: e.type === "goal" ? e.scorer : e.shooter, home });
      out.push({ t: e.clock, id: null, home });
      from = e.clock;
    } else if (e.type === "whistle" || e.type === "periodEnd") { out.push({ t: e.clock, id: null, home: false }); from = e.clock; }
  }
  return out;
}

function holderAt(held: Held[], clock: number): Held | null {
  let lo = 0, hi = held.length - 1;
  if (hi < 0 || clock < held[0].t) return null;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (held[mid].t <= clock) lo = mid; else hi = mid - 1; }
  return held[lo].id == null ? null : held[lo];
}

/**
 * A top-down 2D rink in feet (200 by 85). The puck moves between the plays,
 * and each shot is drawn where it was taken with a streak toward the net;
 * home attacks right, away attacks left. The man with the puck is named beside it. Goals flash; other shots fade out
 * after a couple of real seconds whatever the playback speed.
 */
export default function Rink({ recentShots, events, clock, speed = 45, homeTri, homeColor, awayColor, nameOf }: RinkProps) {
  const len = events?.length ?? 0;
  const path = useMemo(() => (events ? puckPath(events, homeTri) : []), [events, len, homeTri]); // eslint-disable-line react-hooks/exhaustive-deps
  const held = useMemo(() => (events ? holders(events, homeTri) : []), [events, len, homeTri]); // eslint-disable-line react-hooks/exhaustive-deps
  const puck = puckAt(path, clock);
  const who = puck && holderAt(held, clock);
  return (
    <div className="rink2d">
    <svg viewBox="-1 -1 202 87" className="rink-svg" role="img" aria-label="Rink">
      <Markings id="live-rink" />

      {/* shot / goal markers, each with a streak toward the net */}
      {recentShots.map((e, i) => {
        if (e.type !== "shot" && e.type !== "goal") return null;
        const at = spotOf(e, homeTri);
        if (!at) return null;
        const [x, y] = at;
        const isHome = e.team === homeTri;
        const color = isHome ? homeColor : awayColor;
        const age = clock - e.clock;
        const life = shotLife(speed, e.type === "goal");
        const opacity = Math.max(0, 1 - age / life);
        if (opacity <= 0) return null;
        const netX = isHome ? 189 : 11;
        if (e.type === "goal") {
          const ring = Math.min(14, 5 + (age / life) * 12);
          return (
            <g key={i} opacity={opacity}>
              <line x1={x} y1={y} x2={netX} y2={42.5} stroke={color} strokeWidth="0.9" strokeDasharray="1.5 1" />
              <circle cx={x} cy={y} r={ring} fill="none" stroke={color} strokeWidth="1.2" opacity={0.6} />
              <circle cx={x} cy={y} r="3.2" fill={color} />
              <text x={x} y={y - 6} fontSize="6" fontWeight="700" fill={color} textAnchor="middle">GOAL</text>
            </g>
          );
        }
        const result = e.result;
        const endY = result === "miss" ? 42.5 + (hash(e.clock + 4) < 0.5 ? -1 : 1) * 6 : 42.5;
        return (
          <g key={i} opacity={opacity}>
            {result !== "block" && <line x1={x} y1={y} x2={netX} y2={endY} stroke={color} strokeWidth="0.5" strokeDasharray="1 1" opacity={0.7} />}
            <circle cx={x} cy={y} r={result === "save" ? 1.9 : 1.3} fill={result === "save" ? color : "none"} stroke={color} strokeWidth="0.8" />
          </g>
        );
      })}

      {/* the puck */}
      {puck && <circle className="rk-puck" cx={puck[0]} cy={puck[1]} r="1.4" />}
    </svg>
    {puck && who?.id != null && (
      <span className={`rk-who${puck[0] > 150 ? " left" : ""}`} aria-hidden style={{ left: `${((puck[0] + 1) / 202) * 100}%`, top: `${((puck[1] + 1) / 87) * 100}%`, borderColor: who.home ? homeColor : awayColor }}>{nameOf(who.id)}</span>
    )}
    </div>
  );
}
