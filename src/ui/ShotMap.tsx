/**
 * Shot maps, drawn on a rink in real feet (200 by 85, the NHL's markings):
 *  - GameShotMap: every attempt of one game, the away club shooting at the
 *    left net and the home club at the right, by period, with blocked shots
 *    on or off;
 *  - ZoneMap: where a player or a club shoots from (or gives up shots) by
 *    zone, shaded by share, with the shooting percentage from each zone
 *    against the league's.
 */
import { useState } from "react";
import type { MapShot } from "../engine/season/boxscore.ts";
import { SHOT_ZONES, ZONE_NAME, SHOT_TYPE_LABEL, shotDistance, zoneOf, type ShotZone } from "../engine/sim/shotLoc.ts";
import { barColor, visitorColor } from "./teamColors.ts";
import type { Season } from "../engine/season/season.ts";
import { NET_SPOTS, NET_LABEL, type NetSpot } from "../engine/sim/net.ts";
import { periodLabel } from "./format.ts";

/** NHL coordinates (attacking right) to the rink's: home shoots right, away left. */
const toRink = (x: number, y: number, right: boolean) => (right ? [100 + x, 42.5 - y] : [100 - x, 42.5 + y]);

/** The rink's markings in feet: boards, lines, circles, creases and nets. */
export function Markings({ id, logo }: { id: string; logo?: string /* the club's, painted at centre ice */ }) {
  const circles: [number, number][] = [[31, 20.5], [31, 64.5], [169, 20.5], [169, 64.5]];
  const dots: [number, number][] = [[80, 20.5], [80, 64.5], [120, 20.5], [120, 64.5]];
  return (
    <>
      <defs><clipPath id={id}><rect x="0" y="0" width="200" height="85" rx="28" /></clipPath></defs>
      <rect className="rk-ice" x="0" y="0" width="200" height="85" rx="28" />
      <g clipPath={`url(#${id})`}>
        {logo && <image href={logo} x="87.5" y="30" width="25" height="25" opacity="0.88" />}
        <line className="rk-red" x1="100" y1="0" x2="100" y2="85" strokeWidth="1" />
        <line className="rk-blue" x1="75" y1="0" x2="75" y2="85" strokeWidth="1" />
        <line className="rk-blue" x1="125" y1="0" x2="125" y2="85" strokeWidth="1" />
        <line className="rk-red" x1="11" y1="0" x2="11" y2="85" strokeWidth="0.35" />
        <line className="rk-red" x1="189" y1="0" x2="189" y2="85" strokeWidth="0.35" />
        <circle className="rk-blue-o" cx="100" cy="42.5" r="15" strokeWidth="0.35" />
        {circles.map(([cx, cy]) => <g key={`${cx}-${cy}`}><circle className="rk-red-o" cx={cx} cy={cy} r="15" strokeWidth="0.35" /><circle className="rk-red-f" cx={cx} cy={cy} r="1" /></g>)}
        {dots.map(([cx, cy]) => <circle key={`${cx}-${cy}`} className="rk-red-f" cx={cx} cy={cy} r="1" />)}
        <path className="rk-crease" d="M11 36.5 A 6 6 0 0 1 11 48.5 Z" />
        <path className="rk-crease" d="M189 36.5 A 6 6 0 0 0 189 48.5 Z" />
        <rect className="rk-net" x="7.7" y="39.5" width="3.3" height="6" />
        <rect className="rk-net" x="189" y="39.5" width="3.3" height="6" />
      </g>
      <rect className="rk-boards" x="0" y="0" width="200" height="85" rx="28" strokeWidth="0.8" />
    </>
  );
}

const RESULT_LABEL = { goal: "goal", save: "saved", miss: "missed the net", block: "blocked" } as const;

function Marker({ s, right, color, title }: { s: MapShot; right: boolean; color: string; title: string }) {
  const [cx, cy] = toRink(s.x, s.y, right);
  if (s.result === "goal") return <g><title>{title}</title><circle cx={cx} cy={cy} r="2.7" fill={color} className="rk-goal" strokeWidth="0.7" /></g>;
  if (s.result === "block") return <g opacity="0.55"><title>{title}</title><path d={`M${cx - 1.1} ${cy - 1.1} L${cx + 1.1} ${cy + 1.1} M${cx - 1.1} ${cy + 1.1} L${cx + 1.1} ${cy - 1.1}`} stroke={color} strokeWidth="0.6" /></g>;
  if (s.result === "miss") return <g><title>{title}</title><circle cx={cx} cy={cy} r="1.3" fill="none" stroke={color} strokeWidth="0.55" /></g>;
  return <g><title>{title}</title><circle cx={cx} cy={cy} r="1.4" fill={color} opacity="0.85" /></g>;
}

