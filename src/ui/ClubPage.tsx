/**
 * Any other club, the way you see your own: record and standing, cap sheet,
 * the coach's tactics, roster (NHL and minors) with this season's stats, lines,
 * recent and upcoming games, and injuries. Read-only, with a shortcut to
 * propose a trade.
 */
import { count } from "../engine/words.ts";
import { signed } from "./format.ts";
import { estimateFromToday } from "./medicalOffice.ts";
import { ClubShotProfile } from "./ShotMap.tsx";
import { useMemo, useState, type CSSProperties } from "react";
import { clubAccent } from "./teamColors.ts";
import leagueData from "../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../engine/roster.ts";
import { autoLineupFor } from "../engine/roster.ts";
import { useGm, gmFor, usePlayerPool, capUsedFor, currentCap, offerContext, staffFor, captaincyFor } from "./store.ts";
import { ROLES, ROLE_LABEL, grade } from "../engine/coaches.ts";
import { askingPrice } from "../engine/season/offers.ts";
import Deal from "./gm/Deal.tsx";
import TradeConfirm, { tradeResult } from "./gm/TradeConfirm.tsx";
import { allPlayers, teamByTri } from "./league.ts";
import { splitRoster, activeCount, aiAssignments, minorsSet, capCharge } from "../engine/minors.ts";
import { aiTacticsMap } from "../engine/aiCoach.ts";
import { TACTIC_LABELS, DEFAULT_TACTICS } from "../engine/tactics.ts";
import { rank } from "../engine/season/standings.ts";
import { activeInjuries, currentDay } from "../engine/season/season.ts";
import { formatCap } from "../engine/contracts.ts";
import { getSeason } from "./season/seasonSession.ts";
import { tradeTerms } from "./tradeOffice.ts";
import { useNav } from "./nav.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { PageHead, Sheet, Meter, Seg, seasonLabel } from "./kit.tsx";
import { fmtDay } from "../engine/season/calendar.ts";
const seasonYearOf = () => useGm.getState().seasonYear;
import FranchiseHistory from "./FranchiseHistory.tsx";
import Rivals from "./Rivals.tsx";
import { knower, rangeText } from "./scoutingOffice.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const POS_ORDER: Record<string, number> = { C: 0, LW: 1, RW: 2, D: 3, G: 4 };
const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th"}`;
const last = (name: string) => name.split(" ").slice(1).join(" ") || name;

export default function ClubPage({ tri }: { tri: string }) {
  return teamByTri(tri) ? <Club key={tri} tri={tri} /> : <PageHead title="Team not found" />;
}

