/**
 * The season in review: your club's year in numbers against what was
 * expected, the story of it from what actually happened, your leaders and
 * honours, awards night, the league's year, and the way through the offseason.
 */
import { signed } from "./format.ts";
import { useGm } from "./store.ts";
import { teamByTri } from "./league.ts";
import { getSeason, useSeasonTick } from "./season/seasonSession.ts";
import { buildReview, offseasonSteps, seasonAwards, startOffseason, resultOf } from "./reviewOffice.ts";
import { oddsText } from "../engine/preview.ts";
import { useNav, type View } from "./nav.ts";
import AwardsNight from "./AwardsNight.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLogo from "./TeamLogo.tsx";
import TeamLink from "./TeamLink.tsx";
import { BackupNudge } from "./BackupPanel.tsx";
import { PageHead, seasonLabel } from "./kit.tsx";

export default function SeasonReview() {
  useSeasonTick((t) => t.n);
  const gm = useGm();
  const go = useNav((s) => s.go);
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const you = gm.teamTri;
  if (!you) return null;
  if (season.phase !== "complete") {
    return <><PageHead title="Season review" /><section className="sheet"><div className="empty">The review is written when the season ends: after the Stanley Cup is handed out.</div></section></>;
  }
  const rv = buildReview(season, gm)!;
  const awards = seasonAwards(season, gm);
  const steps = offseasonSteps(season, gm);
  const offseason = !!gm.draft || !!gm.fa;
  const diff = rv.projected != null ? rv.record.pts - rv.projected : null;
  const champ = season.playoffs?.champion;
  const cupWin = rv.result === "Won the Stanley Cup";
  return (
    <>
      <PageHead title={`${seasonLabel(rv.year)} in review`} sub={`The ${teamByTri(you)?.name}' year, and what comes next.`}
        actions={!offseason ? <button className="btn btn-primary" onClick={() => { startOffseason(season); go("draft"); }}>Start the offseason</button> : undefined} />

      <section className={`sheet sheet-pad review-hero ${cupWin ? "cup" : ""}`}>
        <TeamLogo tri={you} size={72} />
        <div className="review-hero-main">
          <h2>{rv.result}</h2>
          <p className="muted">{rv.record.w}-{rv.record.l}-{rv.record.otl}, {rv.record.pts} points: {ord(rv.divRank)} in the {teamByTri(you)?.division}, {ord(rv.leagueRank)} in the league.</p>
        </div>
        <div className="review-figs">
          <div><span className="k">Points</span><span className="v">{rv.record.pts}</span>{diff != null && <span className={`s ${diff >= 0 ? "good-t" : "bad-t"}`}>{signed(diff)} on the projection</span>}</div>
          <div><span className="k">Goals</span><span className="v">{rv.record.gf}-{rv.record.ga}</span><span className="s dim">{signed(rv.record.gf - rv.record.ga)}</span></div>
          {rv.cupOdds != null && <div><span className="k">Preseason odds</span><span className="v">{oddsText(rv.cupOdds)}</span><span className="s dim">to win the Cup</span></div>}
        </div>
      </section>

      <div className="cols cols-main" style={{ marginTop: "var(--sp-4)" }}>
        <section className="sheet">
          <div className="sheet-head"><h2>How it went</h2><span className="note">{rv.story.length} moments</span><div className="tools"><button type="button" className="btn btn-sm" onClick={() => useNav.getState().openBook(season.year)}>Open the yearbook</button></div></div>
          {rv.story.length === 0 ? <div className="empty">A quiet year.</div> : (
            <ol className="review-story">{rv.story.map((s, i) => (
              <li key={i} className={s.tone ?? ""}>
                <span className="when">{s.when}</span>
                <div><strong>{s.title}</strong><p className="small muted">{s.text}</p></div>
              </li>
            ))}</ol>
          )}
        </section>
        <div className="stack">
          <section className="sheet">
            <div className="sheet-head"><h2>Your leaders</h2></div>
            <table className="tbl compact review-leaders"><tbody>
              {rv.leaders.points.map((x, i) => <tr key={x.id}><td className="l">{i === 0 ? <strong>Points</strong> : ""}</td><td className="l"><PlayerLink id={x.id} name={x.name} /></td><td className="small">{x.line}</td></tr>)}
              {rv.leaders.goalie && <tr><td className="l"><strong>In goal</strong></td><td className="l"><PlayerLink id={rv.leaders.goalie.id} name={rv.leaders.goalie.name} /></td><td className="small">{rv.leaders.goalie.line}</td></tr>}
              {rv.leaders.rookie && <tr><td className="l"><strong>Top rookie</strong></td><td className="l"><PlayerLink id={rv.leaders.rookie.id} name={rv.leaders.rookie.name} /></td><td className="small">{rv.leaders.rookie.line}</td></tr>}
              {rv.leaders.plusMinus && <tr><td className="l"><strong>Plus-minus</strong></td><td className="l"><PlayerLink id={rv.leaders.plusMinus.id} name={rv.leaders.plusMinus.name} /></td><td className="small">{rv.leaders.plusMinus.line}</td></tr>}
            </tbody></table>
          </section>
          <section className="sheet">
            <div className="sheet-head"><h2>Honours</h2></div>
            {rv.honours.length ? <ul className="review-list">{rv.honours.map((h) => <li key={h}>{h}</li>)}</ul> : <div className="empty">None of your players won or was a finalist for an award.</div>}
          </section>
          <section className="sheet">
            <div className="sheet-head"><h2>Around the league</h2></div>
            <div className="sheet-body small">
              {champ && <p><strong>Stanley Cup:</strong> <TeamLink tri={champ} label={teamByTri(champ)?.name} />{awards?.connSmythe ? <>, with {awards.connSmythe.name} the Conn Smythe winner</> : null}.</p>}
              {awards?.hart && <p style={{ marginTop: 4 }}><strong>Hart:</strong> {awards.hart.name} ({teamByTri(awards.hart.team)?.short})</p>}
              {awards && <p style={{ marginTop: 4 }}><strong>Presidents' Trophy:</strong> {teamByTri(awards.presidentsTeam)?.name}</p>}
              {gm.preview?.year === season.year && gm.preview.mag && (() => { const fav = Object.values(gm.preview.mag.teams).sort((a, b) => b.cup - a.cup)[0]; return <p style={{ marginTop: 4 }}><strong>Preseason favourites:</strong> the {teamByTri(fav.tri)?.name}, who {(() => { const r = resultOf(season, fav.tri); return r.charAt(0).toLowerCase() + r.slice(1); })()}. <button className="linkish" onClick={() => go("preview")}>How the preview held up</button></p>; })()}
            </div>
          </section>
        </div>
      </div>

      <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
        <div className="sheet-head"><h2>From here</h2><span className="note">{offseason ? "the offseason is under way" : "the offseason starts when you’re ready"}</span></div>
        <ol className="review-steps">{steps.map((s) => (
          <li key={s.key} className={s.state}>
            <span className="dotmark" aria-hidden>{s.state === "done" ? "✓" : ""}</span>
            <div className="grow"><strong>{s.label}</strong><p className="small muted">{s.detail}</p></div>
            {s.state === "now" && (s.key === "draft" && !offseason
              ? <button className="btn btn-primary btn-sm" onClick={() => { startOffseason(season); go("draft"); }}>Start the offseason</button>
              : s.view ? <button className="btn btn-primary btn-sm" onClick={() => go(s.view as View)}>Go</button> : null)}
            {s.state === "done" && s.view && s.key === "owner" && <button className="btn btn-sm btn-quiet" onClick={() => go("owner")}>Read it</button>}
          </li>
        ))}</ol>
        <BackupNudge />
      </section>

      {awards && (
        <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
          <div className="sheet-head"><h2>Awards night</h2></div>
          <div className="sheet-pad"><AwardsNight awards={awards} you={you} /></div>
        </section>
      )}
    </>
  );
}

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
