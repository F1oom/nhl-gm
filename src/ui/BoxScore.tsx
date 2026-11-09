import type { TeamBox } from "../engine/sim/events.ts";
import { toi } from "./format.ts";
import PlayerLink from "./PlayerLink.tsx";

function TeamTable({ box, name, color }: { box: TeamBox; name: string; color: string }) {
  const th: React.CSSProperties = { textAlign: "right", padding: "4px 6px", color: "var(--muted)", fontWeight: 600 };
  const td: React.CSSProperties = { textAlign: "right", padding: "3px 6px", fontVariantNumeric: "tabular-nums" };
  return (
    <div style={{ flex: 1, minWidth: 300 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <span style={{ width: 10, height: 10, borderRadius: 2, background: color }} />
        <h3 style={{ fontSize: 15, margin: 0 }}>{name}</h3>
        <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--muted)" }}>
          {box.goals}G · {box.shots} SOG · {box.powerPlayGoals}/{box.powerPlays} PP · {box.pim} PIM
        </span>
      </div>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid #223" }}>
            <th style={{ ...th, textAlign: "left" }}>Skater</th>
            <th style={th}>G</th><th style={th}>A</th><th style={th}>P</th>
            <th style={th}>SOG</th><th style={th}>+/-</th><th style={th}>TOI</th>
          </tr>
        </thead>
        <tbody>
          {box.skaters.slice(0, 13).map((s) => (
            <tr key={s.id} style={{ borderBottom: "1px solid #161f28" }}>
              <td style={{ padding: "3px 6px" }}>
                <span style={{ color: "var(--muted)", marginRight: 6 }}>{s.pos}</span><PlayerLink id={s.id} name={s.name} />
              </td>
              <td style={td}>{s.goals}</td><td style={td}>{s.assists}</td>
              <td style={{ ...td, fontWeight: 700 }}>{s.points}</td>
              <td style={td}>{s.shots}</td>
              <td style={{ ...td, color: s.plusMinus > 0 ? "#4ad17a" : s.plusMinus < 0 ? "#e06464" : "var(--muted)" }}>
                {s.plusMinus > 0 ? "+" : ""}{s.plusMinus}
              </td>
              <td style={{ ...td, color: "var(--muted)" }}>{toi(s.toiSeconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {box.goalies.map((g) => (
        <div key={g.id} style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 6 }}>
          🥅 <PlayerLink id={g.id} name={g.name} /> — {g.saves}/{g.shotsAgainst} saves{g.decision ? ` (${g.decision})` : ""}
        </div>
      ))}
    </div>
  );
}

export default function BoxScore({ away, home, awayName, homeName, awayColor, homeColor }: {
  away: TeamBox; home: TeamBox; awayName: string; homeName: string; awayColor: string; homeColor: string;
}) {
  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 16, display: "flex", gap: 28, flexWrap: "wrap" }}>
      <TeamTable box={away} name={awayName} color={awayColor} />
      <TeamTable box={home} name={homeName} color={homeColor} />
    </div>
  );
}
