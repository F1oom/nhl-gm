/**
 * Power rankings (weekly, with movement and a write-up for every club) and the
 * preseason preview (projected points and finish by division, and the pundits'
 * view of your club against its projection).
 */
import { signed } from "./format.ts";
import { Fragment, useState } from "react";
import leagueData from "../data/generated/league.json";
import type { LeagueTeam } from "../engine/roster.ts";
import { useGm } from "./store.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { ord, SEASON_GAMES } from "../engine/rankings.ts";
import { PageHead, Seg, seasonLabel } from "./kit.tsx";
import { usePhone } from "./usePhone.ts";
import TeamLink from "./TeamLink.tsx";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[] };
const DIVISIONS = ["Atlantic", "Metropolitan", "Central", "Pacific"];
const nameOf = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri)?.name ?? tri;

export default function PowerRankings() {
  const phone = usePhone(); // the comment gets a row of its own there
  const rankings = useGm((s) => s.rankings);
  const preview = useGm((s) => s.preview);
  const you = useGm((s) => s.teamTri);
  const seasonYear = useGm((s) => s.seasonYear);
  const season = peekSeason();
  const weeks = rankings?.year === seasonYear ? rankings.weeks : [];
  const [tab, setTab] = useState<"week" | "preview">(weeks.length ? "week" : "preview");
  const [pick, setPick] = useState<number | null>(null);
  const shownWeek = weeks.find((w) => w.week === pick) ?? weeks[weeks.length - 1];
  const prevWeek = shownWeek ? weeks[weeks.indexOf(shownWeek) - 1] : undefined;
  const prevRank = new Map(prevWeek?.lines.map((l) => [l.tri, l.rank]) ?? []);
  const proj = preview?.year === seasonYear ? preview.proj : null;

  return (
    <>
      <PageHead
        title="Power rankings"
        sub={tab === "week" && shownWeek ? `Week ${shownWeek.week} of the ${seasonLabel(seasonYear)} season.` : `${seasonLabel(seasonYear)} preseason preview${preview?.late ? " (made after the season started)" : ""}.`}
        actions={<>
          <Seg label="View" value={tab} onChange={setTab} options={[{ v: "week", label: "This week", disabled: !weeks.length, title: weeks.length ? undefined : "Rankings start after the first week" }, { v: "preview", label: "Preseason preview" }]} />
          {tab === "week" && weeks.length > 1 && (
            <select className="field" aria-label="Week" value={shownWeek?.week} onChange={(e) => setPick(Number(e.target.value))}>
              {[...weeks].reverse().map((w) => <option key={w.week} value={w.week}>Week {w.week}</option>)}
            </select>
          )}
        </>}
      />

      {you && <Pundits you={you} weeks={weeks} proj={proj} gp={season?.records[you]?.gp ?? 0} pts={season?.records[you]?.pts ?? 0} />}

      {tab === "week" && shownWeek ? (
        <section className="sheet">
          <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>#</th><th title="Change from the previous week" /><th className="l">Club</th><th>Record</th><th>Pts</th><th>Last 10</th><th>GD</th><th title="Preseason projected points">Proj</th>{!phone && <th className="l">The word</th>}</tr></thead>
            <tbody>
              {shownWeek.lines.map((l) => {
                const was = prevRank.get(l.tri);
                const d = was != null ? was - l.rank : 0;
                return (
                  <Fragment key={l.tri}>
                  <tr className={`${l.tri === you ? "mine" : ""}${phone ? " has-note" : ""}`.trim() || undefined}>
                    <td className="strong">{l.rank}</td>
                    <td className={`small ${d > 0 ? "good-t" : d < 0 ? "bad-t" : "faint"}`}>{was == null ? "" : d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : "-"}</td>
                    <td className="l"><TeamLink tri={l.tri} label={nameOf(l.tri)} /></td>
                    <td className="dim">{l.w}-{l.l}-{l.otl}</td>
                    <td className="strong">{l.pts}</td>
                    <td className="dim">{l.last10}</td>
                    <td className={l.gf - l.ga > 0 ? "good-t" : l.gf - l.ga < 0 ? "bad-t" : "dim"}>{signed(l.gf - l.ga)}</td>
                    <td className="dim">{Math.round(l.proj)}</td>
                    {!phone && <td className="l small" style={{ whiteSpace: "normal", minWidth: 180 }}>{l.blurb}</td>}
                  </tr>
                  {phone && <tr className={`note-row ${l.tri === you ? "mine" : ""}`}><td colSpan={8}><div>{l.blurb}</div></td></tr>}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
          </div>
        </section>
      ) : <Preview proj={proj} you={you} />}
    </>
  );
}

/** The pundits' take on your club: projection vs where you are now, and your rank over the season. */
function Pundits({ you, weeks, proj, gp, pts }: { you: string; weeks: { week: number; lines: { tri: string; rank: number }[] }[]; proj: Record<string, number> | null; gp: number; pts: number }) {
  if (!proj) return null;
  const order = [...LEAGUE.teams].sort((a, b) => (proj[b.tri] ?? 0) - (proj[a.tri] ?? 0));
  const projRank = order.findIndex((t) => t.tri === you) + 1;
  const team = LEAGUE.teams.find((t) => t.tri === you)!;
  const divOrder = order.filter((t) => t.division === team.division);
  const divRank = divOrder.findIndex((t) => t.tri === you) + 1;
  const mine = proj[you] ?? 0;
  const pace = gp ? Math.round((pts / gp) * SEASON_GAMES) : null;
  const ranks = weeks.map((w) => w.lines.find((l) => l.tri === you)?.rank).filter((r): r is number => r != null);
  const diff = pace != null ? pace - Math.round(mine) : 0;
  const take = projRank <= 4 ? "a Cup contender" : projRank <= 12 ? "a playoff team" : projRank <= 20 ? "a bubble team" : "a long shot for the playoffs";
  return (
    <div className={`callout ${pace == null ? "" : diff >= 6 ? "good" : diff <= -6 ? "warn" : ""}`} style={{ marginBottom: "var(--sp-4)" }}>
      <span>
        <strong>The pundits</strong> picked the {team.short} as {take}: {Math.round(mine)} points, {ord(divRank)} in the {team.division} and {ord(projRank)} overall.
        {pace != null && <> {gp >= SEASON_GAMES ? "They finished with" : `After ${gp} games they’re on pace for`} <strong>{pace}</strong> points, {diff === 0 ? "right on the projection" : `${Math.abs(diff)} ${diff > 0 ? "ahead of" : "behind"} the projection`}.</>}
        {ranks.length > 1 && <span className="muted"> Power ranking by week: {ranks.join(", ")}.</span>}
      </span>
    </div>
  );
}

function Preview({ proj, you }: { proj: Record<string, number> | null; you: string | null }) {
  if (!proj) return <section className="sheet"><div className="empty">The preview is made when the season opens.</div></section>;
  // playoff picture by projection: top 3 in each division, then two wild cards per conference
  const inByDiv = new Set<string>();
  const wild = new Set<string>();
  for (const conf of ["Eastern", "Western"]) {
    const confTeams = LEAGUE.teams.filter((t) => t.conference === conf);
    for (const d of [...new Set(confTeams.map((t) => t.division))]) confTeams.filter((t) => t.division === d).sort((a, b) => proj[b.tri] - proj[a.tri]).slice(0, 3).forEach((t) => inByDiv.add(t.tri));
    confTeams.filter((t) => !inByDiv.has(t.tri)).sort((a, b) => proj[b.tri] - proj[a.tri]).slice(0, 2).forEach((t) => wild.add(t.tri));
  }
  const favourite = [...LEAGUE.teams].sort((a, b) => proj[b.tri] - proj[a.tri]);
  return (
    <div className="stack">
      <p className="small muted">Projected points over {SEASON_GAMES} games, from each club’s top six forwards, top four defencemen and starting goalie. Expect real results to land within about 10 points either way: that’s hockey.
        {" "}Favourites: {favourite.slice(0, 3).map((t) => t.short).join(", ")}. Long shots: {favourite.slice(-3).reverse().map((t) => t.short).join(", ")}.</p>
      <div className="cols cols-2">
        {DIVISIONS.map((d) => (
          <section key={d} className="sheet">
            <div className="sheet-head"><h2>{d}</h2><span className="note">projected</span></div>
            <table className="tbl compact">
              <tbody>
                {LEAGUE.teams.filter((t) => t.division === d).sort((a, b) => proj[b.tri] - proj[a.tri]).map((t, i) => (
                  <tr key={t.tri} className={t.tri === you ? "mine" : undefined}>
                    <td className="dim" style={{ width: 24 }}>{i + 1}</td>
                    <td className="l"><TeamLink tri={t.tri} label={t.name} /></td>
                    <td className="strong">{Math.round(proj[t.tri])}</td>
                    <td className="small">{inByDiv.has(t.tri) ? <span className="badge good">Playoffs</span> : wild.has(t.tri) ? <span className="badge warn">Wild card</span> : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
