/**
 * The job market: clubs looking for a GM, what each wants and where it
 * stands, an interview (the plan, the coach, the club's big question), and
 * the offer if they want you.
 */
import { useState } from "react";
import { useGm } from "./store.ts";
import { teamByTri } from "./league.ts";
import { myReputation } from "./careerOffice.ts";
import { interviewFor, interviewVerdict, interest, MANDATE_TEXT, WANTS, type Opening } from "../engine/career.ts";
import { formatCap } from "../engine/contracts.ts";
import TeamLink from "./TeamLink.tsx";
import { useNav } from "./nav.ts";

const TIER_TEXT = { contender: "Contender", playoff: "Playoff team", bubble: "Bubble team", rebuild: "Rebuilding" } as const;
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const short = (tri: string) => teamByTri(tri)?.short ?? tri;

export default function JobMarket() {
  const gm = useGm();
  const market = gm.career?.market;
  const rep = myReputation(gm);
  if (!market) return null;
  return (
    <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
      <div className="sheet-head">
        <h2>{market.reason === "approach" ? "Clubs asking to interview you" : "Clubs looking for a GM"}</h2>
        <span className="note">Your reputation: {rep.score}, {rep.label.toLowerCase()}</span>
      </div>
      <div className="list" style={{ padding: "0 var(--sp-4)" }}>
        {market.openings.map((o) => <Job key={o.tri} o={o} rep={rep.score} />)}
      </div>
    </section>
  );
}

function Job({ o, rep }: { o: Opening; rep: number }) {
  const gm = useGm();
  const go = useNav((s) => s.go);
  const it = gm.career.market?.interviews[o.tri];
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const qs = interviewFor(o, short);
  const mood = interest(o, rep);
  const name = teamByTri(o.tri)?.name ?? o.tri;
  return (
    <div style={{ padding: "var(--sp-3) 0" }}>
      <div className="row" style={{ gap: "var(--sp-2)", flexWrap: "wrap", alignItems: "center" }}>
        <TeamLink tri={o.tri} label={<strong>{name}</strong>} />
        <span className="badge">{TIER_TEXT[o.tier]}</span>
        <span className="badge accent">{MANDATE_TEXT[o.mandate]}</span>
        <span className={`badge ${mood === "keen" ? "good" : mood === "interview" ? "warn" : "bad"}`}>{mood === "keen" ? "Keen on you" : mood === "interview" ? "Will interview" : "Not interested"}</span>
      </div>
      <p className="small muted" style={{ margin: "4px 0" }}>How it came open: {o.why}.</p>
      <p className="small" style={{ margin: "4px 0" }}>
        Roster {ordinal(o.rank)} of 32 · {o.capRoom > 0 ? `${formatCap(o.capRoom)} in cap space` : "over the cap"} · coach rated {o.coachRating} · prospect pool {ordinal(o.pipelineRank)}{o.star ? ` · best player ${o.star.name}${o.star.expiring ? " (contract up)" : ""}` : ""}.
        <span className="faint"> They want a GM with a reputation around {WANTS[o.tier]}.</span>
      </p>
      {it ? (
        it.offer ? (
          <div className="callout" style={{ marginTop: "var(--sp-2)" }}>
            <strong>Offer:</strong> {it.offer.years} years at {formatCap(it.offer.salary)} a season. {it.offer.note} You'd start with the owner's trust at {it.offer.trust}.
            {it.feedback.length ? <div className="small muted">{it.feedback.join(" ")}</div> : null}
            <div className="row-wrap" style={{ marginTop: "var(--sp-2)" }}>
              <button className="btn btn-primary btn-sm" onClick={() => { gm.acceptJob(it.offer!); go("owner"); }}>Accept: become the {short(o.tri)} GM</button>
              <button className="btn btn-sm btn-quiet" onClick={() => gm.recordInterview(o.tri, { ...it, offer: null, declined: true })}>Turn it down</button>
            </div>
          </div>
        ) : <p className="small bad-t">{it.declined ? "You turned the job down." : `No offer. ${it.feedback.join(" ") || "They went another way."}`}</p>
      ) : mood === "cold" ? <p className="small faint">They're looking for someone with more of a track record.</p> : !open ? (
        <button className="btn btn-sm" onClick={() => setOpen(true)}>Interview</button>
      ) : (
        <div style={{ display: "grid", gap: "var(--sp-2)", marginTop: "var(--sp-2)" }}>
          {qs.map((q, qi) => (
            <fieldset key={q.id} style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="small strong">{q.q}</legend>
              {q.a.map((a, ai) => (
                <label key={ai} className="small row" style={{ gap: 6, padding: "2px 0", cursor: "pointer" }}>
                  <input type="radio" name={`${o.tri}-${q.id}`} checked={answers[qi] === ai} onChange={() => { const n = [...answers]; n[qi] = ai; setAnswers(n); }} />{a}
                </label>
              ))}
            </fieldset>
          ))}
          <div><button className="btn btn-primary btn-sm" disabled={qs.some((_, i) => answers[i] == null)}
            onClick={() => { const v = interviewVerdict(o, qs, answers, rep, gm.seasonYear * 31 + o.rank); gm.recordInterview(o.tri, { answers, offer: v.offer, feedback: v.feedback }); }}>Finish the interview</button></div>
        </div>
      )}
    </div>
  );
}
