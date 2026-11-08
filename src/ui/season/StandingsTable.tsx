import type { TeamRecord } from "../../engine/season/types.ts";
import { teamColor } from "../teamColors.ts";

interface Props {
  title: string;
  rows: TeamRecord[]; // already ranked
  nameOf: (tri: string) => string;
  clinch: Set<string>; // division top-3
  wildcard: Set<string>;
}

export default function StandingsTable({ title, rows, nameOf, clinch, wildcard }: Props) {
  const th: React.CSSProperties = { textAlign: "right", padding: "4px 6px", color: "var(--muted)", fontWeight: 600, fontSize: 11 };
  const td: React.CSSProperties = { textAlign: "right", padding: "5px 6px", fontVariantNumeric: "tabular-nums" };
  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
      <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>{title.toUpperCase()}</h3>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>Team</th>
            <th style={th}>GP</th><th style={th}>W</th><th style={th}>L</th><th style={th}>OT</th>
            <th style={{ ...th, color: "var(--ink)" }}>PTS</th><th style={th}>DIFF</th><th style={th}>STRK</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const mark = clinch.has(r.tri) ? "#2f9e5e" : wildcard.has(r.tri) ? "#d8a13a" : "transparent";
            const diff = r.gf - r.ga;
            return (
              <tr key={r.tri} style={{ borderTop: "1px solid #182230" }}>
                <td style={{ padding: "5px 6px", borderLeft: `3px solid ${mark}` }}>
                  <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 2, background: teamColor(r.tri).primary, marginRight: 7 }} />
                  <span style={{ color: "var(--muted)", marginRight: 6, fontWeight: 700 }}>{r.tri}</span>
                  {nameOf(r.tri)}
                </td>
                <td style={td}>{r.gp}</td><td style={td}>{r.w}</td><td style={td}>{r.l}</td><td style={td}>{r.otl}</td>
                <td style={{ ...td, fontWeight: 800 }}>{r.pts}</td>
                <td style={{ ...td, color: diff > 0 ? "#4ad17a" : diff < 0 ? "#e06464" : "var(--muted)" }}>{diff > 0 ? "+" : ""}{diff}</td>
                <td style={{ ...td, color: "var(--muted)" }}>{r.streak > 0 ? `W${r.streak}` : r.streak < 0 ? `L${-r.streak}` : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
