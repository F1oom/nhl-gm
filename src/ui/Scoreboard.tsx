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
      <span className="gsb-logo"><TeamLogo tri={tri} size={56} /></span>
      <div style={{ textAlign: align, minWidth: 0 }}>
        <div className="muted gsb-name" style={{ fontFamily: "var(--cond)", fontWeight: 600, fontSize: "var(--fs-md)" }}><span className="gsb-full">{name}</span><span className="gsb-tri">{tri}</span></div>
        <div className="num gsb-goals" style={{ fontFamily: "var(--mono)", fontWeight: 500, fontSize: 48, color: "var(--ink)", lineHeight: 1 }}>{goals}</div>
      </div>
    </div>
  );
}

export default function Scoreboard({ home, away, homeColor, awayColor, state, otLength }: Props) {
  // who's on the ice (each club's last change): a power play, an extra attacker for a pulled goalie, 3-on-3 in overtime
  const homeAdv = state.penalties.away.length > state.penalties.home.length;
  const awayAdv = state.penalties.home.length > state.penalties.away.length;
  const homeSk = state.skaters.home, awaySk = state.skaters.away;
  const strength = state.done ? "" : // (the final horn: nobody's short any more)
    homeSk > awaySk ? `${home.tri} ${homeAdv ? "power play" : "extra attacker"}, ${homeSk} on ${awaySk}` :
    awaySk > homeSk ? `${away.tri} ${awayAdv ? "power play" : "extra attacker"}, ${awaySk} on ${homeSk}` :
    homeSk === 5 ? "Even strength" : `${homeSk} on ${awaySk}`;

  // a shootout: its goals so far (away first, as the clubs sit), and the round under way
  const so = state.shootout;
  const soGoals = so ? `${away.tri} ${so.away.filter(Boolean).length}, ${home.tri} ${so.home.filter(Boolean).length}` : "";
  const big = state.done ? "Final" : so ? "Shootout" : periodClock(state.periodElapsed, state.period, otLength);
  const sub = state.done ? (so ? "Shootout" : "") : so ? (so.current ? `Round ${so.current.round}` : so.phase === "intro" ? "About to begin" : "") : `${periodLabel(state.period)} period`;

  return (
    <section className="sheet sheet-pad gsb" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)", alignItems: "center", gap: "var(--sp-4)" }}>
      <Side tri={away.tri} name={away.name} color={awayColor} goals={state.awayGoals} align="left" />
      <div className="gsb-mid" style={{ textAlign: "center", minWidth: 140 }}>
        <div className="num" style={{ fontFamily: "var(--mono)", fontWeight: 500, fontSize: "var(--fs-2xl)", lineHeight: 1 }}>
          {big}
        </div>
        <div className="muted small" style={{ marginTop: 4 }}>{sub}</div>
        <div className={`small ${!so && !state.done && homeSk !== awaySk ? "warn-t" : "faint"}`} style={{ marginTop: 4, fontWeight: 500 }}>{so ? `Shootout goals: ${soGoals}` : strength}</div>
      </div>
      <Side tri={home.tri} name={home.name} color={homeColor} goals={state.homeGoals} align="right" />
    </section>
  );
}
