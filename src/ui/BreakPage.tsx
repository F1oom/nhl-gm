/**
 * The midseason break: this season's event (All-Star Weekend, the 4 Nations
 * or the Olympics), its rosters, the results with standings and the knockout
 * games (watch any 4 Nations or Olympic game this season), the medals, MVPs,
 * skills competition and scoring leaders, plus past breaks.
 */
import { useMemo, useState } from "react";
import { useGm, usePlayerPool } from "./store.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { breakInfo, breakDay } from "./breakOffice.ts";
import { nationName, table, STAGE_LABEL, WORLD_CUP_STAGE, WORLD_CUP_GROUP_CITY, ROSTER_LEAD_DAYS, type IntlGame, type Stage } from "../engine/intl.ts";
import { replayGame, type BreakRecord } from "../engine/intlRun.ts";
import { currentDay } from "../engine/season/season.ts";
import { barColor } from "./teamColors.ts";
import GamePlayback from "./GamePlayback.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { PageHead, Seg, seasonLabel } from "./kit.tsx";
import { fmtDay } from "../engine/season/calendar.ts";

const FORMAT: Record<BreakRecord["kind"], string> = {
  allstar: "The NHL’s 2027 format: Canada, the United States, Sweden, Finland and a World team, 11 players a side (nine skaters, two goalies), play a 3-on-3 round robin of five-minute games. Ties stand (2 points for a win, 1 for a tie); the top two meet in a 10-minute final. The night before, ten players 25 or younger compete in the skills competition: four of six events each, then a shootout for the top four and an obstacle-course final for the top two.",
  worldcup: "The NHL and NHLPA’s best-on-best tournament, under NHL rules on NHL rinks: eight national teams in two groups of four (2028: one in Calgary with Canada, one in Prague with Czechia), 23 players each, a round robin, then the top three in each group go on: the group winner straight to the semifinals, second and third to an elimination game. The semifinals and final (in Edmonton in 2028) use playoff overtime, 20-minute 5-on-5 periods until someone scores. Not yet announced, so assumed: the six teams besides the hosts, the groups, the semifinal pairings, round-robin points (3-2-1-0) and overtime (10 minutes of 3-on-3, then a shootout), and roster size.",
  fournations: "Best-on-best at full strength, 5-on-5 under NHL rules: Canada, the United States, Sweden and Finland, 23 players each. A round robin (3 points for a regulation win, 2 for an overtime or shootout win, 1 for an overtime or shootout loss; ties go to 10 minutes of 3-on-3 and a shootout), then a final between the top two with playoff overtime: 20-minute 5-on-5 periods until someone scores.",
  olympics: "IIHF rules, 5-on-5: twelve nations in three groups of four, 25 players each. The top four after the group stage go straight to the quarterfinals; the other eight play qualification games. The semifinals are reseeded. Overtime is 5 minutes of 3-on-3 and a five-round shootout in the groups, 10 minutes of 3-on-3 and a shootout in the knockout games, and 20-minute 3-on-3 periods until a goal for gold.",
};
const MEDAL = ["Gold", "Silver", "Bronze"];

