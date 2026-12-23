/**
 * A club's history book: its real seasons since it joined the NHL (from
 * history.json, loaded on demand) followed by the seasons played in this
 * league, with Stanley Cups, playoff runs, names over the years, best
 * seasons, and the awards its players have won here.
 */
import { useEffect, useMemo, useState } from "react";
import { useGm, type SeasonRecord } from "./store.ts";
import { teamByTri } from "./league.ts";
import { seasonLabel, Seg } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";
import Rafters from "./Rafters.tsx";
import FranchisePlayers from "./FranchisePlayers.tsx";

interface HistSeason { y: number; name: string; gp: number; w: number; l: number; t: number; otl: number; pts: number; gf: number; ga: number; po?: string; cup?: boolean; rounds?: number }
interface HistoryData { throughSeason: number; champions: Record<string, string>; clubs: Record<string, HistSeason[]> }
interface Row extends HistSeason { game?: boolean }

/** Stanley Cups won before the NHL existed (1917). */
const PRE_NHL_CUPS: Record<string, number[]> = { MTL: [1916] };

let cache: HistoryData | null = null;
export function useHistoryData(): HistoryData | null {
  const [data, setData] = useState<HistoryData | null>(cache);
  useEffect(() => {
    if (cache) return;
    import("../data/generated/history.json").then((m) => { cache = m.default as unknown as HistoryData; setData(cache); });
  }, []);
  return data;
}

const AWARD_LABEL: Record<string, string> = { hart: "Hart Trophy", artRoss: "Art Ross Trophy", rocket: "Rocket Richard Trophy", norris: "Norris Trophy", vezina: "Vezina Trophy", connSmythe: "Conn Smythe Trophy", calder: "Calder Trophy", selke: "Selke Trophy", ladyByng: "Lady Byng Trophy" };

/** Seasons played in this league, as history rows for one club. */
function gameRows(history: SeasonRecord[], tri: string): Row[] {
  const name = teamByTri(tri)?.name ?? tri;
  return history.filter((h) => h.teams?.[tri]).map((h) => {
    const t = h.teams![tri];
    return { y: h.year + 1, name, gp: t.w + t.l + t.otl, w: t.w, l: t.l, t: 0, otl: t.otl, pts: t.pts, gf: t.gf, ga: t.ga, po: t.po, cup: t.cup, rounds: t.rounds, game: true };
  });
}

/** Every real Stanley Cup champion since the NHL began, newest first. */
export function RealChampions() {
  const data = useHistoryData();
  if (!data) return null;
  const years = Object.keys(data.champions).map(Number).sort((a, b) => b - a);
  const name = (v: string) => teamByTri(v)?.name ?? v;
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Stanley Cup champions</h2><span className="note">Real NHL history, {seasonLabel(years[years.length - 1] - 1)} to {seasonLabel(years[0] - 1)}. No Cup was awarded in 1919 (flu pandemic) or 2005 (lockout).</span></div>
      <div style={{ padding: "var(--sp-2) var(--edge) var(--sp-3)", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: "2px var(--sp-4)" }}>
        {years.map((y) => (
          <div key={y} className="small"><span className="faint" style={{ display: "inline-block", width: 64 }}>{seasonLabel(y - 1)}</span>{name(data.champions[y])}</div>
        ))}
      </div>
    </section>
  );
}

