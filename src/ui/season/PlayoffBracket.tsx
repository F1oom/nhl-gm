import type { Playoffs, Series } from "../../engine/season/playoffs.ts";
import { teamColor } from "../teamColors.ts";

function SeriesBox({ s, mine }: { s: Series; mine?: string | null }) {
  const row = (tri: string, wins: number) => {
    const won = s.winner === tri;
    const out = !!s.winner && !won;
    return (
      <div className="row" style={{ padding: "3px 0", color: out ? "var(--ink-3)" : undefined, fontWeight: won ? 600 : 400 }}>
        <span className="chip-team" style={{ background: teamColor(tri).primary, opacity: out ? 0.4 : 1 }} />
        <span style={{ textDecoration: tri === mine ? "underline" : undefined, textUnderlineOffset: 3 }}>{tri}</span>
        <span style={{ marginLeft: "auto" }} className="num">{wins}</span>
      </div>
    );
  };
  return (
    <div style={{ border: "1px solid var(--rule)", borderRadius: "var(--r-ctl)", padding: "6px 10px", background: "var(--sheet)" }} title={s.label}>
      {row(s.high, s.highWins)}
      <div style={{ borderTop: "1px solid var(--rule)" }} />
      {row(s.low, s.lowWins)}
    </div>
  );
}

export default function PlayoffBracket({ playoffs, nameOf, mine }: { playoffs: Playoffs; nameOf: (t: string) => string; mine?: string | null }) {
  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>Stanley Cup playoffs</h2>
        {playoffs.champion && <span className="note">{nameOf(playoffs.champion)} win the Cup</span>}
      </div>
      <div className="sheet-body" style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(132px, 1fr)", gap: "var(--sp-4)", overflowX: "auto" }}>
        {playoffs.rounds.map((round, ri) => (
          <div key={ri} style={{ display: "grid", gap: "var(--sp-2)", alignContent: "space-around" }}>
            <h3 style={{ fontSize: "var(--fs-sm)", color: "var(--ink-2)" }}>{playoffs.roundNames[ri]}</h3>
            {round.map((s, si) => <SeriesBox key={si} s={s} mine={mine} />)}
          </div>
        ))}
      </div>
    </section>
  );
}