export default function BreakPage() {
  const you = useGm((s) => s.teamTri);
  const seasonYear = useGm((s) => s.seasonYear);
  const breaks = useGm((s) => s.breaks ?? {});
  const offseason = useGm((s) => !!s.draft || !!s.fa);
  const pool = usePlayerPool();
  const players = useMemo(() => allPlayers(pool), [pool]);
  const years = [...new Set([seasonYear, ...Object.keys(breaks).map(Number)])].sort((a, b) => b - a);
  const [year, setYear] = useState(seasonYear);
  const [watching, setWatching] = useState<string | null>(null);
  const [nation, setNation] = useState<string | null>(null);
  const rec = breaks[year];
  const info = rec ?? breakInfo(year);
  const season = peekSeason();

  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const fillers = new Map((rec?.fillers ?? []).map((f) => [f.id, f]));
  const nameOf = (id: number) => byId.get(id)?.name ?? fillers.get(id)?.name ?? `#${id}`;
  const canWatch = !!rec?.played && rec.kind !== "allstar" && rec.year === seasonYear && !offseason;
  const replay = useMemo(() => (watching && rec ? replayGame(rec, watching, players) : null), [watching, rec, players]);
  const watchedGame = rec?.games.find((g) => g.id === watching);

  const header = (
    <PageHead
      title={info.title}
      sub={<>{info.place}. {rec?.played ? "Final results." : rec ? "Rosters named." : "Coming up."}{rec?.played && <span className="faint"> {FORMAT[rec.kind]}</span>}</>}
      actions={years.length > 1 ? (
        <select className="field" aria-label="Season" value={year} onChange={(e) => { setYear(Number(e.target.value)); setWatching(null); setNation(null); }}>
          {years.map((y) => <option key={y} value={y}>{seasonLabel(y)}: {(breaks[y] ?? breakInfo(y)).title.replace(/^\d+ /, "")}</option>)}
        </select>
      ) : undefined}
    />
  );

  if (!rec) {
    const bd = season && season.year === year ? breakDay(season) : null;
    const today = season && season.year === year ? currentDay(season) : null;
    return (
      <>
        {header}
        <section className="sheet sheet-pad">
          <p className="small" style={{ marginBottom: "var(--sp-2)" }}>{FORMAT[info.kind]}</p>
          <p className="small muted">{bd != null ? `The break starts ${fmtDay(year, bd, true)}${today != null ? ` (today is ${fmtDay(year, today, true)})` : ""}. Rosters are named ${fmtDay(year, bd - ROSTER_LEAD_DAYS, true)}.` : "The break comes in early February."}
            {info.kind === "worldcup" ? " Russia isn’t expected to take part while the war in Ukraine goes on." : info.kind !== "allstar" && " Russia and Belarus remain suspended from international hockey."}</p>
        </section>
      </>
    );
  }

  const shownNation = nation ?? rec.teams.find((t) => t.players.some((id) => byId.get(id)?.team === you))?.code ?? rec.teams[0].code;
  const team = rec.teams.find((t) => t.code === shownNation)!;
  const mineCount = (code: string) => rec.teams.find((t) => t.code === code)!.players.filter((id) => byId.get(id)?.team === you).length;
  const leaders = Object.entries(rec.stats).map(([id, l]) => ({ id: Number(id), l })).filter((x) => (byId.get(x.id)?.pos ?? fillers.get(x.id)?.pos) !== "G")
    .sort((a, b) => (b.l[1] + b.l[2]) - (a.l[1] + a.l[2]) || b.l[1] - a.l[1]).slice(0, 10);
  const stages: Stage[] = rec.kind === "olympics" ? ["group", "qual", "qf", "sf", "bronze", "gold"] : rec.kind === "worldcup" ? ["group", "qf", "sf", "final"] : ["rr", "final"];
  const stageName = (st: Stage) => (rec.kind === "worldcup" ? WORLD_CUP_STAGE[st] ?? STAGE_LABEL[st] : STAGE_LABEL[st]);
  const nationOfId = new Map(rec.teams.flatMap((t) => t.players.map((id) => [id, t.code] as const)));

  return (
    <>
      {header}

      {watching && replay && watchedGame && (
        <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="sheet-head"><h2>{nationName(watchedGame.away)} at {nationName(watchedGame.home)}</h2><span className="note">{stageName(watchedGame.stage)}</span>
            <div className="tools"><button className="btn btn-sm btn-quiet" onClick={() => setWatching(null)}>Close</button></div></div>
          <div className="sheet-pad"><GamePlayback key={watching} result={replay} homeTri={watchedGame.home} awayTri={watchedGame.away} nameOf={(id) => nameOf(id).split(" ").slice(1).join(" ") || nameOf(id)} hideBoxUntilDone /></div>
        </section>
      )}

      {rec.played && (
        <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="stats">
            {rec.podium.slice(0, rec.kind === "olympics" ? 3 : 2).map((c, i) => (
              <div key={c} className="stat">
                <div className="v" style={{ color: barColor(c) }}>{nationName(c)}</div>
                <div className="k">{rec.kind === "olympics" ? `${MEDAL[i]} medal` : i === 0 ? "Champion" : "Runner-up"}{mineCount(c) ? `, with ${mineCount(c)} of your players` : ""}</div>
              </div>
            ))}
          </div>
          <div className="small" style={{ marginTop: "var(--sp-3)", display: "grid", gap: 2 }}>
            {rec.mvp && <div><span className="muted">{rec.kind === "allstar" ? "All-Star MVP" : "Tournament MVP"}:</span> <Who id={rec.mvp.id} name={rec.mvp.name} real={byId.has(rec.mvp.id)} /> ({nationName(rec.mvp.nation)}), {rec.mvp.detail}</div>}
            {rec.goalie && <div><span className="muted">Best goaltender:</span> <Who id={rec.goalie.id} name={rec.goalie.name} real={byId.has(rec.goalie.id)} /> ({nationName(rec.goalie.nation)}), {rec.goalie.detail}</div>}
            {(rec.injured?.length ?? 0) > 0 && <div className="warn-t">Came back hurt: {rec.injured!.map((id) => `${nameOf(id)} (${teamByTri(byId.get(id)?.team ?? "")?.short ?? ""})`).join(", ")}</div>}
          </div>
        </section>
      )}

      {rec.skills && rec.skills.length > 0 && (
        <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="sheet-head"><h2>Skills competition</h2></div>
          <table className="tbl compact"><tbody>
            {rec.skills.map((s) => <tr key={s.event} className={byId.get(s.id)?.team === you ? "mine" : undefined}><td className="l muted">{s.event}</td><td className="l"><Who id={s.id} name={s.name} real /></td><td className="l dim">{nationName(s.nation)}</td><td>{s.result}</td></tr>)}
          </tbody></table>
        </section>
      )}

      {rec.played && (
        <div className="cols cols-wide" style={{ marginBottom: "var(--sp-4)" }}>
          <section className="sheet">
            <div className="sheet-head"><h2>Results</h2>{canWatch && <span className="note">watch any game</span>}</div>
            {rec.groups ? (
              <div className={`cols ${Object.keys(rec.groups).length === 2 ? "cols-2" : "cols-3"}`} style={{ padding: "var(--sp-3) var(--edge)" }}>
                {Object.entries(rec.groups).map(([g, cs]) => <Standings key={g} title={rec.kind === "worldcup" && rec.place.startsWith("Calgary") ? `Group ${g} (${WORLD_CUP_GROUP_CITY[g]})` : `Group ${g}`} rows={table(cs, rec.games.filter((x) => x.group === g))} />)}
              </div>
            ) : <div style={{ padding: "var(--sp-3) var(--edge)" }}><Standings title="Round robin" allStar={rec.kind === "allstar"} rows={table(rec.teams.map((t) => t.code), rec.games.filter((x) => x.stage === "rr"), rec.kind === "allstar")} /></div>}
            <table className="tbl compact">
              <tbody>
                {stages.flatMap((st) => {
                  const gs = rec.games.filter((g) => g.stage === st);
                  if (!gs.length) return [];
                  return [<tr key={st} className="group"><td colSpan={4}>{stageName(st)}</td></tr>, ...gs.map((g) => <GameRow key={g.id} g={g} onWatch={canWatch ? () => { setWatching(g.id); window.scrollTo(0, 0); } : undefined} />)];
                })}
              </tbody>
            </table>
          </section>
          <section className="sheet">
            <div className="sheet-head"><h2>Scoring leaders</h2></div>
            <table className="tbl compact">
              <thead><tr><th className="l">Player</th><th className="l">Nation</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead>
              <tbody>
                {leaders.map(({ id, l }) => (
                  <tr key={id} className={byId.get(id)?.team === you ? "mine" : undefined}>
                    <td className="l"><Who id={id} name={nameOf(id)} real={byId.has(id)} /></td><td className="l dim">{nationName(nationOfId.get(id) ?? "")}</td>
                    <td>{l[0]}</td><td>{l[1]}</td><td>{l[2]}</td><td className="strong">{l[1] + l[2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      <section className="sheet">
        <div className="sheet-head">
          <h2>Rosters</h2>
          <div className="tools" style={{ flexWrap: "wrap" }}>
            <Seg label="Nation" value={shownNation} onChange={setNation} options={rec.teams.map((t) => ({ v: t.code, label: `${t.code === "WLD" ? "World" : t.code}${mineCount(t.code) ? ` (${mineCount(t.code)})` : ""}` }))} />
          </div>
        </div>
        {!rec.played && <p className="small muted sheet-pad" style={{ paddingBottom: 0 }}>{FORMAT[rec.kind]} The break starts {fmtDay(rec.year, rec.day, true)}.</p>}
        <table className="tbl compact">
          <thead><tr><th className="l">{team.name}</th><th className="l">Pos</th><th className="l">Club</th><th>OVR</th>{rec.played && <><th>GP</th><th title="Goals-assists, or save percentage">Line</th></>}</tr></thead>
          <tbody>
            {team.players.map((id) => {
              const p = byId.get(id), f = fillers.get(id);
              const l = rec.stats[id];
              const isG = (p?.pos ?? f?.pos) === "G";
              return (
                <tr key={id} className={p?.team === you ? "mine" : undefined}>
                  <td className="l"><Who id={id} name={nameOf(id)} real={!!p} /></td>
                  <td className="l dim">{p?.pos ?? f?.pos}</td>
                  <td className="l">{p ? <TeamLink tri={p.team} /> : <span className="faint small">domestic league</span>}</td>
                  <td>{p?.overall ?? f?.overall}</td>
                  {rec.played && <><td>{l?.[0] ?? 0}</td><td className="dim">{!l ? "" : isG ? (l[3] ? (l[4] / l[3]).toFixed(3).replace(/^0/, "") : "") : `${l[1]}-${l[2]}`}</td></>}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}

function Who({ id, name, real }: { id: number; name: string; real: boolean }) {
  return real ? <PlayerLink id={id} name={name} /> : <span>{name}</span>;
}

function Standings({ title, rows, allStar }: { title: string; rows: ReturnType<typeof table>; allStar?: boolean }) {
  return (
    <div>
      <div className="small strong" style={{ marginBottom: 4 }}>{title}</div>
      <table className="tbl compact inset">
        <thead><tr><th className="l">Nation</th><th>GP</th>{allStar ? <><th>W</th><th>T</th><th>L</th></> : <><th title="Regulation wins">W</th><th title="Overtime or shootout wins">OTW</th><th title="Overtime or shootout losses">OTL</th><th>L</th></>}<th>Pts</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.code}><td className="l">{nationName(r.code)}</td><td>{r.gp}</td>{allStar ? <><td>{r.w}</td><td>{r.t}</td><td>{r.l}</td></> : <><td>{r.w}</td><td>{r.otw}</td><td>{r.otl}</td><td>{r.l}</td></>}<td className="strong">{r.pts}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function GameRow({ g, onWatch }: { g: IntlGame; onWatch?: () => void }) {
  const hw = g.hg > g.ag, tie = g.hg === g.ag;
  return (
    <tr>
      <td className={`l ${tie ? "" : !hw ? "strong" : "dim"}`}>{nationName(g.away)}</td>
      <td className="strong" style={{ whiteSpace: "nowrap" }}>{g.ag}-{g.hg}{g.end !== "REG" ? <span className="faint small"> {g.end}</span> : g.ag === g.hg ? <span className="faint small"> tie</span> : null}</td>
      <td className={`l ${tie ? "" : hw ? "strong" : "dim"}`}>at {nationName(g.home)}</td>
      <td>{onWatch && <button className="btn btn-sm btn-quiet" onClick={onWatch}>Watch</button>}</td>
    </tr>
  );
}
