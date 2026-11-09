import type { GameEvent } from "../engine/sim/events.ts";
import { periodClock, periodLabel } from "./format.ts";

interface Props {
  revealed: GameEvent[];
  periodStartClocks: Map<number, number>;
  nameOf: (id: number) => string;
  homeTri: string;
  homeColor: string;
  awayColor: string;
}

/** Clock label for an event using its period's start time. */
function stamp(e: GameEvent, periodStartClocks: Map<number, number>): string {
  const start = periodStartClocks.get(e.period) ?? (e.period >= 4 ? 3600 : (e.period - 1) * 1200);
  return `${periodLabel(e.period)} ${periodClock(e.clock - start, e.period)}`;
}

export default function PlayByPlay({ revealed, periodStartClocks, nameOf, homeTri, homeColor, awayColor }: Props) {
  const rows = revealed
    .filter((e) => e.type === "goal" || e.type === "penalty" || e.type === "periodStart" || e.type === "gameEnd")
    .slice(-60)
    .reverse();

  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: 14, height: 360, overflowY: "auto" }}>
      <h3 style={{ fontSize: 12, color: "var(--muted)", letterSpacing: 1, margin: "0 0 10px" }}>PLAY-BY-PLAY</h3>
      {rows.length === 0 && <div style={{ color: "var(--muted)", fontSize: 13 }}>Press play to start the game…</div>}
      {rows.map((e, i) => {
        const color = "team" in e ? (e.team === homeTri ? homeColor : awayColor) : "var(--muted)";
        let icon = "", text = "";
        if (e.type === "goal") {
          icon = "🚨";
          const assists = e.assists.map(nameOf).join(", ");
          text = `${nameOf(e.scorer)}${assists ? ` (${assists})` : " (unassisted)"}${e.strength === "PP" ? " · PP" : e.strength === "PK" ? " · SH" : ""}${e.emptyNet ? " · EN" : ""}`;
        } else if (e.type === "penalty") {
          icon = "⛔";
          text = `${nameOf(e.offender)} — ${e.infraction} (${e.minutes} min)`;
        } else if (e.type === "periodStart") {
          icon = "🏒"; text = e.label;
        } else if (e.type === "gameEnd") {
          icon = "🏁"; text = "Final whistle";
        }
        return (
          <div key={i} style={{ display: "flex", gap: 10, padding: "6px 0", borderBottom: "1px solid #1c2733", alignItems: "baseline" }}>
            <span style={{ fontSize: 11, color: "var(--muted)", fontVariantNumeric: "tabular-nums", minWidth: 56 }}>{stamp(e, periodStartClocks)}</span>
            <span style={{ fontSize: 15 }}>{icon}</span>
            <span style={{ fontSize: 13, color }}>{text}</span>
          </div>
        );
      })}
    </div>
  );
}
