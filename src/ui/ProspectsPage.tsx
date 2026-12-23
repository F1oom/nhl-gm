/**
 * Your prospect pipeline: the draft picks you hold the rights to (with the
 * date each must be signed by), the signed prospects back in junior, and your
 * young pros in the minors, each with his league, club and line this season.
 * Sign a prospect to his entry-level deal, bring a signed junior up (or use
 * your one 19-year-old CHL exception to put him in the AHL), or let his
 * rights go. Plus the league's top prospects, club by club.
 */
import { noteFarm } from "./farmOffice.ts";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useGm, usePlayerPool } from "./store.ts";
import { allPlayers } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { ensurePipeline, prospectLine, prospectDate } from "./prospectOffice.ts";
import { ageIn, ageDec31, backToJunior, canSignNow, entryLevelDeal, leagueName, leagueOf, type Prospect, type ProspectLine } from "../engine/pipeline.ts";
import { nationName } from "../engine/intl.ts";
import { minorsSet } from "../engine/minors.ts";
import { formatCap } from "../engine/contracts.ts";
import { PageHead, Seg } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { useNav } from "./nav.ts";

type Tab = "mine" | "league";
type Filter = "all" | "unsigned" | "signed";

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const drafted = (p: Prospect) => (p.draft ? `${p.draft.year}, ${ordinal(p.draft.round)} round (${ordinal(p.draft.overall)})` : "Undrafted");
const fmtDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
function lineCells(l: ProspectLine | undefined, pos: string) {
  if (!l || !l.gp) return <><td className="faint">-</td><td /><td /></>;
  return pos === "G"
    ? <><td>{l.gp}</td><td className="dim">{l.svp ? l.svp.toFixed(3).replace(/^0/, "") : "-"}</td><td className="dim">{l.gaa?.toFixed(2) ?? ""}</td></>
    : <><td>{l.gp}</td><td className="dim">{l.g}-{l.a}</td><td className="strong">{l.p}</td></>;
}