export default function FranchiseHistory({ tri }: { tri: string }) {
  const data = useHistoryData();
  const history = useGm((s) => s.history);
  const [filter, setFilter] = useState<"all" | "playoffs" | "cups">("all");
  const [section, setSection] = useState<"seasons" | "leaders" | "roster">("seasons");

  const rows = useMemo<Row[]>(() => [...(data?.clubs[tri] ?? []), ...gameRows(history, tri)].sort((a, b) => b.y - a.y), [data, history, tri]);
  const awards = useMemo(() => history.flatMap((h) => Object.entries(h.awards).flatMap(([k, w]) =>
    w && typeof w === "object" && "team" in w && (w as { team: string }).team === tri && AWARD_LABEL[k] ? [{ year: h.year, award: AWARD_LABEL[k], w: w as { playerId: number; name: string; detail: string } }] : [])).sort((a, b) => b.year - a.year), [history, tri]);

  if (!data) return <div className="empty">Loading the history book...</div>;
  if (!rows.length) return <div className="empty">No history yet.</div>;

  const cups = rows.filter((r) => r.cup).map((r) => r.y);
  const preCups = PRE_NHL_CUPS[tri] ?? [];
  const finals = rows.filter((r) => r.cup || r.po === "Lost in the Stanley Cup Final").length;
  const playoffs = rows.filter((r) => r.po).length;
  const tot = rows.reduce((a, r) => ({ gp: a.gp + r.gp, w: a.w + r.w, l: a.l + r.l, t: a.t + r.t, otl: a.otl + r.otl, pts: a.pts + r.pts }), { gp: 0, w: 0, l: 0, t: 0, otl: 0, pts: 0 });
  const pct = (r: { pts: number; gp: number }) => (r.gp ? r.pts / (2 * r.gp) : 0);
  const best = [...rows].sort((a, b) => pct(b) - pct(a))[0];
  const first = rows[rows.length - 1];
  // names over the years, oldest first
  const names: { name: string; from: number; to: number }[] = [];
  for (const r of [...rows].reverse()) {
    const lastName = names[names.length - 1];
    if (lastName && lastName.name === r.name) lastName.to = r.y; else names.push({ name: r.name, from: r.y, to: r.y });
  }
  const shown = rows.filter((r) => filter === "all" || (filter === "playoffs" ? !!r.po : r.cup));
  const ties = rows.some((r) => r.t > 0);
  const label = (y: number) => seasonLabel(y - 1);

  return (
    <div className="stack">
      <section className="sheet sheet-pad">
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          <div className="stat"><div className="v">{cups.length + preCups.length}</div><div className="k">Stanley Cup{cups.length + preCups.length === 1 ? "" : "s"}</div></div>
          <div className="stat"><div className="v">{finals}</div><div className="k">Final appearances</div></div>
          <div className="stat"><div className="v">{playoffs}</div><div className="k">playoff seasons, of {rows.length}</div></div>
          <div className="stat"><div className="v">{tot.w}-{tot.l}{ties ? `-${tot.t}` : ""}-{tot.otl}</div><div className="k">all-time record ({(pct(tot) * 100).toFixed(1)}% of points)</div></div>
        </div>
        <div className="small" style={{ display: "grid", gap: 4 }}>
          <div><span className="muted">First NHL season:</span> {label(first.y)}{first.name !== (teamByTri(tri)?.name ?? "") ? ` as the ${first.name}` : ""}</div>
          {names.length > 1 && <div><span className="muted">Names:</span> {names.map((n, i) => `${n.name} (${n.from - 1}–${i === names.length - 1 ? "present" : n.to})`).join(", ")}</div>}
          {(cups.length > 0 || preCups.length > 0) && <div><span className="muted">Stanley Cups:</span> {[...cups].sort((a, b) => a - b).map(String).join(", ")}{preCups.length ? `${cups.length ? "; " : ""}before the NHL: ${preCups.join(", ")}` : ""}</div>}
          <div><span className="muted">Best season:</span> {label(best.y)}, {best.w}-{best.l}{best.t ? `-${best.t}` : ""}{best.otl ? `-${best.otl}` : ""}, {best.pts} points in {best.gp} games{best.po ? `, ${best.po.charAt(0).toLowerCase() + best.po.slice(1)}` : ""}{best.game ? " (this league)" : ""}</div>
          {awards.length > 0 && <div><span className="muted">Awards in this league:</span> {awards.map((a, i) => <span key={i}>{i ? ", " : ""}{a.award} {seasonLabel(a.year)} (<PlayerLink id={a.w.playerId} name={a.w.name} />)</span>)}</div>}
        </div>
      </section>

      <Rafters tri={tri} />

      <div className="row" style={{ justifyContent: "space-between" }}>
        <Seg label="History section" value={section} onChange={setSection} options={[{ v: "seasons", label: "Seasons" }, { v: "leaders", label: "All-time leaders" }, { v: "roster", label: "All-time roster" }]} />
        {section !== "seasons" && <span className="small faint">Real NHL totals with the club through {seasonLabel(data.throughSeason - 1)}, plus this league’s seasons</span>}
      </div>

      {section !== "seasons" ? <FranchisePlayers key={section} tri={tri} mode={section} /> : (
      <section className="sheet">
        <div className="sheet-head">
          <h2>Season by season</h2>
          <span className="note">Real NHL seasons through {seasonLabel(data.throughSeason - 1)}, then this league’s</span>
          <div className="tools"><Seg label="Show" value={filter} onChange={setFilter} options={[{ v: "all", label: "All" }, { v: "playoffs", label: "Playoffs" }, { v: "cups", label: "Cups" }]} /></div>
        </div>
        <div className="tbl-wrap" style={{ maxHeight: 640, overflowY: "auto" }}>
          <table className="tbl compact">
            <thead><tr><th className="l">Season</th><th>GP</th><th>W</th><th>L</th>{ties && <th>T</th>}<th>OTL</th><th>Pts</th><th>GF</th><th>GA</th><th className="l">Playoffs</th></tr></thead>
            <tbody>
              {shown.map((r) => (
                <tr key={`${r.y}-${r.game ? "g" : "r"}`} className={r.game ? "marked" : undefined}>
                  <td className="l">
                    {label(r.y)}{r.game && <span className="badge accent" style={{ marginLeft: 6 }} title="Played in this league">This league</span>}
                    {r.name !== (teamByTri(tri)?.name ?? "") && <div className="xs faint">{r.name}</div>}
                  </td>
                  <td className="dim">{r.gp}</td><td>{r.w}</td><td>{r.l}</td>{ties && <td className="dim">{r.t || ""}</td>}<td className="dim">{r.otl || ""}</td>
                  <td className="strong">{r.pts}</td><td className="dim">{r.gf}</td><td className="dim">{r.ga}</td>
                  <td className={`l small ${r.cup ? "good-t" : r.po ? "" : "faint"}`}>{r.cup ? <strong>Won the Stanley Cup</strong> : r.po ?? "Missed the playoffs"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      )}
    </div>
  );
}
