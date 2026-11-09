import type { SeasonPlayerStat } from "../../engine/season/types.ts";
import PlayerLink from "../PlayerLink.tsx";

export default function Leaders({ stats, title = "SCORING LEADERS", goalieTitle = "GOALTENDING (SV%)", minShots = 200 }: {
  stats: Record<number, SeasonPlayerStat>; title?: string; goalieTitle?: string; minShots?: number;
}) {
  const all = Object.values(stats);
  const skaters = all.filter((p) => p.pos !== "G" && p.gp > 0).sort((a, b) => b.p - a.p || b.g - a.g).slice(0, 10);
  const goalies = all
    .filter((p) => p.pos === "G" && p.shotsAgainst > minShots)
    .map((p) => ({ p, svp: p.saves / p.shotsAgainst }))
    .sort((a, b) => b.svp - a.svp)
    .slice(0, 5);

  const wrap: React.CSSProperties = { background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" };
  const td: React.CSSProperties = { textAlign: "right", padding: "4px 5px", fontVariantNumeric: "tabular-nums" };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={wrap}>
        <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>{title}</h3>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <tbody>
            {skaters.map((p, i) => (
              <tr key={p.id} style={{ borderTop: i ? "1px solid #182230" : "none" }}>
                <td style={{ color: "var(--muted)", width: 18 }}>{i + 1}</td>
                <td style={{ padding: "4px 5px" }}><PlayerLink id={p.id} name={p.name} /> <span style={{ color: "var(--muted)" }}>{p.team}</span></td>
                <td style={td}>{p.g}G</td><td style={td}>{p.a}A</td>
                <td style={{ ...td, fontWeight: 800 }}>{p.p}</td>
              </tr>
            ))}
            {skaters.length === 0 && <tr><td style={{ color: "var(--muted)", padding: 6 }}>No games played yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={wrap}>
        <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>{goalieTitle}</h3>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <tbody>
            {goalies.map(({ p, svp }, i) => (
              <tr key={p.id} style={{ borderTop: i ? "1px solid #182230" : "none" }}>
                <td style={{ padding: "4px 5px" }}><PlayerLink id={p.id} name={p.name} /> <span style={{ color: "var(--muted)" }}>{p.team}</span></td>
                <td style={{ ...td, fontWeight: 800 }}>{svp.toFixed(3)}</td>
                <td style={td}>{p.gWins}W</td><td style={td}>{p.shutouts} SO</td>
              </tr>
            ))}
            {goalies.length === 0 && <tr><td style={{ color: "var(--muted)", padding: 6 }}>—</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
