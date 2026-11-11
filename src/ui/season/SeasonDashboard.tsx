import { useEffect, useMemo, useReducer } from "react";
import leagueData from "../../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../../engine/roster.ts";
import { simDay, simRegularSeason, currentDay, activeInjuries, type Season } from "../../engine/season/season.ts";
import { getSeason, newSeason as freshSeason, simWith } from "./seasonSession.ts";
import { simPlayoffRound, simPlayoffs, simPlayoffDay } from "../../engine/season/playoffs.ts";
import { rank, conferenceField } from "../../engine/season/standings.ts";
import StandingsTable from "./StandingsTable.tsx";
import Leaders from "./Leaders.tsx";
import PlayoffBracket from "./PlayoffBracket.tsx";
import { useGm, usePlayerPool, capUsedFor, type TeamSeasonLine } from "../store.ts";
import { allPlayers } from "../league.ts";
import { capForYear, formatCap, DATA_SEASON, OPENING_GRACE } from "../../engine/contracts.ts";
import { seasonCalendar, fmtDay } from "../../engine/season/calendar.ts";
import { baseDraftOrder } from "../../engine/offseason/draft.ts";
import { computeAwards, computeConnSmythe } from "../../engine/season/awards.ts";
import { awardContext } from "../awardsOffice.ts";
import AwardsNight from "../AwardsNight.tsx";
import { breakStop, breakInfo } from "../breakOffice.ts";
import { deadlineStop } from "../deskOffice.ts";
import PlayerLink from "../PlayerLink.tsx";
import { PageHead, Sheet, seasonLabel } from "../kit.tsx";
import TeamLink from "../TeamLink.tsx";
import { useNav } from "../nav.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const DIVISIONS = ["Metropolitan", "Atlantic", "Central", "Pacific"];
const shortName = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri)?.short ?? tri;

