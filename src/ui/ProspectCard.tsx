/**
 * A draft prospect's profile: who he is (where he's from, where he plays, his size and birthday),
 * what your scouts make of him, as far as they've seen him (his ratings as a range, his strengths and
 * weaknesses, the NHL player his game resembles, where his ceiling puts him in a lineup), the public
 * book on him (consensus rank and where he's projected to go), his combine and interviews, your scouts'
 * notes, and where he went if he's been drafted. Open it from any prospect's name on the draft board,
 * the selections list or your scouting list.
 */
import { useMemo } from "react";
import { whenLabel } from "../engine/season/calendar.ts";
import Modal from "./Modal.tsx";
import { useProspectModal } from "./prospectModal.ts";
import { useGm, draftClassYear } from "./store.ts";
import { LEAGUE, teamByTri } from "./league.ts";
import { prospectRegionOf } from "./scoutingOffice.ts";
import { generateProspectClass } from "../engine/offseason/prospects.ts";
import { scoutReport, consensusValue, MAX_SCOUT_LEVEL, SCOUT_LEVEL_LABEL } from "../engine/offseason/scouting.ts";
import { REGION } from "../engine/scoutTrips.ts";
import { nationOf, nationName } from "../engine/intl.ts";
import nationsTable from "../data/generated/nations.json";
import { prospectFromDraft, leagueName } from "../engine/pipeline.ts";
import { projection, eta } from "../engine/farmReport.ts";
import { curveDelta, arcOf } from "../engine/arcs.ts";
import { traitsOf, TRAIT_LABEL, TRAIT_TIP, TRAIT_TONE } from "../engine/personality.ts";
import { combineClass, combineResults, showResult, testField, rankIn, TESTS, SKATER_TESTS, GOALIE_TESTS } from "../engine/offseason/combine.ts";
import { combineHeld } from "./combineOffice.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { sizeOf, readOf, resembles, feet, amateurPast, type PastSeason } from "../engine/prospectProfile.ts";
import { lineOn, type ProspectLine } from "../engine/pipeline.ts";
import { prospectDate } from "./prospectOffice.ts";
import { peekSeason } from "./season/seasonSession.ts";

