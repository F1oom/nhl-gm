/**
 * A player's whole career on his profile: his real seasons (NHL, playoffs, and
 * every league he's played in, from careers.json, loaded on demand) followed
 * by his seasons in this league, plus his draft details and NHL awards.
 */
import { num, signed } from "./format.ts";
import { useEffect, useState } from "react";
import type { CareerRow } from "./store.ts";
import { teamByTri } from "./league.ts";
import { ahlClub } from "../engine/ahl.ts";
import type { AhlRow } from "./store.ts";
import { Seg } from "./kit.tsx";

// [endYear, league, team, gameType, gp, g, a, p, pim, pm, w, l, otl, so, gaa, svp]
type RealRow = [number, string, string, number, number, number, number, number, number, number | null, number | null, number | null, number | null, number | null, number | null, number | null];
interface Career { rows: RealRow[]; draft: [number, string, number, number, number] | null; awards: [string, number[]][] }
interface CareersFile { through: number; players: Record<string, Career> }
interface Row { r: RealRow; game?: boolean; live?: boolean }

let cache: CareersFile | null = null;
export function useCareers(): CareersFile | null {
  const [data, setData] = useState<CareersFile | null>(cache);
  useEffect(() => {
    if (cache) return;
    import("../data/generated/careers.json").then((m) => { cache = m.default as unknown as CareersFile; setData(cache); });
  }, []);
  return data;
}

const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const label = (endYear: number) => `${endYear - 1}–${String(endYear % 100).padStart(2, "0")}`;

/** This league's seasons as rows in the same shape as the real ones. */
function leagueRows(rows: (CareerRow & { live?: boolean })[], isG: boolean): Row[] {
  return rows.map((c) => {
    const gp = c[2], ga = c[12] - c[11];
    const r: RealRow = [c[0] + 1, "NHL", teamByTri(c[1])?.name ?? c[1], 2, gp, c[3], c[4], c[3] + c[4], c[6], c[5],
      isG ? c[8] : null, isG ? c[9] : null, isG ? c[10] : null, isG ? c[13] : null, isG && gp ? ga / gp : null, isG && c[12] ? c[11] / c[12] : null];
    return { r, game: true, live: c.live };
  });
}

export function DraftAndAwards({ id }: { id: number }) {
  const data = useCareers();
  const c = data?.players[id];
  if (!c) return null;
  const d = c.draft;
  return (
    <div className="small" style={{ display: "grid", gap: 2 }}>
      <div><span className="muted">Draft:</span> {d ? `${d[0]}, ${ordinal(d[2])} round, ${ordinal(d[4])} overall by ${teamByTri(d[1])?.name ?? d[1]}` : "Undrafted"}</div>
      {c.awards.length > 0 && <div><span className="muted">NHL awards:</span> {c.awards.map(([t, ys]) => `${t} (${[...ys].sort((x, y) => x - y).join(", ")})`).join("; ")}</div>}
    </div>
  );
}

/** This league's AHL seasons, in the same shape. */
function ahlRows(rows: (AhlRow & { live?: boolean })[], isG: boolean): Row[] {
  return rows.map((c) => {
    const gp = c[2], ga = c[11] - c[10];
    const r: RealRow = [c[0] + 1, "AHL", ahlClub(c[1])?.name ?? c[1], 2, gp, c[3], c[4], c[3] + c[4], c[6], c[5],
      isG ? c[7] : null, isG ? c[8] : null, isG ? c[9] : null, isG ? c[12] : null, isG && gp ? ga / gp : null, isG && c[11] ? c[10] / c[11] : null];
    return { r, game: true, live: c.live };
  });
}

