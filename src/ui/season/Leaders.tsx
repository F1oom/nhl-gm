import type { SeasonPlayerStat } from "../../engine/season/types.ts";
import PlayerLink from "../PlayerLink.tsx";

export default function Leaders({ stats, title = "Scoring leaders", goalieTitle = "Goaltending", minShots = 200 }: {
  stats: Record<number, SeasonPlayerStat>; title?: string; goalieTitle?: string; minShots?: number;
}) {
  const all = Object.values(stats);
  const skaters = all.filter((p) => p.pos !== "G" && p.gp > 0).sort((a, b) => b.p - a.p || b.g - a.g).slice(0, 10);
  const goalies = all
    .filter((p) => p.pos === "G" && p.shotsAgainst > minShots)
    .map((p) => ({ p, svp: p.saves / p.shotsAgainst }))
    .sort((a, b) => b.svp - a.svp)
    .slice(0, 5);

  return (
    <section className="sheet">
      <div className="sheet-head"><h3>{title}</h3></div>
      <table className="tbl compact">
        <thead><tr><th className="l">Skater</th><th>G</th><th>A</th><th>P</th></tr></thead>
        <tbody>
          {skaters.map((p, i) => (
            <tr key={p.id}>
              <td className="l"><span className="dim" style={{ display: "inline-block", width: 18 }}>{i + 1}</span><PlayerLink id={p.id} name={p.name} /> <span className="faint small">{p.team}</span></td>
              <td>{p.g}</td><td>{p.a}</td><td className="strong">{p.p}</td>
            </tr>
          ))}
          {skaters.length === 0 && <tr><td className="l dim" colSpan={4}>No games played yet.</td></tr>}
        </tbody>
        <thead><tr><th className="l">{goalieTitle}</th><th>W</th><th>SO</th><th>SV%</th></tr></thead>
        <tbody>
          {goalies.map(({ p, svp }) => (
            <tr key={p.id}>
              <td className="l"><PlayerLink id={p.id} name={p.name} /> <span className="faint small">{p.team}</span></td>
              <td>{p.gWins}</td><td>{p.shutouts}</td><td className="strong">{svp.toFixed(3).replace(/^0/, "")}</td>
            </tr>
          ))}
          {goalies.length === 0 && <tr><td className="l dim" colSpan={4}>Not enough games yet.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}
