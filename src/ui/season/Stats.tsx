/**
 * League stats: sortable skater and goalie tables for the season in progress
 * (regular season or playoffs) and for past seasons from the career records,
 * filterable by team, position and games played, with name search.
 */
import { useMemo, useState } from "react";
import { useGm, usePlayerPool } from "../store.ts";
import { allPlayers, playerById, TEAMS } from "../league.ts";
import { teamColor } from "../teamColors.ts";
import type { SeasonPlayerStat } from "../../engine/season/types.ts";
import type { Position } from "../../engine/types.ts";
import { getSeason } from "./seasonSession.ts";
import PlayerLink from "../PlayerLink.tsx";

type Kind = "skaters" | "goalies";
type Part = "regular" | "playoffs";
type Dir = 1 | -1;

interface Col { key: string; label: string; get: (s: SeasonPlayerStat) => number; fmt?: (v: number) => string; title?: string }

const pct = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "—");
const svp = (v: number) => (Number.isFinite(v) && v > 0 ? v.toFixed(3).replace(/^0/, "") : "—");
const two = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : "—");

const SKATER_COLS: Col[] = [
  { key: "gp", label: "GP", get: (s) => s.gp },
  { key: "g", label: "G", get: (s) => s.g },
  { key: "a", label: "A", get: (s) => s.a },
  { key: "p", label: "P", get: (s) => s.p },
  { key: "pm", label: "+/-", get: (s) => s.pm, fmt: (v) => (v > 0 ? `+${v}` : String(v)) },
  { key: "pim", label: "PIM", get: (s) => s.pim },
  { key: "sh", label: "S", get: (s) => s.sh, title: "Shots on goal" },
  { key: "shp", label: "S%", get: (s) => (s.sh ? (s.g / s.sh) * 100 : NaN), fmt: pct, title: "Shooting percentage" },
  { key: "ppg", label: "P/GP", get: (s) => (s.gp ? s.p / s.gp : NaN), fmt: two, title: "Points per game" },
];
const GOALIE_COLS: Col[] = [
  { key: "gp", label: "GP", get: (s) => s.gp },
  { key: "w", label: "W", get: (s) => s.gWins },
  { key: "l", label: "L", get: (s) => s.gLosses },
  { key: "otl", label: "OTL", get: (s) => s.gOtl },
  { key: "sv", label: "SV%", get: (s) => (s.shotsAgainst ? s.saves / s.shotsAgainst : NaN), fmt: svp, title: "Save percentage" },
  { key: "gaa", label: "GAA", get: (s) => (s.gp ? s.ga / s.gp : NaN), fmt: two, title: "Goals against per game" },
  { key: "so", label: "SO", get: (s) => s.shutouts, title: "Shutouts" },
  { key: "sa", label: "SA", get: (s) => s.shotsAgainst, title: "Shots against" },
];
const LOWER_IS_BETTER = new Set(["gaa", "l", "otl"]);
const POS_FILTERS = ["All", "F", "C", "LW", "RW", "D"] as const;

