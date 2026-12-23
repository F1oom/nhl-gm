/**
 * Tonight: your next game's rest and goaltending. How rested each club is (a
 * back-to-back costs the skaters a step), who each coach will start in goal
 * and why, each of your goalies' workload, and your own call in net.
 */
import { useReducer } from "react";
import type { Season } from "../engine/season/season.ts";
import type { ScheduledGame } from "../engine/season/types.ts";
import { tonightsGoalies, injuredSet } from "../engine/season/season.ts";
import { restBefore, legsPenalty, goalieFatigue, type Rest, type GoalieCall } from "../engine/season/rest.ts";
import { setGoalieCall, useSeasonTick } from "./season/seasonSession.ts";
import { playerById, teamByTri } from "./league.ts";
import PlayerLink from "./PlayerLink.tsx";
import { goalieStyle, weakness, NET_LABEL } from "../engine/sim/net.ts";
import { Seg } from "./kit.tsx";

/** About how much a goalie's rating penalty costs his save percentage. */
const svCost = (penalty: number) => (penalty * 0.0012).toFixed(3).replace(/^0/, "");

function restText(r: Rest): string {
  if (r.lastDay == null) return "first game of the season";
  if (r.b2b) return r.roadB2b ? "played last night, on the road both nights" : "played last night";
  return `${r.daysOff} day${r.daysOff === 1 ? "" : "s"} of rest`;
}

/** A goalie's rating, as every page has it; what coaching, chemistry and morale make of it tonight is on hover. */
function Rated({ id, now }: { id: number; now: number }) {
  const r = playerById(id)?.overall ?? Math.round(now), n = Math.round(now);
  return <span className="faint small" title={n !== r ? `Coaching, morale and team chemistry have him playing like a ${n}` : undefined}>rated {r}</span>;
}

export default function TonightPanel({ season, game, you }: { season: Season; game: ScheduledGame; you: string }) {
  useSeasonTick((t) => t.n);
  const [, redraw] = useReducer((x) => x + 1, 0);
  const home = game.homeTri === you, opp = home ? game.awayTri : game.homeTri;
  const me = season.simTeams.get(you), them = season.simTeams.get(opp);
  if (!me || !them) return null;
  const calls = tonightsGoalies(season, game);
  const mine = home ? calls.home : calls.away, theirs = home ? calls.away : calls.home;
  const myRest = restBefore(season, you, game), theirRest = restBefore(season, opp, game);
  const legs = (tri: string, r: Rest) => {
    const t = season.simTeams.get(tri)!;
    const sk = [...t.players.values()].filter((p) => !p.isGoalie);
    return legsPenalty(r, sk.reduce((a, p) => a + p.stamina, 0) / (sk.length || 1));
  };
  const myLegs = legs(you, myRest), theirLegs = legs(opp, theirRest);
  const hurt = injuredSet(season, game.day);
  const goalies = [...new Set([me.lineup.starter, me.lineup.backup, ...me.goalieOrder])].filter((id): id is number => id != null && !hurt.has(id) && me.players.has(id)).slice(0, 2);
  const yours = season.goalieCall?.game === game.id ? season.goalieCall.id : null;
  const pick = (v: string) => { setGoalieCall(game.id, v === "coach" ? null : Number(v)); redraw(); };
  const nameOf = (id: number) => me.players.get(id)?.name ?? `#${id}`;
  const last = (n: string) => n.split(" ").slice(-1)[0];
  const coachSays = (c: GoalieCall | null) => c ? `${c.yours ? "your call" : c.reason}` : "";

  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Tonight against the {teamByTri(opp)?.short ?? opp}</h2><span className="note">rest and goaltending</span></div>
      <div className="sheet-body stack" style={{ gap: "var(--sp-4)" }}>
        <div className="tonight-rest">
          <div><span className="small muted">You</span><strong className={myRest.b2b ? "warn-t" : ""}>{restText(myRest)}</strong>{myLegs > 0 && <span className="small muted">tired legs: about {myLegs.toFixed(1)} rating points off every skater</span>}</div>
          <div><span className="small muted">{teamByTri(opp)?.short ?? opp}</span><strong className={theirRest.b2b ? "good-t" : ""}>{restText(theirRest)}</strong>{theirLegs > 0 && <span className="small muted">tired legs: about {theirLegs.toFixed(1)} rating points off every skater</span>}</div>
        </div>

        <div>
          <h3 className="gp-h">Your goalie</h3>
          {goalies.length >= 2 ? (
            <Seg label="Who starts in goal tonight" value={yours != null && goalies.includes(yours) ? String(yours) : "coach"} onChange={pick}
              options={[
                { v: "coach", label: `Coach’s call${mine && !mine.yours ? `: ${last(nameOf(mine.id))}` : ""}`, title: mine && !mine.yours ? `${nameOf(mine.id)}, ${mine.reason}` : "Leave it to the coach, by your goalie workload setting" },
                ...goalies.map((id) => ({ v: String(id), label: last(nameOf(id)) })),
              ]} />
          ) : <p className="small muted">Only one healthy goalie: {goalies[0] != null ? nameOf(goalies[0]) : "nobody"} starts.</p>}
          {mine && <p className="small" style={{ marginTop: 6 }}><PlayerLink id={mine.id} name={nameOf(mine.id)} /> starts ({coachSays(mine)}){mine.penalty > 0 ? <span className="warn-t">: {mine.why}, about {svCost(mine.penalty)} off his save percentage</span> : ""}.</p>}
          <table className="tbl compact inset" style={{ marginTop: "var(--sp-2)" }}>
            <thead><tr><th className="l">Goalie</th><th title="Games played this season">GP</th><th title="Starts in the last ten days">Last 10 days</th><th className="l">Tonight</th></tr></thead>
            <tbody>
              {goalies.map((id) => {
                const f = goalieFatigue(season.starts?.[id], game.day, me.players.get(id)?.stamina ?? 75);
                const recent = (season.starts?.[id] ?? []).filter((d) => d < game.day && d >= game.day - 10).length;
                return (
                  <tr key={id}>
                    <td className="l"><PlayerLink id={id} name={nameOf(id)} /> <Rated id={id} now={me.players.get(id)!.goalie} /></td>
                    <td>{season.playerStats[id]?.gp ?? 0}</td>
                    <td>{recent}</td>
                    <td className="l small">{f.penalty > 0 ? <span className="warn-t">tired ({f.why})</span> : <span className="good-t">fresh</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div>
          <h3 className="gp-h">Their goalie</h3>
          {theirs ? <p className="small"><PlayerLink id={theirs.id} name={them.players.get(theirs.id)?.name ?? `#${theirs.id}`} /> <Rated id={theirs.id} now={them.players.get(theirs.id)?.goalie ?? 0} /> starts ({theirs.reason}){theirs.penalty > 0 ? <span className="good-t">: {theirs.why}, about {svCost(theirs.penalty)} off his save percentage</span> : ""}.</p> : <p className="small muted">Not known yet.</p>}
          {theirs && (() => { const k = them.players.get(theirs.id)?.gk; if (!k) return null; const st = goalieStyle(k); return <p className="small" style={{ marginTop: 4 }}><strong>{st.name}.</strong> <span className="muted">{st.blurb}</span> {weakness(k) >= 1.5 && <span className="faint">(Your snipers aim for his {NET_LABEL[st.weak]} more often.)</span>}</p>; })()}
        </div>
      </div>
    </section>
  );
}
