import { useEffect, useState } from "react";
import { useGm, usePlayerPool, deadCapTotal } from "../store.ts";
import { allPlayers, rosterOf, teamByTri } from "../league.ts";
import { SALARY_CAP, formatCap } from "../../engine/contracts.ts";
import { faAsk, FA_TEAM } from "../../engine/offseason/freeagency.ts";
import { teamColor } from "../teamColors.ts";

type View = "team" | "trades" | "season" | "draft" | "freeagency" | "match";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };
const POS_FILTERS = ["ALL", "C", "LW", "RW", "D", "G"] as const;

export default function FreeAgency({ go }: { go?: (v: View) => void }) {
  const fa = useGm((s) => s.fa);
  const you = useGm((s) => s.teamTri);
  const pool = usePlayerPool();
  const signFreeAgent = useGm((s) => s.signFreeAgent);
  const resignPlayer = useGm((s) => s.resignPlayer);
  const releasePlayer = useGm((s) => s.releasePlayer);
  const openFreeAgency = useGm((s) => s.openFreeAgency);
  const startNextSeason = useGm((s) => s.startNextSeason);
  const deadCap = useGm((s) => s.deadCap);
  const [posFilter, setPosFilter] = useState<(typeof POS_FILTERS)[number]>("ALL");

  // Run training-camp cuts once when the market opens (idempotent via fa.trimmed).
  useEffect(() => {
    if (fa && !fa.trimmed) openFreeAgency();
  }, [fa, openFreeAgency]);

  const btn: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer", background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600 };
  const btn2: React.CSSProperties = { ...btn, background: "#1a2430", color: "var(--ink)" };

  if (!fa) {
    return <div style={{ maxWidth: 640, margin: "60px auto", textAlign: "center", color: "var(--muted)" }}>
      No open free agency. Finish a season, run the offseason, and complete the <strong>Draft</strong> to open the market.
    </div>;
  }

  const everyone = allPlayers(pool);
  const roster = you ? rosterOf(you, pool) : [];
  const capUsed = roster.reduce((sum, p) => sum + (p.contract?.capHit ?? 0), 0) + (you ? deadCapTotal(deadCap[you]) : 0);
  const space = SALARY_CAP - capUsed;
  const color = you ? teamColor(you).primary : "var(--accent)";

  const expiring = fa.yourExpiring
    .map((id) => everyone.find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p);

  const market = everyone
    .filter((p) => p.team === FA_TEAM && (posFilter === "ALL" || p.pos === posFilter))
    .sort((a, b) => b.overall - a.overall)
    .slice(0, 120);

  const canAfford = (capHit: number) => capUsed + capHit <= SALARY_CAP;

  const finish = () => { startNextSeason(); go?.("season"); };

  const row = (
    p: NonNullable<ReturnType<typeof everyone.find>>,
    action: React.ReactNode,
  ) => {
    const ask = faAsk(p, fa.year);
    return (
      <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", borderTop: "1px solid #182230" }}>
        <span style={{ color: "var(--muted)", fontSize: 12, width: 26 }}>{p.pos}</span>
        <span style={{ flex: 1, fontSize: 13 }}>{p.name}</span>
        <span style={{ color: "var(--muted)", fontSize: 12, width: 34, textAlign: "right" }}>{p.age ?? "—"}y</span>
        <span style={{ fontSize: 12.5, width: 64, textAlign: "right" }}>
          <strong>{p.overall}</strong>{(p.potential ?? 0) > p.overall && <span style={{ color: "#4ad17a" }}> →{p.potential}</span>}
        </span>
        <span style={{ fontSize: 12.5, width: 130, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
          {formatCap(ask.capHit)} <span style={{ color: "var(--muted)" }}>× {ask.yearsTotal}y</span>
        </span>
        <span style={{ width: 150, textAlign: "right" }}>{action}</span>
      </div>
    );
  };

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
        <h1 style={{ fontSize: 24, margin: 0 }}>{fa.year} Free Agency</h1>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>Rosters are trimmed to 23 — re-sign your players, shop the open market, cut depth can be re-signed.</span>
        <div style={{ marginLeft: "auto" }}>
          <button style={btn} onClick={finish}>Start {fa.year}–{(fa.year + 1) % 100} Season →</button>
        </div>
      </header>

      {/* cap summary */}
      {you && (
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 16px", marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 8 }}>
            <span><span style={{ width: 10, height: 20, borderRadius: 3, background: color, display: "inline-block", verticalAlign: "middle", marginRight: 8 }} /><strong>{teamByTri(you)?.short ?? you}</strong> · <strong>{formatCap(capUsed)}</strong> <span style={{ color: "var(--muted)" }}>of {formatCap(SALARY_CAP)}</span></span>
            <span style={{ color: space >= 0 ? "#4ad17a" : "#e06464" }}>{space >= 0 ? formatCap(space) + " cap space" : formatCap(-space) + " over"} · {roster.length} players</span>
          </div>
          <div style={{ height: 8, borderRadius: 4, background: "#0d141c", overflow: "hidden" }}>
            <div style={{ width: `${Math.min(100, (capUsed / SALARY_CAP) * 100)}%`, height: "100%", background: capUsed > SALARY_CAP ? "#e06464" : color }} />
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.3fr)", gap: 16, alignItems: "start" }}>
        {/* your expiring players */}
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
          <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>
            YOUR EXPIRING CONTRACTS ({expiring.length})
          </h3>
          {expiring.length === 0 && <div style={{ color: "var(--muted)", fontSize: 13, padding: "6px 0" }}>No expiring contracts — your core is locked up.</div>}
          <div style={{ maxHeight: 460, overflowY: "auto" }}>
            {[...expiring].sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall).map((p) =>
              row(p, (
                <span style={{ display: "inline-flex", gap: 6 }}>
                  <button
                    style={{ ...btn, padding: "3px 10px", fontSize: 12, opacity: canAfford(faAsk(p, fa.year).capHit) ? 1 : 0.4, cursor: canAfford(faAsk(p, fa.year).capHit) ? "pointer" : "not-allowed" }}
                    disabled={!canAfford(faAsk(p, fa.year).capHit)}
                    onClick={() => resignPlayer(p.id)}
                    title={canAfford(faAsk(p, fa.year).capHit) ? "Re-sign" : "Not enough cap space"}
                  >Re-sign</button>
                  <button style={{ ...btn2, padding: "3px 10px", fontSize: 12 }} onClick={() => releasePlayer(p.id)}>Let walk</button>
                </span>
              )),
            )}
          </div>
        </div>

        {/* open market */}
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: 0, flex: 1 }}>OPEN MARKET ({market.length})</h3>
            {POS_FILTERS.map((f) => (
              <button key={f} onClick={() => setPosFilter(f)}
                style={{ padding: "2px 8px", borderRadius: 6, border: "1px solid #2a3a4a", fontSize: 11, cursor: "pointer", background: posFilter === f ? "var(--accent)" : "transparent", color: posFilter === f ? "#fff" : "var(--muted)" }}>{f}</button>
            ))}
          </div>
          <div style={{ maxHeight: 460, overflowY: "auto" }}>
            {market.map((p) => {
              const afford = canAfford(faAsk(p, fa.year).capHit);
              return row(p, (
                <button
                  style={{ ...btn, padding: "3px 12px", fontSize: 12, opacity: afford ? 1 : 0.4, cursor: afford ? "pointer" : "not-allowed" }}
                  disabled={!afford}
                  onClick={() => signFreeAgent(p.id)}
                  title={afford ? "Sign" : "Not enough cap space"}
                >Sign</button>
              ));
            })}
            {market.length === 0 && <div style={{ color: "var(--muted)", fontSize: 13, padding: 6 }}>No free agents available at this position.</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
