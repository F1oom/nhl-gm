import type { GameEvent } from "../engine/sim/events.ts";

interface RinkProps {
  recentShots: GameEvent[];
  clock: number;
  homeTri: string;
  homeColor: string;
  awayColor: string;
}

// pseudo-random but stable per event, so markers don't jump each frame
function hash(n: number): number {
  const x = Math.sin(n * 999.73) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * A top-down 2D rink in feet (200 by 85). Each shot is drawn where it was
 * taken (older saved games without a spot fall back to a stable spot in the
 * attacking zone by danger); home attacks right, away attacks left. Goals
 * flash; other shots fade out.
 */
export default function Rink({ recentShots, clock, homeTri, homeColor, awayColor }: RinkProps) {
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

      {/* shot / goal markers */}
      {recentShots.map((e, i) => {
        if (e.type !== "shot" && e.type !== "goal") return null;
        const isHome = e.team === homeTri;
        const color = isHome ? homeColor : awayColor;
        const seed = e.clock * 100 + (e.type === "goal" ? e.scorer : e.shooter);
        const age = clock - e.clock;
        const life = e.type === "goal" ? 4.5 : 3.5;
        const opacity = Math.max(0, 1 - age / life);
        if (opacity <= 0) return null;
        let x: number, y: number;
        if (e.x != null) {
          x = isHome ? 100 + e.x : 100 - e.x;
          y = isHome ? 42.5 - (e.y ?? 0) : 42.5 + (e.y ?? 0);
        } else {
          const danger = "danger" in e ? e.danger : "med";
          const depth = danger === "high" ? 0.78 : danger === "med" ? 0.6 : 0.42; // how deep toward net
          const span = isHome ? [100, 185] : [100, 15];
          x = span[0] + (span[1] - span[0]) * (depth + hash(seed) * 0.18);
          y = 16 + hash(seed + 7) * 53;
        }
        if (e.type === "goal") {
          return (
            <g key={i} opacity={opacity}>
              <circle cx={x} cy={y} r={5 + age * 2} fill="none" stroke={color} strokeWidth="1.2" opacity={0.6} />
              <circle cx={x} cy={y} r="3.2" fill={color} />
              <text x={x} y={y - 6} fontSize="6" fontWeight="700" fill={color} textAnchor="middle">GOAL</text>
            </g>
          );
        }
        const result = e.result;
        return (
          <circle
            key={i}
            cx={x}
            cy={y}
            r={result === "save" ? 1.9 : 1.3}
            fill={result === "save" ? color : "none"}
            stroke={color}
            strokeWidth="0.8"
            opacity={opacity}
          />
        );
      })}
    </svg>
  );
}
