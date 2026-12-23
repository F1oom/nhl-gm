/**
 * The owner's office: how much the owner trusts you, this season's goals and
 * how you're tracking against them, and every season-end review so far.
 */
import { signed } from "./format.ts";
import { useEffect } from "react";
import { useGm, usePlayerPool } from "./store.ts";
import { teamByTri } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { ensureOwnerGoals, liveState } from "./ownerOffice.ts";
import { ownerLossScale } from "../engine/difficulty.ts";
import { goalStatus, goalStakes, jobStatus, TIER_LABEL, HOT_SEAT, FIRED_BELOW, type GoalStatus, type OwnerReview } from "../engine/owner.ts";
import { PageHead, Sheet, Meter, seasonLabel } from "./kit.tsx";
import TeamLink from "./TeamLink.tsx";
import { fanLabel, promiseStakes } from "../engine/press.ts";

const TONE: Record<GoalStatus, string> = { met: "good", "on track": "good", "at risk": "warn", missed: "bad", pending: "" };

export default function OwnerPage() {
  const tri = useGm((s) => s.teamTri);
  const owner = useGm((s) => s.owner);
  const fans = useGm((s) => s.fans);
  const lossScale = ownerLossScale(useGm((s) => s.difficulty?.owner ?? "normal"));
  const promise = useGm((s) => s.press?.promise);
  const seasonYear = useGm((s) => s.seasonYear);
  const offseason = useGm((s) => !!s.draft || !!s.fa);
  usePlayerPool(); // re-render when rosters / payroll change
  useEffect(() => { ensureOwnerGoals(); }, [tri, seasonYear, offseason]);

  if (!tri) return <PageHead title="Owner" sub="Pick a team on Roster & Lines first." />;
  const team = teamByTri(tri);
  const season = peekSeason();
  const live = liveState(season);
  const goals = owner.goals && owner.goals.team === tri ? owner.goals : null;
  const status = jobStatus(owner.trust);
  const myReviews = owner.reviews.slice().reverse();
  const tenure = owner.reviews.filter((r) => r.team === tri).length;
  const lastReview = myReviews.find((r) => r.team === tri);
  const goalsAreLastSeason = goals && goals.year !== seasonYear;

  return (
    <>
      <PageHead
        title="Owner"
        sub={goals
          ? <>The owner sees the {team?.short} as {TIER_LABEL[goals.tier]} and has set goals to match.</>
          : offseason || season?.phase === "complete" ? "Next season’s goals are set when it opens." : "The owner hasn’t set goals yet."}
      />

      <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          <div className="stat"><div className="v">{owner.trust}</div><div className="k">owner’s trust, out of 100</div></div>
          <div className="stat"><div className={`v ${status.tone ? `${status.tone}-t` : ""}`}>{status.label}</div><div className="k">job security</div></div>
          <div className="stat"><div className="v">{tenure === 0 ? "1st" : tenure}</div><div className="k">{tenure === 0 ? "season on the job" : `season${tenure === 1 ? "" : "s"} completed here`}</div></div>
          {lastReview && <div className="stat"><div className={`v ${lastReview.trustAfter >= lastReview.trustBefore ? "good-t" : "bad-t"}`}>{fmtDelta(lastReview.trustAfter - lastReview.trustBefore)}</div><div className="k">trust at the {seasonLabel(lastReview.year)} review</div></div>}
        </div>
        <Meter pct={owner.trust} over={owner.trust < HOT_SEAT} />
        <p className="small muted" style={{ marginTop: "var(--sp-2)" }}>
          Goals met at the end of the season build trust; goals missed cost it. Below {HOT_SEAT} you’re on the hot seat. Finish a season below {FIRED_BELOW} and you’re fired.
        </p>
      </section>

      <div className="stack">
        <Sheet title={goals ? `${seasonLabel(goals.year)} goals` : "Season goals"} note={goalsAreLastSeason ? "Last season’s goals. New ones come when the next season opens." : undefined} pad={false}>
          {!goals ? <div className="empty">{offseason ? "The owner will set goals once the new season opens." : "Goals are set when the season opens."}</div> : (
            <table className="tbl">
              <thead><tr><th className="l">Goal</th><th className="l">Status</th><th className="l">Progress</th><th title="Trust gained if met / lost if missed">Stakes</th></tr></thead>
              <tbody>
                {goals.goals.map((g) => {
                  const done = myReviews.find((r) => r.year === goals.year && r.team === goals.team)?.outcomes.find((o) => o.text === g.text);
                  const st = done ? { status: (done.met ? "met" : "missed") as GoalStatus, note: done.detail } : live ? goalStatus(g, live) : { status: "pending" as GoalStatus, note: "" };
                  const stakes = goalStakes(g, lossScale);
                  return (
                    <tr key={g.text}>
                      <td className="l strong" style={{ whiteSpace: "normal" }}>{g.text}</td>
                      <td className="l"><span className={`badge ${TONE[st.status]}`}>{cap(st.status)}</span></td>
                      <td className="l dim" style={{ whiteSpace: "normal" }}>{st.note}</td>
                      <td className="dim small">{done ? <span className={done.delta >= 0 ? "good-t" : "bad-t"}>{fmtDelta(done.delta)}</span> : <>+{stakes.win} / {stakes.upTo && "up to "}{signed(stakes.loss)}</>}</td>
                    </tr>
                  );
                })}
                {(() => {
                  const review = myReviews.find((r) => r.year === goals.year && r.team === goals.team);
                  const extra = (text: string, live: { status: GoalStatus; note: string }, stakes: string) => {
                    const done = review?.outcomes.find((o) => o.text === text);
                    const st = done ? { status: (done.met ? "met" : "missed") as GoalStatus, note: done.detail } : live;
                    return (
                      <tr key={text}>
                        <td className="l strong" style={{ whiteSpace: "normal" }}>{text}</td>
                        <td className="l"><span className={`badge ${TONE[st.status]}`}>{cap(st.status)}</span></td>
                        <td className="l dim" style={{ whiteSpace: "normal" }}>{st.note}</td>
                        <td className="dim small">{done ? <span className={done.delta >= 0 ? "good-t" : "bad-t"}>{fmtDelta(done.delta)}</span> : stakes.replace(/-(?=\d)/g, "−")}</td>
                      </tr>
                    );
                  };
                  const fv = fans && fans.year === goals.year ? Math.round(fans.value) : null;
                  const pr = promise && promise.year === goals.year ? promise : null;
                  const ps = pr && promiseStakes(pr.kind, lossScale);
                  return <>
                    {fv != null && extra("Keep the fans on side", { status: fv >= 50 ? "on track" : "at risk", note: `Fan mood ${fv} (${fanLabel(fv).toLowerCase()})` }, "up to +6 / −6")}
                    {pr && extra(pr.kind === "cup" ? "Deliver the Cup you promised" : "Make the playoffs, as you guaranteed", { status: live?.madePlayoffs || live?.inPlayoffSpot ? "on track" : "at risk", note: "You promised it on media day" }, `+${ps!.win} / ${ps!.worst !== ps!.loss ? "up to " : ""}${ps!.worst}`)}
                  </>;
                })()}
              </tbody>
            </table>
          )}
        </Sheet>

        <Sheet title="Career reviews" note={myReviews.length ? `${myReviews.length} season${myReviews.length === 1 ? "" : "s"}` : undefined} pad={false}>
          {myReviews.length === 0 ? <div className="empty">Your first review comes at the end of the season.</div> : (
            <div className="list" style={{ padding: "0 var(--edge)" }}>
              {myReviews.map((r) => <ReviewRow key={`${r.team}-${r.year}`} r={r} />)}
            </div>
          )}
        </Sheet>
      </div>
    </>
  );
}

function ReviewRow({ r }: { r: OwnerReview }) {
  const d = r.trustAfter - r.trustBefore;
  return (
    <div style={{ padding: "var(--sp-2) 0" }}>
      <div className="row">
        <strong>{seasonLabel(r.year)}</strong>
        <TeamLink tri={r.team} />
        <span className="spacer" />
        <span className={`small ${d >= 0 ? "good-t" : "bad-t"}`}>{fmtDelta(d)} trust, to {r.trustAfter}</span>
      </div>
      <div className="small muted">{r.verdict}</div>
      <div className="small" style={{ marginTop: 2 }}>
        {r.outcomes.map((o) => <div key={o.text}><span className={o.met ? "good-t" : "bad-t"}>{o.met ? "Met" : "Missed"}</span>: {o.text} <span className="faint">({o.detail})</span></div>)}
        {r.cupBonus > 0 && <div className="good-t">Stanley Cup bonus {fmtDelta(r.cupBonus)}</div>}
      </div>
    </div>
  );
}

export const fmtDelta = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "±0");
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
