import type { Playoffs, Series } from "../../engine/season/playoffs.ts";
import { teamColor, readableColor } from "../teamColors.ts";

function SeriesCard({ s }: { s: Series }) {
  const row = (tri: string, wins: number) => {
    const isWinner = s.winner === tri;
    const dim = s.winner && !isWinner;
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "3px 0", opacity: dim ? 0.5 : 1 }}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: teamColor(tri).primary }} />
        <span style={{ fontWeight: isWinner ? 800 : 500, color: isWinner ? readableColor(tri) : "var(--ink)", fontSize: 12.5 }}>{tri}</span>
        <span style={{ marginLeft: "auto", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{wins}</span>
      </div>
    );
  };
  return (
    <div style={{ background: "#121a24", border: "1px solid #223", borderRadius: 8, padding: "7px 10px", minWidth: 128 }} title={s.label}>
      {row(s.high, s.highWins)}
      {row(s.low, s.lowWins)}
    </div>
  );
}

export default function PlayoffBracket({ playoffs, nameOf }: { playoffs: Playoffs; nameOf: (t: string) => string }) {
  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
        <h3 style={{ fontSize: 15, margin: 0 }}>🏆 Stanley Cup Playoffs</h3>
        {playoffs.champion && (
          <span style={{ marginLeft: "auto", fontWeight: 800, color: readableColor(playoffs.champion) }}>
            Champion: {nameOf(playoffs.champion)}
          </span>
        )}
      </div>
      <div style={{ display: "flex", gap: 18, overflowX: "auto", paddingBottom: 6 }}>
        {playoffs.rounds.map((round, ri) => (
          <div key={ri} style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 140 }}>
            <div style={{ fontSize: 11, letterSpacing: 1, color: "var(--muted)", fontWeight: 700 }}>
              {playoffs.roundNames[ri]?.toUpperCase()}
            </div>
            {round.map((s, si) => <SeriesCard key={si} s={s} />)}
          </div>
        ))}
      </div>
    </div>
  );
}
