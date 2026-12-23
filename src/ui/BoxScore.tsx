import { count } from "../engine/words.ts";
import type { TeamBox } from "../engine/sim/events.ts";
import { toi, signed } from "./format.ts";
import PlayerLink from "./PlayerLink.tsx";

function TeamTable({ box, name, color }: { box: TeamBox; name: string; color: string }) {
  return (
    <section className="sheet">
      <div className="sheet-head">
        <h3 className="row" style={{ gap: 0 }}><span className="chip-team" style={{ background: color }} />{name}</h3>
        <span className="note">{count(box.shots, "shot")}{box.xg != null && <span title="Expected goals: the chances, weighed by how often chances like them go in">, {box.xg.toFixed(1)} expected goals</span>}{box.adv && <span title="Shot attempts at 5-on-5 (on goal, missed or blocked), for and against">, 5-on-5 attempts {box.adv.cf}-{box.adv.ca}</span>}, power play {box.powerPlayGoals} for {box.powerPlays}, {box.pim} penalty minutes{box.hits ? `, ${box.hits} hits, ${box.blocks} blocked shots` : ""}</span>
      </div>
      <div className="tbl-wrap">
        <table className="tbl compact">
          <thead>
            <tr><th className="l">Skater</th><th className="l">Pos</th><th>G</th><th>A</th><th>P</th><th title="Shots on goal">S</th><th>+/-</th><th title="Penalty minutes">PIM</th><th title="Hits">HIT</th><th title="Blocked shots">BLK</th><th title="Time on ice">TOI</th></tr>
          </thead>
          <tbody>
            {box.skaters.map((s) => (
              <tr key={s.id}>
                <td className="l"><PlayerLink id={s.id} name={s.name} /></td>
                <td className="l dim">{s.pos}</td>
                <td>{s.goals || <span className="faint">0</span>}</td>
                <td>{s.assists || <span className="faint">0</span>}</td>
                <td className="strong">{s.points}</td>
                <td>{s.shots}</td>
                <td className={s.plusMinus > 0 ? "good-t" : s.plusMinus < 0 ? "bad-t" : "dim"}>{signed(s.plusMinus)}</td>
                <td className={s.pim ? "" : "faint"}>{s.pim}</td>
                <td className={s.hits ? "" : "faint"}>{s.hits}</td>
                <td className={s.blocks ? "" : "faint"}>{s.blocks}</td>
                <td className="dim">{toi(s.toiSeconds)}</td>
              </tr>
            ))}
          </tbody>
          <thead>
            <tr><th className="l">Goalie</th><th className="l">Dec</th><th colSpan={2}>Saves</th><th colSpan={2}>SV%</th><th colSpan={5}>TOI</th></tr>
          </thead>
          <tbody>
            {box.goalies.map((g) => (
              <tr key={g.id}>
                <td className="l"><PlayerLink id={g.id} name={g.name} /></td>
                <td className="l dim">{g.decision ?? ""}</td>
                <td colSpan={2}>{g.saves} of {g.shotsAgainst}</td>
                <td colSpan={2}>{g.shotsAgainst ? (g.saves / g.shotsAgainst).toFixed(3).replace(/^0/, "") : "-"}</td>
                <td colSpan={5} className="dim">{toi(g.toiSeconds)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function BoxScore({ away, home, awayName, homeName, awayColor, homeColor }: {
  away: TeamBox; home: TeamBox; awayName: string; homeName: string; awayColor: string; homeColor: string;
}) {
  return (
    <div className="cols cols-2">
      <TeamTable box={away} name={awayName} color={awayColor} />
      <TeamTable box={home} name={homeName} color={homeColor} />
    </div>
  );
}