export default function ProspectsPage() {
  useEffect(() => ensurePipeline(), []);
  const gm = useGm();
  const pool = usePlayerPool();
  const go = useNav((s) => s.go);
  const you = gm.teamTri!;
  const season = peekSeason();
  const year = gm.seasonYear;
  const offseason = !!gm.draft || !!gm.fa || (!!season && season.year === year && season.phase !== "regular");
  const startYear = gm.draft?.year ?? gm.fa?.year ?? year; // the season a deal signed now starts in
  const today = prospectDate(season, year, offseason);
  const [tab, setTab] = useState<Tab>("mine");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<number | null>(null);
  const [note, setNote] = useState<{ id: number; text: string; bad?: boolean } | null>(null);

  const all = Object.values(gm.pipeline?.players ?? {});
  const mine = all.filter((p) => p.team === you).sort((a, b) => b.pot - a.pot || b.ovr - a.ovr);
  const shown = mine.filter((p) => filter === "all" || p.status === filter);
  const lines = useMemo(() => new Map(all.map((p) => [p.id, prospectLine(p, season, year, offseason)])), [all, season, year, offseason]);
  const players = useMemo(() => allPlayers(pool), [pool]);
  const minors = useMemo(() => minorsSet(players, gm.assignments, you), [players, gm.assignments, you]);
  const youngPros = players.filter((p) => p.team === you && minors.has(p.id) && (p.age ?? 30) <= 23).sort((a, b) => (b.potential ?? b.overall) - (a.potential ?? a.overall));
  const exceptionUsed = gm.pipeline?.exception?.[you];

  const act = (id: number, f: () => string | null, ok: string) => { const err = f(); setNote({ id, text: err ?? ok, bad: !!err }); if (!err) noteFarm(id, ok, "good"); };

  const unsigned = mine.filter((p) => p.status === "unsigned").length;
  const due = mine.filter((p) => p.status === "unsigned" && p.mustSignBy && p.mustSignBy < `${startYear + (offseason ? 0 : 1)}-09-01`).length;

  return (
    <>
      <PageHead title="Prospects" sub={<>{mine.length} prospects outside the organization ({unsigned} unsigned{due ? <>, <span className="warn-t">{due} must be signed this summer</span></> : null}), {youngPros.length} young pros in the minors.</>}
        actions={<Seg label="View" value={tab} onChange={setTab} options={[{ v: "mine", label: "Your system" }, { v: "league", label: "League’s best" }]} />} />

      {tab === "league" ? <LeagueBoard all={all} lines={lines} you={you} year={year} /> : (
        <>
          <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
            <div className="sheet-head">
              <h2>Draft rights and signed juniors</h2>
              <div className="tools"><Seg label="Show" value={filter} onChange={setFilter} options={[{ v: "all", label: "All" }, { v: "unsigned", label: "Unsigned" }, { v: "signed", label: "Signed" }]} /></div>
            </div>
            <p className="small muted sheet-pad" style={{ paddingBottom: 0 }}>
              A drafted player isn’t under contract: you hold his rights until his must-sign date. Juniors can sign any time (under 20, they go back to junior unless they make your NHL roster, and the deal slides); college and European players sign once their season is over. One 19-year-old from major junior can play in the AHL each season{exceptionUsed != null ? " (you’ve used yours)" : ""}.
            </p>
            {shown.length === 0 ? <div className="empty">No prospects here.</div> : (
              <div className="tbl-wrap">
                <table className="tbl compact">
                  <thead><tr><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th className="l">Nation</th><th className="l">League, club</th><th title="Games played">GP</th><th title="Goals-assists, or save percentage">Line</th><th title="Points, or goals-against average">P</th><th>OVR</th><th>POT</th><th className="l">Status</th></tr></thead>
                  <tbody>
                    {shown.map((p) => {
                      const l = lines.get(p.id);
                      const isOpen = open === p.id;
                      const deal = entryLevelDeal(p, startYear);
                      const why = canSignNow(p, year, today, offseason);
                      const junior = backToJunior(p, startYear);
                      return (
                        <Fragment key={p.id}>
                          <tr className={isOpen ? "picked" : undefined}>
                            <td className="l"><button className="link strong" onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen}>{p.name}</button>{p.wjc?.length ? <span className="badge accent" style={{ marginLeft: 6 }} title={p.wjc.join(", ")}>WJC</span> : null}</td>
                            <td className="l dim">{p.pos}</td>
                            <td>{ageIn(p.born, year)}</td>
                            <td className="l dim">{p.nation}</td>
                            <td className="l"><span className="dim">{leagueName(p.league)}</span> {p.club}</td>
                            {lineCells(l, p.pos)}
                            <td className="strong">{p.ovr}</td>
                            <td>{p.pot}</td>
                            <td className="l small">{p.status === "signed" ? <span className="good-t">Signed{p.contract ? `, ${formatCap(p.contract.capHit)}` : ""}</span>
                              : p.mustSignBy ? <span className={p.mustSignBy < `${startYear + (offseason ? 0 : 1)}-09-01` ? "warn-t" : "muted"}>Sign by {fmtDate(p.mustSignBy)}</span> : <span className="muted">Rights held</span>}</td>
                          </tr>
                          {isOpen && (
                            <tr><td colSpan={11} className="l" style={{ background: "var(--sheet-2)" }}>
                              <div className="sheet-pad" style={{ display: "grid", gap: "var(--sp-2)" }}>
                                <div className="small row-wrap" style={{ gap: "4px var(--sp-5)" }}>
                                  <PlayerLink id={p.id} name="Profile and prospect report" bold />
                                  <span><span className="muted">Drafted:</span> {drafted(p)}{p.draft && p.draft.by !== p.team ? ` by ${p.draft.by}` : ""}</span>
                                  <span><span className="muted">Born</span> {fmtDate(p.born)}, {nationName(p.nation)}</span>
                                  <span><span className="muted">Shoots</span> {p.shoots}</span>
                                  {p.ncaaYear ? <span><span className="muted">College year</span> {p.ncaaYear} of 4</span> : null}
                                  {p.wjc?.length ? <span><span className="muted">World Juniors:</span> {p.wjc.join(", ")}</span> : null}
                                </div>
                                <table className="tbl compact" style={{ maxWidth: 640 }}>
                                  <thead><tr><th className="l">Season</th><th className="l">League</th><th className="l">Club</th><th>GP</th><th>{p.pos === "G" ? "SV%" : "G-A"}</th><th>{p.pos === "G" ? "GAA" : "P"}</th></tr></thead>
                                  <tbody>
                                    {[...p.history, ...(l && l.gp ? [l] : [])].map((h, i) => (
                                      <tr key={i}><td className="l">{h.season.replace("-", "–")}</td><td className="l dim">{leagueOf(h.league).name === h.league ? h.league : leagueName(h.league)}</td><td className="l">{h.club}</td>{lineCells(h, p.pos)}</tr>
                                    ))}
                                  </tbody>
                                </table>
                                <div className="row" style={{ gap: "var(--sp-2)", flexWrap: "wrap", alignItems: "center" }}>
                                  {p.status === "unsigned" ? (
                                    <>
                                      <button className="btn btn-sm btn-primary" disabled={!!why} title={why ?? undefined}
                                        onClick={() => act(p.id, () => gm.signProspect(p.id, { date: today, offseason }), junior ? `${p.name} signed; he goes back to ${p.club} for now.` : `${p.name} signed and joins your minor-league club.`)}>
                                        Sign: {deal.yearsTotal} year{deal.yearsTotal > 1 ? "s" : ""} at {formatCap(deal.capHit)}
                                      </button>
                                      <button className="btn btn-sm btn-quiet" onClick={() => { if (window.confirm(`Give up your rights to ${p.name}? He becomes a free agent and you can’t get him back.`)) gm.releaseRights(p.id); }}>Release rights</button>
                                      <span className="small muted">{why ?? (junior ? `Under 20 in major junior: after signing he goes back to ${p.club} unless you bring him up.` : "He’d turn pro and start in your minors.")}</span>
                                    </>
                                  ) : (
                                    <>
                                      <button className="btn btn-sm btn-primary" onClick={() => act(p.id, () => gm.promoteProspect(p.id, "NHL"), `${p.name} joins your NHL roster.`)}>Bring him up to the NHL</button>
                                      {junior && ageDec31(p.born, startYear) === 19 && <button className="btn btn-sm" disabled={exceptionUsed != null && exceptionUsed !== p.id}
                                        onClick={() => act(p.id, () => gm.promoteProspect(p.id, "AHL"), `${p.name} plays in the AHL this season (your CHL exception).`)}>Use the CHL exception (AHL)</button>}
                                      <span className="small muted">{junior ? `On an entry-level deal (${p.contract ? `${p.contract.yearsTotal} years at ${formatCap(p.contract.capHit)}` : "signed"}), sliding while he’s in junior.` : "Signed; he joins the organization next season."}</span>
                                    </>
                                  )}
                                </div>
                                {note?.id === p.id && <div className={`small ${note.bad ? "bad-t" : "good-t"}`}>{note.text}</div>}
                              </div>
                            </td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="sheet">
            <div className="sheet-head"><h2>Young pros in the minors</h2><span className="note">23 and under</span><div className="tools"><button className="btn btn-sm btn-quiet" onClick={() => go("team")}>Roster page</button></div></div>
            {youngPros.length === 0 ? <div className="empty">None right now.</div> : (
              <table className="tbl compact">
                <thead><tr><th className="l">Player</th><th className="l">Pos</th><th>Age</th><th>OVR</th><th>POT</th><th className="l">Contract</th></tr></thead>
                <tbody>
                  {youngPros.map((p) => (
                    <tr key={p.id}><td className="l"><PlayerLink id={p.id} name={p.name} /></td><td className="l dim">{p.pos}</td><td>{p.age}</td><td className="strong">{p.overall}</td><td>{p.potential ?? "-"}</td>
                      <td className="l small dim">{p.contract ? `${formatCap(p.contract.capHit)} x${p.contract.yearsRemaining}${p.contract.entryLevel ? " (entry-level)" : ""}` : ""}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </>
  );
}

/** The league's best prospects outside the NHL, by potential. */
function LeagueBoard({ all, lines, you, year }: { all: Prospect[]; lines: Map<number, ProspectLine>; you: string; year: number }) {
  const [club, setClub] = useState<string>("all");
  const teams = [...new Set(all.map((p) => p.team))].sort();
  const rows = all.filter((p) => club === "all" || p.team === club).sort((a, b) => b.pot - a.pot || b.ovr - a.ovr).slice(0, 60);
  const depth = teams.map((t) => ({ t, n: all.filter((p) => p.team === t).length, top: all.filter((p) => p.team === t).sort((a, b) => b.pot - a.pot).slice(0, 5).reduce((s, p) => s + p.pot, 0) / 5 }))
    .sort((a, b) => b.top - a.top);
  const rank = depth.findIndex((d) => d.t === you) + 1;
  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>Top prospects</h2><span className="note">by potential; your pipeline ranks {ordinal(rank)} of {depth.length} (its best five)</span>
        <div className="tools">
          <select className="field" aria-label="Club" value={club} onChange={(e) => setClub(e.target.value)}>
            <option value="all">Every club</option>
            {teams.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
      </div>
      <div className="tbl-wrap">
        <table className="tbl compact">
          <thead><tr><th>#</th><th className="l">Player</th><th className="l">Club</th><th className="l">Pos</th><th>Age</th><th className="l">League, club</th><th>GP</th><th>Line</th><th>P</th><th>OVR</th><th>POT</th><th className="l">Drafted</th></tr></thead>
          <tbody>
            {rows.map((p, i) => (
              <tr key={p.id} className={p.team === you ? "mine" : undefined}>
                <td className="dim">{i + 1}</td><td className="l strong"><PlayerLink id={p.id} name={p.name} /></td><td className="l"><TeamLink tri={p.team} /></td><td className="l dim">{p.pos}</td><td>{ageIn(p.born, year)}</td>
                <td className="l"><span className="dim">{leagueName(p.league)}</span> {p.club}</td>{lineCells(lines.get(p.id), p.pos)}<td className="strong">{p.ovr}</td><td>{p.pot}</td>
                <td className="l small dim">{p.draft ? `${p.draft.year} #${p.draft.overall}` : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
