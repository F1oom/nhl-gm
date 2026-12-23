/**
 * You're out of a job: fired, your contract not renewed, or you resigned.
 * Read the final review, then go through the job market: interview with the
 * clubs looking for a GM and take an offer. If nobody bites, the league's
 * weakest club will take a chance on you; or start a new career from scratch.
 */
import { useEffect } from "react";
import { leagueDate, LATEST } from "../data/leagueData.ts";
import { flushSave } from "./saveStore.ts";
import { useGm, usePlayerPool } from "./store.ts";
import { teamByTri } from "./league.ts";
import { openMarket, findOpenings, myReputation } from "./careerOffice.ts";
import { seasonLabel } from "./kit.tsx";
import { fmtDelta } from "./OwnerPage.tsx";
import { useNav, skipMenuOnce } from "./nav.ts";
import JobMarket from "./JobMarket.tsx";

export default function FiredScreen() {
  const fired = useGm((s) => s.owner.fired)!;
  const market = useGm((s) => s.career?.market);
  const resetFranchise = useGm((s) => s.resetFranchise);
  const acceptJob = useGm((s) => s.acceptJob);
  const setTeam = useGm((s) => s.setTeam);
  const go = useNav((s) => s.go);
  usePlayerPool();
  useEffect(() => { if (!market || market.reason === "approach") openMarket("fired"); }, [market]);
  const old = teamByTri(fired.team);
  const reason = market?.reason ?? "fired";
  const title = reason === "resigned" ? "You’ve resigned" : reason === "not renewed" ? "Your contract wasn’t renewed" : "You’ve been fired";
  const sub = reason === "resigned" ? `You’ve walked away from the ${old?.name ?? fired.team}.` : reason === "not renewed" ? `Your deal with the ${old?.name ?? fired.team} has run out, and the owner has decided not to renew it.` : fired.midSeason ? `Partway through the ${seasonLabel(fired.year)} season, the ${old?.name ?? fired.team} owner has decided to go in a different direction.` : `After the ${seasonLabel(fired.year)} season, the ${old?.name ?? fired.team} owner has decided to go in a different direction.`;
  // nobody wants you: the league's weakest club will take a chance
  const exhausted = !!market && market.openings.every((o) => market.interviews[o.tri] ? !market.interviews[o.tri].offer : true)
    && market.openings.every((o) => market.interviews[o.tri] || myReputation(useGm.getState()).score < 30);
  const lastChance = exhausted ? findOpenings(useGm.getState(), fired.team, 8).filter((o) => o.tier === "rebuild").slice(-1)[0] : undefined;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          <p className="sub">{sub}</p>
        </div>
      </div>

      {fired.outcomes.length > 0 && (
        <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
          <h2 style={{ marginBottom: "var(--sp-2)" }}>The final review</h2>
          <p className="muted" style={{ marginBottom: "var(--sp-3)" }}>{fired.verdict} Trust {fired.trustAfter < fired.trustBefore ? "fell" : "went"} from {fired.trustBefore} to {fired.trustAfter}.</p>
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
      )}

      <JobMarket />

      {lastChance && (
        <div className="callout" style={{ marginBottom: "var(--sp-4)" }}>
          No offers yet, but the {teamByTri(lastChance.tri)?.name} will give you a chance: a two-year deal to lead their rebuild, with a short leash.
          <div style={{ marginTop: "var(--sp-2)" }}><button className="btn btn-primary btn-sm" onClick={() => { acceptJob({ tri: lastChance.tri, years: 2, salary: 1_200_000, trust: 45, mandate: "rebuild", note: "The owner wants a rebuild." }); go("owner"); }}>Take it</button></div>
        </div>
      )}

      <div className="row-wrap">
        <button className="btn btn-quiet" onClick={() => {
          if (!confirm("Start a new career? This wipes the league back to the first season.")) return;
          resetFranchise(); setTeam(""); go("team");
          if (leagueDate() !== LATEST) { skipMenuOnce(); void flushSave().then(() => location.reload()); } // a fresh start gets today's rosters
        }}>Start a new career from scratch</button>
      </div>
    </div>
  );
}
