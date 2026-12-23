/**
 * Game plans: a scouting report on the next opponent (or any club) and your
 * plan against them: a different system, line matching, and what each costs.
 * Also how well your players know each system, and how your plans have gone.
 */
import { signed } from "./format.ts";
import { useMemo, useState } from "react";
import { useGm } from "./store.ts";
import { TEAMS, playerById, teamByTri } from "./league.ts";
import { getSeason, syncSeason, useSeasonTick } from "./season/seasonSession.ts";
import { nextGameOf } from "./TopBar.tsx";
import { fmtDay } from "../engine/season/calendar.ts";
import { matchupEdges, aiCounter, edgeNotes, familiarityAdj, LEARN_PER_GAME } from "../engine/gamePlan.ts";
import { DEFAULT_TACTICS, TACTIC_LABELS, systemKey, type GamePlan, type Style, type Forecheck } from "../engine/tactics.ts";
import type { SimTeam } from "../engine/sim/engine.ts";
import type { Season } from "../engine/season/season.ts";
import type { PlanGame } from "../engine/season/matchday.ts";
import PlayerLink from "./PlayerLink.tsx";
import TonightPanel from "./TonightPanel.tsx";
import TeamLink from "./TeamLink.tsx";
import TeamLogo from "./TeamLogo.tsx";
import { PageHead, Seg } from "./kit.tsx";

const STYLES: Style[] = ["offensive", "balanced", "defensive"];
const FORECHECKS: Forecheck[] = ["passive", "normal", "aggressive"];
const sysName = (key: string) => { const [s, f] = key.split("/") as [Style, Forecheck]; return `${TACTIC_LABELS.style[s]}, ${TACTIC_LABELS.forecheck[f].toLowerCase()} forecheck`; };
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/** Your next opponent: the next scheduled game, or the playoff series you're in. */
function nextMeeting(season: Season, you: string): { opp: string; day: number | null; home: boolean } | null {
  if (season.phase === "regular") {
    const g = nextGameOf(season, you);
    return g ? { opp: g.homeTri === you ? g.awayTri : g.homeTri, day: g.day, home: g.homeTri === you } : null;
  }
  if (season.phase === "playoffs" && season.playoffs) {
    const s = season.playoffs.rounds[season.playoffs.currentRound]?.find((x) => !x.winner && (x.high === you || x.low === you));
    if (!s) return null;
    const order = [s.high, s.high, s.low, s.low, s.high, s.low, s.high];
    return { opp: s.high === you ? s.low : s.high, day: null, home: order[s.games.length] === you };
  }
  return null;
}

export default function GamePlanPage() {
  useSeasonTick((t) => t.n);
  const gm = useGm();
  const you = gm.teamTri;
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  // the clubs as they stand now (lineups, tactics, plans), the same way a sim sees them
  useMemo(() => syncSeason(season), [season, gm.lineups, gm.tactics, gm.gamePlans, gm.rosters, gm.assignments]);
  const next = you ? nextMeeting(season, you) : null;
  const [pick, setPick] = useState<string | null>(null);
  const opp = pick ?? next?.opp ?? TEAMS.find((t) => t.tri !== you)?.tri ?? "BOS";
  if (!you) return null;
  const me = season.simTeams.get(you), them = season.simTeams.get(opp);
  if (!me || !them) return <><PageHead title="Game plan" /><section className="sheet"><div className="empty">No season under way.</div></section></>;
  const meeting = next?.opp === opp ? next : null;
  const tonight = meeting && season.phase === "regular" ? nextGameOf(season, you) : null;

  return (
    <>
      <PageHead title="Game plan" sub="A plan for each opponent: a different system, and line matching. Every AI club plans against you too."
        actions={
          <label className="row" style={{ gap: "var(--sp-2)" }}>
            <span className="small muted">Opponent</span>
            <select className="field" value={opp} onChange={(e) => setPick(e.target.value === next?.opp ? null : e.target.value)}>
              {TEAMS.filter((t) => t.tri !== you).map((t) => <option key={t.tri} value={t.tri}>{t.name}{t.tri === next?.opp ? " (next game)" : ""}{gm.gamePlans[t.tri] ? " • plan" : ""}</option>)}
            </select>
          </label>
        } />
      {tonight && <div style={{ marginBottom: "var(--sp-4)" }}><TonightPanel season={season} game={tonight} you={you} /></div>}
      <div className="cols cols-main">
        <div className="stack">
          <Scouting season={season} me={me} them={them} you={you} meeting={meeting} />
          <Systems season={season} me={me} />
        </div>
        <PlanEditor season={season} me={me} them={them} home={meeting?.home ?? null} />
      </div>
      <div className="cols cols-2" style={{ marginTop: "var(--sp-5)" }}>
        <Results log={season.planLog ?? []} />
        <SavedPlans season={season} you={you} onPick={setPick} />
      </div>
    </>
  );
}

