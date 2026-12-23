/**
 * The player database: every player in the league (and every free agent),
 * filtered by position, age, club, ability, contract and availability, with
 * what your scouts know about each one: exact where it's known, a range where
 * it isn't. Shortlist players, send scouts, and open any player's profile or
 * his club's trade talks.
 */
import { count } from "../engine/words.ts";
import { useMemo, useState } from "react";
import { useGm, usePlayerPool, FRESH_PRO_SCOUT, capUsedFor, currentCap } from "./store.ts";
import { allPlayers, TEAMS, teamByTri } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { knower, availabilityOf, cornerstones, rangeText } from "./scoutingOffice.ts";
import { KNOWLEDGE_LABEL } from "../engine/proScouting.ts";
import { tradeBait, teamStances } from "../engine/season/deadlineDesk.ts";
import { formatCap } from "../engine/contracts.ts";
import { NATIONS } from "./prospectOffice.ts";
import { nationOf } from "../engine/intl.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { PageHead, Seg, SortTh, useSort, sortRows } from "./kit.tsx";
import { useNav } from "./nav.ts";

type PosF = "all" | "F" | "C" | "LW" | "RW" | "D" | "G";
type Status = "any" | "available" | "fa" | "ufa" | "rfa" | "bait" | "shortlist" | "scouted";
type Key = "name" | "age" | "ovr" | "pot" | "p" | "cap";
const PAGE = 80;

