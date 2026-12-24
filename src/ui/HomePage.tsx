/**
 * Home: your club at a glance. The next game on the big board with your
 * recent form, your inbox, your division, your team's leaders, the league's
 * biggest stories and what's coming up, and a strip of the numbers a GM
 * watches: cap space, the owner's trust, your reputation, trade calls,
 * injuries and the prospect pipeline. Every tile opens its full page.
 */
import { count, keepScores } from "../engine/words.ts";
import { PageTip } from "./Onboarding.tsx";
import { AssistantTop } from "./AssistantPage.tsx";
import { useGm, usePlayerPool, capUsedFor, currentCap } from "./store.ts";
import { minorsSet } from "../engine/minors.ts";
import { allPlayers, teamByTri, LEAGUE } from "./league.ts";
import { canResumeLive, getSeason, simWith, startLivePlayoff, useSeasonTick, type LiveGame as LiveHandle } from "./season/seasonSession.ts";
import LiveGame from "./season/LiveGame.tsx";
import { cupOf, SmytheLine } from "./season/PlayoffBracket.tsx";
import { playoffGamesOf, simPlayoffDay } from "../engine/season/playoffs.ts";
import { activeInjuries, currentDay } from "../engine/season/season.ts";
import type { GameResult } from "../engine/season/types.ts";
import { seasonLabel } from "./kit.tsx";
import { fmtDay, whenLabel } from "../engine/season/calendar.ts";
import { formatCap } from "../engine/contracts.ts";
import { jobStatus } from "../engine/owner.ts";
import { myReputation } from "./careerOffice.ts";
import { nextGameOf, lastGameOf } from "./TopBar.tsx";
import { useNav, type View } from "./nav.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { useReducer, useState, type ReactNode } from "react";
import TeamLogo from "./TeamLogo.tsx";
import { usePhone } from "./usePhone.ts";
import { draftOn, summerLine } from "./offseason.ts";
import HighlightsButton from "./HighlightReel.tsx";

function Tile({ title, to, open = "Open", note, printed, className = "", children }: { title: string; to?: View; open?: string; note?: string; printed?: boolean; className?: string; children: ReactNode }) {
  const go = useNav((s) => s.go);
  return (
    <section className={`tile ${printed ? "printed" : ""} ${className}`}>
      <div className="tile-head"><h2>{title}</h2>{note && <span className="note">{note}</span>}{to && <button className="open" onClick={() => go(to)}>{open}</button>}</div>
      <div className="tile-body">{children}</div>
    </section>
  );
}

const ROUNDS = ["first round", "second round", "conference final", "Stanley Cup Final"];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** A result with your goals first: "5–1", "3–2 in overtime". */
const scoreOf = (g: { homeTri: string; result?: GameResult }, you: string) => {
  const r = g.result!, [f, a] = g.homeTri === you ? [r.homeGoals, r.awayGoals] : [r.awayGoals, r.homeGoals];
  return `${f}–${a}${r.endedIn === "OT" ? " in overtime" : r.endedIn === "SO" ? " in a shootout" : ""}`;
};

/** One of your games: dated in the season, numbered in the playoffs. */
interface Meeting { homeTri: string; awayTri: string; result?: GameResult; day?: number; round?: number; game?: number }

