/**
 * The AHL: your affiliate (or any club) with its roster, stats and form and a
 * call-up button for your players; the four division standings; league
 * leaders; and the Calder Cup playoffs with past champions.
 */
import { count } from "../engine/words.ts";
import { signed } from "./format.ts";
import { useMemo, useState } from "react";
import { useGm } from "./store.ts";
import { useRosterMove } from "./RosterMove.tsx";
import { teamByTri } from "./league.ts";
import { getSeason, useSeasonTick } from "./season/seasonSession.ts";
import { getAhl, ahlRosters, type AhlSeason, type AhlStat } from "./ahlSession.ts";
import { AHL_CLUBS, AHL_DIVS, ahlClub, affiliateOf, divisionClubs, rankAhl, playoffSpots, isDepthPlayer, freshRecord, type AhlSeries } from "../engine/ahl.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { seasonLabel, PageHead, Seg } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLogo from "./TeamLogo.tsx";
import type { LeaguePlayer } from "../engine/roster.ts";

type Tab = "club" | "standings" | "leaders" | "cup";
const pct = (sv: number, sa: number) => (sa ? (sv / sa).toFixed(3).replace(/^0/, "") : "-");
const ord = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

export default function AffiliatePage() {
  useSeasonTick((t) => t.n);
  const gm = useGm();
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const ahl = getAhl(season);
  const mine = gm.teamTri ? affiliateOf(gm.teamTri) : undefined;
  const [tab, setTab] = useState<Tab>("club");
  const [clubId, setClubId] = useState(mine?.id ?? AHL_CLUBS[0].id);
  const played = ahl.next > 0;
  return (
    <>
      <PageHead title="AHL" sub={`${seasonLabel(ahl.year)} American Hockey League. ${mine ? `Your affiliate: the ${mine.name}.` : ""}`}
        actions={<Seg label="Section" value={tab} onChange={setTab} options={[{ v: "club", label: "Affiliate" }, { v: "standings", label: "Standings" }, { v: "leaders", label: "Leaders" }, { v: "cup", label: "Calder Cup" }]} />} />
      {tab === "club" ? <Club ahl={ahl} clubId={clubId} setClubId={setClubId} mineId={mine?.id} />
        : tab === "standings" ? <Standings ahl={ahl} mineId={mine?.id} onPick={(id) => { setClubId(id); setTab("club"); }} />
        : tab === "leaders" ? (played ? <Leaders ahl={ahl} mineId={mine?.id} /> : <section className="sheet"><div className="empty">The leaders show up once the season starts.</div></section>)
        : <Cup ahl={ahl} mineId={mine?.id} />}
    </>
  );
}

