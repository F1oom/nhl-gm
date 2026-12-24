/**
 * League stats: sortable skater and goalie tables for the season in progress
 * (regular season or playoffs) and for past seasons from the career records,
 * filterable by team, position and games played, with name search. The
 * advanced tab has each skater's 5-on-5 shot and expected-goal shares; the
 * clubs tab, every club's (both for the season in progress).
 */
import { signed } from "../format.ts";
import { useMemo, useState } from "react";
import { useGm, usePlayerPool } from "../store.ts";
import { allPlayers, playerById, TEAMS } from "../league.ts";
import type { SeasonPlayerStat } from "../../engine/season/types.ts";
import type { Position } from "../../engine/types.ts";
import { getSeason } from "./seasonSession.ts";
import PlayerLink from "../PlayerLink.tsx";
import { PageHead, SortTh, seasonLabel } from "../kit.tsx";
import TeamLink from "../TeamLink.tsx";
import { usePhone } from "../usePhone.ts";
import { cfPct, xgfPct, gfPct, sfPct, pdo, per60, rel, goalsAboveExpected, gsax, toiPerGame } from "../../engine/advstats.ts";
import type { TeamAdv } from "../../engine/season/types.ts";

type Kind = "skaters" | "advanced" | "goalies" | "clubs";
type Part = "regular" | "playoffs";
type Dir = 1 | -1;

interface Col { key: string; label: string; get: (s: SeasonPlayerStat) => number; fmt?: (v: number) => string; show?: (s: SeasonPlayerStat) => string; title?: string }

const pct = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "-");
const svp = (v: number) => (Number.isFinite(v) && v > 0 ? v.toFixed(3).replace(/^0/, "") : "-");
const two = (v: number) => (Number.isFinite(v) ? v.toFixed(2) : "-");
const one = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "-");
const signed1 = (v: number) => (Number.isFinite(v) ? `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}` : "-");
const adv = (s: SeasonPlayerStat, f: (o: NonNullable<SeasonPlayerStat["adv"]>) => number) => (s.adv ? f(s.adv) : NaN);

/** The advanced skater columns (relative shares need the clubs' numbers). */
const advCols = (teamAdv: Record<string, TeamAdv> | undefined): Col[] => [
  { key: "gp", label: "GP", get: (s) => s.gp },
  { key: "toi", label: "TOI/GP", get: toiPerGame, fmt: one, title: "Minutes a game at 5-on-5" },
  { key: "cf", label: "CF%", get: (s) => adv(s, cfPct), fmt: pct, title: "Shot-attempt share at 5-on-5 (Corsi): his club’s attempts, on goal, missed or blocked, as a share of both clubs' while he’s on the ice" },
  { key: "cfrel", label: "CF% rel", get: (s) => adv(s, (o) => rel(cfPct, teamAdv?.[s.team], o)), fmt: signed1, title: "His CF% minus his club’s CF% when he’s on the bench" },
  { key: "xgf", label: "xGF%", get: (s) => adv(s, xgfPct), fmt: pct, title: "Expected-goal share at 5-on-5: the quality of the chances, not just the number" },
  { key: "xgfrel", label: "xGF% rel", get: (s) => adv(s, (o) => rel(xgfPct, teamAdv?.[s.team], o)), fmt: signed1, title: "His xGF% minus his club’s xGF% when he’s on the bench" },
  { key: "gf", label: "GF%", get: (s) => adv(s, gfPct), fmt: pct, title: "Goal share at 5-on-5" },
  { key: "xgf60", label: "xGF/60", get: (s) => adv(s, (o) => per60(o.xgf, o.toi)), fmt: two, title: "Expected goals for per 60 minutes at 5-on-5 with him on the ice" },
  { key: "xga60", label: "xGA/60", get: (s) => adv(s, (o) => per60(o.xga, o.toi)), fmt: two, title: "Expected goals against per 60 minutes at 5-on-5 with him on the ice (lower is better)" },
  { key: "icf", label: "iCF", get: (s) => adv(s, (o) => o.icf), title: "His own shot attempts, every strength" },
  { key: "ixg", label: "ixG", get: (s) => adv(s, (o) => o.ixg), fmt: one, title: "The expected goals of his own shots, every strength" },
  { key: "gax", label: "G−xG", get: goalsAboveExpected, fmt: signed1, title: "Goals scored minus the expected goals of his shots: finishing (or luck). Empty-net goals are left out" },
];