function Club({ tri }: { tri: string }) {
  const pool = usePlayerPool();
  const you = useGm((s) => s.teamTri);
  const assignments = useGm((s) => s.assignments);
  const deadCap = useGm((s) => s.deadCap);
  const seasonYear = useGm((s) => s.seasonYear);
  const seasonEpoch = useGm((s) => s.seasonEpoch);
  const cap = useGm((s) => currentCap(s));
  const tradeLocked = useGm((s) => s.tradeDeadline.passed && !s.draft && !s.fa);
  const tradeWith = useNav((s) => s.tradeWith);
  const [view, setView] = useState<"club" | "history">("club");
  const executeOffer = useGm((s) => s.executeOffer);
  const offseason = useGm((s) => !!s.draft || !!s.fa);
  const [askId, setAskId] = useState<number | null>(null);
  const [done, setDone] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(false); // the asking price, waiting on your OK
  const team = teamByTri(tri)!;
  const colour = clubAccent(tri);

  const season = getSeason(seasonEpoch, seasonYear);
  const players = allPlayers(pool);
  const roster = players.filter((p) => p.team === tri).sort((a, b) => (POS_ORDER[a.pos] - POS_ORDER[b.pos]) || b.overall - a.overall);
  const letters = captaincyFor(useGm.getState(), tri, roster);
  const split = splitRoster(roster, aiAssignments(roster));
  const minorIds = new Set(split.minors.map((p) => p.id));
  const nhl = roster.filter((p) => !minorIds.has(p.id));
  const minors = roster.filter((p) => minorIds.has(p.id));
  const capUsed = capUsedFor(tri, players, {}, null, deadCap);
  const leagueMinors = minorsSet(players, assignments, you);
  const tactics = aiTacticsMap(players, leagueMinors, you)[tri] ?? DEFAULT_TACTICS;
  const lineup = autoLineupFor(players, tri, leagueMinors);
  const byId = new Map(players.map((p) => [p.id, p]));
  const see = knower(useGm.getState(), players); // what your scouts know about their players
  const canAsk = !!you && you !== tri && !tradeLocked;
  const terms = useMemo(() => tradeTerms(useGm.getState(), offseason ? null : season), [pool]); // eslint-disable-line react-hooks/exhaustive-deps
  const ask = useMemo(() => {
    if (askId == null || !you) return null;
    const ctx = offerContext(useGm.getState(), players, offseason ? "offseason" : "season", offseason ? 0 : currentDay(season), season.records, terms);
    return askingPrice(ctx, askId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askId, pool]);
  const askPlayer = askId != null ? byId.get(askId) : undefined;
  const nm = (id: number | null) => (id == null ? "-" : last(byId.get(id)?.name ?? `#${id}`));

  // standing
  const rec = season.records[tri];
  const divRank = rank(LEAGUE.teams.filter((t) => t.division === team.division).map((t) => t.tri), season.records).indexOf(tri) + 1;
  const confRank = rank(LEAGUE.teams.filter((t) => t.conference === team.conference).map((t) => t.tri), season.records).indexOf(tri) + 1;
  const played = rec && rec.gp > 0;

  // games
  const games = season.schedule.filter((g) => g.homeTri === tri || g.awayTri === tri);
  const recent = games.filter((g) => g.result).slice(-6).reverse();
  const upcoming = games.filter((g) => !g.result).slice(0, 5);
  const injuries = activeInjuries(season).filter((i) => i.team === tri);
  const day = currentDay(season);

  const seasonCell = (p: LeaguePlayer) => {
    const st = season.playerStats[p.id];
    if (!st || st.gp === 0) return <span className="faint">-</span>;
    if (p.pos === "G") return <>{st.gp} GP, {st.gWins} W, {st.shotsAgainst ? (st.saves / st.shotsAgainst).toFixed(3).replace(/^0/, "") : "-"}</>;
    return <>{st.gp} GP, {st.g} G, {st.a} A, <strong>{st.p} P</strong></>;
  };
  const row = (p: LeaguePlayer) => (
    <tr key={p.id}>
      <td className="l"><PlayerLink id={p.id} name={p.name} />{letters.captain === p.id && <> <span className="badge accent" title="Captain">C</span></>}{letters.alternates.includes(p.id) && <> <span className="badge" title="Alternate captain">A</span></>}</td>
      <td className="l dim">{p.pos}</td>
      <td>{p.age ?? "-"}</td>
      {(() => { const { known, report: r } = see(p); return <>
        <td className="strong">{known.ovrExact ? p.overall : <span className="range" title="Your scouts' range: send a scout for a full report">{rangeText(r.ovrLo, r.ovrHi)}</span>}</td>
        <td className={r.potLo === r.potHi && r.pot > p.overall ? "good-t" : "dim"}>{r.potLo === r.potHi ? r.pot : <span className="range" title="Your scouts' range: send a scout for a full report">{rangeText(r.potLo, r.potHi)}</span>}</td>
      </>; })()}
      <td>{p.contract ? formatCap(capCharge(p.contract.capHit, minorIds.has(p.id))) : "-"}</td>
      <td title={p.contract?.extension ? `Signed an extension: ${p.contract.extension.years} years at ${formatCap(p.contract.extension.capHit)} from next season` : undefined}>{p.contract?.yearsRemaining ?? "-"}{p.contract?.extension && <span className="dim xs"> +{p.contract.extension.years}</span>}</td>
      <td className="l small">{seasonCell(p)}</td>
      {canAsk && <td><button className="btn btn-sm btn-quiet" aria-pressed={askId === p.id} onClick={() => { setDone(null); setAskId(askId === p.id ? null : p.id); }}>Asking price</button></td>}
    </tr>
  );
  const gameLine = (g: (typeof games)[number]) => {
    const home = g.homeTri === tri;
    const opp = home ? g.awayTri : g.homeTri;
    const r = g.result;
    const mine = r ? (home ? r.homeGoals : r.awayGoals) : 0;
    const theirs = r ? (home ? r.awayGoals : r.homeGoals) : 0;
    const won = r?.winner === tri;
    return (
      <tr key={g.id}>
        <td className="l dim" style={{ width: 64 }}>{fmtDay(seasonYearOf(), g.day)}</td>
        <td className="l"><span className="faint" style={{ display: "inline-block", width: 22 }}>{home ? "vs" : "at"}</span><TeamLink tri={opp} label={teamByTri(opp)?.short ?? opp} /></td>
        <td>{r ? <><strong className={won ? "good-t" : r.endedIn === "REG" ? "bad-t" : "warn-t"}>{won ? "W" : r.endedIn === "REG" ? "L" : "OTL"}</strong> {mine}-{theirs}{r.endedIn !== "REG" ? ` ${r.endedIn}` : ""}</> : <span className="faint">upcoming</span>}</td>
      </tr>
    );
  };

  return (
    <>
      <PageHead
        title={team.name}
        club={tri}
        sub={played
          ? `${ordinal(divRank)} in the ${team.division}, ${ordinal(confRank)} in the ${team.conference} Conference. ${rec.w}-${rec.l}-${rec.otl}, ${count(rec.pts, "point")} in ${seasonLabel(season.year)}.`
          : `${team.division} Division, ${team.conference} Conference. No games yet in ${seasonLabel(season.year)}.`}
        actions={<>
          <Seg label="View" value={view} onChange={setView} options={[{ v: "club", label: "Club" }, { v: "history", label: "History" }]} />
          {you && you !== tri && <button className="btn btn-primary" onClick={() => tradeWith(tri)} disabled={tradeLocked} title={tradeLocked ? "The trade deadline has passed" : undefined}>Propose a trade</button>}
        </>}
      />

      {view === "history" ? <FranchiseHistory tri={tri} /> : (<>

      {/* the cap bar in this club's own colour; buttons stay yours */}
      <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)", "--accent-fill": colour.fill, "--accent": colour.text } as CSSProperties}>
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          {played && <div className="stat"><div className="v">{rec.pts}</div><div className="k">points in {count(rec.gp, "game")}</div></div>}
          {played && <div className="stat"><div className={`v ${rec.gf - rec.ga > 0 ? "good-t" : rec.gf - rec.ga < 0 ? "bad-t" : ""}`}>{signed(rec.gf - rec.ga)}</div><div className="k">goal differential ({rec.gf} for, {rec.ga} against)</div></div>}
          <div className="stat"><div className="v">{formatCap(capUsed)}</div><div className="k">payroll, of a {formatCap(cap)} cap</div></div>
          <div className="stat"><div className={`v ${cap - capUsed < 0 ? "bad-t" : ""}`}>{formatCap(Math.abs(cap - capUsed))}</div><div className="k">{cap - capUsed >= 0 ? "cap space" : "over the cap"}</div></div>
          <div className="stat"><div className="v">{activeCount(nhl)}<span className="faint" style={{ fontSize: "var(--fs-md)" }}> + {minors.length}</span></div><div className="k">NHL roster + minors</div></div>
        </div>
        <Meter pct={(capUsed / cap) * 100} over={capUsed > cap} />
      </section>

      {done && <div className={`callout ${done.ok ? "good" : "warn"}`} role="status" style={{ marginBottom: "var(--sp-4)" }}><span>{done.text}</span><span className="actions"><button className="btn btn-sm" onClick={() => setDone(null)}>OK</button></span></div>}
      {confirming && ask?.offer && <TradeConfirm offer={ask.offer} byId={byId} onNo={() => setConfirming(false)} onYes={() => {
        const offer = ask.offer!, say = tradeResult(offer, byId);
        const ok = executeOffer(offer, terms);
        setConfirming(false); setDone({ ok, text: ok ? say.done : say.off });
        if (ok) setAskId(null);
      }} />}
      {askPlayer && ask && (
        <section className="sheet" style={{ marginBottom: "var(--sp-4)", borderColor: "var(--accent-line)" }}>
          <div className="sheet-head">
            <h2>What it would take to get {askPlayer.name}</h2>
            <div className="tools"><button className="btn btn-sm btn-quiet" onClick={() => setAskId(null)}>Close</button></div>
          </div>
          <div style={{ padding: "0 var(--edge) var(--sp-2)" }}>
            {ask.offer ? (
              <Deal offer={ask.offer} byId={byId} worth={terms.worth}
                header={<span className="muted small">{ask.reason}</span>}
                actions={<button className="btn btn-sm btn-primary" onClick={() => setConfirming(true)}>Make the trade</button>} />
            ) : <p className="muted" style={{ padding: "var(--sp-3) 0" }}>{ask.reason}</p>}
          </div>
        </section>
      )}

      <div className="cols cols-main">
        <section className="sheet">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>POT</th><th>Cap hit</th><th>Years</th><th className="l">{seasonLabel(season.year)}</th>{canAsk && <th />}</tr>
              </thead>
              <tbody>
                <tr className="group"><td colSpan={canAsk ? 9 : 8}>NHL roster, {activeCount(nhl)}{nhl.length > activeCount(nhl) ? ` and ${nhl.length - activeCount(nhl)} on injured reserve` : ""}</td></tr>
                {nhl.map(row)}
                {minors.length > 0 && <tr className="group"><td colSpan={canAsk ? 9 : 8}>Minor-league affiliate, {minors.length}</td></tr>}
                {minors.map(row)}
              </tbody>
            </table>
          </div>
        </section>

        <div className="stack">
          <ClubShotProfile season={season} tri={tri} />
          <Sheet title="Front office" pad={false}>
            <table className="tbl compact">
              <tbody>
                {tri !== useGm.getState().teamTri && (() => {
                  const g = gmFor(useGm.getState(), tri);
                  return <tr><td className="l muted">General manager</td><td className="l">{g.name}</td><td className="dim small">since {g.since}</td></tr>;
                })()}
                {ROLES.map((r) => {
                  const c = staffFor(useGm.getState(), tri)[r];
                  return (
                    <tr key={r}>
                      <td className="l muted">{ROLE_LABEL[r]}</td>
                      <td className="l">{c ? c.name : <span className="bad-t">Vacant</span>}</td>
                      <td>{c ? <span title={grade(c.rating)}>{c.rating}</span> : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Sheet>

          <Sheet title="Coach’s tactics" pad={false}>
            <table className="tbl compact">
              <tbody>
                <tr><td className="l muted">Style</td><td className="l">{TACTIC_LABELS.style[tactics.style]}</td></tr>
                <tr><td className="l muted">Forecheck</td><td className="l">{TACTIC_LABELS.forecheck[tactics.forecheck]}</td></tr>
                <tr><td className="l muted">Line deployment</td><td className="l">{TACTIC_LABELS.deployment[tactics.deployment]}</td></tr>
                <tr><td className="l muted">Goalie workload</td><td className="l">{TACTIC_LABELS.goalieWorkload[tactics.goalieWorkload]}</td></tr>
                <tr><td className="l muted">Pulling the goalie</td><td className="l">{TACTIC_LABELS.goaliePull[tactics.goaliePull ?? "normal"]}</td></tr>
              </tbody>
            </table>
          </Sheet>

          <Sheet title="Lines" note="as the coach dresses them" pad={false}>
            <table className="tbl compact">
              <tbody>
                {lineup.forwardLines.map((ln, i) => (
                  <tr key={`f${i}`}><td className="l dim" style={{ width: 56 }}>Line {i + 1}</td><td className="l">{ln.map(nm).join(", ")}</td></tr>
                ))}
                {lineup.defensePairs.map((pr, i) => (
                  <tr key={`d${i}`}><td className="l dim">Pair {i + 1}</td><td className="l">{pr.map(nm).join(", ")}</td></tr>
                ))}
                <tr><td className="l dim">Goal</td><td className="l">{nm(lineup.starter)}, backup {nm(lineup.backup)}</td></tr>
              </tbody>
            </table>
          </Sheet>

          <Sheet title="Games" pad={false}>
            {recent.length + upcoming.length === 0 ? <div className="empty">No games scheduled.</div> : (
              <table className="tbl compact">
                <tbody>
                  {recent.map(gameLine)}
                  {upcoming.length > 0 && recent.length > 0 && <tr className="group"><td colSpan={3}>Coming up</td></tr>}
                  {upcoming.map(gameLine)}
                </tbody>
              </table>
            )}
          </Sheet>

          {injuries.length > 0 && (
            <Sheet title="Injuries" note={`${injuries.length} out`} pad={false}>
              <table className="tbl compact">
                <tbody>
                  {injuries.map((i) => (
                    <tr key={i.playerId}>
                      <td className="l"><PlayerLink id={i.playerId} name={i.name} /> <span className="faint small">{i.pos}</span></td>
                      <td className="l dim small">{i.type}</td>
                      <td className="warn-t small">{estimateFromToday(i, day)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Sheet>
          )}
          <Rivals tri={tri} />
        </div>
      </div>
      </>)}
    </>
  );
}
