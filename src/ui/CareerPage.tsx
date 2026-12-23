/**
 * Your career as a GM: your reputation and what's behind it, your contract,
 * every season you've run a club, how each job ended, and the job market when
 * other clubs come calling. You can resign once a season is over.
 */
import { useEffect } from "react";
import { useGm } from "./store.ts";
import { teamByTri } from "./league.ts";
import { careerSeasons, myReputation, stayPut, openMarket, ensureDeal } from "./careerOffice.ts";
import { formatCap } from "../engine/contracts.ts";
import { peekSeason } from "./season/seasonSession.ts";
import JobMarket from "./JobMarket.tsx";
import { milestones } from "./milestones.ts";
import TeamLink from "./TeamLink.tsx";
import { PageHead, seasonLabel } from "./kit.tsx";

const HOW = { fired: "Fired", resigned: "Resigned", approach: "Hired away", "hired away": "Hired away", "not renewed": "Contract not renewed" } as const;

export default function CareerPage() {
  useEffect(() => ensureDeal(), []);
  const gm = useGm();
  const seasons = careerSeasons(gm);
  const rep = myReputation(gm);
  const deal = gm.career?.deal;
  const market = gm.career?.market;
  const season = peekSeason();
  const between = !!gm.draft || !!gm.fa || season?.phase === "complete";
  const cups = seasons.filter((s) => s.cup).length;
  const marks = milestones(gm);
  const earned = marks.filter((m) => m.earned).sort((a, b) => a.earned!.year - b.earned!.year);
  const open = marks.filter((m) => !m.earned);
  const tot = seasons.reduce((a, s) => ({ w: a.w + s.w, l: a.l + s.l, otl: a.otl + s.otl, rounds: a.rounds + s.rounds, po: a.po + (s.madePlayoffs ? 1 : 0) }), { w: 0, l: 0, otl: 0, rounds: 0, po: 0 });

  return (
    <>
      <PageHead title="Your career" sub={`${seasons.length} season${seasons.length === 1 ? "" : "s"} as a GM${gm.teamTri ? `, now with the ${teamByTri(gm.teamTri)?.name}` : ""}.`} />
      {market?.reason === "approach" && (
        <div className="callout" style={{ marginBottom: "var(--sp-3)" }}>
          Other clubs want to talk to you. Interview if you like; take an offer and you leave the {teamByTri(gm.teamTri ?? "")?.short}. <button className="btn btn-sm btn-quiet" onClick={stayPut}>Stay put (the owner will notice)</button>
        </div>
      )}
      {market && market.reason === "approach" && <JobMarket />}

      <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="stats">
          <div className="stat"><div className="v">{rep.score}</div><div className="k">reputation: {rep.label.toLowerCase()}</div></div>
          <div className="stat"><div className="v">{tot.w}-{tot.l}-{tot.otl}</div><div className="k">career record</div></div>
          <div className="stat"><div className="v">{tot.po}</div><div className="k">playoff trips, {tot.rounds} series won</div></div>
          <div className="stat"><div className="v">{cups}</div><div className="k">Stanley Cup{cups === 1 ? "" : "s"}</div></div>
        </div>
        <p className="small muted" style={{ marginTop: "var(--sp-3)" }}>Behind the reputation: {rep.why.join("; ")}. Clubs hire to their situation: a contender wants a proven winner, a rebuilding club will take a chance on someone unproven.</p>
        {deal && gm.teamTri && (
          <p className="small" style={{ marginTop: "var(--sp-2)" }}>
            <span className="muted">Your contract:</span> {formatCap(deal.salary)} a season, {deal.years} season{deal.years === 1 ? "" : "s"} left (signed {seasonLabel(deal.since)}). When it’s up, the owner decides whether to extend you.
            {" "}{between && !market && <button className="btn btn-sm btn-quiet" onClick={() => { if (window.confirm("Resign? You’ll leave the club and go on the job market, and walking away dents your reputation.")) { useGm.getState().resign(); openMarket("resigned"); } }}>Resign</button>}
          </p>
        )}
      </section>

      <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="sheet-head"><h2>Milestones</h2><span className="note">{earned.length} of {marks.length} earned</span></div>
        <table className="tbl compact">
          <thead><tr><th className="l">Milestone</th><th className="l">What it takes</th><th className="l">Earned</th></tr></thead>
          <tbody>
            {[...earned, ...open].map((m) => (
              <tr key={m.id} className={m.earned ? undefined : "dim"}>
                <td className="l strong">{m.title}</td>
                <td className="l small wrap">{m.how}</td>
                <td className="l small wrap">{m.earned
                  ? <>{seasonLabel(m.earned.year)}, <TeamLink tri={m.earned.team} />: {m.earned.note}</>
                  : m.progress ? `${m.progress.have} of ${m.progress.need}` : "Not yet"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="sheet-head"><h2>Season by season</h2></div>
        {seasons.length === 0 ? <div className="empty">Your first season is under way.</div> : (
          <table className="tbl compact">
            <thead><tr><th className="l">Season</th><th className="l">Club</th><th>W</th><th>L</th><th>OTL</th><th>PTS</th><th className="l">Playoffs</th><th title="The owner’s goals met">Goals</th><th>Trust</th></tr></thead>
            <tbody>
              {[...seasons].reverse().map((s) => (
                <tr key={`${s.year}-${s.team}`} className={s.cup ? "marked" : undefined}>
                  <td className="l">{seasonLabel(s.year)}</td><td className="l"><TeamLink tri={s.team} /></td><td>{s.w}</td><td>{s.l}</td><td>{s.otl}</td><td className="strong">{s.pts}</td>
                  <td className="l small">{s.cup ? "Won the Stanley Cup" : s.madePlayoffs ? (s.rounds ? `Won ${s.rounds} round${s.rounds > 1 ? "s" : ""}` : "Out in the first round") : "Missed"}</td>
                  <td>{s.goals ? `${s.goalsMet}/${s.goals}` : "-"}</td>
                  <td className={s.fired ? "bad-t" : undefined}>{s.trustAfter}{s.fired ? " (fired)" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="sheet">
        <div className="sheet-head"><h2>Jobs</h2></div>
        <table className="tbl compact">
          <tbody>
            {gm.owner.jobs.map((j, i) => {
              const left = gm.career?.departures.find((d) => d.team === j.team && d.year >= j.year);
              return (
                <tr key={i}><td className="l"><TeamLink tri={j.team} /></td><td className="l small">From {seasonLabel(j.year)}</td><td className="l small">{left ? `${HOW[left.how]} after ${seasonLabel(left.year)}` : j.team === gm.teamTri ? "Current job" : ""}</td></tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
