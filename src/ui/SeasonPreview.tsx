/**
 * The season preview: the preseason magazine (made when the season opened and
 * kept as it was). Your club's outlook; the Stanley Cup odds and the award
 * favourites; a write-up for every club, division by division; breakout
 * candidates; and how the predictions are holding up: who's beating their
 * projection and who isn't, and once the season's over, whether the
 * favourites won.
 */
import { an, count } from "../engine/words.ts";
import { signed } from "./format.ts";
import { ord } from "../engine/rankings.ts";
import { useEffect, useState } from "react";
import { useGm } from "./store.ts";
import { LEAGUE, teamByTri } from "./league.ts";
import { getSeason, useSeasonTick } from "./season/seasonSession.ts";
import { ensurePreview } from "./rankingsOffice.ts";
import { oddsText, AWARD_NAME, AWARD_FOR, type Magazine } from "../engine/preview.ts";
import { SEASON_GAMES } from "../engine/rankings.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import TeamLogo from "./TeamLogo.tsx";
import { PageHead, Seg, seasonLabel } from "./kit.tsx";

type Tab = "favourites" | "teams" | "review";
const DIVISIONS = [...new Set(LEAGUE.teams.map((t) => t.division))];
const pct = (p: number) => (p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : `${Math.round(p * 100)}%`);

export default function SeasonPreview() {
  useEffect(() => ensurePreview(), []);
  useSeasonTick((t) => t.n);
  const gm = useGm();
  const you = gm.teamTri;
  const mag = gm.preview?.year === gm.seasonYear ? gm.preview.mag : undefined;
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const played = Object.values(season.records).some((r) => r.gp > 0);
  const [tab, setTab] = useState<Tab>(played ? "review" : "favourites");
  if (!mag) return <><PageHead title="Season preview" /><section className="sheet"><div className="empty">The preview comes out when the season opens.</div></section></>;
  const mine = you ? mag.teams[you] : undefined;

  return (
    <>
      <PageHead title={`${seasonLabel(mag.year)} season preview`} sub={mag.late ? "Our picks (made once the season was under way)." : "Our picks before the puck dropped: kept as they were, so you can see how they hold up."}
        actions={<Seg label="Section" value={tab} onChange={setTab} options={[{ v: "favourites", label: "The favourites" }, { v: "teams", label: "Club by club" }, { v: "review", label: played ? "How it’s going" : "How it went", disabled: !played, title: played ? undefined : "After the first games" }]} />} />

      {mine && you && (
        <section className="sheet sheet-pad preview-mine">
          <TeamLogo tri={you} size={56} />
          <div>
            <h2>{teamByTri(you)?.name}: {mine.verdict.toLowerCase()}</h2>
            <p>{mine.text}</p>
            <p className="small muted" style={{ marginTop: 4 }}>Cup odds {oddsText(mine.cup)}. {an(mine.playoffs * 100) === "an" ? "An" : "A"} {pct(mine.playoffs)} chance of making the playoffs, by our simulations.</p>
          </div>
        </section>
      )}

      {tab === "favourites" ? <Favourites mag={mag} you={you} /> : tab === "teams" ? <Teams mag={mag} you={you} /> : <Review mag={mag} you={you} />}
    </>
  );
}

