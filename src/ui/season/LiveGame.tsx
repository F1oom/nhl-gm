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
    <div role="dialog" aria-label="Live game" style={{ position: "fixed", inset: 0, zIndex: 45, background: "var(--bg)", overflowY: "auto" }}>
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "16px 20px 60px" }}>
        <header style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, color: "#fff", background: "#c0392b", borderRadius: 4, padding: "2px 7px" }}>LIVE</span>
          <h1 style={{ fontSize: 20, margin: 0 }}>{teamByTri(awayTri)?.short} @ {teamByTri(homeTri)?.short}</h1>
          <span style={{ color: "var(--muted)", fontSize: 13 }}>{label}</span>
          <button onClick={onClose} style={{ marginLeft: "auto", padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: "pointer", fontSize: 13, fontWeight: 600 }}>
            ← Back to schedule
          </button>
        </header>
        <GamePlayback result={result} homeTri={homeTri} awayTri={awayTri} nameOf={nameOf} hideBoxUntilDone />
        <div style={{ fontSize: 11.5, color: "#567", marginTop: 12 }}>
          This game counts: it was decided when you started watching, and the standings already include it. Leaving early just skips the rest of the show.
        </div>
      </div>
    </div>
  );
}