export default function SeasonDashboard() {
  const [, force] = useReducer((x) => x + 1, 0);
  const seasonYear = useGm((s) => s.seasonYear);
  const seasonEpoch = useGm((s) => s.seasonEpoch);
  const enterOffseason = useGm((s) => s.enterOffseason);
  const deadline = useGm((s) => s.tradeDeadline);
  const myTeam = useGm((s) => s.teamTri);
  const recordSeason = useGm((s) => s.recordSeason);
  const recordCareers = useGm((s) => s.recordCareers);
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const draftIncomplete = useGm((s) => !!s.draft && s.draft.onClock < s.draft.order.length);
  const pool = usePlayerPool();
  const assignments = useGm((s) => s.assignments);
  const deadCap = useGm((s) => s.deadCap);
  const capReport = useGm((s) => s.capReport);
  const transactions = useGm((s) => s.transactions);
  const go = useNav((s) => s.go);
  const ownerReview = useGm((s) => s.owner.reviews.find((r) => r.year === seasonYear && r.team === s.teamTri));
  const season = getSeason(seasonEpoch, seasonYear);
  // Opening night requires a cap-compliant roster.
  const cap = capForYear(seasonYear);
  const myCap = myTeam ? capUsedFor(myTeam, allPlayers(pool), assignments, myTeam, deadCap) : 0;
  // real rosters get a little leeway in the season they were pulled (see OPENING_GRACE)
  const overCapAtOpening = !!myTeam && season.phase === "regular" && season.nextGame === 0 && myCap > cap + (seasonYear === DATA_SEASON ? OPENING_GRACE : 0);
  const deadlineDay = seasonCalendar(season.year).deadline;
  const deadlineRunThisYear = deadline.passed && deadline.year === seasonYear;

  // sync rosters/tactics, sim, run the deadline if passed, save, let the league move
  const run = (fn: (s: Season) => void) => { simWith(fn); force(); };
  const newSeason = () => { freshSeason(seasonEpoch, seasonYear); force(); };
  const goOffseason = () => {
    const worstFirst = rank(LEAGUE.teams.map((t) => t.tri), season.records).reverse();
    const base = baseDraftOrder(worstFirst, season.playoffs); // non-playoff teams, then by playoff exit
    enterOffseason(base.order, base.lotteryTeams);
  };

  // playoff-cut highlighting
  const clinch = new Set<string>();
  const wildcard = new Set<string>();
  if (season.records[LEAGUE.teams[0].tri].gp > 0) {
    for (const conf of ["Eastern", "Western"]) {
      const f = conferenceField(LEAGUE.teams, season.records, conf);
      [f[0].high, f[1].high, f[1].low, f[2].high, f[3].high, f[3].low].forEach((t) => clinch.add(t));
      [f[0].low, f[2].low].forEach((t) => wildcard.add(t));
    }
  }

  const day = currentDay(season);
  const phaseLabel = season.phase === "regular" ? `${fmtDay(season.year, day, true)} (${season.nextGame} of ${season.schedule.length} games played)` : season.phase === "playoffs" ? "playoffs" : "complete";
  const recent = season.schedule.slice(Math.max(0, season.nextGame - 8), season.nextGame).reverse();

  // this season's AI-to-AI trades (and last summer's), newest first
  const news = transactions.filter((t) => t.year === season.year || (t.phase === "offseason" && t.year === season.year - 1)).slice(-8).reverse();
  const injuries = activeInjuries(season);
  const myInjuries = myTeam ? injuries.filter((i) => i.team === myTeam) : [];
  const shownInjuries = [...myInjuries, ...injuries.filter((i) => i.team !== myTeam)].slice(0, 14);
  const injDay = currentDay(season);

  const complete = season.phase === "complete";
  const champion = season.playoffs?.champion ?? null;
  // awards night: voted once when the season ends (the record book keeps the result)
  const recorded = useGm((s) => s.history.find((h) => h.year === season.year)?.awards);
  const awards = useMemo(() => (!complete ? null : recorded ?? {
    ...computeAwards(season.playerStats, season.records, awardContext(season)),
    connSmythe: computeConnSmythe(season.playoffStats ?? {}, season.playoffs?.champion ?? null),
  }), [complete, season.year, recorded]); // eslint-disable-line react-hooks/exhaustive-deps
  const userResult = (() => {
    if (!myTeam || !complete) return "";
    if (champion === myTeam) return "Won the Stanley Cup";
    const po = season.playoffs;
    if (po) {
      for (let r = po.rounds.length - 1; r >= 0; r--) {
        const series = po.rounds[r].find((s) => s.high === myTeam || s.low === myTeam);
        if (series) return series.winner && series.winner !== myTeam ? `Lost in the ${po.roundNames[r]}` : `Reached the ${po.roundNames[r]}`;
      }
    }
    return "Missed the playoffs";
  })();

  useEffect(() => {
    if (complete && awards && champion) {
      // every club's line goes in the record book: its record and how far it went
      const teams: Record<string, TeamSeasonLine> = {};
      for (const t of LEAGUE.teams) {
        const r = season.records[t.tri];
        teams[t.tri] = { w: r.w, l: r.l, otl: r.otl, pts: r.pts, gf: r.gf, ga: r.ga };
      }
      const po = season.playoffs;
      po?.rounds.forEach((round, i) => round.forEach((s) => {
        if (!s.winner) return;
        const loser = s.winner === s.high ? s.low : s.high;
        const last = i === po.rounds.length - 1;
        teams[s.winner].rounds = (teams[s.winner].rounds ?? 0) + 1;
        if (last) { teams[s.winner].cup = true; teams[s.winner].po = "Won the Stanley Cup"; }
        teams[loser].po = `Lost in the ${po.roundNames[i]}`;
      }));
      recordSeason({ year: season.year, champion, userTeam: myTeam, userResult, awards, teams });
      recordCareers(season.year, season.playerStats); // the season goes into every player's career line
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, season.year]);

  // longer sims stop at the midseason break and on the morning of deadline day
  const nextStop = (s: typeof season) => { const a = breakStop(s), b = deadlineStop(s); const after = (x: number) => (x > currentDay(s) ? x : Infinity); return Math.min(after(a), after(b)); };
  const stopAt = nextStop(season);
  const stopLabel = stopAt === Infinity ? null : stopAt === deadlineStop(season) ? "deadline" : "break";
  const onDeadlineDay = season.phase === "regular" && day === deadlineStop(season);
  const deadlineNote = season.phase !== "regular" ? "" : deadlineRunThisYear ? " The trade deadline has passed." : ` Trade deadline ${fmtDay(season.year, deadlineDay, true)}, in ${Math.max(0, deadlineDay - day)} days.`;

  return (
    <>
      <PageHead
        title="Standings"
        sub={`${seasonLabel(season.year)} season, ${phaseLabel}.${deadlineNote}`}
        actions={<>
          {season.phase === "regular" && <>
            <button className="btn btn-primary" disabled={overCapAtOpening} onClick={() => run(simDay)}>Sim a day</button>
            {/* longer sims pause at the midseason break, so it happens before you play on */}
            <button className="btn" disabled={overCapAtOpening} onClick={() => run((s) => { const stop = Math.min(nextStop(s), currentDay(s) + 7); while (s.phase === "regular" && currentDay(s) < stop) simDay(s); })}>Sim a week</button>
            <button className="btn" disabled={overCapAtOpening} onClick={() => run((s) => { const stop = nextStop(s); while (s.phase === "regular" && currentDay(s) < stop) simDay(s); if (stop === Infinity) simRegularSeason(s); })}
              title={stopLabel ? `Stops at ${stopLabel === "deadline" ? "the trade deadline" : `the ${breakInfo(season.year).title}`}` : undefined}>{stopLabel === "deadline" ? "Sim to the deadline" : stopLabel === "break" ? "Sim to the break" : "Sim to playoffs"}</button>
          </>}
          {season.phase === "playoffs" && <>
            <button className="btn btn-primary" onClick={() => run((s) => simPlayoffDay(s))} title="One game in every series still alive">Sim a game</button>
            <button className="btn" onClick={() => run(simPlayoffRound)}>Sim the round</button>
            <button className="btn" onClick={() => run(simPlayoffs)}>Sim to the Cup</button>
          </>}
          {complete && !draftActive && !faActive && <button className="btn btn-primary" onClick={goOffseason}>Start the offseason</button>}
          <button className="btn btn-quiet" onClick={newSeason} title="Throw this season away and replay it from day one">Replay season</button>
        </>}
      />

      <div className="stack" style={{ marginBottom: "var(--sp-4)" }}>
        {onDeadlineDay && <div className="callout warn">It's deadline day: the phones are open until 3 p.m. ET. <button className="btn btn-sm btn-primary" style={{ marginLeft: 8 }} onClick={() => useNav.getState().go("deadline")}>Open the deadline desk</button> <span className="small muted">Simming on plays the rest of the day out for you.</span></div>}
        {(draftActive || faActive) && <div className="callout">The offseason is under way. Continue in {draftIncomplete ? "Draft & scouting" : "Free agency"}.</div>}
        {overCapAtOpening && (
          <div className="callout bad">
            <span><strong>You're {formatCap(myCap - cap)} over the {seasonLabel(season.year)} cap</strong> ({formatCap(myCap)} of {formatCap(cap)}). Every team must be under the cap by opening night. Trade salary, buy out a contract, or send players to the minors from Roster & lines.</span>
          </div>
        )}
        {capReport && capReport.year === season.year && capReport.released > 0 && season.nextGame === 0 && (
          <div className="callout"><span className="muted">To get under the {formatCap(cap)} cap, AI teams released {capReport.released} contract{capReport.released === 1 ? "" : "s"}. Clubs with room signed the best of them.</span></div>
        )}
        {complete && ownerReview && (
          <div className={`callout ${ownerReview.trustAfter >= ownerReview.trustBefore ? "good" : ownerReview.trustAfter < 40 ? "bad" : "warn"}`}>
            <span>
              <strong>The owner's review: {ownerReview.outcomes.filter((o) => o.met).length} of {ownerReview.outcomes.length} goals met.</strong>{" "}
              {ownerReview.verdict} Trust {ownerReview.trustBefore} to {ownerReview.trustAfter}.
            </span>
            <span className="actions"><button className="btn btn-sm" onClick={() => go("owner")}>See the review</button></span>
          </div>
        )}
        {season.playoffs && <PlayoffBracket playoffs={season.playoffs} nameOf={shortName} mine={myTeam} />}
        {complete && awards && (
          <section className="sheet">
            <div className="sheet-head">
              <h2>{seasonLabel(season.year)} awards night</h2>
              {champion && <span className="note">{shortName(champion)} win the Stanley Cup</span>}
              {userResult && <span className="tools small muted">Your season: <strong style={{ color: "var(--ink)" }}>{userResult}</strong></span>}
            </div>
            <div className="sheet-pad"><AwardsNight awards={awards} you={myTeam} /></div>
          </section>
        )}
      </div>

      <div className="stack">
        <div className="cols cols-2">
          {DIVISIONS.map((d) => {
            const tris = rank(LEAGUE.teams.filter((t) => t.division === d).map((t) => t.tri), season.records);
            return <StandingsTable key={d} title={d} rows={tris.map((tri) => season.records[tri])} nameOf={shortName} clinch={clinch} wildcard={wildcard} mine={myTeam} />;
          })}
          <p className="small faint" style={{ gridColumn: "1 / -1" }}>
            <span className="badge good">x</span> holds a division playoff spot &nbsp;&nbsp; <span className="badge warn">wc</span> holds a wild-card spot
          </p>
        </div>

        <div className="cols cols-3">
          {deadlineRunThisYear && (
            <Sheet title="Deadline deals" pad={false}>
              {deadline.report.length === 0 ? <div className="empty">A quiet deadline. No major moves.</div> : (
                <table className="tbl compact">
                  <tbody>
                    {deadline.report.map((d) => (
                      <tr key={d.playerId}>
                        <td className="l"><strong>{d.playerName}</strong> <span className="faint small">{d.pos} {d.overall}</span></td>
                        <td className="l small">{d.fromTeam} to {d.toTeam}</td>
                        <td className="dim small">{d.pickLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Sheet>
          )}
          {season.phase !== "regular" && Object.keys(season.playoffStats ?? {}).length > 0 && (
            <Leaders stats={season.playoffStats} title="Playoff scoring" goalieTitle="Playoff goaltending" minShots={60} />
          )}
          <Leaders stats={season.playerStats} title={season.phase === "regular" ? "Scoring leaders" : "Regular-season scoring"} />
          {news.length > 0 && (
            <Sheet title="League news" pad={false}>
              <div className="list" style={{ padding: "0 var(--sp-4)" }}>
                {news.map((t) => (
                  <div key={`${t.year}-${t.phase}-${t.day}-${t.players[0]}`} className="small">
                    {t.text} <span className="faint">{t.phase === "offseason" ? "(summer)" : `(day ${t.day})`}</span>
                  </div>
                ))}
              </div>
            </Sheet>
          )}
          {injuries.length > 0 && (
            <Sheet title="Injuries" note={`${injuries.length} out${myInjuries.length ? `, ${myInjuries.length} on your team` : ""}`} pad={false}
              foot={injuries.length > shownInjuries.length ? `${injuries.length - shownInjuries.length} more not shown` : undefined}>
              <table className="tbl compact">
                <tbody>
                  {shownInjuries.map((i) => (
                    <tr key={i.playerId} className={i.team === myTeam ? "mine" : undefined}>
                      <td className="l"><PlayerLink id={i.playerId} name={i.name} /> <span className="faint small">{i.pos}, {i.team}</span></td>
                      <td className="l dim small">{i.type}</td>
                      <td className="warn-t small">{Math.max(1, i.returnDay - injDay)} days</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sheet>
          )}
          <Sheet title="Latest results" pad={false}>
            {recent.length === 0 ? <div className="empty">No games yet. Sim a day to open the season.</div> : (
              <table className="tbl compact">
                <tbody>
                  {recent.map((g) => g.result && (
                    <tr key={g.id}>
                      <td className="l"><TeamLink tri={g.awayTri} /></td>
                      <td className={g.result.awayGoals > g.result.homeGoals ? "strong" : ""}>{g.result.awayGoals}</td>
                      <td className="c faint">at</td>
                      <td className={g.result.homeGoals > g.result.awayGoals ? "strong" : ""}>{g.result.homeGoals}</td>
                      <td className="l"><TeamLink tri={g.homeTri} /></td>
                      <td className="dim">{g.result.endedIn !== "REG" ? g.result.endedIn : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Sheet>
        </div>
      </div>
    </>
  );
}
