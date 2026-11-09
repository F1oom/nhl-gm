import { useState } from "react";
import { useGm, usePlayerPool, deadCapTotal } from "../store.ts";
import { TEAMS, rosterOf, teamByTri } from "../league.ts";
import { SALARY_CAP, formatCap, buyoutTerms } from "../../engine/contracts.ts";
import { extensionContract, maxExtensionYears } from "../../engine/offseason/freeagency.ts";
import { teamColor } from "../teamColors.ts";
import LineupEditor from "./LineupEditor.tsx";
import TacticsPanel from "./TacticsPanel.tsx";

const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };

function TeamPicker() {
  const setTeam = useGm((s) => s.setTeam);
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "40px 20px" }}>
      <h1 style={{ fontSize: 26 }}>Choose your franchise</h1>
      <p style={{ color: "var(--muted)" }}>Pick the team you'll manage. You can change it any time.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10, marginTop: 20 }}>
        {TEAMS.map((t) => (
          <button key={t.tri} onClick={() => setTeam(t.tri)}
            style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 10, border: "1px solid #223", background: "var(--panel)", color: "var(--ink)", cursor: "pointer", textAlign: "left" }}>
            <span style={{ width: 10, height: 26, borderRadius: 3, background: teamColor(t.tri).primary }} />
            <span><span style={{ color: "var(--muted)", fontWeight: 700, fontSize: 12 }}>{t.tri}</span><br />{t.short}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function TeamPage() {
  const teamTri = useGm((s) => s.teamTri);
  const setTeam = useGm((s) => s.setTeam);
  const buyoutPlayer = useGm((s) => s.buyoutPlayer);
  const extendPlayer = useGm((s) => s.extendPlayer);
  const deadCap = useGm((s) => s.deadCap);
  const pool = usePlayerPool();
  const [confirmBuyout, setConfirmBuyout] = useState<number | null>(null);
  const [extendId, setExtendId] = useState<number | null>(null);
  const [extendYears, setExtendYears] = useState(4);
  if (!teamTri) return <TeamPicker />;

  const team = teamByTri(teamTri)!;
  const roster = rosterOf(teamTri, pool).sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall);
  const charges = deadCap[teamTri] ?? [];
  const dead = deadCapTotal(charges);
  const capUsed = roster.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0) + dead;
  const capPct = Math.min(100, (capUsed / SALARY_CAP) * 100);
  const space = SALARY_CAP - capUsed;
  const color = teamColor(teamTri).primary;

  const confirmP = confirmBuyout != null ? roster.find((p) => p.id === confirmBuyout) : undefined;
  const confirmTerms = confirmP?.contract ? buyoutTerms(confirmP.contract.capHit, confirmP.contract.yearsRemaining, confirmP.age ?? 27) : null;

  const extendP = extendId != null ? roster.find((p) => p.id === extendId) : undefined;
  const extMax = extendP ? maxExtensionYears(extendP.age ?? 27) : 8;
  const extYears = Math.min(extendYears, extMax);
  const extendDeal = extendP ? extensionContract(extendP, extYears) : null;
  const extendAfford = extendP && extendDeal ? (capUsed - (extendP.contract?.capHit ?? 0)) + extendDeal.capHit <= SALARY_CAP : false;
  const openExtend = (p: typeof roster[number]) => { setConfirmBuyout(null); setExtendYears(Math.min(4, maxExtensionYears(p.age ?? 27))); setExtendId(p.id); };

  const td: React.CSSProperties = { textAlign: "right", padding: "4px 8px", fontVariantNumeric: "tabular-nums" };
  const th: React.CSSProperties = { textAlign: "right", padding: "6px 8px", color: "var(--muted)", fontSize: 11, fontWeight: 600 };

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <span style={{ width: 12, height: 34, borderRadius: 4, background: color }} />
        <h1 style={{ fontSize: 24, margin: 0 }}>{team.name}</h1>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>{team.division} · {team.conference}</span>
        <button onClick={() => setTeam("")} style={{ marginLeft: "auto", padding: "6px 12px", borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: "pointer", fontSize: 13 }}>Change team</button>
      </header>

      {/* cap summary */}
      <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "14px 18px", marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 8 }}>
          <span><strong>{formatCap(capUsed)}</strong> <span style={{ color: "var(--muted)" }}>used of {formatCap(SALARY_CAP)}</span></span>
          <span style={{ color: space >= 0 ? "#4ad17a" : "#e06464" }}>{space >= 0 ? formatCap(space) + " space" : formatCap(-space) + " over"} · {roster.length} players</span>
        </div>
        <div style={{ height: 8, borderRadius: 4, background: "#0d141c", overflow: "hidden" }}>
          <div style={{ width: `${capPct}%`, height: "100%", background: capUsed > SALARY_CAP ? "#e06464" : color }} />
        </div>
        {charges.length > 0 && (
          <div style={{ marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>
            <span style={{ color: "#e0a064", fontWeight: 600 }}>Dead cap {formatCap(dead)}</span>
            {" — "}
            {charges.map((c, i) => (
              <span key={c.id}>{i > 0 && ", "}{c.name} {formatCap(c.annual)} ({c.years}y)</span>
            ))}
          </div>
        )}
      </div>

      {extendP && extendDeal && (
        <div style={{ background: "#16231b", border: "1px solid #2f9e5e", borderRadius: 12, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5 }}>Extend <strong>{extendP.name}</strong> <span style={{ color: "var(--muted)" }}>({extendP.pos}, {extendP.age}, {extendP.overall} OVR)</span></span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <button onClick={() => setExtendYears((y) => Math.max(1, Math.min(extMax, y) - 1))} disabled={extYears <= 1}
              style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: extYears <= 1 ? "not-allowed" : "pointer", fontSize: 15 }}>−</button>
            <span style={{ minWidth: 86, textAlign: "center", fontSize: 13 }}><strong>{extYears}</strong> year{extYears === 1 ? "" : "s"}</span>
            <button onClick={() => setExtendYears((y) => Math.min(extMax, y + 1))} disabled={extYears >= extMax}
              style={{ width: 26, height: 26, borderRadius: 6, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: extYears >= extMax ? "not-allowed" : "pointer", fontSize: 15 }}>+</button>
          </span>
          <span style={{ fontSize: 13 }}>
            <strong>{formatCap(extendDeal.capHit)}</strong>/yr · <span style={{ color: "var(--muted)" }}>{formatCap(extendDeal.capHit * extYears)} total</span>
            {!extendAfford && <span style={{ color: "#e06464", marginLeft: 8 }}>over the cap</span>}
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <button onClick={() => { extendPlayer(extendP.id, extYears); setExtendId(null); }} disabled={!extendAfford}
              style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: extendAfford ? "#2f9e5e" : "#2a3a4a", color: "#fff", cursor: extendAfford ? "pointer" : "not-allowed", fontSize: 13, fontWeight: 700 }}>Sign extension</button>
            <button onClick={() => setExtendId(null)}
              style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 13 }}>Cancel</button>
          </span>
        </div>
      )}

      {confirmP && confirmTerms && (
        <div style={{ background: "#241a1a", border: "1px solid #9e3f3f", borderRadius: 12, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5 }}>
            Buy out <strong>{confirmP.name}</strong>? You shed {formatCap(confirmP.contract!.capHit)}/yr now, but carry{" "}
            <span style={{ color: "#e0a064", fontWeight: 600 }}>{formatCap(confirmTerms.annualCapHit)} dead cap for {confirmTerms.years} years</span>. This can't be undone.
          </span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
            <button onClick={() => { buyoutPlayer(confirmP.id); setConfirmBuyout(null); }}
              style={{ padding: "7px 14px", borderRadius: 8, border: "none", background: "#9e3f3f", color: "#fff", cursor: "pointer", fontSize: 13, fontWeight: 700 }}>Confirm buyout</button>
            <button onClick={() => setConfirmBuyout(null)}
              style={{ padding: "7px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "transparent", color: "var(--muted)", cursor: "pointer", fontSize: 13 }}>Cancel</button>
          </span>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.15fr)", gap: 16, alignItems: "start" }}>
        {/* roster */}
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
          <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>ROSTER</h3>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: "left" }}>Player</th>
                <th style={th}>Pos</th><th style={th}>Age</th>
                <th style={{ ...th, color: "var(--ink)" }}>OVR</th><th style={th}>POT</th>
                <th style={th}>Cap Hit</th><th style={th}>Yrs</th><th style={th}>Exp</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {roster.map((p) => {
                const canBuyout = !!p.contract && p.contract.yearsRemaining >= 1;
                const terms = canBuyout ? buyoutTerms(p.contract!.capHit, p.contract!.yearsRemaining, p.age ?? 27) : null;
                return (
                <tr key={p.id} style={{ borderTop: "1px solid #182230" }}>
                  <td style={{ padding: "4px 8px" }}>{p.name}</td>
                  <td style={{ ...td, color: "var(--muted)" }}>{p.pos}</td>
                  <td style={td}>{p.age ?? "—"}</td>
                  <td style={{ ...td, fontWeight: 800 }}>{p.overall}</td>
                  <td style={{ ...td, color: (p.potential ?? 0) > p.overall ? "#4ad17a" : "var(--muted)" }}>{p.potential ?? "—"}</td>
                  <td style={td}>{p.contract ? formatCap(p.contract.capHit) : "—"}</td>
                  <td style={td}>{p.contract?.yearsRemaining ?? "—"}</td>
                  <td style={{ ...td, color: "var(--muted)" }}>{p.contract?.expiryStatus ?? ""}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>
                    {!!p.contract && p.contract.yearsRemaining <= 2 && (
                      <button onClick={() => (extendId === p.id ? setExtendId(null) : openExtend(p))} title="Negotiate a contract extension"
                        style={{ padding: "2px 8px", borderRadius: 6, border: `1px solid ${extendId === p.id ? "#2f9e5e" : "#2a3a4a"}`, background: extendId === p.id ? "#17241b" : "transparent", color: "#5ec98a", cursor: "pointer", fontSize: 11, marginRight: 5 }}>Extend</button>
                    )}
                    {canBuyout && (
                      <button onClick={() => setConfirmBuyout(confirmBuyout === p.id ? null : p.id)} title={`Dead cap ${formatCap(terms!.annualCapHit)}/yr for ${terms!.years}y`}
                        style={{ padding: "2px 8px", borderRadius: 6, border: `1px solid ${confirmBuyout === p.id ? "#9e3f3f" : "#3a2a2a"}`, background: confirmBuyout === p.id ? "#2a1a1a" : "transparent", color: "#c98a6a", cursor: "pointer", fontSize: 11 }}>Buy out</button>
                    )}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <TacticsPanel tri={teamTri} />
          <LineupEditor tri={teamTri} />
        </div>
      </div>
    </div>
  );
}
