import { useEffect, useState } from "react";
import { useGm, usePlayerPool, capUsedFor, withPrice } from "../store.ts";
import { peekSeason, myTeamMorale } from "../season/seasonSession.ts";
import { moralePriceMult, MOOD_COLOR } from "../../engine/morale.ts";
import { allPlayers, rosterOf, teamByTri } from "../league.ts";
import { capForYear, formatCap } from "../../engine/contracts.ts";
import { faAsk, FA_TEAM } from "../../engine/offseason/freeagency.ts";
import { teamColor } from "../teamColors.ts";
import PlayerLink from "../PlayerLink.tsx";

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
  const assignments = useGm((s) => s.assignments);
  const SALARY_CAP = capForYear(fa?.year ?? 2026); // next season's cap applies to this market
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
  const capUsed = you ? capUsedFor(you, everyone, assignments, you, deadCap) : 0;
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

  // Your own players' asks depend on their mood: discount if happy, premium if not, no deal if furious.
  const morale = myTeamMorale(peekSeason(), everyone);
  const moodOf = (id: number) => morale?.get(id);
  const resignAsk = (p: NonNullable<ReturnType<typeof everyone.find>>) => {
    const mult = moodOf(p.id) ? moralePriceMult(moodOf(p.id)!.score) : 1;
    return { mult, ask: mult == null ? null : withPrice(faAsk(p, fa.year), mult) };
  };

  const row = (
    p: NonNullable<ReturnType<typeof everyone.find>>,
    action: React.ReactNode,
    askOverride?: ReturnType<typeof faAsk> | null,
  ) => {
    const ask = askOverride ?? faAsk(p, fa.year);
    const mo = askOverride !== undefined ? moodOf(p.id) : undefined;
    return (
      <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 4px", borderTop: "1px solid #182230" }}>
        <span style={{ color: "var(--muted)", fontSize: 12, width: 26 }}>{p.pos}</span>
        <span style={{ flex: 1, fontSize: 13 }}>
          <PlayerLink id={p.id} name={p.name} />
          {mo && <span title={mo.factors.map((f) => `${f.delta > 0 ? "+" : ""}${f.delta}  ${f.label}`).join("\n") || "No complaints"} style={{ marginLeft: 6, fontSize: 11, color: MOOD_COLOR[mo.mood], cursor: "help" }}>● {mo.mood}</span>}
        </span>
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
        <span style={{ color: "var(--muted)", fontSize: 13 }}>Teams are trimmed to 30 contracts (23 NHL + minors) — re-sign your players, shop the open market, cut depth can be re-signed.</span>
        <div style={{ marginLeft: "auto" }}>
          <button style={{ ...btn, ...(capUsed > SALARY_CAP ? { opacity: 0.4, cursor: "not-allowed" } : {}) }} disabled={capUsed > SALARY_CAP} onClick={finish}
            title={capUsed > SALARY_CAP ? "Get under next season's cap first" : undefined}>Start {fa.year}–{(fa.year + 1) % 100} Season →</button>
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
            {[...expiring].sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall).map((p) => {
              const { mult, ask } = resignAsk(p);
              const ok = !!ask && canAfford(ask.capHit);
              return row(p, (
                <span style={{ display: "inline-flex", gap: 6 }}>
                  {ask ? (
                    <button
                      style={{ ...btn, padding: "3px 10px", fontSize: 12, opacity: ok ? 1 : 0.4, cursor: ok ? "pointer" : "not-allowed" }}
                      disabled={!ok}
                      onClick={() => resignPlayer(p.id, mult ?? 1)}
                      title={!ok ? "Not enough cap space" : mult! < 1 ? "Re-sign — hometown discount" : mult! > 1 ? "Re-sign — he wants a premium to stay" : "Re-sign"}
                    >Re-sign</button>
                  ) : (
                    <span title="He's furious and won't negotiate" style={{ fontSize: 11.5, color: "#e06464", alignSelf: "center" }}>Won't re-sign</span>
                  )}
                  <button style={{ ...btn2, padding: "3px 10px", fontSize: 12 }} onClick={() => releasePlayer(p.id)}>Let walk</button>
                </span>
              ), ask);
            })}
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