export default function Stats() {
  const seasonYear = useGm((s) => s.seasonYear);
  const seasonEpoch = useGm((s) => s.seasonEpoch);
  const careers = useGm((s) => s.careers);
  const prospects = useGm((s) => s.prospects);
  const you = useGm((s) => s.teamTri);
  const pool = usePlayerPool();

  const [kind, setKind] = useState<Kind>("skaters");
  const [part, setPart] = useState<Part>("regular");
  const [year, setYear] = useState<number | null>(null); // null = current season
  const [team, setTeam] = useState("All");
  const [pos, setPos] = useState<(typeof POS_FILTERS)[number]>("All");
  const [minGp, setMinGp] = useState(0);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: Dir }>({ key: "p", dir: -1 });
  const [limit, setLimit] = useState(50);

  const season = getSeason(seasonEpoch, seasonYear);
  const pastYears = useMemo(() => {
    const ys = new Set<number>();
    for (const rows of Object.values(careers)) for (const r of rows) ys.add(r[0]);
    ys.delete(season.year);
    return [...ys].sort((a, b) => b - a);
  }, [careers, season.year]);

  const lookup = useMemo(() => {
    const m = new Map<number, { name: string; pos: Position }>();
    for (const p of [...allPlayers(pool), ...prospects]) m.set(p.id, { name: p.name, pos: p.pos });
    return (id: number) => m.get(id) ?? (playerById(id) ? { name: playerById(id)!.name, pos: playerById(id)!.pos } : { name: `#${id}`, pos: "C" as Position });
  }, [pool, prospects]);

  // the stat lines for the chosen season / part
  const lines: SeasonPlayerStat[] = useMemo(() => {
    if (year == null) return Object.values(part === "playoffs" ? season.playoffStats ?? {} : season.playerStats);
    const out: SeasonPlayerStat[] = [];
    for (const [idStr, rows] of Object.entries(careers)) {
      const r = rows.find((x) => x[0] === year);
      if (!r) continue;
      const id = Number(idStr);
      const info = lookup(id);
      out.push({ id, name: info.name, team: r[1], pos: info.pos, gp: r[2], g: r[3], a: r[4], p: r[3] + r[4], pm: r[5], pim: r[6], sh: r[7], gWins: r[8], gLosses: r[9], gOtl: r[10], saves: r[11], shotsAgainst: r[12], ga: r[12] - r[11], shutouts: r[13] });
    }
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, part, careers, season, season.nextGame, season.phase, lookup]);

  const cols = kind === "skaters" ? SKATER_COLS : GOALIE_COLS;
  const sortCol = cols.find((c) => c.key === sort.key) ?? cols[kind === "skaters" ? 3 : 4];
  const q = query.trim().toLowerCase();
  const rows = lines
    .filter((s) => (kind === "goalies" ? s.pos === "G" : s.pos !== "G") && s.gp > 0)
    .filter((s) => team === "All" || s.team === team)
    .filter((s) => kind === "goalies" || pos === "All" || (pos === "F" ? s.pos !== "D" : s.pos === pos))
    .filter((s) => s.gp >= minGp)
    .filter((s) => !q || s.name.toLowerCase().includes(q))
    .map((s) => ({ s, v: sortCol.get(s) }))
    .sort((a, b) => {
      // rows without a value (e.g. S% with no shots) always sink to the bottom
      const af = Number.isFinite(a.v), bf = Number.isFinite(b.v);
      if (af !== bf) return af ? -1 : 1;
      const d = af ? (a.v - b.v) * sort.dir : 0;
      return d || b.s.gp - a.s.gp;
    });

  const setKindAndSort = (k: Kind) => { setKind(k); setSort(k === "skaters" ? { key: "p", dir: -1 } : { key: "sv", dir: -1 }); if (k === "goalies" && minGp === 0) setMinGp(part === "playoffs" ? 3 : 10); if (k === "skaters") setMinGp(0); };
  const clickSort = (key: string) => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as Dir } : { key, dir: LOWER_IS_BETTER.has(key) ? 1 : -1 }));

  const chip = (active: boolean): React.CSSProperties => ({ padding: "5px 11px", borderRadius: 7, border: "1px solid #2a3a4a", background: active ? "var(--accent)" : "transparent", color: active ? "#fff" : "var(--muted)", cursor: "pointer", fontSize: 12.5, fontWeight: 600 });
  const sel: React.CSSProperties = { background: "#1a2430", color: "var(--ink)", border: "1px solid #2a3a4a", borderRadius: 7, padding: "5px 8px", fontSize: 12.5 };
  const th: React.CSSProperties = { textAlign: "right", padding: "6px 8px", fontSize: 11, fontWeight: 700, color: "var(--muted)", cursor: "pointer", userSelect: "none", whiteSpace: "nowrap" };
  const td: React.CSSProperties = { textAlign: "right", padding: "5px 8px", fontSize: 12.5, fontVariantNumeric: "tabular-nums", borderTop: "1px solid #182230" };
  const seasonLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;
  const playoffsAvailable = year == null && Object.keys(season.playoffStats ?? {}).length > 0;

  return (
    <div style={{ maxWidth: 1080, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>League stats</h1>
        <select style={sel} value={year ?? ""} onChange={(e) => { const y = e.target.value ? Number(e.target.value) : null; setYear(y); if (y != null) setPart("regular"); setLimit(50); }} aria-label="Season">
          <option value="">{seasonLabel(season.year)} (current)</option>
          {pastYears.map((y) => <option key={y} value={y}>{seasonLabel(y)}</option>)}
        </select>
        <span style={{ display: "inline-flex", gap: 6 }}>
          <button style={chip(part === "regular")} onClick={() => setPart("regular")}>Regular season</button>
          <button style={{ ...chip(part === "playoffs"), ...(playoffsAvailable ? {} : { opacity: 0.4, cursor: "not-allowed" }) }} disabled={!playoffsAvailable}
            title={playoffsAvailable ? undefined : year != null ? "Playoff stats are kept for the current season" : "No playoff games yet"} onClick={() => { setPart("playoffs"); if (kind === "goalies") setMinGp(3); }}>Playoffs</button>
        </span>
        <span style={{ marginLeft: "auto", display: "inline-flex", gap: 6 }}>
          <button style={chip(kind === "skaters")} onClick={() => setKindAndSort("skaters")}>Skaters</button>
          <button style={chip(kind === "goalies")} onClick={() => setKindAndSort("goalies")}>Goalies</button>
        </span>
      </header>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <select style={sel} value={team} onChange={(e) => { setTeam(e.target.value); setLimit(50); }} aria-label="Team">
          <option value="All">All teams</option>
          {you && <option value={you}>★ My team</option>}
          {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
        </select>
        {kind === "skaters" && (
          <span style={{ display: "inline-flex", gap: 4 }}>
            {POS_FILTERS.map((p) => <button key={p} style={chip(pos === p)} onClick={() => setPos(p)}>{p}</button>)}
          </span>
        )}
        <label style={{ fontSize: 12.5, color: "var(--muted)", display: "inline-flex", gap: 6, alignItems: "center" }}>
          Min GP <input type="number" min={0} max={84} value={minGp} onChange={(e) => setMinGp(Math.max(0, Number(e.target.value) || 0))} style={{ ...sel, width: 56 }} />
        </label>
        <input placeholder="Search player…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ ...sel, width: 180, marginLeft: "auto" }} aria-label="Search player" />
      </div>

      <div style={{ background: "var(--panel)", border: "1px solid #223", borderRadius: 12, padding: "4px 10px 10px", overflowX: "auto" }}>
        {rows.length === 0 ? (
          <div style={{ color: "var(--muted)", fontSize: 13, padding: 14 }}>{lines.length === 0 ? "No games played yet this season." : "No players match these filters."}</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: "left", cursor: "default" }}>#</th>
                <th style={{ ...th, textAlign: "left", cursor: "default" }}>Player</th>
                <th style={{ ...th, textAlign: "left", cursor: "default" }}>Team</th>
                {kind === "skaters" && <th style={{ ...th, textAlign: "left", cursor: "default" }}>Pos</th>}
                {cols.map((c) => (
                  <th key={c.key} style={{ ...th, color: sortCol.key === c.key ? "var(--ink)" : "var(--muted)" }} title={c.title} onClick={() => clickSort(c.key)}
                    aria-sort={sortCol.key === c.key ? (sort.dir === -1 ? "descending" : "ascending") : undefined}>
                    {c.label}{sortCol.key === c.key ? (sort.dir === -1 ? " ▼" : " ▲") : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map(({ s }, i) => (
                <tr key={s.id} style={{ background: s.team === you ? "#17241b" : undefined }}>
                  <td style={{ ...td, textAlign: "left", color: "var(--muted)" }}>{i + 1}</td>
                  <td style={{ ...td, textAlign: "left" }}><PlayerLink id={s.id} name={s.name} /></td>
                  <td style={{ ...td, textAlign: "left" }}>
                    <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: teamColor(s.team).primary, marginRight: 6 }} />{s.team}
                  </td>
                  {kind === "skaters" && <td style={{ ...td, textAlign: "left", color: "var(--muted)" }}>{s.pos}</td>}
                  {cols.map((c) => {
                    const v = c.get(s);
                    return <td key={c.key} style={{ ...td, fontWeight: sortCol.key === c.key ? 700 : undefined }}>{c.fmt ? c.fmt(v) : v}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length > limit && (
          <div style={{ textAlign: "center", paddingTop: 8 }}>
            <button onClick={() => setLimit((l) => l + 50)} style={{ ...chip(false), color: "var(--ink)" }}>Show more ({rows.length - limit} left)</button>
          </div>
        )}
      </div>
      <div style={{ fontSize: 11.5, color: "#567", marginTop: 8 }}>
        Click a column to sort. Team shows where the player started the season. Past seasons come from career records (regular season); your team is highlighted.
      </div>
    </div>
  );
}
