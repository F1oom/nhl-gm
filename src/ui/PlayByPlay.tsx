import type { GameEvent } from "../engine/sim/events.ts";
import { periodClock, periodLabel } from "./format.ts";

interface Props {
  revealed: GameEvent[];
  periodStartClocks: Map<number, number>;
  nameOf: (id: number) => string;
  homeTri: string;
  homeColor: string;
  awayColor: string;
  otLength?: number;
}

/** Clock label for an event using its period's start time. */
function stamp(e: GameEvent, periodStartClocks: Map<number, number>, otLength = 300): string {
  const start = periodStartClocks.get(e.period) ?? (e.period >= 4 ? 3600 + (e.period - 4) * otLength : (e.period - 1) * 1200);
  return `${periodLabel(e.period)} ${periodClock(e.clock - start, e.period, otLength)}`;
}

export default function PlayByPlay({ revealed, periodStartClocks, nameOf, homeTri, homeColor, awayColor, otLength }: Props) {
  const rows = revealed
    .filter((e) => e.type === "goal" || e.type === "penalty" || e.type === "periodStart" || e.type === "gameEnd" || e.type === "coach")
    .slice(-60)
    .reverse();

  return (
    <section className="sheet" style={{ display: "flex", flexDirection: "column", maxHeight: 420 }}>
      <div className="sheet-head"><h3>Play by play</h3></div>
      <div style={{ overflowY: "auto", padding: "0 var(--sp-4)" }}>
        {rows.length === 0 && <div className="empty" style={{ padding: "var(--sp-3) 0" }}>Press play to start the game.</div>}
        <div className="list">
          {rows.map((e, i) => {
            const teamColor = "team" in e ? (e.team === homeTri ? homeColor : awayColor) : undefined;
            let kind = "", text = "";
            if (e.type === "goal") {
              kind = "Goal";
              const assists = e.assists.map(nameOf).join(", ");
              const tags = [e.strength === "PP" ? "power play" : e.strength === "PK" ? "short-handed" : "", e.emptyNet ? "empty net" : ""].filter(Boolean).join(", ");
              text = `${nameOf(e.scorer)}${assists ? `, assisted by ${assists}` : ", unassisted"}${tags ? ` (${tags})` : ""}`;
            } else if (e.type === "penalty") {
              kind = "Penalty";
              text = `${nameOf(e.offender)}, ${e.infraction.toLowerCase()}, ${e.minutes} minutes`;
            } else if (e.type === "periodStart") {
              kind = ""; text = `Start of ${e.label.toLowerCase().startsWith("period") ? e.label.toLowerCase() : e.label}`;
            } else if (e.type === "gameEnd") {
              kind = ""; text = "Final horn";
            } else if (e.type === "coach") {
              kind = "Bench"; text = `${e.team} ${e.text}`;
            }
            return (
              <div key={i} className="row" style={{ alignItems: "baseline", gap: "var(--sp-3)" }}>
                <span className="faint small num" style={{ minWidth: 60 }}>{stamp(e, periodStartClocks, otLength)}</span>
                {teamColor && <span className="chip-team" style={{ background: teamColor, marginRight: 0 }} />}
                <span className="small">
                  {kind && <strong className={kind === "Goal" ? "" : kind === "Bench" ? "accent-t" : "warn-t"} style={{ marginRight: 6 }}>{kind}</strong>}
                  <span className={kind ? "" : "muted"}>{text}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
