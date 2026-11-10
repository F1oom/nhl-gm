/**
 * The owner has let you go. Read the review, then take a job with one of the
 * clubs looking for a GM, or start a new career from scratch.
 */
import { useGm, usePlayerPool } from "./store.ts";
import { teamByTri } from "./league.ts";
import { jobOpenings } from "./ownerOffice.ts";
import { seasonLabel } from "./kit.tsx";
import { fmtDelta } from "./OwnerPage.tsx";
import { useNav } from "./nav.ts";

export default function FiredScreen() {
  const fired = useGm((s) => s.owner.fired)!;
  const takeJob = useGm((s) => s.takeJob);
  const resetFranchise = useGm((s) => s.resetFranchise);
  const setTeam = useGm((s) => s.setTeam);
  const go = useNav((s) => s.go);
  usePlayerPool();
  const old = teamByTri(fired.team);
  const openings = jobOpenings(fired.team);

  return (
    <div style={{ maxWidth: 720 }}>
      <div className="page-head">
        <div>
          <h1>You've been fired</h1>
          <p className="sub">After the {seasonLabel(fired.year)} season, the {old?.name ?? fired.team} owner has decided to go in a different direction.</p>
        </div>
      </div>

      <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
        <h2 style={{ marginBottom: "var(--sp-2)" }}>The final review</h2>
        <p className="muted" style={{ marginBottom: "var(--sp-3)" }}>{fired.verdict} Trust fell from {fired.trustBefore} to {fired.trustAfter}.</p>
        {fired.outcomes.map((o) => (
          <div key={o.text} className="row" style={{ padding: "4px 0", borderTop: "1px solid var(--rule)" }}>
            <span className={`badge ${o.met ? "good" : "bad"}`}>{o.met ? "Met" : "Missed"}</span>
            <span>{o.text}</span>
            <span className="faint small">{o.detail}</span>
            <span className="spacer" />
            <span className={`small ${o.delta >= 0 ? "good-t" : "bad-t"}`}>{fmtDelta(o.delta)}</span>
          </div>
        ))}
      </section>

      <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="sheet-head"><h2>Clubs looking for a GM</h2><span className="note">They're rebuilding, and willing to give you a fresh start.</span></div>
        <table className="tbl">
          <tbody>
            {openings.map((tri) => (
              <tr key={tri}>
                <td className="l strong">{teamByTri(tri)?.name ?? tri}</td>
                <td><button className="btn btn-sm btn-primary" onClick={() => { takeJob(tri); go("owner"); }}>Take the job</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="row-wrap">
        <button className="btn btn-quiet" onClick={() => {
          if (!confirm("Start a new career? This wipes the league back to the first season.")) return;
          resetFranchise(); setTeam(""); go("team");
        }}>Start a new career from scratch</button>
      </div>
    </div>
  );
}