function Scouting({ season, me, them, you, meeting }: { season: Season; me: SimTeam; them: SimTeam; you: string; meeting: { day: number | null; home: boolean } | null }) {
  const opp = them.id;
  const r = season.records[opp];
  const games = season.schedule.filter((g) => g.result && (g.homeTri === opp || g.awayTri === opp));
  const last5 = games.slice(-5).map((g) => (g.result!.winner === opp ? "W" : g.result!.endedIn !== "REG" ? "OTL" : "L"));
  const h2h = games.filter((g) => g.homeTri === you || g.awayTri === you);
  const h2hW = h2h.filter((g) => g.result!.winner === you).length;
  const vsYou = aiCounter(them, me);
  const base = them.tactics;
  const yourEdges = matchupEdges(me); // how their plan suits YOUR roster
  const lineNames = (ids: (number | null)[]) => ids.map((id) => (id != null ? them.players.get(id) : undefined)).filter((p) => !!p);
  const top = lineNames(them.lineup.forwardLines[0]);
  const pair = lineNames(them.lineup.defensePairs[0]);
  const g = them.lineup.starter != null ? them.players.get(them.lineup.starter) : undefined;
  const scorers = Object.values(season.playerStats).filter((s) => s.team === opp && s.pos !== "G").sort((a, b) => b.p - a.p).slice(0, 3);
  const notes = edgeNotes(matchupEdges(them));
  const changed = vsYou.style !== base.style || vsYou.forecheck !== base.forecheck;
  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2 className="row" style={{ gap: "var(--sp-2)" }}><TeamLogo tri={opp} size={28} /> Scouting report: {teamByTri(opp)?.name}</h2>
        {meeting && <span className="note">Next game {meeting.day != null ? fmtDay(season.year, meeting.day, true) : "in the series"}, {meeting.home ? "at home" : "on the road"}</span>}
      </div>
      <div className="sheet-body stack" style={{ gap: "var(--sp-3)" }}>
        <div className="gp-figs">
          <div><span className="k">Record</span><span className="v">{r ? `${r.w}-${r.l}-${r.otl}` : "0-0-0"}</span></div>
          <div><span className="k">Goals for / game</span><span className="v">{r?.gp ? (r.gf / r.gp).toFixed(2) : "-"}</span></div>
          <div><span className="k">Against / game</span><span className="v">{r?.gp ? (r.ga / r.gp).toFixed(2) : "-"}</span></div>
          <div><span className="k">Last 5</span><span className="v">{last5.length ? last5.join(" ") : "-"}</span></div>
          <div><span className="k">Against you</span><span className="v">{h2h.length ? `${h2hW}-${h2h.length - h2hW}` : "-"}</span></div>
        </div>
        <div>
          <h3 className="gp-h">How they play</h3>
          <p>{TACTIC_LABELS.style[base.style]}, with {base.forecheck === "aggressive" ? "an" : "a"} {TACTIC_LABELS.forecheck[base.forecheck].toLowerCase()} forecheck. They {base.deployment === "ride" ? "ride their top lines" : base.deployment === "roll" ? "roll four lines" : "lean a little on their top lines"}.</p>
          <p className={changed ? "gp-warn" : "muted small"}>
            {changed
              ? `Against you they’ll ${vsYou.forecheck !== base.forecheck ? `switch to a${vsYou.forecheck === "aggressive" ? "n aggressive" : ` ${vsYou.forecheck}`} forecheck` : ""}${vsYou.forecheck !== base.forecheck && vsYou.style !== base.style ? " and " : ""}${vsYou.style !== base.style ? "sit back in a trap" : ""}: ${vsYou.forecheck === "aggressive" && yourEdges.forecheck >= 0.5 ? "your defence doesn’t move the puck well" : vsYou.style === "defensive" ? "your forwards are fast and they want to slow you down" : "they’re adjusting to your roster"}.`
              : "They won’t change much for you: your roster gives them no obvious target."}
          </p>
        </div>
        <div>
          <h3 className="gp-h">The matchups</h3>
          <p><Edge v={matchupEdges(them).forecheck} /> {notes.forecheck}</p>
          <p><Edge v={matchupEdges(them).trap} /> {notes.trap}</p>
        </div>
        <div className="gp-two">
          <div>
            <h3 className="gp-h">Their top line</h3>
            <ul className="gp-list">{top.map((p) => <li key={p!.id}><PlayerLink id={p!.id} name={p!.name} /> <span className="faint small">{p!.pos}, offence {Math.round(p!.offense)}</span></li>)}</ul>
            <h3 className="gp-h">Top pair</h3>
            <ul className="gp-list">{pair.map((p) => <li key={p!.id}><PlayerLink id={p!.id} name={p!.name} /> <span className="faint small">defence {Math.round(p!.defense)}</span></li>)}</ul>
          </div>
          <div>
            <h3 className="gp-h">In goal</h3>
            <p>{g ? <><PlayerLink id={g.id} name={g.name} /> <span className="faint small">rated {playerById(g.id)?.overall ?? Math.round(g.goalie)}</span></> : "-"}</p>
            <h3 className="gp-h">Leading scorers</h3>
            {scorers.length ? <ul className="gp-list">{scorers.map((s) => <li key={s.id}><PlayerLink id={s.id} name={s.name} /> <span className="faint small">{s.g}-{s.a}-{s.p} in {s.gp}</span></li>)}</ul> : <p className="muted small">No games yet.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

/** A small -1..1 marker: how well the counter suits this opponent. */
function Edge({ v }: { v: number }) {
  const label = v >= 0.5 ? "Good fit" : v <= -0.5 ? "Risky" : "Neutral";
  return <span className={`gp-edge ${v >= 0.5 ? "good" : v <= -0.5 ? "bad" : ""}`}>{label}</span>;
}

function PlanEditor({ season, me, them, home }: { season: Season; me: SimTeam; them: SimTeam; home: boolean | null }) {
  const gm = useGm();
  const opp = them.id;
  const plan: GamePlan = gm.gamePlans[opp] ?? {};
  const base = { ...DEFAULT_TACTICS, ...gm.tactics[me.id] };
  const set = (patch: Partial<GamePlan>) => gm.setGamePlan(opp, { ...plan, ...patch });
  const sys = systemKey({ style: plan.style ?? base.style, forecheck: plan.forecheck ?? base.forecheck });
  const fam = (season.familiarity ?? { [systemKey(base)]: 100 })[sys] ?? 0;
  const cost = -familiarityAdj(fam);
  const gamesToLearn = Math.ceil((100 - fam) / LEARN_PER_GAME);
  const theirTop = avg(them.lineup.forwardLines[0].map((id) => (id != null ? them.players.get(id)?.offense ?? 0 : 0)));
  const lineDef = (ids: (number | null)[]) => avg(ids.map((id) => (id != null ? me.players.get(id)?.defense ?? 0 : 0)));
  const shadow = plan.shadow ?? { fwd: null, def: null };
  const setShadow = (patch: Partial<{ fwd: number | null; def: number | null }>) => set({ shadow: { ...shadow, ...patch } });
  const toNum = (v: string) => (v === "off" ? null : Number(v));
  const any = !!(plan.style || plan.forecheck || shadow.fwd != null || shadow.def != null);
  const bestPair = [0, 1, 2].sort((a, b) => lineDef(me.lineup.defensePairs[b]) - lineDef(me.lineup.defensePairs[a]))[0];
  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>Your plan against {teamByTri(opp)?.short}</h2>
        <span className="note">{any ? "In force every time you play them" : "Your usual tactics"}</span>
        <div className="tools"><button className="btn btn-sm" disabled={!any} onClick={() => gm.setGamePlan(opp, null)}>Clear plan</button></div>
      </div>
      <div className="sheet-body stack" style={{ gap: "var(--sp-4)" }}>
        <div>
          <h3 className="gp-h">Style</h3>
          <Seg label="Style against this club" value={plan.style ?? "usual"} onChange={(v) => set({ style: v === "usual" ? undefined : (v as Style) })}
            options={[{ v: "usual", label: `Usual (${TACTIC_LABELS.style[base.style]})` }, ...STYLES.filter((s) => s !== base.style).map((s) => ({ v: s, label: s === "defensive" ? "Trap" : TACTIC_LABELS.style[s] }))]} />
        </div>
        <div>
          <h3 className="gp-h">Forecheck</h3>
          <Seg label="Forecheck against this club" value={plan.forecheck ?? "usual"} onChange={(v) => set({ forecheck: v === "usual" ? undefined : (v as Forecheck) })}
            options={[{ v: "usual", label: `Usual (${TACTIC_LABELS.forecheck[base.forecheck]})` }, ...FORECHECKS.filter((f) => f !== base.forecheck).map((f) => ({ v: f, label: TACTIC_LABELS.forecheck[f] }))]} />
        </div>
        <div className="gp-fam">
          <div className="row" style={{ justifyContent: "space-between" }}><span className="small">{sysName(sys)}</span><span className="small strong">{Math.round(fam)}% learned</span></div>
          <div className="meter"><span style={{ width: `${fam}%` }} /></div>
          <p className="small muted" style={{ marginTop: 6 }}>
            {fam >= 100 ? "Your players know this system inside out." : `New to them: it costs about ${cost.toFixed(1)} rating points across the lineup until they learn it, which takes about ${gamesToLearn} game${gamesToLearn === 1 ? "" : "s"} running it. Systems you stop using fade slowly.`}
          </p>
        </div>
        <div>
          <h3 className="gp-h">Line matching</h3>
          <p className="small muted">Their top line averages {Math.round(theirTop)} on offence. Pick who goes out against it.</p>
          <div className="gp-match">
            <span className="small">Forwards</span>
            <Seg label="Forward line to shadow their top line" value={shadow.fwd == null ? "off" : String(shadow.fwd)} onChange={(v) => setShadow({ fwd: toNum(v) })}
              options={[{ v: "off", label: "Off" }, ...[0, 1, 2, 3].map((i) => ({ v: String(i), label: `Line ${i + 1}`, title: `Defence ${Math.round(lineDef(me.lineup.forwardLines[i]))}` }))]} />
            <span className="small">Defence</span>
            <Seg label="Defence pair to shadow their top line" value={shadow.def == null ? "off" : String(shadow.def)} onChange={(v) => setShadow({ def: toNum(v) })}
              options={[{ v: "off", label: "Off" }, ...[0, 1, 2].map((i) => ({ v: String(i), label: `Pair ${i + 1}`, title: `Defence ${Math.round(lineDef(me.lineup.defensePairs[i]))}` }))]} />
          </div>
          <table className="tbl compact inset" style={{ marginTop: "var(--sp-2)" }}>
            <thead><tr><th className="l">Your unit</th><th>Defence</th><th>Offence</th></tr></thead>
            <tbody>
              {me.lineup.forwardLines.map((ln, i) => <tr key={`f${i}`} className={shadow.fwd === i ? "picked" : undefined}><td className="l">Line {i + 1}</td><td>{Math.round(lineDef(ln))}</td><td className="dim">{Math.round(avg(ln.map((id) => (id != null ? me.players.get(id)?.offense ?? 0 : 0))))}</td></tr>)}
              {me.lineup.defensePairs.map((pr, i) => <tr key={`d${i}`} className={shadow.def === i ? "picked" : undefined}><td className="l">Pair {i + 1}{i === bestPair ? <span className="faint small"> best defensively</span> : null}</td><td>{Math.round(lineDef(pr))}</td><td className="dim">{Math.round(avg(pr.map((id) => (id != null ? me.players.get(id)?.offense ?? 0 : 0))))}</td></tr>)}
            </tbody>
          </table>
          <p className="small muted" style={{ marginTop: "var(--sp-2)" }}>
            Your lines follow theirs, so every line still gets its turn. A shutdown pair jumps on every time their top line does and logs heavy minutes. Matching works fully at home, where you have the last change, and on about half their shifts on the road{home != null ? ` (this one is ${home ? "at home" : "on the road"})` : ""}. Sending a weak line out against their best makes things worse, not better.
          </p>
        </div>
      </div>
    </section>
  );
}

function Systems({ season, me }: { season: Season; me: SimTeam }) {
  const gm = useGm();
  const base = systemKey({ ...DEFAULT_TACTICS, ...gm.tactics[me.id] });
  const fam = season.familiarity ?? { [base]: 100 };
  const rows = STYLES.flatMap((s) => FORECHECKS.map((f) => `${s}/${f}`));
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Your systems</h2><span className="note">how well the players know each one</span></div>
      <table className="tbl compact">
        <tbody>{rows.map((k) => (
          <tr key={k} className={k === base ? "picked" : undefined}>
            <td className="l">{sysName(k)}{k === base ? <span className="faint small"> your usual</span> : null}</td>
            <td style={{ width: "40%" }}><div className="meter"><span style={{ width: `${fam[k] ?? 0}%` }} /></div></td>
            <td className="dim" style={{ width: 48 }}>{Math.round(fam[k] ?? 0)}%</td>
          </tr>
        ))}</tbody>
      </table>
      <div className="sheet-foot">A game running a system teaches {LEARN_PER_GAME} points of it; the others fade a point a game.</div>
    </section>
  );
}

