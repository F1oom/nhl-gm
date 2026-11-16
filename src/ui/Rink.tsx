import { useMemo } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import { shotLife } from "./useMatchPlayback.ts";

interface RinkProps {
  recentShots: GameEvent[];
  events?: readonly GameEvent[]; // the whole stream known so far (a live game's runs a little ahead): the puck heads for the next play
  clock: number;
  speed?: number;
  homeTri: string;
  homeColor: string;
  awayColor: string;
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

/**
 * A top-down 2D rink in feet (200 by 85). The puck moves between the plays,
 * and each shot is drawn where it was taken with a streak toward the net;
 * home attacks right, away attacks left. Goals flash; other shots fade out
 * after a couple of real seconds whatever the playback speed.
 */
export default function Rink({ recentShots, events, clock, speed = 45, homeTri, homeColor, awayColor }: RinkProps) {
  const len = events?.length ?? 0;
  const path = useMemo(() => (events ? puckPath(events, homeTri) : []), [events, len, homeTri]); // eslint-disable-line react-hooks/exhaustive-deps
  const puck = puckAt(path, clock);
  return (
    <svg viewBox="0 0 200 85" style={{ width: "100%", display: "block", borderRadius: 10 }} role="img" aria-label="Rink">
      {/* ice */}
      <rect x="0" y="0" width="200" height="85" rx="14" fill="#f4f8fc" />
      <rect x="0" y="0" width="200" height="85" rx="14" fill="none" stroke="#c9d6e2" strokeWidth="1.5" />
      {/* center red line + circle */}
      <line x1="100" y1="0" x2="100" y2="85" stroke="#d64550" strokeWidth="1.4" />
      <circle cx="100" cy="42.5" r="9" fill="none" stroke="#2f6bd6" strokeWidth="0.8" />
      <circle cx="100" cy="42.5" r="1.1" fill="#2f6bd6" />
      {/* blue lines */}
      <line x1="75" y1="0" x2="75" y2="85" stroke="#2f6bd6" strokeWidth="1.3" />
      <line x1="125" y1="0" x2="125" y2="85" stroke="#2f6bd6" strokeWidth="1.3" />
      {/* goal lines */}
      <line x1="11" y1="6" x2="11" y2="79" stroke="#d64550" strokeWidth="0.7" />
      <line x1="189" y1="6" x2="189" y2="79" stroke="#d64550" strokeWidth="0.7" />
      {/* zone faceoff circles */}
      {[
        [31, 20.5], [31, 64.5], [169, 20.5], [169, 64.5],
      ].map(([cx, cy], i) => (
        <g key={i}>
          <circle cx={cx} cy={cy} r="7.5" fill="none" stroke="#d64550" strokeWidth="0.6" />
          <circle cx={cx} cy={cy} r="0.9" fill="#d64550" />
        </g>
      ))}
      {/* creases + nets */}
      <path d="M11 38 A 6 6 0 0 1 11 47" fill="#cfe4ff" stroke="#2f6bd6" strokeWidth="0.5" />
      <path d="M189 38 A 6 6 0 0 0 189 47" fill="#cfe4ff" stroke="#2f6bd6" strokeWidth="0.5" />
      <rect x="7.5" y="40" width="3.5" height="5" fill="none" stroke="#777" strokeWidth="0.5" />
      <rect x="189" y="40" width="3.5" height="5" fill="none" stroke="#777" strokeWidth="0.5" />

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
      {puck && <circle cx={puck[0]} cy={puck[1]} r="1.1" fill="#111" stroke="#fff" strokeWidth="0.35" />}
    </svg>
  );
}
