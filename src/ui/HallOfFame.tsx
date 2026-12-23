/**
 * The Hockey Hall of Fame: every class inducted in this league (newest first),
 * who's on the ballot now with how their case looks, and recently retired
 * players still in the three-year waiting period.
 */
import { Fragment, useMemo } from "react";
import { usePhone } from "./usePhone.ts";
import { useGm } from "./store.ts";
import { playerById, teamByTri } from "./league.ts";
import { legacyOf, REAL_RETIREES, isRealRetiree } from "./legacyOffice.ts";
import { HOF_WAIT, HOF_CLASS_MAX, hofOutlook, careerLine, trophyLine } from "../engine/legacy.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { PageHead } from "./kit.tsx";

export default function HallOfFame() {
  const phone = usePhone(); // the career line gets a row of its own there
  const hall = useGm((s) => s.hall ?? []);
  const retiredYear = useGm((s) => s.retiredYear ?? {});
  const careers = useGm((s) => s.careers);
  const history = useGm((s) => s.history);
  const prospects = useGm((s) => s.prospects);
  const seasonYear = useGm((s) => s.seasonYear);
  const fa = useGm((s) => s.fa);
  const you = useGm((s) => s.teamTri);
  // the next class is picked next summer
  const nextClass = (fa?.year ?? seasonYear) + 1;

  const classes = useMemo(() => {
    const by = new Map<number, typeof hall>();
    for (const m of hall) by.set(m.year, [...(by.get(m.year) ?? []), m]);
    return [...by.entries()].sort((a, b) => b[0] - a[0]);
  }, [hall]);

  const pending = useMemo(() => {
    const inducted = new Set(hall.map((h) => h.id));
    return Object.entries(retiredYear).flatMap(([key, ry]) => {
      const id = Number(key);
      if (inducted.has(id)) return [];
      const p = playerById(id) ?? prospects.find((x) => x.id === id);
      if (!p) return [];
      const { totals, score } = legacyOf(id, p.pos, careers, history);
      if (score < 55) return [];
      return [{ id, name: p.name, pos: p.pos, ry, score, totals, eligible: ry + HOF_WAIT }];
    }).concat(REAL_RETIREES.filter((r) => !inducted.has(r.id) && !(r.id in retiredYear)).flatMap((r) => {
      // real players who retired just before the game began
      const { totals, score } = legacyOf(r.id, r.pos, careers, history);
      return score < 55 ? [] : [{ id: r.id, name: r.name, pos: r.pos, ry: r.year, score, totals, eligible: r.year + HOF_WAIT }];
    })).sort((a, b) => b.score - a.score);
  }, [retiredYear, hall, careers, history, prospects]);
  const ballot = pending.filter((c) => c.eligible <= nextClass);
  const waiting = pending.filter((c) => c.eligible > nextClass);

  return (
    <>
      <PageHead title="Hockey Hall of Fame"
        sub={`Players become eligible ${HOF_WAIT} years after they retire. Each summer the selection committee inducts up to ${HOF_CLASS_MAX}.`} />

      {classes.length === 0 ? (
        <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}><div className="empty">No one has been inducted in this league yet. The first players to retire become eligible {HOF_WAIT} years later.</div></section>
      ) : (
        <div className="stack" style={{ marginBottom: "var(--sp-4)" }}>
          {classes.map(([year, members]) => (
            <section key={year} className="sheet">
              <div className="sheet-head"><h2>Class of {year}</h2><span className="note">{members.length} inducted</span></div>
              <div className="cols cols-2" style={{ padding: "var(--sp-3) var(--edge)" }}>
                {members.map((m) => (
                  <div key={m.id} className="sheet sheet-pad" style={m.clubs.includes(you ?? "") ? { borderColor: "var(--accent-line)" } : undefined}>
                    <div className="strong" style={{ fontSize: "var(--fs-md)" }}><Who id={m.id} name={m.name} /> <span className="muted small">{m.pos}</span>
                      {m.firstBallot && <span className="badge good" style={{ marginLeft: 6 }}>First ballot</span>}</div>
                    <div className="small" style={{ marginTop: 4 }}>{m.line}</div>
                    {m.trophies && <div className="small muted">{m.trophies}</div>}
                    <div className="small" style={{ marginTop: 4 }}>{m.clubs.map((tri, i) => <span key={tri}>{i ? ", " : ""}<TeamLink tri={tri} label={teamByTri(tri)?.short} /></span>)}
                      <span className="faint">, retired {m.retiredYear}</span></div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="cols cols-2">
        <section className="sheet">
          <div className="sheet-head"><h2>On the ballot</h2><span className="note">for the class of {nextClass}</span></div>
          {ballot.length === 0 ? <div className="empty">No eligible candidates with a real case yet.</div> : (
            <table className="tbl compact">
              <thead><tr><th className="l">Player</th>{!phone && <th className="l">Career</th>}<th className="l">Case</th></tr></thead>
              <tbody>
                {ballot.slice(0, 25).map((c) => {
                  const o = hofOutlook(c.score);
                  return (
                    <Fragment key={c.id}><tr className={phone ? "has-note" : undefined}>
                      <td className="l"><Who id={c.id} name={c.name} /> <span className="faint small">{c.pos}</span><div className="xs faint">retired {c.ry}{c.eligible < nextClass ? `, eligible since ${c.eligible}` : ""}</div></td>
                      {!phone && <td className="l small" style={{ whiteSpace: "normal" }}>{careerLine(c.totals, c.pos)}<div className="xs muted">{trophyLine(c.totals)}</div></td>}
                      <td className="l"><span className={`badge ${o.tone}`}>{o.label}</span></td>
                    </tr>{phone && <tr className="note-row"><td colSpan={3}><div>{careerLine(c.totals, c.pos)}. <span className="muted">{trophyLine(c.totals)}</span></div></td></tr>}</Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
        <section className="sheet">
          <div className="sheet-head"><h2>Waiting period</h2><span className="note">retired, not yet eligible</span></div>
          {waiting.length === 0 ? <div className="empty">No recently retired players with a Hall of Fame case.</div> : (
            <table className="tbl compact">
              <thead><tr><th className="l">Player</th>{!phone && <th className="l">Career</th>}<th>Eligible</th><th className="l">Case</th></tr></thead>
              <tbody>
                {waiting.slice(0, 25).map((c) => {
                  const o = hofOutlook(c.score);
                  return (
                    <Fragment key={c.id}><tr className={phone ? "has-note" : undefined}>
                      <td className="l"><Who id={c.id} name={c.name} /> <span className="faint small">{c.pos}</span></td>
                      {!phone && <td className="l small" style={{ whiteSpace: "normal" }}>{careerLine(c.totals, c.pos)}<div className="xs muted">{trophyLine(c.totals)}</div></td>}
                      <td>{c.eligible}</td>
                      <td className="l"><span className={`badge ${o.tone}`}>{o.label}</span></td>
                    </tr>{phone && <tr className="note-row"><td colSpan={3}><div>{careerLine(c.totals, c.pos)}. <span className="muted">{trophyLine(c.totals)}</span></div></td></tr>}</Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  );
}

/** A player's name: a link to his profile, or plain for a real retiree (he has no profile in this league). */
function Who({ id, name }: { id: number; name: string }) {
  return isRealRetiree(id) ? <span>{name}</span> : <PlayerLink id={id} name={name} />;
}
