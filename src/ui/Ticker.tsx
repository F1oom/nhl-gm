/**
 * The ticker along the bottom of the screen: scores, leaders, news, games to come and the rest (tickerItems.ts), going
 * round and round. It waits while the pointer's on it; paused, it can be scrolled by hand and read with the keyboard.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useGm } from "./store.ts";
import { peekSeason, useSeasonTick } from "./season/seasonSession.ts";
import { useNav } from "./nav.ts";
import { usePlayerModal } from "./playerModal.ts";
import { tickerParts, type Bit, type TickerGo, type TickerPart } from "./tickerItems.ts";
import TeamLogo from "./TeamLogo.tsx";

const SPEED = 70; // pixels a second: a line read comfortably
const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function Bits({ bits }: { bits: Bit[] }) {
  return <>{bits.map((b, i) => typeof b === "string" ? <span key={i}>{b}</span> : "logo" in b ? <TeamLogo key={i} tri={b.logo} size={20} /> : <b key={i}>{b.b}</b>)}</>;
}

export default function Ticker() {
  const tick = useSeasonTick((s) => s.n), gm = useGm();
  const [parts, setParts] = useState<TickerPart[]>([]), [paused, setPaused] = useState(still), [copies, setCopies] = useState(2);
  const box = useRef<HTMLDivElement>(null), track = useRef<HTMLDivElement>(null), first = useRef<HTMLDivElement>(null), run = useRef<Animation | null>(null), at = useRef(0), over = useRef(false), stop = useRef(paused);
  stop.current = paused;

  // what's on it, once the game's settled (a long sim changes everything many times a second)
  const said = useRef("");
  useEffect(() => {
    const t = setTimeout(() => {
      const next = tickerParts(gm, peekSeason()), text = JSON.stringify(next);
      if (text === said.current) return;
      if (said.current && JSON.stringify(next[0]) !== JSON.stringify(JSON.parse(said.current)[0])) at.current = 0; // a new night's scores: from the top
      else at.current = where();
      said.current = text; setParts(next);
    }, 300);
    return () => clearTimeout(t);
  }, [gm, tick]);

  const width = () => first.current?.offsetWidth ?? 0;
  /** How far along it is, in pixels. */
  const where = (): number => { const w = width(); return !w ? 0 : run.current ? (((Number(run.current.currentTime) || 0) / 1000) * SPEED) % w : (box.current?.scrollLeft ?? 0) % w; };
  /** Set it going (or lay it still) from a place along it. */
  const from = useCallback((px: number) => {
    const w = width(), el = track.current, b = box.current; if (!w || !el || !b) return;
    run.current?.cancel(); run.current = null; at.current = px % w;
    if (stop.current) { b.scrollLeft = at.current; return; }
    b.scrollLeft = 0;
    run.current = el.animate([{ transform: "translateX(0)" }, { transform: `translateX(${-w}px)` }], { duration: (w / SPEED) * 1000, iterations: Infinity });
    run.current.currentTime = (at.current / SPEED) * 1000;
    if (over.current) run.current.pause();
  }, []);
  useLayoutEffect(() => { from(at.current); }, [parts, from]);
  useLayoutEffect(() => { from(at.current); }, [paused, from]);
  useEffect(() => () => run.current?.cancel(), []);
  // a font arriving or the window changing: measure again
  useEffect(() => {
    const f = first.current, b = box.current; if (!f || !b || typeof ResizeObserver === "undefined") return;
    let w = 0;
    const ro = new ResizeObserver(() => { const now = width(); if (!now) return; setCopies(Math.max(2, Math.ceil(b.clientWidth / now) + 1)); if (w && now !== w) from(where()); w = now; });
    ro.observe(f); ro.observe(b); return () => ro.disconnect();
  }, [parts.length > 0, from]);
  // the page keeps clear of it
  const shown = parts.length > 0;
  useEffect(() => { if (!shown) return; document.documentElement.style.setProperty("--ticker-h", "38px"); return () => { document.documentElement.style.removeProperty("--ticker-h"); }; }, [shown]);

  if (!shown) return null;
  const go = (g: TickerGo) => { const n = useNav.getState(); if ("player" in g) usePlayerModal.getState().open(g.player); else if ("club" in g) n.openClub(g.club); else n.go(g.view); };
  const skip = () => {
    const px = where(), next = [...(first.current?.children ?? [])].map((x) => (x as HTMLElement).offsetLeft).find((x) => x > px + 4);
    from(next ?? 0);
  };
  const toggle = () => { at.current = where(); setPaused(!paused); };
  return (
    <aside className="ticker" aria-label="League ticker">
      <button type="button" className="ticker-btn" onClick={toggle} aria-label={paused ? "Start the ticker" : "Pause the ticker"} title={paused ? "Start" : "Pause"}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">{paused ? <path d="M3 1.5v11l9.5-5.5z" fill="currentColor" /> : <path d="M2.5 1.5h3v11h-3zM8.5 1.5h3v11h-3z" fill="currentColor" />}</svg>
      </button>
      <button type="button" className="ticker-btn" onClick={skip} aria-label="Skip to the next part of the ticker" title="Skip ahead">
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1.5 1.5v11L9 7zM10 1.5h2.5v11H10z" fill="currentColor" /></svg>
      </button>
      <div className={`ticker-box ${paused ? "still" : ""}`} ref={box} onPointerEnter={(e) => { if (e.pointerType === "mouse") { over.current = true; run.current?.pause(); } }} onPointerLeave={() => { over.current = false; run.current?.play(); }}>
        <div className="ticker-track" ref={track}>
          {Array.from({ length: copies }, (_, c) => (
            <div key={c} className="ticker-copy" ref={c === 0 ? first : undefined} aria-hidden={c > 0 || undefined}>
              {parts.map((p) => (
                <div className="ticker-part" key={p.name}>
                  <span className="ticker-name">{p.name}</span>
                  {p.items.map((x) => <button type="button" key={x.key} className={`ticker-item ${x.yours ? "yours" : ""}`} tabIndex={paused && c === 0 ? 0 : -1} onClick={() => go(x.go)}><Bits bits={x.bits} /></button>)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
