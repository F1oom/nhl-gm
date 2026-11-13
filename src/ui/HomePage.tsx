/**
 * Home: your club at a glance. The next game on the big board with your
 * recent form, your inbox, your division, your team's leaders, the league's
 * biggest stories and what's coming up, and a strip of the numbers a GM
 * watches: cap space, the owner's trust, your reputation, trade calls,
 * injuries and the prospect pipeline. Every tile opens its full page.
 */
import { FirstWeek } from "./Onboarding.tsx";
import { useGm, usePlayerPool, capUsedFor, currentCap } from "./store.ts";
import { allPlayers, teamByTri, LEAGUE } from "./league.ts";
import { getSeason, useSeasonTick } from "./season/seasonSession.ts";
import { activeInjuries } from "../engine/season/season.ts";
import { fmtDay, whenLabel } from "../engine/season/calendar.ts";
import { formatCap } from "../engine/contracts.ts";
import { jobStatus } from "../engine/owner.ts";
import { barColor } from "./teamColors.ts";
import { myReputation } from "./careerOffice.ts";
import { nextGameOf, lastGameOf } from "./TopBar.tsx";
import { useNav, type View } from "./nav.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import type { ReactNode } from "react";
import TeamLogo from "./TeamLogo.tsx";

function Tile({ title, to, open = "Open", className = "", children }: { title: string; to?: View; open?: string; className?: string; children: ReactNode }) {
  const go = useNav((s) => s.go);
  return (
    <section className={`tile ${className}`}>
      <div className="tile-head"><h2>{title}</h2>{to && <button className="open" onClick={() => go(to)}>{open}</button>}</div>
      <div className="tile-body">{children}</div>
    </section>
  );
}