const inner = (s: MapShot) => s.result !== "block" && !s.emptyNet && (zoneOf(s) === "front" || zoneOf(s) === "slot");

/** Every attempt of one game. */
export function GameShotMap({ homeTri, awayTri, homeColor, awayColor, home, away, nameOf }: { homeTri: string; awayTri: string; homeColor?: string; awayColor?: string; /* on the arena's dark */ home: MapShot[]; away: MapShot[]; nameOf: (id: number) => string }) {
  const [period, setPeriod] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const periods = [...new Set([...home, ...away].map((s) => s.period))].sort((a, b) => a - b);
  const keep = (s: MapShot) => (!period || s.period === period) && (blocked || s.result !== "block");
  const hc = homeColor ?? barColor(homeTri), ac = awayColor ?? visitorColor(homeTri, awayTri);
  const title = (tri: string, s: MapShot) => `${periodLabel(s.period)}: ${tri} ${nameOf(s.shooter)}, ${s.rebound ? "rebound, " : s.rush ? "off the rush, " : ""}${SHOT_TYPE_LABEL[s.type]} from ${Math.round(shotDistance(s))} ft, ${s.emptyNet ? "into an empty net" : RESULT_LABEL[s.result]}`;
  const line = (tri: string, xs: MapShot[]) => {
    const ys = xs.filter((s) => !period || s.period === period);
    const onGoal = ys.filter((s) => s.result === "goal" || s.result === "save").length;
    return `${tri}: ${onGoal} on goal, ${ys.filter((s) => s.result === "miss").length} missed, ${ys.filter((s) => s.result === "block").length} blocked; ${ys.filter(inner).length} from the slot or in front`;
  };
  return (
    <section className="sheet">
      <div className="sheet-head">
        <h3>Shot map</h3>
        <div className="row-wrap" style={{ gap: 6, marginLeft: "auto" }}>
          <div className="seg" role="group" aria-label="Period">
            {[0, ...periods].map((p) => <button key={p} className={`seg-btn${period === p ? " on" : ""}`} aria-pressed={period === p} onClick={() => setPeriod(p)}>{p ? periodLabel(p) : "All"}</button>)}
          </div>
          <label className="small row" style={{ gap: 4 }}><input type="checkbox" checked={blocked} onChange={(e) => setBlocked(e.target.checked)} /> Blocked</label>
        </div>
      </div>
      <div className="sheet-pad" style={{ paddingTop: 0 }}>
        <svg viewBox="-1 -1 202 87" className="rink-svg" role="img" aria-label={`Shot map: ${line(awayTri, away)}. ${line(homeTri, home)}.`}>
          <Markings id="gm-clip" />
          <text x="50" y="5" className="rk-label" textAnchor="middle">{awayTri} shooting</text>
          <text x="150" y="5" className="rk-label" textAnchor="middle">{homeTri} shooting</text>
          {away.filter(keep).map((s, i) => <Marker key={`a${i}`} s={s} right={false} color={ac} title={title(awayTri, s)} />)}
          {home.filter(keep).map((s, i) => <Marker key={`h${i}`} s={s} right color={hc} title={title(homeTri, s)} />)}
        </svg>
        <div className="shotmap-legend small muted">
          <span><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" className="rk-key-goal" /></svg> Goal</span>
          <span><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="3" className="rk-key" /></svg> Saved</span>
          <span><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="3" fill="none" className="rk-key-o" strokeWidth="1.2" /></svg> Missed</span>
          <span><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3 L9 9 M3 9 L9 3" className="rk-key-o" strokeWidth="1.2" /></svg> Blocked</span>
          <span className="grow" />
          <span>{line(awayTri, away)}</span>
          <span>{line(homeTri, home)}</span>
        </div>
      </div>
    </section>
  );
}

// --- zones -------------------------------------------------------------------