const NATIONS = nationsTable as unknown as Record<string, string>;
const POS_NAME: Record<string, string> = { C: "centre", LW: "left wing", RW: "right wing", D: "defenceman", G: "goalie" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Where the public board says he'll go. */
const projectedRange = (rank: number) => rank <= 3 ? "a top-three pick" : rank <= 10 ? "a top-ten pick" : rank <= 20 ? "a mid-first-round pick" : rank <= 32 ? "a late first-rounder" : rank <= 64 ? "a second-rounder" : rank <= 96 ? "a third-rounder" : rank <= 160 ? "a mid-round pick" : "a late-round flier, if he's drafted at all";

export default function ProspectCard() {
  const p = useProspectModal((s) => s.p);
  const close = useProspectModal((s) => s.close);
  return p ? <Profile p={p} close={close} /> : null;
}

function Profile({ p, close }: { p: LeaguePlayer; close: () => void }) {
  const gm = useGm();
  const classYear = draftClassYear(gm);
  const year = gm.draft?.year ?? classYear;
  const levels = gm.scouting.year === classYear ? gm.scouting.levels : {};
  const progress = levels[p.id] ?? 0;
  const level = Math.floor(progress + 1e-9);
  const r = scoutReport(p, level);
  const watched = (gm.scoutDesk?.watch ?? []).includes(p.id);
  const pick = gm.draft?.picks.find((x) => x.playerId === p.id);
  const onClock = gm.draft && gm.draft.onClock < gm.draft.order.length ? gm.draft.order[gm.draft.onClock] : null;
  const canDraft = !!gm.draft && !pick && onClock === gm.teamTri && gm.draft.pool.some((x) => x.id === p.id);

  // the consensus rank across the whole class (the draft's picks included), as it stood before the draft
  const cls = useMemo(() => {
    const all = generateProspectClass(year, 240, year);
    return (all.some((x) => x.id === p.id) ? all : [...all, p]).sort((a, b) => consensusValue(b) - consensusValue(a));
  }, [year, p]);
  const rank = cls.findIndex((x) => x.id === p.id) + 1;

  const nation = nationOf(p.id, NATIONS);
  const home = prospectFromDraft(p, "", year, 1, nation); // the same birthday and amateur club he'll carry once drafted
  const [by, bm, bd] = home.born.split("-").map(Number);
  const size = sizeOf(p);
  const read = readOf(p);
  const like = level >= 2 ? resembles(p, LEAGUE.players) : null;
  const ceiling = r.exact ? (p.potential ?? p.overall) : r.pot;
  const when = eta(r.ovr, ceiling, p.age ?? 18, p.pos, (o, a) => curveDelta(Math.round(o), a, ceiling, p.pos, arcOf(p.id)));
  const held = combineHeld(gm, classYear);
  const invited = held && combineClass(classYear).ids.has(p.id);
  const field = invited ? testField(classYear) : null;
  const results = invited ? combineResults(p) : {};
  const tests = p.pos === "G" ? GOALIE_TESTS : SKATER_TESTS;
  const traits = invited || r.exact ? traitsOf(p) : null;
  const notes = (gm.scoutDesk?.log ?? []).filter((l) => l.body.includes(p.name)).slice(-4).reverse();
  const shot = p.shoots === "R" ? "right" : "left";
  // his record: the draft year (so far, if it's still being played) and often the season before
  const past = amateurPast(p, year, home);
  const season = peekSeason();
  const lines: { s: PastSeason; l: ProspectLine; live: boolean }[] = past.map((x) => {
    const done = !x.draftYear || !!gm.draft || gm.seasonYear > x.seasonYear;
    const date = done ? new Date(Date.UTC(x.seasonYear + 1, 5, 30)) : prospectDate(season, x.seasonYear, false);
    const l = lineOn({ id: p.id, pos: p.pos, ovr: x.ovr, league: x.league, club: x.club }, x.seasonYear, date);
    return { s: x, l, live: !done && season?.phase === "regular" };
  });
  const isG = p.pos === "G";

  return (
    <Modal open onClose={close} title={`${p.name}, prospect profile`}>
      <div className="dialog-head" style={{ alignItems: "stretch" }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: "var(--fs-xl)" }}>{p.name}</h2>
          <div className="muted" style={{ marginTop: 2 }}>
            {POS_NAME[p.pos] ? POS_NAME[p.pos][0].toUpperCase() + POS_NAME[p.pos].slice(1) : p.pos}, {p.pos === "G" ? `catches ${shot}` : `shoots ${shot}`}. {home.club}, {leagueName(home.league)}.
          </div>
          <div className="small" style={{ marginTop: 4 }}>
            {pick ? <strong>Drafted {pick.overall}{pick.overall === 1 ? "st" : pick.overall === 2 ? "nd" : pick.overall === 3 ? "rd" : "th"} overall by the {teamByTri(pick.team)?.name ?? pick.team}, round {pick.round}</strong>
              : <>{year} draft prospect: consensus No. {rank}, projected {projectedRange(rank)}.</>}
          </div>
        </div>
        <div className="stats" style={{ gap: "var(--sp-5)", alignItems: "center" }}>
          <div className="stat"><div className="v">{r.exact ? p.overall : `${r.ovrLo}-${r.ovrHi}`}</div><div className="k">overall now</div></div>
          <div className="stat"><div className={`v${r.exact ? " good-t" : ""}`}>{r.exact ? (p.potential ?? p.overall) : `${r.potLo}-${r.potHi}`}</div><div className="k">ceiling{r.exact ? "" : ", scouts’ range"}</div></div>
        </div>
        <div style={{ display: "grid", gap: 4, alignSelf: "center" }}>
          {canDraft && <button className="btn btn-sm btn-primary" onClick={() => { gm.draftSelect(p.id); close(); }}>Draft him</button>}
          {!r.exact && !pick && <button className="btn btn-sm" aria-pressed={watched} onClick={() => gm.toggleWatch(p.id)} title="Your amateur scouts watch the players on your scouting list first whenever they’re in his region">{watched ? "On scouting list" : "Add to scouting list"}</button>}
        </div>
        <button className="btn btn-quiet" onClick={close} aria-label="Close profile" style={{ alignSelf: "center" }}>Close</button>
      </div>

      <div className="dialog-body">
        <div className="figures prospect-bio" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="figure static"><span className="k">Born</span><span className="v">{MONTHS[bm - 1]} {bd}</span><span className="s">{by}, age {p.age}</span></div>
          <div className="figure static"><span className="k">From</span><span className="v">{nationName(nation)}</span><span className="s">scouted in {REGION[prospectRegionOf(p)].name}</span></div>
          <div className="figure static"><span className="k">Size</span><span className="v">{feet(size.inches)}</span><span className="s">{size.pounds} lb</span></div>
        </div>

        <div className="cols cols-wide">
          <div className="stack" style={{ gap: "var(--sp-4)" }}>
            <section>
              <h3 className="gp-h">Stats</h3>
              <table className="tbl compact prospect-stats">
                <thead><tr><th className="l">Season</th><th className="l">Club</th><th className="l">League</th><th>GP</th>{isG ? <><th>SV%</th><th>GAA</th></> : <><th>G</th><th>A</th><th>P</th><th>P/GP</th></>}</tr></thead>
                <tbody>
                  {lines.map(({ s: x, l, live }) => (
                    <tr key={x.seasonYear}>
                      <td className="l">{l.season}{x.draftYear && <span className="faint small">{live ? ", draft year so far" : ", draft year"}</span>}</td>
                      <td className="l">{l.club}</td>
                      <td className="l dim">{x.league === "U20EURO" ? "U20" : x.league}</td>
                      <td>{l.gp}</td>
                      {isG ? <><td>{l.svp != null ? l.svp.toFixed(3).replace(/^0/, "") : "-"}</td><td>{l.gaa != null ? l.gaa.toFixed(2) : "-"}</td></>
                        : <><td>{l.g}</td><td>{l.a}</td><td className="strong">{l.p}</td><td className="dim">{l.gp ? (l.p / l.gp).toFixed(2) : "-"}</td></>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {lines.some((x) => x.s.draftYear && x.l.gp === 0) && <p className="small faint" style={{ marginTop: 4 }}>His {leagueName(home.league)} season hasn’t started yet.</p>}
            </section>

            <section>
              <h3 className="gp-h">Your scouts’ read</h3>
              {level === 0 ? (
                <p className="small">Your scouts haven’t seen him play yet: all you have is the public book, which has him {projectedRange(rank)}. Put him on your scouting list and send an amateur scout to {REGION[prospectRegionOf(p)].name} to get a look.</p>
              ) : (
                <>
                  <p>
                    A {size.inches >= 74 ? "big" : size.inches <= 69 ? "smaller" : ""}{size.inches >= 74 || size.inches <= 69 ? ", " : ""}{shot}-{p.pos === "G" ? "catching" : "shooting"} {POS_NAME[p.pos]} out of {/^[A-Z]{2,}$/.test(leagueName(home.league)) ? "the " : ""}{leagueName(home.league)}, with {read.best[0]}{read.best[1] ? ` and ${read.best[1]}` : ""}.
                    {level >= 2 && read.worst.length > 0 && <> The knock on him: {read.worst.join(", and ")}.</>}
                  </p>
                  <p className="small" style={{ marginTop: "var(--sp-2)" }}>
                    Your scouts see {projection(p.pos, ceiling)} at his ceiling, {when.text}.
                    {like && <> His game reminds them of <strong>{like.name}</strong>{teamByTri(like.team) ? ` (${teamByTri(like.team)!.short})` : ""}, in style if not yet in polish.</>}
                  </p>
                  {level >= 2 && (
                    <div className="row-wrap small" style={{ gap: "var(--sp-4)", marginTop: "var(--sp-2)" }}>
                      <div><strong>Strengths</strong><ul className="plain">{read.best.map((b) => <li key={b}>{b}</li>)}</ul></div>
                      <div><strong>To work on</strong><ul className="plain">{read.worst.map((b) => <li key={b}>{b}</li>)}</ul></div>
                    </div>
                  )}
                </>
              )}
              <p className="small faint" style={{ marginTop: "var(--sp-2)" }}>
                {SCOUT_LEVEL_LABEL[level]}{level < MAX_SCOUT_LEVEL ? `: ${Math.round((progress - level) * 100)}% of the way to ${SCOUT_LEVEL_LABEL[level + 1].toLowerCase()}. More games seen narrow the range${level < 2 ? ", and a detailed report adds his weaknesses and who he plays like" : ""}.` : ": his true ratings."}
              </p>
            </section>

            {notes.length > 0 && (
              <section>
                <h3 className="gp-h">From your scouts’ reports</h3>
                {notes.map((n, i) => <p key={i} className="small" style={{ marginBottom: 6 }}><strong>{n.scout}</strong>, {n.title.toLowerCase()} <span className="faint">({whenLabel(n.when, n.year)})</span></p>)}
              </section>
            )}
          </div>

          <div className="stack" style={{ gap: "var(--sp-3)" }}>
            <section className="sheet sheet-pad">
              <h3 style={{ marginBottom: "var(--sp-2)" }}>Personality</h3>
              {traits == null ? <p className="small muted">Nobody has sat down with him yet. The combine interviews (the top {100} on the public board) or a full report would tell you.</p>
                : traits.length === 0 ? <p className="small muted">Nothing stood out in the interviews: a steady kid.</p>
                : traits.map((t) => <div key={t} className="small" style={{ marginBottom: 4 }}><span className={`badge ${TRAIT_TONE[t]}`}>{TRAIT_LABEL[t]}</span> <span className="muted">{TRAIT_TIP[t]}</span></div>)}
            </section>
            <section className="sheet sheet-pad">
              <h3 style={{ marginBottom: "var(--sp-2)" }}>Draft combine</h3>
              {!held ? <p className="small muted">The combine is held when the regular season ends.</p>
                : !invited ? <p className="small muted">Not invited: only the top 100 on the public board are tested.</p>
                : <table className="tbl compact"><tbody>{tests.map((k) => { const v = results[k]; if (v == null) return null; const rk = rankIn(field![k], k, v); return (
                    <tr key={k}><td className="l">{TESTS[k].label}</td><td className={rk <= 10 ? "good-t strong" : undefined}>{showResult(k, v)} <span className="faint xs">{TESTS[k].unit}</span></td><td className="dim small">{rk} of {field![k].length}</td></tr>
                  ); })}</tbody></table>}
            </section>
          </div>
        </div>
      </div>
    </Modal>
  );
}

/** A prospect's name that opens his profile. */
export function ProspectName({ p, bold }: { p: LeaguePlayer; bold?: boolean }) {
  const open = useProspectModal((s) => s.open);
  return (
    <span role="button" tabIndex={0} className="plink" title="View prospect profile" style={bold ? { fontWeight: 600 } : undefined}
      onClick={(e) => { e.stopPropagation(); open(p); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); open(p); } }}>
      {p.name}
    </span>
  );
}