export default function HomePage() {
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
  const next = offseason ? null : nextGameOf(season, you);
  const last = lastGameOf(season, you);

  // recent form: your last five results, newest last
  const form: { r: "w" | "l" | "o"; label: string }[] = [];
  for (let i = Math.min(season.nextGame, season.schedule.length) - 1; i >= 0 && form.length < 5; i--) {
    const g = season.schedule[i];
    if (!g.result || (g.homeTri !== you && g.awayTri !== you)) continue;
    const won = g.result.winner === you;
    form.unshift({ r: won ? "w" : g.result.endedIn === "REG" ? "l" : "o", label: `${won ? "W" : g.result.endedIn === "REG" ? "L" : "OTL"} ${g.homeTri === you ? "vs" : "at"} ${g.homeTri === you ? g.awayTri : g.homeTri}, ${g.result.awayGoals}-${g.result.homeGoals}` });
  }
  const coming = [];
  for (let i = season.nextGame; i < season.schedule.length && coming.length < 5; i++) { const g = season.schedule[i]; if (!g.result && (g.homeTri === you || g.awayTri === you)) coming.push(g); }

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
  const inbox = gm.inbox.slice(0, 7);
  const stories = (gm.news ?? []).slice(0, 4);
  const board = next ?? last;

  return (
    <div className="home">
      <FirstWeek />
      <Tile title={next ? "Next game" : offseason ? "The offseason" : "Last game"} to="schedule" open="Schedule" className="wide">
        {board && !offseason ? (
          <>
            <div className="board">
              {[board.awayTri, null, board.homeTri].map((t, i) => t == null ? (
                <div key="mid" className="board-mid">
                  {board.result ? <span className="board-team"><span className="tri" style={{ fontSize: 44 }}>{board.result.awayGoals}–{board.result.homeGoals}</span></span> : <span className="at">at</span>}
                  <span className="date">{board.result ? `Final${board.result.endedIn !== "REG" ? ` (${board.result.endedIn})` : ""}, ${fmtDay(season.year, board.day, true)}` : fmtDay(season.year, board.day, true)}</span>
                </div>
              ) : (
                <div key={t} className={`board-team ${i === 2 ? "right" : ""}`}>
                  <span className="bar" style={{ background: barColor(t) }} />
                  <span className="board-id"><TeamLogo tri={t} size={64} /><span className="tri">{t}</span></span>
                  <span className="name">{teamByTri(t)?.name}{t === you ? " (you)" : ""}</span>
                  <span className="rec">{rec(t) ? `${rec(t).w}-${rec(t).l}-${rec(t).otl}, ${rec(t).pts} pts` : ""}</span>
                </div>
              ))}
            </div>
            {form.length > 0 && <div className="row" style={{ marginTop: "var(--sp-3)", gap: "var(--sp-3)" }}><span className="small muted">Last {form.length}</span><span className="form">{form.map((f, i) => <span key={i} className={f.r} title={f.label}>{f.r === "w" ? "W" : f.r === "l" ? "L" : "OT"}</span>)}</span></div>}
          </>
        ) : <p className="muted">{gm.draft ? "The draft is under way." : gm.fa ? "Free agency is open: re-sign your own players, then shop the market." : "The season hasn't started."} <button className="link" onClick={() => go(gm.draft ? "draft" : gm.fa ? "freeagency" : "season")}>{gm.draft ? "Go to the draft" : gm.fa ? "Go to free agency" : "Standings"}</button></p>}
      </Tile>

      <div className="figures" role="list">
        <Figure k="Cap space" v={formatCap(Math.abs(space))} s={space < 0 ? "over the cap" : `of ${formatCap(currentCap(gm))}`} to="team" bad={space < 0} />
        <Figure k="Owner's trust" v={`${gm.owner.trust}`} s={`Job: ${job.label.toLowerCase()}`} to="owner" tone={job.tone} />
        <Figure k="Reputation" v={`${rep.score}`} s={rep.label} to="career" />
        <Figure k="Trade calls" v={`${gm.tradeOffers.length}`} s={gm.tradeOffers.length ? `from ${[...new Set(gm.tradeOffers.map((o) => teamByTri(o.from)?.short))].slice(0, 2).join(" and ")}` : "none waiting"} to="trades" />
        <Figure k="Injuries" v={`${hurt.length}`} s={hurt.length ? hurt.slice(0, 2).map((h) => h.name.split(" ").slice(-1)[0]).join(", ") : "everyone's healthy"} to="team" tone={hurt.length >= 3 ? "warn" : ""} />
        <Figure k="Prospects" v={`${pipe.length}`} s={pipe[0] ? `best: ${pipe[0].name}` : "none in the system"} to="prospects" />
      </div>

      <Tile title="Inbox" to="inbox" open="All messages" className="tall">
        {inbox.length === 0 ? <p className="muted small">Nothing yet. Messages from your owner, staff and the league land here.</p> : (
          <div className="list">
            {inbox.map((m) => (
              <button key={m.id} className="inbox-item" style={{ padding: "7px 0", borderBottom: "1px solid var(--rule)" }} onClick={() => go("inbox")}>
                <span className={`inbox-dot ${m.tone ?? ""}`} style={{ background: m.read ? "transparent" : undefined }} />
                <span className="inbox-main"><span className="inbox-title" style={{ fontWeight: m.read ? 400 : 600, color: m.read ? "var(--ink-2)" : "var(--ink)" }}>{m.title}</span><span className="inbox-meta">{whenLabel(m.when, m.year)}</span></span>
              </button>
            ))}
          </div>
        )}
      </Tile>

      <Tile title={`${team.division} Division`} to="season" open="Standings">
        <table className="tbl compact">
          <thead><tr><th className="l">Team</th><th>GP</th><th>W</th><th>L</th><th>OTL</th><th>PTS</th></tr></thead>
          <tbody>{division.map(({ t, r }, i) => (
            <tr key={t.tri} className={t.tri === you ? "mine" : undefined}><td className="l"><span className="dim" style={{ marginRight: 6 }}>{i + 1}</span><TeamLink tri={t.tri} label={t.short} /></td><td>{r?.gp ?? 0}</td><td>{r?.w ?? 0}</td><td>{r?.l ?? 0}</td><td>{r?.otl ?? 0}</td><td className="strong">{r?.pts ?? 0}</td></tr>
          ))}</tbody>
        </table>
      </Tile>

      <Tile title="Team leaders" to="stats" open="League stats">
        {scorers.length === 0 ? <p className="muted small">No games played yet.</p> : (
          <table className="tbl compact">
            <thead><tr><th className="l">Player</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead>
            <tbody>
              {scorers.map((s) => <tr key={s.id}><td className="l"><PlayerLink id={s.id} name={s.name} /> <span className="faint small">{s.pos}</span></td><td>{s.gp}</td><td>{s.g}</td><td>{s.a}</td><td className="strong">{s.p}</td></tr>)}
              {goalie && <tr><td className="l"><PlayerLink id={goalie.id} name={goalie.name} /> <span className="faint small">G</span></td><td>{goalie.gp}</td><td colSpan={3} className="dim">{goalie.gWins}-{goalie.gLosses}-{goalie.gOtl}, {(goalie.saves / goalie.shotsAgainst).toFixed(3).replace(/^0/, "")}</td></tr>}
            </tbody>
          </table>
        )}
      </Tile>

      <Tile title="Around the league" to="news" open="All stories">
        {stories.length === 0 ? <p className="muted small">The news desk opens with the season.</p> : (
          <div className="list">
            {stories.map((n) => (
              <button key={n.id} onClick={() => go("news")} style={{ all: "unset", cursor: "pointer", display: "grid", gap: 2, padding: "8px 0", borderBottom: "1px solid var(--rule)" }}>
                <span className="strong" style={{ lineHeight: 1.3 }}>{n.title}</span>
                <span className="small muted" style={{ overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{n.body}</span>
              </button>
            ))}
          </div>
        )}
      </Tile>

      <Tile title="Coming up" to="schedule" open="Calendar">
        {coming.length === 0 ? <p className="muted small">{season.phase === "regular" ? "No games left." : season.phase === "playoffs" ? "The playoffs are on: see the standings for the bracket." : "The season is over."}</p> : (
          <table className="tbl compact">
            <tbody>{coming.map((g) => {
              const home = g.homeTri === you, opp = home ? g.awayTri : g.homeTri;
              return <tr key={g.id}><td className="l dim">{fmtDay(season.year, g.day, true)}</td><td className="l">{home ? "vs" : "at"} <TeamLink tri={opp} label={teamByTri(opp)?.short} /></td><td className="dim">{rec(opp) ? `${rec(opp).w}-${rec(opp).l}-${rec(opp).otl}` : ""}</td></tr>;
            })}</tbody>
          </table>
        )}
      </Tile>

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
