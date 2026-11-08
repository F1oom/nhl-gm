import type { PlaybackState } from "./useMatchPlayback.ts";
import { periodClock, periodLabel } from "./format.ts";

interface Props {
  home: { tri: string; name: string };
  away: { tri: string; name: string };
  homeColor: string;
  awayColor: string;
  state: PlaybackState;
}

function Side({ tri, color, goals, align }: { tri: string; color: string; goals: number; align: "left" | "right" }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexDirection: align === "right" ? "row-reverse" : "row" }}>
      <div style={{ width: 8, height: 46, borderRadius: 3, background: color }} />
      <div style={{ textAlign: align }}>
        <div style={{ fontSize: 13, color: "var(--muted)", fontWeight: 700, letterSpacing: 1 }}>{tri}</div>
        <div style={{ fontSize: 44, fontWeight: 800, lineHeight: 1 }}>{goals}</div>
      </div>
    </div>
  );
}

export default function Scoreboard({ home, away, homeColor, awayColor, state }: Props) {
  const homeAdv = state.penalties.away.length > state.penalties.home.length;
  const awayAdv = state.penalties.home.length > state.penalties.away.length;
  const homeSk = 5 - state.penalties.home.length;
  const awaySk = 5 - state.penalties.away.length;
  const strength =
    homeAdv ? `${home.tri} PP ${homeSk}-on-${awaySk}` :
    awayAdv ? `${away.tri} PP ${awaySk}-on-${homeSk}` : "Even strength";

  return (
    <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "16px 22px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <Side tri={away.tri} color={awayColor} goals={state.awayGoals} align="left" />
      <div style={{ textAlign: "center", minWidth: 120 }}>
        <div style={{ fontSize: 26, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
          {state.done ? "FINAL" : periodClock(state.periodElapsed, state.period)}
        </div>
        <div style={{ fontSize: 13, color: "var(--muted)", fontWeight: 700 }}>
          {state.done ? "" : periodLabel(state.period)}
        </div>
        <div style={{ marginTop: 6, fontSize: 11, fontWeight: 700, color: homeAdv || awayAdv ? "#f0a92f" : "var(--muted)" }}>
          {strength}
        </div>
      </div>
      <Side tri={home.tri} color={homeColor} goals={state.homeGoals} align="right" />
    </div>
  );
}
