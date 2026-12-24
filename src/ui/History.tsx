import { useState } from "react";
import { useGm } from "./store.ts";
import { teamByTri, TEAMS } from "./league.ts";
import { useNav } from "./nav.ts";
import FranchiseHistory, { RealChampions } from "./FranchiseHistory.tsx";
import PlayerLink from "./PlayerLink.tsx";
import type { AwardWinner } from "../engine/season/awards.ts";
import { PageHead, Seg, seasonLabel } from "./kit.tsx";
import TeamLink from "./TeamLink.tsx";
import AwardsNight from "./AwardsNight.tsx";

const shortName = (tri: string) => teamByTri(tri)?.short ?? tri;
const AWARDS = [
  ["hart", "Hart"], ["artRoss", "Art Ross"], ["rocket", "Rocket Richard"], ["norris", "Norris"], ["vezina", "Vezina"], ["calder", "Calder"], ["connSmythe", "Conn Smythe"],
] as const;

export default function History() {
  const history = useGm((s) => s.history);
  const myTeam = useGm((s) => s.teamTri);
  const [club, setClub] = useState<string>(myTeam || "MTL");
  const [view, setView] = useState<"league" | "club">("club");
  const [nightYear, setNightYear] = useState<number | null>(null);

  const seasons = [...history].sort((a, b) => b.year - a.year);
  const myCups = myTeam ? seasons.filter((s) => s.champion === myTeam).length : 0;
  const winner = (w: AwardWinner | null | undefined) => w
    ? <><PlayerLink id={w.playerId} name={w.name} /><div className="xs faint">{w.team}, {w.detail}</div></>
    : <span className="faint">-</span>;

  return (
    <>
      <PageHead
        title="Record book"
        sub={seasons.length === 0
          ? "Champions and award winners are recorded here at the end of every season."
          : `${seasons.length} season${seasons.length === 1 ? "" : "s"} on the books.${myTeam && myCups ? ` The ${shortName(myTeam)} have won ${myCups} Stanley Cup${myCups === 1 ? "" : "s"}.` : ""}`}
        actions={<>
          <Seg label="Record book view" value={view} onChange={setView} options={[{ v: "club", label: "Franchise histories" }, { v: "league", label: "League champions & awards" }]} />
          {view === "club" && (
            <select className="field" aria-label="Franchise" value={club} onChange={(e) => setClub(e.target.value)}>
              {[...TEAMS].sort((x, y) => x.name.localeCompare(y.name)).map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
            </select>
          )}
        </>}
      />
      {view === "club" ? <FranchiseHistory key={club} tri={club} /> : seasons.length === 0 ? (
        <section className="sheet"><div className="empty">No seasons recorded yet. Play a season through to the Stanley Cup final and it will appear here.</div></section>
      ) : (
        <section className="sheet">
          <div className="tbl-wrap">
            <table className="tbl compact awards-tbl">
              <thead>
                <tr>
                  <th className="l">Season</th><th className="l">Stanley Cup</th><th className="l">Presidents' Trophy</th>
                  {AWARDS.map(([, label]) => <th key={label} className="l">{label}</th>)}
                  <th className="l">Your season</th>
                </tr>
              </thead>
              <tbody>
                {seasons.map((s) => (
                  <tr key={s.year} className={s.champion === s.userTeam ? "marked" : undefined} style={{ verticalAlign: "top" }}>
                    <td className="l strong">{seasonLabel(s.year)}</td>
                    <td className="l strong"><TeamLink tri={s.champion} label={shortName(s.champion)} /></td>
                    <td className="l"><TeamLink tri={s.awards.presidentsTeam} label={shortName(s.awards.presidentsTeam)} /><div className="xs faint">{s.awards.presidentsDetail}</div></td>
                    {AWARDS.map(([k]) => <td key={k} className="l">{winner(s.awards[k])}</td>)}
                    <td className="l">{s.userTeam ? <>{shortName(s.userTeam)}<div className="xs muted">{s.userResult.replace(/^\W+\s*/u, "")}</div>{s.teams && <button type="button" className="linkish xs" onClick={() => useNav.getState().openBook(s.year)}>Yearbook</button>}</> : <span className="faint">-</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {view === "league" && seasons.length > 0 && (() => {
        const night = seasons.find((s) => s.year === nightYear) ?? seasons[0];
        return (
          <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
            <div className="sheet-head">
              <h2>Awards night</h2>
              <div className="tools">
                <select className="field" aria-label="Season" value={night.year} onChange={(e) => setNightYear(Number(e.target.value))}>
                  {seasons.map((s) => <option key={s.year} value={s.year}>{seasonLabel(s.year)}</option>)}
                </select>
              </div>
            </div>
            <div className="sheet-pad"><AwardsNight awards={night.awards} you={myTeam} /></div>
          </section>
        );
      })()}
      {view === "league" && <div style={{ marginTop: "var(--sp-4)" }}><RealChampions /></div>}
    </>
  );
}
