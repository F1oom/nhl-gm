/** The pre-game show's own graphics, in the broadcast's style: a starting lineup, a man being introduced, the anthem, the matchup to watch. (pregame.ts says what's on them and when.) */
import { Crest, Row, tvStyle } from "./Broadcast.tsx";
import Flag from "./Flag.tsx";
import { teamByTri } from "./league.ts";
import type { PregameGraphic, WatchSide } from "./pregame.ts";

export default function PregameGraphics({ g }: { g: Exclude<PregameGraphic, { kind: "matchup" }> }) {
  if (g.kind === "intro") {
    const m = g.man;
    return <Row tri={m.tri} id={m.id} name={m.name} title={m.title} stat={m.stat} statLabel={m.statLabel}>{m.line || null}</Row>;
  }
  if (g.kind === "anthem") return <><Flag nation={g.nation} /><div className="tv-say"><b className="tv-name">{g.title}</b><span className="tv-line">{g.of}</span></div></>;
  if (g.kind === "lineup") return (
    <div style={tvStyle(g.tri)}>
      <div className="tv-six-head"><Crest tri={g.tri} /><div className="tv-say"><small>Starting lineup</small><b className="tv-name">{teamByTri(g.tri)?.name ?? g.tri}</b></div></div>
      <ol className="tv-six">{g.men.map((m) => <li key={m.id}><b className="num">{m.number ?? ""}</b><span><b>{m.name}</b><small>{m.at}</small></span></li>)}</ol>
    </div>
  );
  const { away, home, rows, why } = g.watch;
  const side = (s: WatchSide, at: string) => (
    <div className={`tv-side ${at}`} style={tvStyle(s.tri)}><Crest tri={s.tri} /><div className="tv-say"><b className="tv-name">{s.name}</b><span className="tv-line">{s.at}{s.number != null && <>, <span className="num">{s.number}</span></>}</span></div></div>
  );
  return (
    <>
      <div className="tv-head"><b>Matchup to watch</b><span>{why}</span></div>
      <div className="tv-duel">
        {side(away, "tv-away")}
        <table><tbody>{rows.map((r) => <tr key={r.label}><td className={`num${r.away > r.home ? " tv-more" : ""}`}>{r.away}</td><td>{r.label}</td><td className={`num${r.home > r.away ? " tv-more" : ""}`}>{r.home}</td></tr>)}</tbody></table>
        {side(home, "tv-home")}
      </div>
    </>
  );
}