export default function HomePage() {
  const phone = usePhone(); // points right after games in the standings there
  useSeasonTick((t) => t.n);
  const gm = useGm();
  const pool = usePlayerPool();
  const go = useNav((s) => s.go);
  const you = gm.teamTri!;
  const team = teamByTri(you)!;
  const offseason = !!gm.draft || !!gm.fa;
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const players = allPlayers(pool);
  const rec = (t: string) => season.records[t];
  // in the playoffs your games come from your series, which have no dates of their own
  const po = playoffGamesOf(season, you);
  const cup = offseason ? null : cupOf(season);
  const next: Meeting | null = offseason ? null : po.next ?? nextGameOf(season, you);
  const last: Meeting | null = po.played[po.played.length - 1] ?? lastGameOf(season, you);
  const lastKey = po.played.length ? po.played[po.played.length - 1].key : `R${lastGameOf(season, you)?.id}`;
  const whenOf = (g: Meeting) => (g.round != null ? `game ${g.game} of the ${ROUNDS[g.round]}` : fmtDay(season.year, g.day!, true));
  const [live, setLive] = useState<LiveHandle | null>(null);
  const [, redraw] = useReducer((x: number) => x + 1, 0);
  const round = po.next ? season.playoffs!.rounds[po.next.round] : [];
  const series = round.find((s) => s.high === you || s.low === you);
  const begun = !!po.next && !!series && canResumeLive(`p${po.next.round}-${round.indexOf(series)}-${po.next.game - 1}`);
  const wins = series ? (series.high === you ? [series.highWins, series.lowWins] : [series.lowWins, series.highWins]) : [0, 0];
  const seriesLine = wins[0] === wins[1] ? (wins[0] ? `The series is tied ${wins[0]}–${wins[1]}.` : "The series hasn’t started.") : wins[0] > wins[1] ? `You lead the series ${wins[0]}–${wins[1]}.` : `You trail the series ${wins[0]}–${wins[1]}.`;

  // recent form: your last five results, newest last
  const form: { r: "w" | "l" | "o"; label: string }[] = [];
  const done: Meeting[] = [...season.schedule.slice(0, season.nextGame), ...po.played].filter((g) => g.result && (g.homeTri === you || g.awayTri === you));
  for (const g of done.slice(-5).reverse()) {
    if (!g.result) continue;
    const won = g.result.winner === you;
    form.unshift({ r: won ? "w" : g.result.endedIn === "REG" ? "l" : "o", label: `${won ? "W" : g.result.endedIn === "REG" ? "L" : "OTL"} ${g.homeTri === you ? "vs" : "at"} ${g.homeTri === you ? g.awayTri : g.homeTri}, ${scoreOf(g, you)}` });
  }
  const coming = [];
  for (let i = season.nextGame; i < season.schedule.length && coming.length < 5; i++) { const g = season.schedule[i]; if (!g.result && g !== next && (g.homeTri === you || g.awayTri === you)) coming.push(g); }

  // your division, by points
  const division = LEAGUE.teams.filter((t) => t.division === team.division).map((t) => ({ t, r: rec(t.tri) })).sort((a, b) => (b.r?.pts ?? 0) - (a.r?.pts ?? 0) || (a.r?.gp ?? 0) - (b.r?.gp ?? 0));
  // your leaders this season
  const mine = Object.values(season.playerStats).filter((s) => s.team === you);
  const scorers = mine.filter((s) => s.pos !== "G").sort((a, b) => b.p - a.p || b.g - a.g).slice(0, 5);
  const goalie = mine.filter((s) => s.pos === "G" && s.shotsAgainst > 0).sort((a, b) => b.gp - a.gp)[0];

  const used = capUsedFor(you, players, gm.assignments, you, gm.deadCap);
  const space = currentCap(gm) - used;
  const job = jobStatus(gm.owner.trust);
  const rep = myReputation(gm);
  const hurt = activeInjuries(season).filter((i) => i.team === you);
  const pipe = Object.values(gm.pipeline?.players ?? {}).filter((p) => p.team === you).sort((a, b) => b.pot - a.pot);
  const minorIds = minorsSet(players, gm.assignments, you);
  const youngPros = players.filter((p) => p.team === you && minorIds.has(p.id) && (p.age ?? 30) <= 23).length;
  const inbox = gm.inbox.slice(0, 7);
  const stories = (gm.news ?? []).slice(0, 4);
  const board = next ?? last;
  const today = currentDay(season);
  const r0 = rec(you);
  const place = division.findIndex((d) => d.t.tri === you) + 1;
  const played = season.schedule.filter((g) => g.result && (g.homeTri === you || g.awayTri === you)).length;
  const total = season.schedule.filter((g) => g.homeTri === you || g.awayTri === you).length;
  const nextOpp = next ? (next.homeTri === you ? next.awayTri : next.homeTri) : null;
  const dateline = offseason ? summerLine(gm, players)
    : season.phase === "regular" ? `${fmtDay(season.year, today, true)}. ${played} of ${total} games played${nextOpp ? `; the ${teamByTri(nextOpp)?.short ?? nextOpp} are next, ${next!.homeTri === you ? "at home" : "on the road"}` : ""}.`
    : season.phase === "playoffs" ? po.next ? `The playoffs are on: ${whenOf(po.next)} is next, ${po.next.homeTri === you ? "at home to" : "on the road against"} the ${teamByTri(po.next.homeTri === you ? po.next.awayTri : po.next.homeTri)?.short}.` : "The playoffs are on." : "The season is over.";

  return (
    <div className="home">
      <div className="home-title">
        <div>
          <h1>{team.name}, {seasonLabel(season.year)}</h1>
          <p>{dateline}</p>
        </div>
        {r0 && r0.gp > 0 && <div className="fact"><b>{r0.w}-{r0.l}-{r0.otl}</b>{count(r0.pts, "point")}, {ordinal(place)} in the {team.division}</div>}
      </div>
      <PageTip view="home" />
      {cup && (
        <section className="cup-home">
          <TeamLogo tri={cup.tri} size={96} />
          <div>
            <h2>{cup.tri === you ? `You won the ${cup.year} Stanley Cup` : `The ${cup.name} win the ${cup.year} Stanley Cup`}</h2>
            <p>{cup.wins}–{cup.losses} over the {teamByTri(cup.loser)?.name}. <SmytheLine cup={cup} />.</p>
          </div>
          <button className="btn" onClick={() => go("season")}>See the bracket</button>
        </section>
      )}
      <AssistantTop />

      <div className="home-main">
        <Tile printed title={`${team.division} Division`} note={season.phase === "regular" && today > 0 ? `Standings to ${fmtDay(season.year, today)}` : undefined} to="season" open="Standings">
          <table className="tbl">
            <thead><tr><th className="l">Club</th><th>GP</th>{phone && <th>Pts</th>}<th>W</th><th>L</th><th>OTL</th>{!phone && <th>Pts</th>}</tr></thead>
            <tbody>{division.map(({ t, r }, i) => (
              <tr key={t.tri} className={[t.tri === you ? "mine" : "", i === 2 ? "cut" : ""].join(" ").trim() || undefined}>
                <td className="l"><span className="rank">{i + 1}</span><TeamLink tri={t.tri} label={phone ? t.short : t.name} /></td>
                <td>{r?.gp ?? 0}</td>{phone && <td className="strong">{r?.pts ?? 0}</td>}<td>{r?.w ?? 0}</td><td>{r?.l ?? 0}</td><td>{r?.otl ?? 0}</td>{!phone && <td className="strong">{r?.pts ?? 0}</td>}
              </tr>
            ))}</tbody>
          </table>
          <p className="tile-foot">The rule under third place marks the division’s playoff spots.</p>
        </Tile>

        <div className="figures" role="list">
          <Figure k="Cap space" v={formatCap(Math.abs(space))} s={space < 0 ? "over the cap" : `of ${formatCap(currentCap(gm))}`} to="team" bad={space < 0} />
          <Figure k="Owner’s trust" v={`${gm.owner.trust}`} s={`Job ${job.label.toLowerCase()}`} to="owner" tone={job.tone} />
          <Figure k="Reputation" v={`${rep.score}`} s={rep.label} to="career" />
          <Figure k="Trade calls" v={`${gm.tradeOffers.length}`} s={gm.tradeOffers.length ? `from the ${[...new Set(gm.tradeOffers.map((o) => teamByTri(o.from)?.short))].slice(0, 2).join(" and ")}` : "none waiting"} to="trades" />
          <Figure k="Injuries" v={`${hurt.length}`} s={hurt.length ? hurt.slice(0, 2).map((h) => h.name.split(" ").slice(-1)[0]).join(" and ") : "everyone’s healthy"} to="team" tone={hurt.length >= 3 ? "warn" : ""} />
          <Figure k="Prospects" v={`${pipe.length + youngPros}`} s={pipe[0] ? `best: ${pipe[0].name}` : youngPros ? `${youngPros} young pro${youngPros === 1 ? "" : "s"} in the minors` : "none in the system"} to="prospects" />
        </div>

        <Tile printed title="Team leaders" to="stats" open="League stats">
          {scorers.length === 0 ? <p className="muted small">No games played yet.</p> : (
            <table className="tbl">
              <thead><tr><th className="l">Player</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead>
              <tbody>
                {scorers.map((s) => <tr key={s.id}><td className="l"><PlayerLink id={s.id} name={s.name} /> <span className="faint small">{s.pos}</span></td><td>{s.gp}</td><td>{s.g}</td><td>{s.a}</td><td className="strong">{s.p}</td></tr>)}
                {goalie && <tr><td className="l"><PlayerLink id={goalie.id} name={goalie.name} /> <span className="faint small">G</span></td><td>{goalie.gp}</td><td colSpan={3} className="dim">{goalie.gWins}-{goalie.gLosses}-{goalie.gOtl}, {(goalie.saves / goalie.shotsAgainst).toFixed(3).replace(/^0/, "")}</td></tr>}
              </tbody>
            </table>
          )}
        </Tile>
      </div>

      <div className="home-side">
        <Tile title={next ? "Next game" : offseason ? "The offseason" : "Last game"} to="schedule" open="Schedule">
          {board && !offseason ? (
            <>
              {(() => {
                const opp = board.homeTri === you ? board.awayTri : board.homeTri;
                const o = rec(opp);
                const r = board.result;
                return (
                  <div className="board">
                    <TeamLogo tri={opp} size={44} />
                    <div className="board-team">
                      <span className="tri">{teamByTri(opp)?.name ?? opp}</span>
                      <span className="name">{board.homeTri === you ? `at ${team.short}` : `${team.short} at ${teamByTri(opp)?.short ?? opp}`}, {whenOf(board)}</span>
                    </div>
                    {r ? <span className="board-score" title={r.endedIn !== "REG" ? `Final (${r.endedIn})` : "Final"}>{board.awayTri === you ? r.awayGoals : r.homeGoals}-{board.awayTri === you ? r.homeGoals : r.awayGoals}</span>
                      : <span className="board-team right"><span className="rec">{o ? `${o.w}-${o.l}-${o.otl}` : ""}</span><span className="rec">{o ? `${o.pts} pts` : ""}</span></span>}
                  </div>
                );
              })()}
              {po.next && (
                <div className="row-wrap" style={{ marginTop: "var(--sp-3)", gap: "var(--sp-2)" }}>
                  <button className="btn btn-primary" onClick={() => { const g = startLivePlayoff(); redraw(); if (g) setLive(g); }}>{begun ? "Pick up your live game" : `Coach game ${po.next.game} live`}</button>
                  <button className="btn" onClick={() => { simWith((s) => simPlayoffDay(s)); redraw(); }}>{begun ? "Sim the rest" : "Sim it"}</button>
                </div>
              )}
              {next && last?.result && (
                <p className="last-game"><span className="muted">Last game</span> <strong className={last.result.winner === you ? "good-t" : last.result.endedIn === "REG" ? "bad-t" : "warn-t"}>{last.result.winner === you ? "Won" : "Lost"} {scoreOf(last, you)}</strong> {last.homeTri === you ? "at home to" : "away to"} <TeamLink tri={last.homeTri === you ? last.awayTri : last.homeTri} label={`the ${teamByTri(last.homeTri === you ? last.awayTri : last.homeTri)?.short}`} bare /> <HighlightsButton key={lastKey} game={lastKey} className="link" /></p>
              )}
              {form.length > 0 && <div className="row" style={{ marginTop: "var(--sp-3)", gap: "var(--sp-3)" }}><span className="small muted">Your last {form.length}</span><span className="form">{form.map((f, i) => <span key={i} className={f.r} title={f.label}>{f.r === "w" ? "W" : f.r === "l" ? "L" : "OTL"}</span>)}</span></div>}
            </>
          ) : <p className="muted" style={{ paddingTop: "var(--sp-3)" }}>{draftOn(gm) ? summerLine(gm, players) : gm.fa ? "Free agency is open: re-sign your own players, then shop the market." : "The season hasn’t started."} <button className="link" onClick={() => go(draftOn(gm) ? "draft" : gm.fa ? "freeagency" : "season")}>{draftOn(gm) ? "Go to the draft" : gm.fa ? "Go to free agency" : "Standings"}</button></p>}
        </Tile>

        <Tile title="Coming up" to="schedule" open="Calendar">
          {coming.length === 0 ? <p className="muted small" style={{ paddingTop: "var(--sp-3)" }}>{season.phase === "regular" ? (next ? "Nothing after that: the season’s last game." : "No games left.") : season.phase === "playoffs" ? po.next ? `${seriesLine} The first to four wins goes through.` : "Your season is over. The playoffs go on without you." : "The season is over."}</p> : (
            <table className="tbl compact inset">
              <tbody>{coming.map((g) => {
                const home = g.homeTri === you, opp = home ? g.awayTri : g.homeTri;
                return <tr key={g.id}><td className="l dim">{fmtDay(season.year, g.day, true)}</td><td className="l"><span className="dim">{home ? "vs" : "at"}</span> <TeamLink tri={opp} label={teamByTri(opp)?.short} /></td><td className="dim">{rec(opp) ? `${rec(opp).w}-${rec(opp).l}-${rec(opp).otl}` : ""}</td></tr>;
              })}</tbody>
            </table>
          )}
        </Tile>

        <Tile title="Around the league" to="news" open="All stories">
          {stories.length === 0 ? <p className="muted small" style={{ paddingTop: "var(--sp-3)" }}>The news desk opens with the season.</p> : (
            <div className="feed">
              {stories.map((n) => (
                <div key={n.id}>
                  <h3><button className="link" onClick={() => go("news")}>{n.title}</button></h3>
                  <p style={{ overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" }}>{keepScores(n.body)}</p>
                </div>
              ))}
            </div>
          )}
        </Tile>

        <Tile title="Inbox" to="inbox" open="All messages">
          {inbox.length === 0 ? <p className="muted small" style={{ paddingTop: "var(--sp-3)" }}>Nothing yet. Messages from your owner, staff and the league land here.</p> : (
            <div className="feed">
              {inbox.map((m) => (
                <button key={m.id} className="inbox-item" style={{ padding: "var(--sp-2) 0", borderBottom: "1px solid var(--rule-desk)" }} onClick={() => go("inbox")}>
                  <span className={`inbox-dot ${m.tone ?? ""}`} style={{ background: m.read ? "transparent" : undefined }} />
                  <span className="inbox-main"><span className="inbox-title" style={{ fontWeight: m.read ? 400 : 600, color: m.read ? "var(--ink-2)" : "var(--ink)" }}>{m.title}</span><span className="inbox-meta">{whenLabel(m.when, m.year)}</span></span>
                </button>
              ))}
            </div>
          )}
        </Tile>
      </div>
      {live && <LiveGame game={live} onClose={() => { setLive(null); redraw(); }} />}
    </div>
  );
}

function Figure({ k, v, s, to, tone = "", bad }: { k: string; v: string; s: string; to: View; tone?: string; bad?: boolean }) {
  const go = useNav((st) => st.go);
  return (
    <button className="figure" role="listitem" onClick={() => go(to)}>
      <span className="k">{k}</span>
      <span className={`v ${bad ? "bad-t" : tone ? `${tone}-t` : ""}`}>{v}</span>
      <span className="s">{s}</span>
    </button>
  );
}