/** Each zone's outline in NHL coordinates (attacking right), clipped to the boards when drawn. */
const ZONE_SHAPES: Record<ShotZone, [number, number][][]> = {
  behind: [[[89, -43], [101, -43], [101, 43], [89, 43]]],
  point: [[[25, -43], [45, -43], [45, 43], [25, 43]]],
  front: [[[76, -9], [89, -9], [89, 9], [76, 9]]],
  slot: [[[60, -9], [76, -9], [76, 9], [60, 9]]],
  high: [[[45, -12], [60, -12], [60, 12], [45, 12]]],
  left: [[[45, 12], [60, 12], [60, 9], [89, 9], [89, 30], [45, 30]]],
  right: [[[45, -12], [60, -12], [60, -9], [89, -9], [89, -30], [45, -30]]],
  wall: [[[45, 30], [89, 30], [89, 43], [45, 43]], [[45, -30], [89, -30], [89, -43], [45, -43]]],
};
const LABEL_AT: Partial<Record<ShotZone, [number, number]>> = { front: [82.5, 0], slot: [68, 0], high: [52.5, 0], left: [72, 20], right: [72, -20], point: [35, 0] };

/** League attempts and goals by zone, summed from every player's (16 numbers). */
export function sumZones(rows: (number[] | undefined)[]): number[] {
  const out = new Array(16).fill(0);
  for (const z of rows) if (z) for (let i = 0; i < 16; i++) out[i] += z[i] ?? 0;
  return out;
}

const pct1 = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(1)}%` : "-");

/** Where a player or a club shoots from: each zone's share of the attempts, and how often they go in there against the league. */
export function ZoneMap({ z, league, color, label, id, against = false }: { z: number[]; league?: number[]; color: string; label: string; id: string; against?: boolean }) {
  const total = z.slice(0, 8).reduce((t, v) => t + v, 0);
  if (!total) return null;
  const share = (i: number) => z[i] / total;
  const maxShare = Math.max(...SHOT_ZONES.map((_, i) => share(i)));
  const why = (zone: ShotZone, i: number) => {
    const lg = league ? ` (league ${pct1(league[8 + i], league[i])})` : "";
    return `${ZONE_NAME[zone]}: ${z[i]} of ${total} attempts (${pct1(z[i], total)}), ${z[8 + i]} goals, ${pct1(z[8 + i], z[i])} shooting${lg}`;
  };
  return (
    <figure className="zone-map" style={{ margin: 0 }}>
      <svg viewBox="121 -1 80 87" className="rink-svg" role="img" aria-label={`${label}: ${SHOT_ZONES.map((zz, i) => why(zz, i)).join("; ")}`}>
        <Markings id={id} />
        <g clipPath={`url(#${id})`}>
          {SHOT_ZONES.map((zone, i) => ZONE_SHAPES[zone].map((poly, k) => (
            <polygon key={`${zone}${k}`} className="zone-cell" points={poly.map(([x, y]) => toRink(x, y, true).join(",")).join(" ")}
              fill={color} fillOpacity={0.06 + 0.5 * (share(i) / (maxShare || 1))}>
              <title>{why(zone, i)}</title>
            </polygon>
          )))}
        </g>
        {SHOT_ZONES.map((zone, i) => {
          const at = LABEL_AT[zone];
          if (!at || !z[i]) return null;
          const [cx, cy] = toRink(at[0], at[1], true);
          const lgRate = league && league[i] ? league[8 + i] / league[i] : NaN, rate = z[i] ? z[8 + i] / z[i] : 0;
          // green where they score more often than the league (or, for shots against, where opponents score less), only when it's more than chance
          const sig = Number.isFinite(lgRate) && z[i] >= 20 && Math.abs(rate - lgRate) > 2 * Math.sqrt((lgRate * (1 - lgRate)) / z[i]);
          const better = against ? rate < lgRate : rate > lgRate;
          const hot = sig ? (better ? "zone-hot" : "zone-cold") : "";
          return (
            <g key={zone} pointerEvents="none">
              <text x={cx} y={cy - 0.6} className="zone-share" textAnchor="middle">{Math.round(100 * share(i))}%</text>
              <text x={cx} y={cy + 3.6} className={`zone-rate ${hot}`} textAnchor="middle">{z[8 + i]}/{z[i]}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="small muted">{label}</figcaption>
    </figure>
  );
}

/** A club's shot profile this season: where it shoots from and where it gives up shots, against the league. */
export function ClubShotProfile({ season, tri }: { season: Season; tri: string }) {
  const t = season.teamAdv?.[tri];
  if (!t?.zf || !t.za) return null;
  const league = sumZones(Object.values(season.teamAdv ?? {}).map((x) => x.zf));
  const inside = (z: number[]) => { const n = z.slice(0, 8).reduce((a, b) => a + b, 0); return n ? (100 * (z[0] + z[1])) / n : 0; };
  const lg = inside(league);
  const color = barColor(tri);
  return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: 2 }}>Shot profile</h3>
      <p className="small muted" style={{ margin: "0 0 var(--sp-2)" }}>
        Unblocked attempts by zone, every strength. {inside(t.zf).toFixed(0)}% of theirs come from the slot or in front, {inside(t.za).toFixed(0)}% of their opponents' (league {lg.toFixed(0)}%). Each zone shows its share, then goals over attempts.
      </p>
      <div className="zone-pair">
        <ZoneMap z={t.zf} league={league} color={color} label="Where they shoot from" id={`zf-${tri}`} />
        <ZoneMap z={t.za} league={league} color="var(--bad)" label="Where they give up shots" id={`za-${tri}`} against />
      </div>
    </section>
  );
}

