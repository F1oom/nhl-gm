import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { GameEvent } from "../engine/sim/events.ts";
import { Act } from "../engine/choreo/choreo.ts";
import { shotLife } from "./useMatchPlayback.ts";
import { Markings } from "./ShotMap.tsx";
import { RinkPlay, type Man, type Picture } from "./rinkPlay.ts";
import { playerInfo } from "./playerInfo.ts";
import { teamByTri } from "./league.ts";
import { USUAL, kitFor, type Jerseys } from "./kitRoom.ts";
import type { PregameTimes } from "../engine/choreo/pregame.ts";
import { pregameDark, pregameLit, type PregameShow } from "./pregame.ts";

interface RinkProps {
  recentShots: GameEvent[];
  events?: readonly GameEvent[]; // the whole stream known so far (a live game's runs a little ahead)
  clock: number;
  show: number; // the show's clock: the players keep moving through the stoppages
  speed?: number;
  period: number; shootout?: boolean;
  homeTri: string;
  awayTri: string;
  homeColor: string;
  awayColor: string;
  nameOf: (id: number) => string;
  jerseys?: Jerseys;
  pregame?: PregameTimes | null; // a show comes before the game
  intro?: { show: PregameShow; at: number } | null; // it’s on: what’s in it, and how many seconds in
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

/** What a side wears, seen from above: the sweater, the ring round it (its trim), and the number. */
interface Look { body: string; trim: string; num: string }
const bright = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const apart = (a: string, b: string) => { const [x, y] = [bright(a), bright(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function lookOf(tri: string, id: Jerseys["home"]): Look {
  const k = kitFor(tri, id), hex = (l: string | undefined) => (l === undefined ? undefined : k.colors[l] ? `#${k.colors[l]}` : l === "w" ? "#ffffff" : l === "k" ? "#111111" : undefined);
  const body = hex(k.spec.body) ?? "#ffffff", nums = [...k.spec.num].map(hex).filter((c): c is string => !!c), num = nums.find((c) => apart(c, body) >= 4) ?? (bright(body) > 0.3 ? "#111111" : "#ffffff"), // (its outline's colour if the number itself wouldn't read this small)
    stripes = [k.spec.num[1], k.spec.collar[0], ...(k.spec.hem ?? "").split(" ").map((x) => x[0]), k.spec.pants].map(hex);
  return { body, num, trim: stripes.find((c) => c && c !== body && c !== "#ffffff") ?? num };
}

const SCRATCH = 6; // dots to a foot, for the marks the skates leave
const [W, H] = [202, 87]; // the drawing's size in feet, a foot of it round the rink

/** The players and the puck, drawn over the markings. */
function draw(g: CanvasRenderingContext2D, px: number, pic: Picture, looks: { home: Look; away: Look }, ice: HTMLCanvasElement, font: string, beat: number, calm: boolean, big: number, night: { dark: number; lit: ReadonlySet<number> } | null) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.setTransform(px, 0, 0, px, px, px); // feet, from the rink's corner
  g.drawImage(ice, 0, 0, 200, 85);
  const { men, puck, trail, carrier } = pic;
  // the house lights down before the game, and the spotlight on whoever's being introduced
  if (night && night.dark > 0) {
    g.save(); g.fillStyle = `rgba(7,11,17,${0.8 * night.dark})`; g.fillRect(-1, -1, W, H); g.globalCompositeOperation = "destination-out";
    for (const m of men) if (night.lit.has(m.id)) { const s = g.createRadialGradient(m.x, m.y, 2, m.x, m.y, night.lit.size > 2 ? 9 : 14); s.addColorStop(0, "rgba(0,0,0,0.95)"); s.addColorStop(0.6, "rgba(0,0,0,0.7)"); s.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = s; g.fillRect(m.x - 15, m.y - 15, 30, 30); }
    g.restore();
  }
  const R = (m: Man) => big * (m.kind === "G" ? 2.75 : m.side === "ref" ? 1.6 : 2.4);
  // carried, the puck is on the blade of his stick (the men are drawn bigger than life, so it'd be under him)
  let [px0, py0] = [puck.x, puck.y]; if (carrier && carrier.kind !== "G" && puck.z < 0.6) { const far = Math.hypot(puck.x - carrier.x, puck.y - carrier.y), out = R(carrier) + 2.6; if (far < out + 1.5) { px0 = carrier.x + Math.cos(carrier.face + 0.3) * out; py0 = carrier.y + Math.sin(carrier.face + 0.3) * out; } }

  // the light behind the net, once it's in
  if (pic.inNet) {
    const x = puck.x > 100 ? 192 : 8, glow = g.createRadialGradient(x, 42.5, 0, x, 42.5, 24), a = calm ? 0.35 : 0.3 + 0.25 * Math.sin(beat * 9);
    glow.addColorStop(0, `rgba(226,24,34,${a})`); glow.addColorStop(1, "rgba(226,24,34,0)"); g.fillStyle = glow; g.fillRect(x - 24, 18, 48, 49);
  }
  // shadows, then the men: whoever's down the ice least on top
  g.fillStyle = "rgba(24,44,66,0.16)"; for (const m of men) { g.beginPath(); g.ellipse(m.x + 0.5, m.y + 0.9, R(m), R(m) * 0.92, 0, 0, 7); g.fill(); }
  if (carrier) { const c = looks[carrier.side === "home" ? "home" : "away"]; g.beginPath(); g.arc(carrier.x, carrier.y, R(carrier) + 1.15, 0, 7); g.strokeStyle = c.body === "#ffffff" ? c.trim : c.body; g.lineWidth = 0.5; g.stroke(); }

  for (const m of [...men].sort((a, b) => Number(b.side === "ref") - Number(a.side === "ref") || a.y - b.y)) {
    const r = R(m); g.save(); g.translate(m.x, m.y); if (night && !night.lit.has(m.id)) g.globalAlpha = 1 - 0.6 * night.dark;
    if (m.side === "ref") {
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.fillStyle = "#f7f9fb"; g.fill(); g.save(); g.clip(); g.fillStyle = "#23282e"; for (let i = -2; i <= 2; i++) g.fillRect(i * 0.95 - 0.22, -r, 0.44, r * 2); g.restore(); g.lineWidth = 0.28; g.strokeStyle = "#23282e"; g.stroke(); g.restore(); continue;
    }
    const c = looks[m.side], cheer = m.act === Act.Celebrate && !calm ? Math.sin(beat * 11 + m.role) * 0.35 : 0;
    g.rotate(m.face);
    const shooting = m.act === Act.Shoot || m.act === Act.Slap || m.act === Act.Backhand || m.act === Act.Tip;
    if (m.kind === "G") {
      // the pads across the net, wider when he's down to stop one, and his big stick
      const wide = m.act === Act.Save ? 3.9 : 2.9; g.scale(big, big); g.fillStyle = "#ffffff"; g.strokeStyle = c.trim; g.lineWidth = 0.3; g.beginPath(); g.roundRect(0.5, -wide, 2.1, wide * 2, 0.8); g.fill(); g.stroke();
      g.strokeStyle = "#2d3136"; g.lineWidth = 0.42; g.beginPath(); g.moveTo(2.9, 0.6); g.lineTo(3.1, 3.3); g.stroke(); g.scale(1 / big, 1 / big);
    } else if (m.act !== Act.Fight && m.act !== Act.Down) {
      // his stick, in front and to one side; right round when he shoots
      const a = shooting ? -0.5 : cheer ? -1.3 : 0.42; g.strokeStyle = "#2d3136"; g.lineWidth = 0.34; g.lineCap = "round"; g.lineJoin = "round"; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7); const x = Math.cos(a) * (r + 2.3), y = Math.sin(a) * (r + 2.3); g.lineTo(x, y); g.lineTo(x + 0.95, y - 0.5); g.stroke();
    }
    // the shoulders, the way he's facing, and the sweater
    g.beginPath(); g.ellipse(0, 0, r * (m.act === Act.Down ? 1.25 : 0.94) + cheer, r + cheer, 0, 0, 7); g.fillStyle = c.body; g.fill(); g.lineWidth = 0.42; g.strokeStyle = c.trim; g.stroke();
    g.beginPath(); g.moveTo(r + 0.95, 0); g.lineTo(r + 0.05, -0.8); g.lineTo(r + 0.05, 0.8); g.closePath(); g.fillStyle = c.trim; g.fill();
    if (m.act === Act.Check || m.act === Act.Hit) { g.strokeStyle = "rgba(30,50,75,0.55)"; g.lineWidth = 0.35; for (let i = 0; i < 7; i++) { const a = i * 0.9 + m.role; g.beginPath(); g.moveTo(Math.cos(a) * (r + 0.8), Math.sin(a) * (r + 0.8)); g.lineTo(Math.cos(a) * (r + 2), Math.sin(a) * (r + 2)); g.stroke(); } }
    g.rotate(-m.face);
    if (m.number != null) { g.fillStyle = c.num; g.font = `700 ${(m.number > 9 ? 2.6 : 3) * big}px ${font}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(m.number), 0, 0.12); }
    g.restore();
  }

  if (night) return; // (it's in the linesman's pocket)
  // the puck, its streak when it's really moving, and its shadow when it's in the air
  if (trail.length) {
    const far = Math.hypot(puck.x - trail[trail.length - 1][0], puck.y - trail[trail.length - 1][1]); let [x, y] = [px0, py0]; g.lineCap = "round";
    if (far > 3) trail.forEach(([tx, ty], i) => { g.strokeStyle = `rgba(20,28,38,${0.42 * (1 - i / trail.length)})`; g.lineWidth = 1.1 * (1 - i / trail.length) + 0.2; g.beginPath(); g.moveTo(x, y); g.lineTo(tx, ty); g.stroke(); x = tx; y = ty; });
  }
  const up = Math.min(1.6, puck.z * 0.35); if (up > 0.1) { g.fillStyle = "rgba(24,44,66,0.25)"; g.beginPath(); g.arc(px0 + up * 0.6, py0 + up, 0.9, 0, 7); g.fill(); }
  g.beginPath(); g.arc(px0, py0 - up * 0.4, 1.05 * Math.sqrt(big) + up * 0.14, 0, 7); g.fillStyle = "#0d1116"; g.fill(); g.lineWidth = 0.3; g.strokeStyle = "#ffffff"; g.stroke();
}

/**
 * A top-down 2D rink in feet (200 by 85), with your club's logo at centre ice. Everybody on the ice is on it in the
 * sweaters they're wearing, playing the same game the 3D view shows (rinkPlay.ts), the officials too; the man with the
 * puck is ringed and named, skates leave their marks until the ice is flooded between periods, and the light goes on
 * behind the net. Home attacks right, away attacks left. Each shot is marked where it was taken with a streak toward
 * the net; goals flash, and the rest fade out after a couple of real seconds whatever the playback speed.
 */
export default function Rink({ recentShots, events, clock, show, speed = 45, period, shootout = false, homeTri, awayTri, homeColor, awayColor, nameOf, jerseys = USUAL, pregame = null, intro = null }: RinkProps) {
  const canvas = useRef<HTMLCanvasElement>(null), tag = useRef<HTMLSpanElement>(null), play = useRef<RinkPlay | null>(null);
  const ice = useRef<HTMLCanvasElement | null>(null), last = useRef<{ show: number; period: number; men: Map<number, [number, number]> }>({ show: -1, period: 0, men: new Map() });
  const named = useRef<{ role: number; next: number; since: number }>({ role: -1, next: -1, since: 0 });
  const looks = useMemo(() => ({ home: lookOf(homeTri, jerseys.home), away: lookOf(awayTri, jerseys.away) }), [homeTri, awayTri, jerseys.home, jerseys.away]);
  const calm = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  const [size, setSize] = useState(0), [behind, setBehind] = useState(0);
  useLayoutEffect(() => {
    const el = canvas.current!, seen = new ResizeObserver(() => setSize(Math.round(el.clientWidth * Math.min(2, window.devicePixelRatio || 1))));
    seen.observe(el); return () => seen.disconnect();
  }, []);

  useLayoutEffect(() => {
    const el = canvas.current, label = tag.current; if (!el || !label || !size || !events?.length) return;
    if (!play.current?.holds(events, show)) { play.current = new RinkPlay({ home: homeTri, away: awayTri, events, info: playerInfo, pregame }); last.current = { show: -1, period: 0, men: new Map() }; ice.current = null; }
    const p = play.current; if (!p.feed(show)) { const r = requestAnimationFrame(() => setBehind((n) => n + 1)); label.hidden = true; return () => cancelAnimationFrame(r); } // (joined partway through, or skipped ahead: a moment to catch up)
    const w = size, h = Math.round((size * H) / W); if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    const g = el.getContext("2d"), pic = p.picture(show, speed, shootout); if (!g) return;
    if (!pic) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); label.hidden = true; return; }

    // the marks their skates leave, till the ice is flooded
    const was = last.current; if (!ice.current) { ice.current = document.createElement("canvas"); ice.current.width = 200 * SCRATCH; ice.current.height = 85 * SCRATCH; }
    const s = ice.current.getContext("2d"); if (s) {
      if (was.period !== period) s.clearRect(0, 0, ice.current.width, ice.current.height);
      if (was.period === period && show > was.show && show - was.show < 2) {
        s.strokeStyle = "rgba(92,128,164,0.055)"; s.lineWidth = 1.1; s.beginPath();
        for (const m of pic.men) { const a = was.men.get(m.role); if (!a || Math.hypot(a[0] - m.x, a[1] - m.y) > 25) continue; const [dx, dy] = [Math.sin(m.face) * 0.55, -Math.cos(m.face) * 0.55]; for (const e of [-1, 1]) { s.moveTo((a[0] + dx * e) * SCRATCH, (a[1] + dy * e) * SCRATCH); s.lineTo((m.x + dx * e) * SCRATCH, (m.y + dy * e) * SCRATCH); } }
        s.stroke();
      }
    }
    last.current = { show, period, men: new Map(pic.men.map((m) => [m.role, [m.x, m.y]])) };
    draw(g, w / W, pic, looks, ice.current, getComputedStyle(el).fontFamily, performance.now() / 1000, calm, Math.min(1.5, Math.max(1, 560 / el.clientWidth)), intro && { dark: pregameDark(intro.at, intro.show.times), lit: new Set(pregameLit(intro.show, intro.at)) });

    // the name of the man with the puck, once he's had it a moment (at high speeds it goes round too fast to read)
    const n = named.current, now = performance.now(), c = pic.carrier; if ((c?.role ?? -1) !== n.next) { n.next = c?.role ?? -1; n.since = now; } if (n.next === n.role || now - n.since > 220) n.role = n.next;
    const man = pic.men.find((m) => m.role === n.role); label.hidden = !man;
    if (man) { label.textContent = nameOf(man.id); label.style.left = `${((man.x + 1) / W) * 100}%`; label.style.top = `${((man.y + 1) / H) * 100}%`; label.style.borderColor = man.side === "home" ? homeColor : awayColor; label.classList.toggle("under", man.y < 14); label.classList.toggle("left", man.x > 180); label.classList.toggle("right", man.x < 20); }
  }, [show, speed, size, period, shootout, looks, events, behind]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="rink2d">
      <svg viewBox="-1 -1 202 87" className="rink-svg" role="img" aria-label="Rink">
        <Markings id="live-rink" logo={teamByTri(homeTri) ? `${import.meta.env.BASE_URL}logos/hd/${homeTri}.png` : undefined} />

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
      </svg>
      <canvas ref={canvas} className="rk-play" aria-hidden />
      <span ref={tag} className="rk-who" aria-hidden hidden />
    </div>
  );
}