const SKATER_COLS: Col[] = [
  { key: "gp", label: "GP", get: (s) => s.gp },
  { key: "g", label: "G", get: (s) => s.g },
  { key: "a", label: "A", get: (s) => s.a },
  { key: "p", label: "P", get: (s) => s.p },
  { key: "pm", label: "+/-", get: (s) => s.pm, fmt: (v) => signed(v) },
  { key: "pim", label: "PIM", get: (s) => s.pim },
  { key: "hits", label: "HIT", get: (s) => s.hits ?? NaN, fmt: (v) => (Number.isFinite(v) ? String(v) : "-"), title: "Hits (counted this season)" },
  { key: "blocks", label: "BLK", get: (s) => s.blocks ?? NaN, fmt: (v) => (Number.isFinite(v) ? String(v) : "-"), title: "Blocked shots (counted this season)" },
  { key: "sh", label: "S", get: (s) => s.sh, title: "Shots on goal" },
  { key: "shp", label: "S%", get: (s) => (s.sh ? (s.g / s.sh) * 100 : NaN), fmt: pct, title: "Shooting percentage" },
  { key: "ppg", label: "P/GP", get: (s) => (s.gp ? s.p / s.gp : NaN), fmt: two, title: "Points per game" },
  { key: "so2", label: "Shootout", get: (s) => (s.so ? s.so[1] + s.so[1] / s.so[0] / 10 - s.so[0] / 1e4 : NaN), show: (s) => (s.so ? `${s.so[1]}/${s.so[0]}` : "-"), title: "Shootouts: goals and attempts (counted this season)" },
];
const GOALIE_COLS: Col[] = [
  { key: "gp", label: "GP", get: (s) => s.gp },
  { key: "w", label: "W", get: (s) => s.gWins },
  { key: "l", label: "L", get: (s) => s.gLosses },
  { key: "otl", label: "OTL", get: (s) => s.gOtl },
  { key: "sv", label: "SV%", get: (s) => (s.shotsAgainst ? s.saves / s.shotsAgainst : NaN), fmt: svp, title: "Save percentage" },
  { key: "gaa", label: "GAA", get: (s) => (s.gp ? s.ga / s.gp : NaN), fmt: two, title: "Goals against per game" },
  { key: "so", label: "SO", get: (s) => s.shutouts, title: "Shutouts" },
  { key: "so2", label: "Shootout", get: (s) => (s.so ? (s.so[0] - s.so[1]) / s.so[0] + s.so[0] / 1e4 : NaN), show: (s) => (s.so ? `${s.so[0] - s.so[1]}/${s.so[0]}` : "-"), title: "Shootouts: stops and attempts faced (counted this season)" },
  { key: "sa", label: "SA", get: (s) => s.shotsAgainst, title: "Shots against" },
  { key: "xga", label: "xGA", get: (s) => (s.xga != null && s.shotsAgainst ? s.xga : NaN), fmt: one, title: "Expected goals against: the quality of the shots he faced (season in progress only)" },
  { key: "gsax", label: "GSAx", get: gsax, fmt: signed1, title: "Goals saved above expected: expected goals against minus goals against (season in progress only)" },
];
const LOWER_IS_BETTER = new Set(["gaa", "l", "otl", "xga60"]);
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

  const teamAdv = part === "regular" ? season.teamAdv : undefined; // relative shares: regular season only
  const cols = kind === "advanced" ? advCols(teamAdv) : kind === "goalies" ? GOALIE_COLS : SKATER_COLS;
  const phone = usePhone();
  const lead = phone ? (kind === "skaters" ? ["p", "g", "a", "gp"] : kind === "goalies" ? ["sv", "gaa", "w", "gp"] : kind === "advanced" ? ["cf", "xgf", "gp"] : []) : [];
  const shown = lead.length ? [...lead.map((k) => cols.find((c) => c.key === k)!), ...cols.filter((c) => !lead.includes(c.key))] : cols; // the ones that matter first, on a phone
  const sortCol = cols.find((c) => c.key === sort.key) ?? cols[kind === "goalies" ? 4 : kind === "advanced" ? 4 : 3];
  const q = query.trim().toLowerCase();
  const rows = lines
    .filter((s) => (kind === "goalies" ? s.pos === "G" : s.pos !== "G") && s.gp > 0 && (kind !== "advanced" || !!s.adv))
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

  const setKindAndSort = (k: Kind) => {
    setKind(k);
    setSort(k === "skaters" ? { key: "p", dir: -1 } : k === "advanced" || k === "clubs" ? { key: "xgf", dir: -1 } : { key: "sv", dir: -1 });
    if (k === "goalies" && minGp === 0) setMinGp(part === "playoffs" ? 3 : 10);
    if (k === "skaters") setMinGp(0);
    if (k === "advanced") setMinGp(part === "playoffs" ? 3 : Math.min(20, Math.max(5, Math.round((season.records[you ?? ""]?.gp ?? 20) / 3))));
  };
  const clickSort = (key: string) => setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as Dir } : { key, dir: LOWER_IS_BETTER.has(key) || (kind === "clubs" && CLUB_LOWER.has(key)) ? 1 : -1 }));

  const playoffsAvailable = year == null && Object.keys(season.playoffStats ?? {}).length > 0;

  return (
    <>
      <PageHead
        title="League stats"
        sub="Click a column heading to sort. A player’s team is where he started the season."
        actions={<>
          <select className="field" value={year ?? ""} onChange={(e) => { const y = e.target.value ? Number(e.target.value) : null; setYear(y); if (y != null) setPart("regular"); setLimit(50); }} aria-label="Season">
            <option value="">{seasonLabel(season.year)} (current)</option>
            {pastYears.map((y) => <option key={y} value={y}>{seasonLabel(y)}</option>)}
          </select>
          <div className="seg" role="radiogroup" aria-label="Part of season">
            <button type="button" role="radio" aria-checked={part === "regular"} onClick={() => setPart("regular")}>Regular season</button>
            <button type="button" role="radio" aria-checked={part === "playoffs"} disabled={!playoffsAvailable}
              title={playoffsAvailable ? undefined : year != null ? "Playoff stats are kept for the current season only" : "No playoff games yet"}
              onClick={() => { setPart("playoffs"); if (kind === "goalies") setMinGp(3); }}>Playoffs</button>
          </div>
          <div className="seg" role="radiogroup" aria-label="Player type">
            <button type="button" role="radio" aria-checked={kind === "skaters"} onClick={() => setKindAndSort("skaters")}>Skaters</button>
            <button type="button" role="radio" aria-checked={kind === "advanced"} disabled={year != null} title={year != null ? "Advanced stats are kept for the season in progress" : "Shot and expected-goal shares at 5-on-5"} onClick={() => setKindAndSort("advanced")}>Advanced</button>
            <button type="button" role="radio" aria-checked={kind === "goalies"} onClick={() => setKindAndSort("goalies")}>Goalies</button>
            <button type="button" role="radio" aria-checked={kind === "clubs"} disabled={year != null} title={year != null ? "Club stats are kept for the season in progress" : "Every club’s shot and expected-goal shares"} onClick={() => setKindAndSort("clubs")}>Clubs</button>
          </div>
        </>}
      />

      {kind === "clubs" ? <ClubsTable teamAdv={season.teamAdv ?? {}} records={season.records} you={you} sort={sort} onSort={clickSort} /> : (

      <section className="sheet">
        <div className="sheet-head" style={{ flexWrap: "wrap", alignItems: "center" }}>
          <select className="field" value={team} onChange={(e) => { setTeam(e.target.value); setLimit(50); }} aria-label="Club">
            <option value="All">All teams</option>
            {you && <option value={you}>My team</option>}
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          {kind !== "goalies" && (
            <div className="seg" role="radiogroup" aria-label="Position">
              {POS_FILTERS.map((p) => <button key={p} type="button" role="radio" aria-checked={pos === p} onClick={() => setPos(p)}>{p}</button>)}
            </div>
          )}
          <label className="inline">
            Minimum games <input className="field" type="number" min={0} max={84} value={minGp} onChange={(e) => setMinGp(Math.max(0, Number(e.target.value) || 0))} style={{ width: 64 }} />
          </label>
          <div className="tools">
            <input className="field" placeholder="Search players" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: 200 }} aria-label="Search players" />
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty">{lines.length === 0 ? "No games played yet this season." : "No players match these filters."}</div>
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th className="l">#</th><th className="l">Player</th>{!phone && <th className="l">Club</th>}
                  {kind !== "goalies" && !phone && <th className="l">Pos</th>}
                  {shown.map((c) => (
                    <SortTh key={c.key} label={c.label} title={c.title} active={sortCol.key === c.key} desc={sort.dir === -1} onSort={() => clickSort(c.key)} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map(({ s }, i) => (
                  <tr key={s.id} className={s.team === you ? "mine" : undefined}>
                    <td className="l dim">{i + 1}</td>
                    <td className="l"><PlayerLink id={s.id} name={s.name} />{phone && <div className="faint small">{s.team}{kind !== "goalies" && `, ${s.pos}`}</div>}</td>
                    {!phone && <td className="l"><TeamLink tri={s.team} /></td>}
                    {kind !== "goalies" && !phone && <td className="l dim">{s.pos}</td>}
                    {shown.map((c) => {
                      const v = c.get(s);
                      return <td key={c.key} className={sortCol.key === c.key ? "strong" : undefined}>{c.show ? c.show(s) : c.fmt ? c.fmt(v) : v}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > limit && (
          <div className="sheet-foot" style={{ textAlign: "center" }}>
            <button className="btn btn-sm" onClick={() => setLimit((l) => l + 50)}>Show 50 more ({rows.length - limit} left)</button>
          </div>
        )}
        {kind === "advanced" && rows.length > 0 && <div className="sheet-foot small muted">At 5-on-5 unless noted. CF% counts every shot attempt (on goal, missed or blocked); xGF% weighs each one by how often a chance like it goes in. Rel compares a player with his club when he’s on the bench. Hover a heading for more.</div>}
      </section>
      )}
    </>
  );
}

interface ClubCol { key: string; label: string; get: (a: TeamAdv, gf: number, ga: number) => number; fmt?: (v: number) => string; title?: string }
const CLUB_COLS: ClubCol[] = [
  { key: "gp", label: "GP", get: (a) => a.gp },
  { key: "cf", label: "CF%", get: (a) => cfPct(a), fmt: pct, title: "Shot-attempt share at 5-on-5" },
  { key: "sf", label: "SF%", get: (a) => sfPct(a), fmt: pct, title: "Shots-on-goal share at 5-on-5" },
  { key: "xgf", label: "xGF%", get: (a) => xgfPct(a), fmt: pct, title: "Expected-goal share at 5-on-5" },
  { key: "gfp", label: "GF%", get: (a) => gfPct(a), fmt: pct, title: "Goal share at 5-on-5" },
  { key: "pdo", label: "PDO", get: (a) => pdo(a), fmt: one, title: "Shooting % plus save % at 5-on-5. Well above 100 is usually luck running hot; well below, running cold" },
  { key: "cf60", label: "CF/60", get: (a) => per60(a.cf, a.toi), fmt: one, title: "Shot attempts per 60 minutes at 5-on-5" },
  { key: "xg", label: "xGF", get: (a) => a.xg, fmt: one, title: "Expected goals for, every strength (not into an empty net)" },
  { key: "gfall", label: "GF", get: (_a, gf) => gf, title: "Goals for" },
  { key: "fin", label: "GF−xGF", get: (a, gf) => (a.g ?? gf) - a.xg, fmt: signed1, title: "Goals beyond the chances: finishing (empty-net goals and shootout winners left out)" },
  { key: "xga", label: "xGA", get: (a) => a.xgAgainst, fmt: one, title: "Expected goals against, every strength" },
  { key: "gaall", label: "GA", get: (_a, _gf, ga) => ga, title: "Goals against" },
  { key: "save", label: "xGA−GA", get: (a, _gf, ga) => a.xgAgainst - (a.gAgainst ?? ga), fmt: signed1, title: "Goals kept out beyond the chances allowed: goaltending (empty-net goals and shootout winners left out)" },
];
const CLUB_LOWER = new Set(["xga", "gaall"]);

/** Every club's season at 5-on-5 and its expected goals. */
function ClubsTable({ teamAdv, records, you, sort, onSort }: { teamAdv: Record<string, TeamAdv>; records: Record<string, { gf: number; ga: number }>; you: string | null; sort: { key: string; dir: Dir }; onSort: (k: string) => void }) {
  const known = CLUB_COLS.some((c) => c.key === sort.key);
  const col = known ? CLUB_COLS.find((c) => c.key === sort.key)! : CLUB_COLS[3];
  const dir = known ? sort.dir : -1;
  const rows = Object.entries(teamAdv).filter(([, a]) => a.gp > 0)
    .map(([tri, a]) => ({ tri, a, gf: records[tri]?.gf ?? 0, ga: records[tri]?.ga ?? 0 }))
    .map((r) => ({ ...r, v: col.get(r.a, r.gf, r.ga) }))
    .sort((x, y) => (Number.isFinite(x.v) ? (Number.isFinite(y.v) ? (x.v - y.v) * dir : -1) : 1));
  const cf = rows.reduce((t, r) => t + r.a.cf, 0), xgf = rows.reduce((t, r) => t + r.a.xgf, 0), toi = rows.reduce((t, r) => t + r.a.toi, 0);
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Clubs</h2><span className="note">regular season: the shares and rates are at 5-on-5; xGF, GF, xGA and GA count every strength</span></div>
      {rows.length === 0 ? <div className="empty">No games played yet this season.</div> : (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr>
              <th className="l">#</th><th className="l">Club</th>
              {CLUB_COLS.map((c) => <SortTh key={c.key} label={c.label} title={c.title} active={col.key === c.key} desc={dir === -1} onSort={() => onSort(c.key)} />)}
            </tr></thead>
            <tbody>{rows.map((r, i) => (
              <tr key={r.tri} className={r.tri === you ? "mine" : undefined}>
                <td className="l dim">{i + 1}</td>
                <td className="l"><TeamLink tri={r.tri} /></td>
                {CLUB_COLS.map((c) => { const v = c.get(r.a, r.gf, r.ga); return <td key={c.key} className={col.key === c.key ? "strong" : undefined}>{c.fmt ? c.fmt(v) : v}</td>; })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {toi > 0 && <div className="sheet-foot small muted">League average at 5-on-5: {one(per60(cf, toi))} shot attempts and {two(per60(xgf, toi))} expected goals per club per 60 minutes. A club well above 50% in CF% and xGF% is driving play; a GF% far from its xGF% usually evens out.</div>}
    </section>
  );
}