/**
 * Where a goalie gets beaten: the net from the shooter's view (6 feet by 4),
 * his save percentage on shots to each spot against the league's, green or red
 * only when the gap is more than chance. A goalie who catches left has his
 * glove on the shooter's right.
 */
export function NetMap({ net, league, catches = "L", label }: { net: number[]; league?: number[]; catches?: "L" | "R"; label: string }) {
  const shots = net.slice(0, 5).reduce((a, b) => a + b, 0);
  if (!shots) return null;
  const gloveRight = catches !== "R";
  // spot boxes in the net's frame (x across from the shooter's left, y down from the crossbar), in feet
  const box: Record<NetSpot, [number, number, number, number]> = {
    hg: gloveRight ? [3, 0, 3, 2] : [0, 0, 3, 2], hb: gloveRight ? [0, 0, 3, 2] : [3, 0, 3, 2],
    lg: gloveRight ? [3.9, 2, 2.1, 2] : [0, 2, 2.1, 2], lb: gloveRight ? [0, 2, 2.1, 2] : [3.9, 2, 2.1, 2], fh: [2.1, 2, 1.8, 2],
  };
  const sv = (n: number[], i: number) => (n[i] ? 1 - n[5 + i] / n[i] : NaN);
  const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(3).replace(/^0/, "") : "-");
  const why = (s: NetSpot, i: number) => `${NET_LABEL[s]}: ${net[5 + i]} goals on ${net[i]} shots, ${fmt(sv(net, i))}${league ? ` (league ${fmt(sv(league, i))})` : ""}`;
  return (
    <figure className="net-map" style={{ margin: 0 }}>
      <svg viewBox="-0.3 -0.3 6.6 4.6" className="net-svg" role="img" aria-label={`${label}: ${NET_SPOTS.map((s, i) => why(s, i)).join("; ")}`}>
        <rect x="-0.15" y="-0.15" width="6.3" height="4.3" className="net-frame" />
        {NET_SPOTS.map((s, i) => {
          const [x, y, w, h] = box[s];
          const mine = sv(net, i), lg = league ? sv(league, i) : NaN;
          const p = Number.isFinite(lg) ? lg : 0.9;
          const sig = net[i] >= 20 && Number.isFinite(mine) && Number.isFinite(lg) && Math.abs(mine - lg) > 2 * Math.sqrt((p * (1 - p)) / net[i]);
          const cls = sig ? (mine > lg ? "net-good" : "net-bad") : "";
          return (
            <g key={s}>
              <rect x={x + 0.04} y={y + 0.04} width={w - 0.08} height={h - 0.08} className={`net-cell ${cls}`}><title>{why(s, i)}</title></rect>
              <text x={x + w / 2} y={y + h / 2 - 0.05} className="net-sv" textAnchor="middle">{fmt(mine)}</text>
              <text x={x + w / 2} y={y + h / 2 + 0.42} className="net-n" textAnchor="middle">{net[5 + i]}/{net[i]}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="small muted">{label}</figcaption>
    </figure>
  );
}