function Results({ log }: { log: PlanGame[] }) {
  const line = (label: string, gs: PlanGame[]) => {
    if (!gs.length) return null;
    const w = gs.filter((g) => g.res === "W").length, otl = gs.filter((g) => g.res === "OTL").length;
    const gf = gs.reduce((s, g) => s + g.gf, 0), ga = gs.reduce((s, g) => s + g.ga, 0);
    return <tr key={label}><td className="l">{label}</td><td>{gs.length}</td><td>{w}-{gs.length - w - otl}-{otl}</td><td className={gf - ga >= 0 ? "good-t" : "bad-t"}>{signed(gf - ga)}</td></tr>;
  };
  const systems = [...new Set(log.map((g) => g.sys))];
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>How your plans have gone</h2><span className="note">this season</span></div>
      {log.length === 0 ? <div className="empty">Results show up here as you play.</div> : (
        <table className="tbl compact">
          <thead><tr><th className="l">Games</th><th>GP</th><th>Record</th><th>Goal diff.</th></tr></thead>
          <tbody>
            {line("Your usual tactics", log.filter((g) => !g.plan))}
            {line("With a game plan", log.filter((g) => g.plan))}
            {line("With line matching", log.filter((g) => g.shadow))}
            {systems.length > 1 && systems.map((s) => line(sysName(s), log.filter((g) => g.sys === s)))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function SavedPlans({ season, you, onPick }: { season: Season; you: string; onPick: (tri: string) => void }) {
  const gm = useGm();
  const plans = Object.entries(gm.gamePlans).filter(([tri]) => tri !== you);
  const nextVs = (tri: string) => season.schedule.find((g) => !g.result && ((g.homeTri === you && g.awayTri === tri) || (g.awayTri === you && g.homeTri === tri)));
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Your game plans</h2><span className="note">{plans.length ? `${plans.length} club${plans.length === 1 ? "" : "s"}` : "none yet"}</span></div>
      {plans.length === 0 ? <div className="empty">Pick an opponent above and set a plan: it’s used every time you play them.</div> : (
        <table className="tbl compact">
          <thead><tr><th className="l">Opponent</th><th className="l">System</th><th className="l">Matching</th><th className="l">Next meeting</th><th /></tr></thead>
          <tbody>{plans.map(([tri, p]) => { const n = nextVs(tri); return (
            <tr key={tri}>
              <td className="l"><TeamLink tri={tri} label={teamByTri(tri)?.name} /></td>
              <td className="l small">{[p.style && (TACTIC_LABELS.style[p.style]), p.forecheck && `${TACTIC_LABELS.forecheck[p.forecheck]} forecheck`].filter(Boolean).join(", ") || <span className="faint">Usual</span>}</td>
              <td className="l small">{[p.shadow?.fwd != null && `Line ${p.shadow.fwd + 1}`, p.shadow?.def != null && `Pair ${p.shadow.def + 1}`].filter(Boolean).join(", ") || <span className="faint">None</span>}</td>
              <td className="l small dim">{n ? `${fmtDay(season.year, n.day, true)}, ${n.homeTri === you ? "home" : "away"}` : "-"}</td>
              <td><div className="row" style={{ gap: 6, justifyContent: "flex-end" }}><button className="btn btn-sm" onClick={() => { onPick(tri); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Edit</button><button className="btn btn-sm" onClick={() => gm.setGamePlan(tri, null)}>Clear</button></div></td>
            </tr>
          ); })}</tbody>
        </table>
      )}
    </section>
  );
}