function Favourites({ mag, you }: { mag: Magazine; you: string | null }) {
  const cup = Object.values(mag.teams).sort((a, b) => b.cup - a.cup);
  const top = cup.slice(0, 12);
  if (you && !top.some((t) => t.tri === you)) top.push(mag.teams[you]);
  return (
    <div className="cols cols-wide">
      <section className="sheet">
        <div className="sheet-head"><h2>Stanley Cup odds</h2><span className="note">from 4,000 simulated seasons</span></div>
        <table className="tbl compact">
          <thead><tr><th className="l">Club</th><th>Odds</th><th title="Chance of winning the Cup">Cup</th><th title="Chance of making the playoffs">Playoffs</th><th title="Projected points">Proj.</th></tr></thead>
          <tbody>{top.map((t) => (
            <tr key={t.tri} className={t.tri === you ? "mine" : undefined}><td className="l"><TeamLink tri={t.tri} label={teamByTri(t.tri)?.name} /></td><td className="strong">{oddsText(t.cup)}</td><td>{pct(t.cup)}</td><td className="dim">{pct(t.playoffs)}</td><td className="dim">{Math.round(t.proj)}</td></tr>
          ))}</tbody>
        </table>
        <p className="small muted sheet-pad">The longest shots: {cup.slice(-3).reverse().map((t) => `${teamByTri(t.tri)?.short} (${oddsText(t.cup)})`).join(", ")}.</p>
      </section>
      <div className="stack">
        {(Object.keys(mag.awards) as (keyof Magazine["awards"])[]).map((k) => (
          <section key={k} className="sheet">
            <div className="sheet-head"><h2>{AWARD_NAME[k]}</h2><span className="note">{AWARD_FOR[k]}</span></div>
            {mag.awards[k].length === 0 ? <div className="empty">No clear candidates.</div> : (
              <table className="tbl compact"><tbody>{mag.awards[k].slice(0, 5).map((f) => (
                <tr key={f.id} className={f.team === you ? "mine" : undefined}><td className="l"><PlayerLink id={f.id} name={f.name} /> <span className="faint small">{teamByTri(f.team)?.short}</span></td><td className="l small dim">{f.detail}</td><td className="strong">{oddsText(f.p)}</td></tr>
              ))}</tbody></table>
            )}
          </section>
        ))}
        <section className="sheet">
          <div className="sheet-head"><h2>Breakout candidates</h2><span className="note">young players with room to grow</span></div>
          <table className="tbl compact"><tbody>{mag.breakouts.map((b) => (
            <tr key={b.id} className={b.team === you ? "mine" : undefined}><td className="l"><PlayerLink id={b.id} name={b.name} /> <span className="faint small">{b.pos}, {b.age}</span></td><td className="l"><TeamLink tri={b.team} label={teamByTri(b.team)?.short} /></td><td className="small dim">{b.ovr} now, potential {b.pot}</td></tr>
          ))}</tbody></table>
        </section>
      </div>
    </div>
  );
}