function Club({ ahl, clubId, setClubId, mineId }: { ahl: AhlSeason; clubId: string; setClubId: (id: string) => void; mineId?: string }) {
  const gm = useGm();
  const c = ahlClub(clubId)!;
  const roster = useMemo(() => ahlRosters(ahl.year)[clubId] ?? [], [ahl.year, clubId, gm.assignments, gm.rosters, gm.playerMods, gm.pipeline]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = ahl.records[clubId] ?? freshRecord(clubId);
  const order = rankAhl(divisionClubs(c.div), ahl.records);
  const place = order.indexOf(clubId) + 1;
  const games = ahl.games.filter((g) => g.home === clubId || g.away === clubId);
  const last = games.filter((g) => g.result).slice(-5).reverse();
  const next = games.filter((g) => !g.result).slice(0, 3);
  const yours = c.nhl === gm.teamTri;
  const st = (id: number) => ahl.stats[id];
  const skaters = roster.filter((p) => p.pos !== "G").sort((a, b) => (st(b.id)?.p ?? -1) - (st(a.id)?.p ?? -1) || b.overall - a.overall);
  const goalies = roster.filter((p) => p.pos === "G").sort((a, b) => (st(b.id)?.gp ?? 0) - (st(a.id)?.gp ?? 0));
  const status = (p: LeaguePlayer) => (isDepthPlayer(p.id) ? "AHL deal" : p.contract ? "NHL deal" : "Prospect");
  const form = (id: number) => { const f = ahl.recent[id] ?? []; return f.length ? f.reduce((a, b) => a + b, 0) : null; };
  const openMove = useRosterMove((s) => s.open);
  const coming = new Set(gm.waivers.filter((w) => w.replacement != null).map((w) => w.replacement!));
  const callUp = (p: LeaguePlayer) => yours && !isDepthPlayer(p.id) && !!p.contract && !coming.has(p.id);
  const vs = (g: (typeof games)[number]) => (g.home === clubId ? `vs ${ahlClub(g.away)?.short}` : `at ${ahlClub(g.home)?.short}`);
  return (
    <div className="stack">
      <section className="sheet sheet-pad ahl-head">
        <TeamLogo tri={c.nhl} size={52} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2>{c.name}</h2>
          <p className="small muted">{teamByTri(c.nhl)?.name} affiliate, {c.div} Division. {r.gp ? `${r.w}-${r.l}-${r.otl}-${r.sol}, ${count(r.pts, "point")}, ${ord(place)} in the division.` : "The season hasn’t started."}</p>
          {r.last10.length > 0 && <p className="small" style={{ marginTop: 4 }}>Last 10: {r.last10.join(" ")}{r.streak ? `. ${r.streak > 0 ? `Won ${r.streak}` : `Lost ${-r.streak}`} straight.` : ""}</p>}
        </div>
        <label className="row" style={{ gap: 6 }}>
          <span className="small muted">Club</span>
          <select className="field" value={clubId} onChange={(e) => setClubId(e.target.value)}>
            {AHL_DIVS.map((d) => <optgroup key={d} label={d}>{AHL_CLUBS.filter((x) => x.div === d).map((x) => <option key={x.id} value={x.id}>{x.name}{x.id === mineId ? " (yours)" : ""}</option>)}</optgroup>)}
          </select>
        </label>
      </section>
      <div className="cols cols-2">
        <section className="sheet">
          <div className="sheet-head"><h2>Results</h2></div>
          {last.length ? <table className="tbl compact"><tbody>{last.map((g) => { const won = g.result!.winner === clubId; const f = g.home === clubId ? g.result!.homeGoals : g.result!.awayGoals, a = g.home === clubId ? g.result!.awayGoals : g.result!.homeGoals; return (
            <tr key={g.id}><td className="l dim small">{fmtDay(ahl.year, g.day)}</td><td className="l">{vs(g)}</td><td className={won ? "good-t strong" : "bad-t"}>{won ? "W" : g.result!.endedIn === "REG" ? "L" : g.result!.endedIn}</td><td>{f}-{a}</td></tr>
          ); })}</tbody></table> : <div className="empty">No games yet.</div>}
        </section>
        <section className="sheet">
          <div className="sheet-head"><h2>Next up</h2></div>
          {next.length ? <table className="tbl compact"><tbody>{next.map((g) => <tr key={g.id}><td className="l dim small">{fmtDay(ahl.year, g.day, true)}</td><td className="l">{vs(g)}</td></tr>)}</tbody></table> : <div className="empty">{ahl.cup ? "The regular season is over." : "Nothing scheduled."}</div>}
        </section>
      </div>
      <section className="sheet">
        <div className="sheet-head"><h2>Roster</h2><span className="note">{yours ? "Your players can be called up to the NHL club from here" : `${count(roster.length, "player")}`}</span></div>
        <div className="tbl-wrap"><table className="tbl compact">
          <thead><tr><th className="l">Skater</th><th>Age</th><th>OVR</th><th className="l">Deal</th><th>GP</th><th>G</th><th>A</th><th>P</th><th>+/-</th><th>PIM</th><th title="Points in his last ten games">Last 10</th>{yours && <th />}</tr></thead>
          <tbody>{skaters.map((p) => { const s = st(p.id); return (
            <tr key={p.id}>
              <td className="l">{isDepthPlayer(p.id) ? p.name : <PlayerLink id={p.id} name={p.name} />} <span className="faint small">{p.pos}</span></td>
              <td>{p.age}</td><td className="strong">{p.overall}</td><td className="l small dim">{status(p)}</td>
              <Line s={s} /><td className={(form(p.id) ?? 0) >= 8 ? "good-t strong" : "dim"}>{form(p.id) ?? "-"}</td>
              {yours && <td>{callUp(p) && <button className="btn btn-sm" onClick={() => openMove("up", p.id)}>Call up</button>}</td>}
            </tr>
          ); })}</tbody>
          <thead><tr><th className="l">Goalie</th><th>Age</th><th>OVR</th><th className="l">Deal</th><th>GP</th><th>W</th><th>L</th><th>OTL</th><th>SV%</th><th>GAA</th><th title="Goals against in his last ten games">Last 10</th>{yours && <th />}</tr></thead>
          <tbody>{goalies.map((p) => { const s = st(p.id); return (
            <tr key={p.id}>
              <td className="l">{isDepthPlayer(p.id) ? p.name : <PlayerLink id={p.id} name={p.name} />}</td>
              <td>{p.age}</td><td className="strong">{p.overall}</td><td className="l small dim">{status(p)}</td>
              <td>{s?.gp ?? 0}</td><td>{s?.w ?? 0}</td><td>{s?.l ?? 0}</td><td>{s?.otl ?? 0}</td><td>{pct(s?.sv ?? 0, s?.sa ?? 0)}</td><td>{s?.gp ? (s.ga / s.gp).toFixed(2) : "-"}</td><td className="dim">{form(p.id) ?? "-"}</td>
              {yours && <td>{callUp(p) && <button className="btn btn-sm" onClick={() => openMove("up", p.id)}>Call up</button>}</td>}
            </tr>
          ); })}</tbody>
        </table></div>
        <div className="sheet-foot small muted">"NHL deal": signed by {teamByTri(c.nhl)?.short ?? "the club"} and playing here. "Prospect": the club holds his rights and he plays here on an AHL deal. "AHL deal": depth players signed by the affiliate. Called-up players dress for the NHL club; the coach sends someone down to make room.</div>
      </section>
    </div>
  );
}

function Line({ s }: { s?: AhlStat }) {
  return <><td>{s?.gp ?? 0}</td><td>{s?.g ?? 0}</td><td>{s?.a ?? 0}</td><td className="strong">{s?.p ?? 0}</td><td>{signed(s?.pm ?? 0)}</td><td className="dim">{s?.pim ?? 0}</td></>;
}

function Standings({ ahl, mineId, onPick }: { ahl: AhlSeason; mineId?: string; onPick: (id: string) => void }) {
  return (
    <div className="cols cols-2">
      {AHL_DIVS.map((d) => {
        const ids = divisionClubs(d);
        const { spots, byes } = playoffSpots(ids.length);
        return (
          <section key={d} className="sheet">
            <div className="sheet-head"><h2>{d} Division</h2><span className="note">top {spots} make the playoffs, top {byes === 1 ? "seed gets" : `${byes} get`} a bye</span></div>
            <div className="tbl-wrap"><table className="tbl compact">
              <thead><tr><th className="l">Club</th><th>GP</th><th>W</th><th>L</th><th title="Overtime losses">OTL</th><th title="Shootout losses">SOL</th><th>Pts</th><th title="Points percentage">PCT</th><th title="Regulation wins">RW</th><th>GF</th><th>GA</th><th>L10</th></tr></thead>
              <tbody>{rankAhl(ids, ahl.records).map((id, i) => { const r = ahl.records[id] ?? freshRecord(id); const c = ahlClub(id)!; return (
                <tr key={id} className={`${id === mineId ? "mine" : ""} ${i === spots - 1 ? "cut" : ""}`}>
                  <td className="l"><button className="linkish" onClick={() => onPick(id)}>{c.short}</button> <span className="faint small">{c.nhl}</span>{i < byes && r.gp ? <span className="faint small"> bye</span> : null}</td>
                  <td>{r.gp}</td><td>{r.w}</td><td>{r.l}</td><td>{r.otl}</td><td>{r.sol}</td><td className="strong">{r.pts}</td><td className="dim">{r.gp ? (r.pts / (2 * r.gp)).toFixed(3).replace(/^0/, "") : "-"}</td><td className="dim">{r.rw}</td><td>{r.gf}</td><td>{r.ga}</td>
                  <td className="small dim">{r.last10.filter((x) => x === "W").length}-{r.last10.filter((x) => x === "L").length}-{r.last10.filter((x) => x === "O").length}</td>
                </tr>
              ); })}</tbody>
            </table></div>
          </section>
        );
      })}
    </div>
  );
}

function Leaders({ ahl, mineId }: { ahl: AhlSeason; mineId?: string }) {
  const all = Object.entries(ahl.stats).map(([id, s]) => ({ id: +id, s }));
  const sk = all.filter((x) => x.s.pos !== "G");
  const name = (id: number) => ahl.names[id] ?? `#${id}`;
  const who = (x: { id: number; s: AhlStat }) => <>{isDepthPlayer(x.id) ? name(x.id) : <PlayerLink id={x.id} name={name(x.id)} />} <span className="faint small">{ahlClub(x.s.club)?.short}</span></>;
  const list = (title: string, rows: { id: number; s: AhlStat }[], val: (s: AhlStat) => string) => (
    <section className="sheet">
      <div className="sheet-head"><h2>{title}</h2></div>
      <table className="tbl compact"><tbody>{rows.map((x, i) => <tr key={x.id} className={x.s.club === mineId ? "mine" : undefined}><td className="dim" style={{ width: 24 }}>{i + 1}</td><td className="l">{who(x)}</td><td className="strong">{val(x.s)}</td></tr>)}</tbody></table>
    </section>
  );
  const minGp = Math.max(5, Math.round((ahl.records[mineId ?? ""]?.gp ?? 20) * 0.3));
  return (
    <div className="cols cols-2">
      {list("Points", [...sk].sort((a, b) => b.s.p - a.s.p || b.s.g - a.s.g).slice(0, 12), (s) => `${s.g}-${s.a}-${s.p}`)}
      {list("Goals", [...sk].sort((a, b) => b.s.g - a.s.g).slice(0, 12), (s) => `${s.g}`)}
      {list("Defencemen", [...sk].filter((x) => x.s.pos === "D").sort((a, b) => b.s.p - a.s.p).slice(0, 8), (s) => `${s.g}-${s.a}-${s.p}`)}
      {list(`Save percentage (${minGp}+ GP)`, all.filter((x) => x.s.pos === "G" && x.s.gp >= minGp).sort((a, b) => b.s.sv / Math.max(1, b.s.sa) - a.s.sv / Math.max(1, a.s.sa)).slice(0, 8), (s) => `${pct(s.sv, s.sa)} (${s.w}-${s.l}-${s.otl})`)}
    </div>
  );
}

function Cup({ ahl, mineId }: { ahl: AhlSeason; mineId?: string }) {
  const cups = useGm((s) => s.ahlCups ?? []);
  const name = (id: string) => ahlClub(id)?.short ?? id;
  const series = (s: AhlSeries, i: number) => (
    <tr key={i} className={s.high === mineId || s.low === mineId ? "mine" : undefined}>
      <td className="l small dim">{s.label}</td>
      <td className="l"><span className={s.winner === s.high ? "strong" : ""}>{name(s.high)}</span> {s.highWins}-{s.lowWins} <span className={s.winner === s.low ? "strong" : ""}>{name(s.low)}</span></td>
      <td className="small dim">best of {s.bestOf}{s.winner ? "" : ", under way"}</td>
    </tr>
  );
  return (
    <div className="stack">
      {!ahl.cup ? <section className="sheet"><div className="empty">The Calder Cup playoffs start when the regular season ends: 23 clubs, a best-of-three first round, best-of-five division rounds, best-of-seven conference finals and final.</div></section> : (
        <section className="sheet">
          <div className="sheet-head"><h2>{ahl.cup.champion ? `${ahlClub(ahl.cup.champion)?.name}: Calder Cup champions` : `Calder Cup playoffs: ${ahl.cup.names[ahl.cup.round]}`}</h2></div>
          <table className="tbl compact"><tbody>{[...ahl.cup.rounds].map((r, ri) => ({ r, ri })).reverse().flatMap(({ r, ri }) => [
            <tr key={`h${ri}`} className="group"><td colSpan={3}>{ahl.cup!.names[ri]}</td></tr>, ...r.map(series)])}</tbody></table>
        </section>
      )}
      <section className="sheet">
        <div className="sheet-head"><h2>Champions in this league</h2></div>
        {cups.length ? <table className="tbl compact"><tbody>{[...cups].reverse().map((c) => (
          <tr key={c.year}><td className="l dim">{seasonLabel(c.year)}</td><td className="l strong">{ahlClub(c.champion)?.name}</td><td className="l small dim">beat {ahlClub(c.finalist)?.short}</td><td className="l small">{c.yours ? `Your affiliate: ${c.yours.toLowerCase()}` : ""}</td></tr>
        ))}</tbody></table> : <div className="empty">No Calder Cup decided yet in this league. The real 2026 champions: the Toronto Marlies, over the Chicago Wolves.</div>}
      </section>
    </div>
  );
}
