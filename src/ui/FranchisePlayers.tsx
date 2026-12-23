/**
 * Everyone who has ever played for a club: real NHL totals with that franchise
 * (src/data/generated/players/{TRI}.json, loaded on demand) plus the seasons
 * played in this league, as all-time leaders or a searchable all-time roster.
 */
import { num, signed } from "./format.ts";
import { useEffect, useMemo, useState } from "react";
import { useGm, usePlayerPool } from "./store.ts";
import { allPlayers } from "./league.ts";
import { Seg } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";

// [id, name, pos, from, to, seasons, gp, g, a, p, pim, pm, poGp, poG, poA, poP]   (from/to: season end years)
type SkRow = [number, string, string, number, number, number, number, number, number, number, number, number, number, number, number, number];
// [id, name, from, to, seasons, gp, w, l, t, otl, so, ga, sa, toiSec, poGp, poW, poSo]
type GkRow = [number, string, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
interface ClubPlayers { through: number; skaters: SkRow[]; goalies: GkRow[] }

const files = import.meta.glob<{ default: ClubPlayers }>("../data/generated/players/*.json");
const cache: Record<string, ClubPlayers> = {};
function useClubPlayers(tri: string): ClubPlayers | null {
  const [data, setData] = useState<ClubPlayers | null>(cache[tri] ?? null);
  useEffect(() => {
    if (cache[tri]) { setData(cache[tri]); return; }
    const load = files[`../data/generated/players/${tri}.json`];
    if (!load) { setData({ through: 0, skaters: [], goalies: [] }); return; }
    load().then((m) => { cache[tri] = m.default; setData(m.default); });
  }, [tri]);
  return data;
}

const years = (from: number, to: number) => `${from - 1}–${String(to).slice(-2)}`;
const POS: Record<string, string> = { C: "C", L: "LW", R: "RW", D: "D", LW: "LW", RW: "RW", G: "G" };

/** Real franchise totals with this league's seasons added (from each player's career log). */
function useMerged(tri: string, data: ClubPlayers | null) {
  const careers = useGm((s) => s.careers);
  const pool = usePlayerPool();
  return useMemo(() => {
    if (!data) return null;
    const players = allPlayers(pool);
    const byId = new Map(players.map((p) => [p.id, p]));
    const sk = new Map<number, SkRow>(data.skaters.map((r) => [r[0], [...r] as SkRow]));
    const gk = new Map<number, GkRow>(data.goalies.map((r) => [r[0], [...r] as GkRow]));
    for (const [idStr, rows] of Object.entries(careers)) {
      const id = Number(idStr);
      for (const c of rows) {
        if (c[1] !== tri || !c[2]) continue;
        const y = c[0] + 1;
        const p = byId.get(id);
        const isG = p ? p.pos === "G" : c[8] + c[9] + c[10] > 0;
        if (isG) {
          const e = gk.get(id) ?? [id, p?.name ?? `#${id}`, y, y, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] as GkRow;
          e[2] = Math.min(e[2], y); e[3] = Math.max(e[3], y); e[4]++; e[5] += c[2]; e[6] += c[8]; e[7] += c[9]; e[9] += c[10];
          e[10] += c[13]; e[11] += c[12] - c[11]; e[12] += c[12]; e[13] += c[2] * 3480; // ice time estimated for this league's seasons
          gk.set(id, e);
        } else {
          const e = sk.get(id) ?? [id, p?.name ?? `#${id}`, p?.pos ?? "F", y, y, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] as SkRow;
          e[3] = Math.min(e[3], y); e[4] = Math.max(e[4], y); e[5]++; e[6] += c[2]; e[7] += c[3]; e[8] += c[4]; e[9] += c[3] + c[4]; e[10] += c[6]; e[11] += c[5];
          sk.set(id, e);
        }
      }
    }
    const onRoster = new Set(players.filter((p) => p.team === tri).map((p) => p.id));
    const inLeague = new Set(byId.keys());
    return { skaters: [...sk.values()], goalies: [...gk.values()], onRoster, inLeague, through: data.through };
  }, [data, careers, pool, tri]);
}

export default function FranchisePlayers({ tri, mode }: { tri: string; mode: "leaders" | "roster" }) {
  const data = useClubPlayers(tri);
  const m = useMerged(tri, data);
  if (!m) return <div className="empty">Loading the club’s players...</div>;
  if (!m.skaters.length && !m.goalies.length) return <div className="empty">No players on record.</div>;
  return mode === "leaders" ? <Leaders m={m} /> : <Roster m={m} />;
}

type Merged = NonNullable<ReturnType<typeof useMerged>>;

function Name({ id, name, m }: { id: number; name: string; m: Merged }) {
  return <>{m.inLeague.has(id) ? <PlayerLink id={id} name={name} /> : name}{m.onRoster.has(id) && <span className="badge accent" style={{ marginLeft: 4 }} title="On the roster now">Now</span>}</>;
}

function Leaders({ m }: { m: Merged }) {
  const top = <T,>(rows: T[], v: (r: T) => number, n = 10) => [...rows].filter((r) => v(r) > 0).sort((a, b) => v(b) - v(a)).slice(0, n);
  const sk = (title: string, v: (r: SkRow) => number) => ({ title, rows: top(m.skaters, v).map((r) => ({ id: r[0], name: r[1], yrs: years(r[3], r[4]), val: v(r) })) });
  const gk = (title: string, v: (r: GkRow) => number) => ({ title, rows: top(m.goalies, v).map((r) => ({ id: r[0], name: r[1], yrs: years(r[2], r[3]), val: v(r) })) });
  const boards = [
    sk("Points", (r) => r[9]), sk("Goals", (r) => r[7]), sk("Assists", (r) => r[8]), sk("Games played", (r) => r[6]),
    sk("Playoff points", (r) => r[15]), gk("Goalie wins", (r) => r[6]), gk("Shutouts", (r) => r[10]), gk("Goalie games", (r) => r[5]),
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: "var(--sp-4)" }}>
      {boards.map((b) => (
        <section key={b.title} className="sheet">
          <div className="sheet-head"><h2>{b.title}</h2></div>
          <table className="tbl compact">
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={r.id}>
                  <td className="l dim" style={{ width: 22 }}>{i + 1}</td>
                  <td className="l"><Name id={r.id} name={r.name} m={m} /><div className="xs faint">{r.yrs}</div></td>
                  <td className="strong">{r.val.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

type SortKey = "p" | "g" | "gp" | "recent" | "name";
function Roster({ m }: { m: Merged }) {
  const [kind, setKind] = useState<"skaters" | "goalies">("skaters");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("p");
  const [limit, setLimit] = useState(100);
  const needle = q.trim().toLowerCase();

  const sk = useMemo(() => {
    const rows = m.skaters.filter((r) => !needle || r[1].toLowerCase().includes(needle));
    const by: Record<SortKey, (a: SkRow, b: SkRow) => number> = {
      p: (a, b) => b[9] - a[9], g: (a, b) => b[7] - a[7], gp: (a, b) => b[6] - a[6], recent: (a, b) => b[4] - a[4] || b[6] - a[6], name: (a, b) => a[1].localeCompare(b[1]),
    };
    return rows.sort(by[sort]);
  }, [m, needle, sort]);
  const gk = useMemo(() => {
    const rows = m.goalies.filter((r) => !needle || r[1].toLowerCase().includes(needle));
    const by: Record<SortKey, (a: GkRow, b: GkRow) => number> = {
      p: (a, b) => b[6] - a[6], g: (a, b) => b[10] - a[10], gp: (a, b) => b[5] - a[5], recent: (a, b) => b[3] - a[3] || b[5] - a[5], name: (a, b) => a[1].localeCompare(b[1]),
    };
    return rows.sort(by[sort]);
  }, [m, needle, sort]);
  const count = kind === "skaters" ? sk.length : gk.length;

  return (
    <section className="sheet">
      <div className="sheet-head">
        <h2>All-time roster</h2>
        <span className="note">{m.skaters.length.toLocaleString()} skaters and {m.goalies.length} goalies have played for the club</span>
        <div className="tools row" style={{ gap: 6 }}>
          <Seg label="Players" value={kind} onChange={(v) => { setKind(v); setLimit(100); }} options={[{ v: "skaters", label: "Skaters" }, { v: "goalies", label: "Goalies" }]} />
          <input className="field" placeholder="Search players" value={q} onChange={(e) => { setQ(e.target.value); setLimit(100); }} aria-label="Search players" style={{ width: 150 }} />
          <select className="field" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort by">
            <option value="p">{kind === "skaters" ? "Most points" : "Most wins"}</option>
            <option value="g">{kind === "skaters" ? "Most goals" : "Most shutouts"}</option>
            <option value="gp">Most games</option>
            <option value="recent">Most recent</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>
      <div className="tbl-wrap" style={{ maxHeight: 640, overflowY: "auto" }}>
        {kind === "skaters" ? (
          <table className="tbl compact">
            <thead><tr><th className="l">Player</th><th className="l">Pos</th><th className="l">Years</th><th>Seasons</th><th>GP</th><th>G</th><th>A</th><th>Pts</th><th>PIM</th><th>+/-</th><th title="Playoff games played">PO GP</th><th title="Playoff points">PO Pts</th></tr></thead>
            <tbody>
              {sk.slice(0, limit).map((r) => (
                <tr key={r[0]} className={m.onRoster.has(r[0]) ? "mine" : undefined}>
                  <td className="l"><Name id={r[0]} name={r[1]} m={m} /></td><td className="l dim">{POS[r[2]] ?? r[2]}</td><td className="l dim">{years(r[3], r[4])}</td>
                  <td className="dim">{r[5]}</td><td>{num(r[6])}</td><td>{num(r[7])}</td><td>{num(r[8])}</td><td className="strong">{num(r[9])}</td><td className="dim">{num(r[10])}</td><td className="dim">{signed(r[11])}</td>
                  <td className="dim">{r[12] || ""}</td><td className="dim">{r[12] ? r[15] : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="tbl compact">
            <thead><tr><th className="l">Goalie</th><th className="l">Years</th><th>Seasons</th><th>GP</th><th>W</th><th>L</th><th>T</th><th>OTL</th><th>SO</th><th>GAA</th><th>SV%</th><th title="Playoff games">PO GP</th><th title="Playoff wins">PO W</th></tr></thead>
            <tbody>
              {gk.slice(0, limit).map((r) => (
                <tr key={r[0]} className={m.onRoster.has(r[0]) ? "mine" : undefined}>
                  <td className="l"><Name id={r[0]} name={r[1]} m={m} /></td><td className="l dim">{years(r[2], r[3])}</td><td className="dim">{r[4]}</td>
                  <td>{num(r[5])}</td><td className="strong">{r[6]}</td><td>{r[7]}</td><td className="dim">{r[8] || ""}</td><td className="dim">{r[9] || ""}</td><td>{r[10]}</td>
                  <td className="dim">{r[13] ? ((r[11] * 3600) / r[13]).toFixed(2) : "-"}</td>
                  <td className="dim">{r[12] ? ((r[12] - r[11]) / r[12]).toFixed(3).replace(/^0/, "") : "-"}</td>
                  <td className="dim">{r[14] || ""}</td><td className="dim">{r[14] ? r[15] : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {count > limit && <div className="sheet-foot"><button className="btn btn-sm" onClick={() => setLimit(limit + 200)}>Show more ({(count - limit).toLocaleString()} left)</button></div>}
      {count === 0 && <div className="empty">No players match "{q}".</div>}
    </section>
  );
}
