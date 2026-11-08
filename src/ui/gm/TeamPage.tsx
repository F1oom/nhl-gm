import { useGm, usePlayerPool } from "../store.ts";
import { TEAMS, rosterOf, teamByTri } from "../league.ts";
import { SALARY_CAP, formatCap } from "../../engine/contracts.ts";
import { teamColor } from "../teamColors.ts";
import LineupEditor from "./LineupEditor.tsx";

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
  const pool = usePlayerPool();
  if (!teamTri) return <TeamPicker />;

  const team = teamByTri(teamTri)!;
  const roster = rosterOf(teamTri, pool).sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall);
  const capUsed = roster.reduce((s, p) => s + (p.contract?.capHit ?? 0), 0);
  const capPct = Math.min(100, (capUsed / SALARY_CAP) * 100);
  const space = SALARY_CAP - capUsed;
  const color = teamColor(teamTri).primary;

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
      </div>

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
              </tr>
            </thead>
            <tbody>
              {roster.map((p) => (
                <tr key={p.id} style={{ borderTop: "1px solid #182230" }}>
                  <td style={{ padding: "4px 8px" }}>{p.name}</td>
                  <td style={{ ...td, color: "var(--muted)" }}>{p.pos}</td>
                  <td style={td}>{p.age ?? "—"}</td>
                  <td style={{ ...td, fontWeight: 800 }}>{p.overall}</td>
                  <td style={{ ...td, color: (p.potential ?? 0) > p.overall ? "#4ad17a" : "var(--muted)" }}>{p.potential ?? "—"}</td>
                  <td style={td}>{p.contract ? formatCap(p.contract.capHit) : "—"}</td>
                  <td style={td}>{p.contract?.yearsRemaining ?? "—"}</td>
                  <td style={{ ...td, color: "var(--muted)" }}>{p.contract?.expiryStatus ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <LineupEditor tri={teamTri} />
      </div>
    </div>
  );
}
