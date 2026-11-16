import type { PlaybackState } from "./useMatchPlayback.ts";
import { periodClock, periodLabel } from "./format.ts";
import TeamLogo from "./TeamLogo.tsx";

interface Props {
  home: { tri: string; name: string };
  away: { tri: string; name: string };
  homeColor: string;
  awayColor: string;
  state: PlaybackState;
  otLength?: number;
}

function Side({ tri, name, color, goals, align }: { tri: string; name: string; color: string; goals: number; align: "left" | "right" }) {
  return (
    <div className="row" style={{ gap: "var(--sp-3)", flexDirection: align === "right" ? "row-reverse" : "row", minWidth: 0 }}>
      <span style={{ width: 6, alignSelf: "stretch", borderRadius: 3, background: color }} />
      <TeamLogo tri={tri} size={56} />
      <div style={{ textAlign: align, minWidth: 0 }}>
        <div className="muted" style={{ fontFamily: "var(--cond)", fontWeight: 600, fontSize: "var(--fs-md)" }}>{name}</div>
        <div className="num" style={{ fontFamily: "var(--cond)", fontWeight: 600, fontSize: 48, lineHeight: 1 }}>{goals}</div>
      </div>
    </div>
  );
}

export default function Scoreboard({ home, away, homeColor, awayColor, state, otLength }: Props) {
  const homeAdv = state.penalties.away.length > state.penalties.home.length;
  const awayAdv = state.penalties.home.length > state.penalties.away.length;
  const homeSk = 5 - state.penalties.home.length;
  const awaySk = 5 - state.penalties.away.length;
  const strength =
    homeAdv ? `${home.tri} power play, ${homeSk} on ${awaySk}` :
    awayAdv ? `${away.tri} power play, ${awaySk} on ${homeSk}` : homeSk < 5 ? `${homeSk} on ${awaySk}` : "Even strength";

  return (
    <section className="sheet sheet-pad" style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: "var(--sp-4)" }}>
      <Side tri={away.tri} name={away.name} color={awayColor} goals={state.awayGoals} align="left" />
      <div style={{ textAlign: "center", minWidth: 140 }}>
        <div className="num" style={{ fontFamily: "var(--cond)", fontWeight: 600, fontSize: "var(--fs-2xl)", lineHeight: 1 }}>
          {state.done ? "Final" : periodClock(state.periodElapsed, state.period, otLength)}
        </div>
        <div className="muted small" style={{ marginTop: 4 }}>{state.done ? "" : `${periodLabel(state.period)} period`}</div>
        <div className={`small ${homeAdv || awayAdv ? "warn-t" : "faint"}`} style={{ marginTop: 4, fontWeight: 500 }}>{strength}</div>
      </div>
      <Side tri={home.tri} name={home.name} color={homeColor} goals={state.homeGoals} align="right" />
    </section>
  );
}
