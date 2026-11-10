/** Full-screen live view of one of your scheduled games, played back on the rink. */
import { useEffect, useMemo } from "react";
import type { SimResult } from "../../engine/sim/events.ts";
import { usePlayerPool, useGm } from "../store.ts";
import { allPlayers, playerById, teamByTri } from "../league.ts";
import GamePlayback from "../GamePlayback.tsx";

export default function LiveGame({ result, homeTri, awayTri, label, onClose }: {
  result: SimResult; homeTri: string; awayTri: string; label: string; onClose: () => void;
}) {
  const pool = usePlayerPool();
  const prospects = useGm((s) => s.prospects);
  const lastNames = useMemo(() => {
    const m = new Map<number, string>();
    for (const p of [...allPlayers(pool), ...prospects]) m.set(p.id, p.name.split(" ").slice(1).join(" ") || p.name);
    return m;
  }, [pool, prospects]);
  const nameOf = (id: number) => lastNames.get(id) ?? playerById(id)?.name ?? `#${id}`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);

  return (
    <div role="dialog" aria-label="Live game" className="fullscreen">
      <div style={{ maxWidth: 1180, margin: "0 auto", padding: "var(--sp-5) var(--sp-6) 64px" }}>
        <header className="page-head">
          <div className="titles">
            <div className="row" style={{ gap: "var(--sp-3)" }}>
              <span className="badge bad">Live</span>
              <h1>{teamByTri(awayTri)?.short} at {teamByTri(homeTri)?.short}</h1>
            </div>
            <div className="sub">{label}. This game counts: the result was decided when you started watching, and leaving early only skips the rest.</div>
          </div>
          <div className="actions"><button className="btn" onClick={onClose}>Back to the schedule</button></div>
        </header>
        <GamePlayback result={result} homeTri={homeTri} awayTri={awayTri} nameOf={nameOf} hideBoxUntilDone />
      </div>
    </div>

  );
}