function Teams({ mag, you }: { mag: Magazine; you: string | null }) {
  return (
    <div className="cols cols-2">
      {DIVISIONS.map((d) => (
        <section key={d} className="sheet">
          <div className="sheet-head"><h2>{d} Division</h2><span className="note">in predicted order</span></div>
          <div className="list" style={{ padding: "0 var(--edge)" }}>
            {LEAGUE.teams.filter((t) => t.division === d).map((t) => mag.teams[t.tri]).sort((a, b) => a.divRank - b.divRank).map((t) => (
              <article key={t.tri} className={`preview-team ${t.tri === you ? "mine" : ""}`}>
                <div className="row" style={{ gap: "var(--sp-2)" }}>
                  <span className="dim strong" style={{ width: 16 }}>{t.divRank}</span>
                  <TeamLink tri={t.tri} label={<strong>{teamByTri(t.tri)?.name}</strong>} />
                  <span className="badge">{t.verdict}</span>
                  <span className="spacer" />
                  <span className="small dim">{Math.round(t.proj)} pts, {oddsText(t.cup)}</span>
                </div>
                <p className="small muted">{t.text}</p>
              </article>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Review({ mag, you }: { mag: Magazine; you: string | null }) {
  const gm = useGm();
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  const done = season.phase === "complete";
  const awards = gm.history.find((h) => h.year === mag.year)?.awards;
  // pace: points per game over the full schedule, against the projection
  const rows = LEAGUE.teams.map((t) => {
    const r = season.records[t.tri];
    const pace = r && r.gp ? (r.pts / r.gp) * SEASON_GAMES : 0;
    return { tri: t.tri, gp: r?.gp ?? 0, pts: r?.pts ?? 0, pace, proj: mag.teams[t.tri].proj, diff: pace - mag.teams[t.tri].proj };
  }).filter((x) => x.gp > 0);
  const over = [...rows].sort((a, b) => b.diff - a.diff).slice(0, 5);
  const under = [...rows].sort((a, b) => a.diff - b.diff).slice(0, 5);
  const champ = season.playoffs?.champion ?? null;
  const cupRank = (tri: string) => Object.values(mag.teams).sort((a, b) => b.cup - a.cup).findIndex((t) => t.tri === tri) + 1;
  const line = (x: (typeof rows)[number]) => (
    <tr key={x.tri} className={x.tri === you ? "mine" : undefined}><td className="l"><TeamLink tri={x.tri} label={teamByTri(x.tri)?.short} /></td><td className="dim">{Math.round(x.proj)}</td><td>{done ? x.pts : Math.round(x.pace)}</td><td className={x.diff >= 0 ? "good-t strong" : "bad-t strong"}>{signed(x.diff)}</td></tr>
  );
  return (
    <div className="stack">
      {done && champ && (
        <section className="sheet sheet-pad">
          <h2 style={{ marginBottom: 6 }}>The Cup: {teamByTri(champ)?.name}</h2>
          <p>{cupRank(champ) === 1 ? `The preseason favourites did it, at ${oddsText(mag.teams[champ].cup)}.` : `We had them ${ord(cupRank(champ))} in the Cup odds, at ${oddsText(mag.teams[champ].cup)}.`} {(() => { const fav = Object.values(mag.teams).sort((a, b) => b.cup - a.cup)[0]; return fav.tri !== champ ? `Our favourites, the ${teamByTri(fav.tri)?.name}, didn’t get it done.` : ""; })()}</p>
        </section>
      )}
      <div className="cols cols-2">
        <section className="sheet">
          <div className="sheet-head"><h2>Beating the projection</h2><span className="note">{done ? "final points" : "on pace for"}</span></div>
          <table className="tbl compact"><thead><tr><th className="l">Club</th><th>Projected</th><th>{done ? "Points" : "Pace"}</th><th>Diff</th></tr></thead><tbody>{over.map(line)}</tbody></table>
        </section>
        <section className="sheet">
          <div className="sheet-head"><h2>Falling short</h2><span className="note">{done ? "final points" : "on pace for"}</span></div>
          <table className="tbl compact"><thead><tr><th className="l">Club</th><th>Projected</th><th>{done ? "Points" : "Pace"}</th><th>Diff</th></tr></thead><tbody>{under.map(line)}</tbody></table>
        </section>
      </div>
      {you && rows.find((x) => x.tri === you) && (() => { const x = rows.find((r) => r.tri === you)!; return (
        <p className="small muted">Your club: projected for {Math.round(x.proj)} points, {done ? `finished with ${x.pts}` : `on pace for ${Math.round(x.pace)} after ${count(x.gp, "game")}`} ({signed(x.diff)}).</p>
      ); })()}
      {done && awards && (
        <section className="sheet">
          <div className="sheet-head"><h2>The awards against our picks</h2></div>
          <table className="tbl compact"><tbody>
            {(Object.keys(mag.awards) as (keyof Magazine["awards"])[]).map((k) => {
              const w = awards[k] as { playerId: number; name: string } | null | undefined;
              const fav = mag.awards[k][0];
              const hit = w ? mag.awards[k].findIndex((f) => f.id === w.playerId) : -1;
              return (
                <tr key={k}><td className="l strong">{AWARD_NAME[k]}</td><td className="l">{w ? <PlayerLink id={w.playerId} name={w.name} /> : <span className="faint">Not awarded</span>}</td>
                  <td className="l small">{!w ? "" : hit === 0 ? <span className="good-t">Our favourite</span> : hit > 0 ? `Our ${ord(hit + 1)} pick, at ${oddsText(mag.awards[k][hit].p)}` : <span className="warn-t">Not on our board{fav ? ` (we had ${fav.name})` : ""}</span>}</td></tr>
              );
            })}
          </tbody></table>
        </section>
      )}
    </div>
  );
}