export default function PlayerDatabase() {
  const gm = useGm();
  const pool = usePlayerPool();
  const tradeWith = useNav((s) => s.tradeWith);
  const you = gm.teamTri;
  const ps = gm.proScout ?? FRESH_PRO_SCOUT;
  const [q, setQ] = useState("");
  const [pos, setPos] = useState<PosF>("all");
  const [club, setClub] = useState("all");
  const [status, setStatus] = useState<Status>("any");
  const [minOvr, setMinOvr] = useState(0);
  const [maxAge, setMaxAge] = useState(99);
  const [maxCap, setMaxCap] = useState(0);
  const [hideMine, setHideMine] = useState(true);
  const [shown, setShown] = useState(PAGE);
  const [note, setNote] = useState<{ id: number; text: string } | null>(null);
  const [sort, toggle] = useSort<Key>({ key: "ovr", desc: true });

  const season = peekSeason();
  const players = useMemo(() => allPlayers(pool).filter((p) => !gm.retired.includes(p.id)), [pool, gm.retired]);
  const see = useMemo(() => knower(gm, players), [gm, players]);
  const core = useMemo(() => cornerstones(players), [players]);
  const bait = useMemo(() => {
    if (!season || season.year !== gm.seasonYear) return new Set<number>();
    const rosters = new Map<string, LeaguePlayer[]>();
    for (const p of players) if (p.team && p.team !== "FA") (rosters.get(p.team) ?? rosters.set(p.team, []).get(p.team)!).push(p);
    const stances = teamStances(TEAMS, season.records, () => 0, rosters);
    return new Set(tradeBait(players, stances, you).map((c) => c.p.id));
  }, [players, season, gm.seasonYear, you]);
  const stat = (id: number) => (season && season.year === gm.seasonYear ? season.playerStats[id] : undefined);

  const rows = players.filter((p) => {
    if (hideMine && p.team === you) return false;
    if (q && !p.name.toLowerCase().includes(q.toLowerCase())) return false;
    if (pos !== "all" && (pos === "F" ? !["C", "LW", "RW"].includes(p.pos) : p.pos !== pos)) return false;
    if (club === "fa" ? p.team !== "FA" && p.team !== "" : club !== "all" && p.team !== club) return false;
    if ((p.age ?? 30) > maxAge) return false;
    const r = see(p).report;
    if (minOvr && r.ovrHi < minOvr) return false;
    if (maxCap && (p.contract?.capHit ?? 0) > maxCap) return false;
    const a = availabilityOf(p, { you, holdout: !!gm.holdouts?.[p.id], bait, core });
    if (status === "available" && !(a && ["Free agent", "Wants out", "Trade bait"].includes(a.label))) return false;
    if (status === "fa" && a?.label !== "Free agent") return false;
    if (status === "ufa" && a?.label !== "Pending UFA") return false;
    if (status === "rfa" && a?.label !== "Pending RFA") return false;
    if (status === "bait" && a?.label !== "Trade bait") return false;
    if (status === "shortlist" && !ps.shortlist.includes(p.id)) return false;
    if (status === "scouted" && (ps.known[p.id] ?? 0) < 3) return false;
    return true;
  });
  const value = (p: LeaguePlayer, k: Key) => k === "name" ? p.name.split(" ").slice(1).join(" ") || p.name : k === "age" ? p.age ?? 0
    : k === "ovr" ? see(p).report.ovr : k === "pot" ? see(p).report.pot : k === "p" ? stat(p.id)?.p ?? -1 : p.contract?.capHit ?? 0;
  const sorted = sortRows(rows, sort, value);
  const yourSpace = you ? currentCap(gm) - capUsedFor(you, players, gm.assignments, you, gm.deadCap) : 0;
  const watch = gm.scoutDesk?.watch ?? [];
  const scout = (id: number) => { gm.toggleWatch(id); setNote({ id, text: watch.includes(id) ? "Off your scouting list." : "On your scouting list: your pro scouts watch him first in his region." }); };
  const goNav = useNav((s) => s.go);

  return (
    <>
      <PageHead title="Player database" sub={`${rows.length.toLocaleString()} players match. Overall ratings are public for NHL regulars; potential, and minor-leaguers' ratings, show as ranges until your scouts file a full report.`} />
      <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="db-filters">
          <input className="field" type="search" placeholder="Search by name" aria-label="Search by name" value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} />
          <Seg label="Position" value={pos} onChange={(v) => { setPos(v); setShown(PAGE); }} options={(["all", "F", "C", "LW", "RW", "D", "G"] as PosF[]).map((v) => ({ v, label: v === "all" ? "All" : v }))} />
          <select className="field" aria-label="Club" value={club} onChange={(e) => { setClub(e.target.value); setShown(PAGE); }}>
            <option value="all">Every club</option><option value="fa">Free agents</option>
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          <select className="field" aria-label="Availability" value={status} onChange={(e) => { setStatus(e.target.value as Status); setShown(PAGE); }}>
            <option value="any">Any status</option><option value="available">Available now</option><option value="fa">Free agents</option><option value="bait">Trade bait</option>
            <option value="ufa">Pending UFAs</option><option value="rfa">Pending RFAs</option><option value="shortlist">Your shortlist</option><option value="scouted">Full reports</option>
          </select>
          <select className="field" aria-label="Minimum overall" value={minOvr} onChange={(e) => setMinOvr(Number(e.target.value))}>
            <option value={0}>Any overall</option>{[60, 70, 75, 80, 85, 90].map((v) => <option key={v} value={v}>{v}+ overall</option>)}
          </select>
          <select className="field" aria-label="Maximum age" value={maxAge} onChange={(e) => setMaxAge(Number(e.target.value))}>
            <option value={99}>Any age</option>{[21, 23, 25, 28, 31].map((v) => <option key={v} value={v}>{v} or younger</option>)}
          </select>
          <select className="field" aria-label="Maximum cap hit" value={maxCap} onChange={(e) => setMaxCap(Number(e.target.value))}>
            <option value={0}>Any cap hit</option>{[1e6, 2e6, 4e6, 6e6, 9e6].map((v) => <option key={v} value={v}>Up to {formatCap(v)}</option>)}
          </select>
          <label className="inline"><input type="checkbox" checked={hideMine} onChange={(e) => setHideMine(e.target.checked)} /> Hide your players</label>
        </div>
        <div className="tbl-wrap">
          <table className="tbl db">
            <thead><tr>
              <th aria-label="Shortlist" />
              <SortTh label="Player" className="l" active={sort.key === "name"} desc={sort.desc} onSort={() => toggle("name", false)} />
              <th className="l">Nation</th><th className="l">Club</th><th className="l">Pos</th>
              <SortTh label="Age" active={sort.key === "age"} desc={sort.desc} onSort={() => toggle("age", false)} />
              <SortTh label="OVR" active={sort.key === "ovr"} desc={sort.desc} onSort={() => toggle("ovr")} title="Exact if known; otherwise your scouts' range" />
              <SortTh label="POT" active={sort.key === "pot"} desc={sort.desc} onSort={() => toggle("pot")} />
              <SortTh label="P" active={sort.key === "p"} desc={sort.desc} onSort={() => toggle("p")} title="Points this season (games played on hover)" />
              <SortTh label="Contract" active={sort.key === "cap"} desc={sort.desc} onSort={() => toggle("cap")} />
              <th className="l">Status</th><th className="l">Knowledge</th><th />
            </tr></thead>
            <tbody>
              {sorted.slice(0, shown).map((p) => {
                const { known, report: r } = see(p);
                const a = availabilityOf(p, { you, holdout: !!gm.holdouts?.[p.id], bait, core });
                const st = stat(p.id);
                const queued = watch.includes(p.id);
                const listed = ps.shortlist.includes(p.id);
                return (
                  <tr key={p.id} className={p.team === you ? "mine" : undefined}>
                    <td><button className={`star ${listed ? "on" : ""}`} aria-pressed={listed} aria-label={listed ? `Remove ${p.name} from your shortlist` : `Add ${p.name} to your shortlist`} onClick={() => gm.toggleShortlist(p.id)}>{listed ? "★" : "☆"}</button></td>
                    <td className="l"><PlayerLink id={p.id} name={p.name} /></td>
                    <td className="l dim">{nationOf(p.id, NATIONS)}</td>
                    <td className="l">{p.team && p.team !== "FA" ? <TeamLink tri={p.team} label={teamByTri(p.team)?.short} /> : <span className="faint">Free agent</span>}</td>
                    <td className="l dim">{p.pos}</td>
                    <td>{p.age}</td>
                    <td>{known.ovrExact ? <span className="strong">{r.ovr}</span> : <span className="range">{rangeText(r.ovrLo, r.ovrHi)}</span>}</td>
                    <td>{r.potLo === r.potHi ? <span className={r.pot > r.ovr ? "good-t" : "dim"}>{r.pot}</span> : <span className="range">{rangeText(r.potLo, r.potHi)}</span>}</td>
                    <td title={st ? `${count(st.gp, "game")}` : undefined}>{st && st.gp ? (p.pos === "G" ? <span className="dim">{st.shotsAgainst ? (st.saves / st.shotsAgainst).toFixed(3).replace(/^0/, "") : "-"}</span> : st.p) : <span className="faint">-</span>}</td>
                    <td className="small">{p.contract && !p.contract.unsigned ? <>{formatCap(p.contract.capHit)} <span className="faint">× {p.contract.yearsRemaining}</span></> : <span className="faint">-</span>}</td>
                    <td className="l">{a && <span className={`badge ${a.tone}`} title={a.tip}>{a.label}</span>}</td>
                    <td className="l small">{queued && known.level < 3 ? <span className="accent-t" title="On your scouting list">{KNOWLEDGE_LABEL[known.level]}, watching</span> : <span className={(ps.known[p.id] ?? 0) >= 3 ? "good-t" : known.level === 0 ? "faint" : "muted"} title={(ps.known[p.id] ?? 0) >= 3 ? "Your scouts filed a full report" : known.level >= 3 ? "A veteran: his rating is on the record and he’s reached his potential" : "Your pro scouts build this up as they watch him; put him on your scouting list to have them watch him first"}>{(ps.known[p.id] ?? 0) >= 3 ? "Full report" : known.level >= 3 ? "Well known" : KNOWLEDGE_LABEL[known.level]}</span>}</td>
                    <td>
                      <span className="row row-actions" style={{ justifyContent: "flex-end", gap: 2 }}>
                        {known.level < 3 && <button className="btn btn-sm btn-quiet" aria-pressed={queued} onClick={() => scout(p.id)}>{queued ? "Unwatch" : "Watch"}</button>}
                        {p.team && p.team !== "FA" && p.team !== you && <button className="btn btn-sm btn-quiet" onClick={() => tradeWith(p.team, p.id)}>Trade talks</button>}
                      </span>
                      {note?.id === p.id && <div className="xs muted">{note.text}</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {sorted.length > shown && <div className="sheet-foot"><button className="btn btn-sm" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, sorted.length - shown)} more</button> <span>of {sorted.length.toLocaleString()}</span></div>}
        {sorted.length === 0 && <div className="empty">No one matches. Loosen a filter or two.</div>}
      </section>

      <div className="figures db-figures">
        <button className="figure" onClick={() => goNav("scouting")}><span className="k">Scouts out</span><span className="v">{(gm.scoutDesk?.scouts ?? []).filter((x) => x.trip).length}<span className="faint" style={{ fontSize: 18 }}>/{(gm.scoutDesk?.scouts ?? []).length || 5}</span></span><span className="s">{watch.length} on your scouting list</span></button>
        <div className="figure static"><span className="k">Full reports</span><span className="v">{Object.keys(ps.known).length}</span><span className="s">players scouted</span></div>
        <button className="figure" onClick={() => { setStatus("shortlist"); setShown(PAGE); }}><span className="k">Shortlist</span><span className="v">{ps.shortlist.length}</span><span className="s">{ps.shortlist.length ? "show them" : "star players to track them"}</span></button>
        <button className="figure" onClick={() => { setStatus("available"); setShown(PAGE); }}><span className="k">Available now</span><span className="v">{players.filter((p) => { const a = availabilityOf(p, { you, holdout: !!gm.holdouts?.[p.id], bait, core }); return a && ["Free agent", "Wants out", "Trade bait"].includes(a.label); }).length}</span><span className="s">free agents, trade bait, holdouts</span></button>
        <div className="figure static"><span className="k">Your cap space</span><span className={`v ${yourSpace < 0 ? "bad-t" : ""}`}>{formatCap(Math.abs(yourSpace))}</span><span className="s">{yourSpace < 0 ? "over the cap" : "to add salary"}</span></div>
        <div className="figure static"><span className="k">Players found</span><span className="v">{rows.length.toLocaleString()}</span><span className="s">with these filters</span></div>
      </div>
    </>
  );
}
