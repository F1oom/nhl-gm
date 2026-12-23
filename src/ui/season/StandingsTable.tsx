import { signed } from "../format.ts";
import type { TeamRecord } from "../../engine/season/types.ts";
import TeamLink from "../TeamLink.tsx";
import { usePhone } from "../usePhone.ts";

interface Props {
  title: string;
  rows: TeamRecord[]; // already ranked
  nameOf: (tri: string) => string;
  clinch: Set<string>; // division top-3
  wildcard: Set<string>;
  mine?: string | null;
}

export default function StandingsTable({ title, rows, nameOf, clinch, wildcard, mine }: Props) {
  const phone = usePhone(); // points right after games there, before the row runs off the side
  return (
    <section className="sheet">
      <div className="sheet-head"><h3>{title}</h3></div>
      <div className="tbl-wrap">
      <table className="tbl compact">
        <thead>
          <tr>
            <th className="l">Club</th><th>GP</th>{phone && <th>Pts</th>}<th>W</th><th>L</th><th>OTL</th>{!phone && <th>Pts</th>}<th title="Goal differential">Diff</th><th>Streak</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const diff = r.gf - r.ga;
            const spot = clinch.has(r.tri) ? "division" : wildcard.has(r.tri) ? "wild card" : null;
            return (
              <tr key={r.tri} className={r.tri === mine ? "mine" : undefined}>
                <td className="l">
                  <span className="row" style={{ gap: 0 }}>
                    <span className="dim" style={{ width: 16 }}>{i + 1}</span>
                    <TeamLink tri={r.tri} label={nameOf(r.tri)} />
                    {spot && <span className={`badge ${spot === "division" ? "good" : "warn"}`} style={{ marginLeft: 6 }} title={spot === "division" ? "In a division playoff spot" : "In a wild-card spot"}>{spot === "division" ? "x" : "wc"}</span>}
                  </span>
                </td>
                <td>{r.gp}</td>{phone && <td className="strong">{r.pts}</td>}<td>{r.w}</td><td>{r.l}</td><td>{r.otl}</td>
                {!phone && <td className="strong">{r.pts}</td>}
                <td className={diff > 0 ? "good-t" : diff < 0 ? "bad-t" : "dim"}>{signed(diff)}</td>
                <td className="dim">{r.streak > 0 ? `W${r.streak}` : r.streak < 0 ? `L${-r.streak}` : "-"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </section>
  );
}