export default function PlayerCareer({ id, isG, league, ahl = [] }: { id: number; isG: boolean; league: (CareerRow & { live?: boolean })[]; ahl?: (AhlRow & { live?: boolean })[] }) {
  const data = useCareers();
  const [tab, setTab] = useState<"nhl" | "playoffs" | "all">("nhl");
  const real = data?.players[id]?.rows ?? [];
  const mine = leagueRows(league, isG);
  const rows: Row[] =
    tab === "nhl" ? [...real.filter((r) => r[1] === "NHL" && r[3] === 2).map((r) => ({ r })), ...mine]
    : tab === "playoffs" ? real.filter((r) => r[1] === "NHL" && r[3] === 3).map((r) => ({ r }))
    : [...real.filter((r) => r[3] === 2).map((r) => ({ r })), ...mine, ...ahlRows(ahl, isG)];
  rows.sort((a, b) => a.r[0] - b.r[0]);
  const showLeague = tab === "all";

  const sum = (i: number) => rows.reduce((s, x) => s + ((x.r[i] as number) ?? 0), 0);
  const gp = sum(4);
  // goalie rate stats over the whole span: weight by games
  const wavg = (i: number) => { let n = 0, w = 0; for (const x of rows) if (x.r[i] != null && x.r[4]) { n += (x.r[i] as number) * x.r[4]; w += x.r[4]; } return w ? n / w : null; };
  const sv = (v: number | null) => (v == null ? "-" : v.toFixed(3).replace(/^0/, ""));
  const pm = (v: number | null) => (v == null ? "" : signed(v));

  return (
    <section className="sheet">
      <div className="sheet-head">
        <h3>Career</h3>
        <span className="note">{data ? `Real seasons through ${label(data.through)}, then this league’s` : "Loading his career..."}</span>
        <div className="tools"><Seg label="Career view" value={tab} onChange={setTab} options={[{ v: "nhl", label: "NHL" }, { v: "playoffs", label: "Playoffs" }, { v: "all", label: "All leagues" }]} /></div>
      </div>
      {rows.length === 0 ? <div className="empty">{tab === "playoffs" ? "No NHL playoff games yet." : "No games on record yet. His stats build up season by season as you play."}</div> : (
        <div className="tbl-wrap" style={{ maxHeight: 420, overflowY: "auto" }}>
          <table className="tbl compact">
            <thead>
              <tr>
                <th className="l">Season</th><th className="l">Club</th>{showLeague && <th className="l">League</th>}<th>GP</th>
                {isG ? <><th>W</th><th>L</th><th>OTL/T</th><th>SO</th><th>GAA</th><th>SV%</th></> : <><th>G</th><th>A</th><th>P</th><th>+/-</th><th>PIM</th></>}
              </tr>
            </thead>
            <tbody>
              {rows.map((x, i) => (
                <tr key={i} className={x.game ? "marked" : undefined}>
                  <td className="l">{label(x.r[0])}{x.game && <span className="badge accent" style={{ marginLeft: 6 }}>{x.live ? "In progress" : "This league"}</span>}</td>
                  <td className="l">{x.r[2]}</td>
                  {showLeague && <td className="l dim">{x.r[1]}</td>}
                  <td>{x.r[4]}</td>
                  {isG ? <>
                    <td>{x.r[10] ?? ""}</td><td>{x.r[11] ?? ""}</td><td className="dim">{x.r[12] || ""}</td><td>{x.r[13] ?? ""}</td>
                    <td className="dim">{x.r[14] != null ? x.r[14].toFixed(2) : "-"}</td><td className="dim">{sv(x.r[15])}</td>
                  </> : <>
                    <td>{x.r[5]}</td><td>{x.r[6]}</td><td className="strong">{x.r[7]}</td><td className="dim">{pm(x.r[9])}</td><td className="dim">{x.r[8]}</td>
                  </>}
                </tr>
              ))}
              {rows.length > 1 && (
                <tr className="group">
                  <td>Totals</td><td />{showLeague && <td />}<td style={{ textAlign: "right" }}>{num(gp)}</td>
                  {isG ? <>
                    <td style={{ textAlign: "right" }}>{num(sum(10))}</td><td style={{ textAlign: "right" }}>{num(sum(11))}</td><td style={{ textAlign: "right" }}>{num(sum(12))}</td><td style={{ textAlign: "right" }}>{num(sum(13))}</td>
                    <td style={{ textAlign: "right" }}>{wavg(14)?.toFixed(2) ?? "-"}</td><td style={{ textAlign: "right" }}>{sv(wavg(15))}</td>
                  </> : <>
                    <td style={{ textAlign: "right" }}>{num(sum(5))}</td><td style={{ textAlign: "right" }}>{num(sum(6))}</td><td style={{ textAlign: "right" }}>{num(sum(7))}</td>
                    <td style={{ textAlign: "right" }}>{showLeague ? "" : pm(sum(9))}</td><td style={{ textAlign: "right" }}>{num(sum(8))}</td>
                  </>}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
