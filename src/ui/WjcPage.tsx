/**
 * The World Junior Championship: the two groups and their tables, the
 * schedule day by day from December 26 (results as they come in, any game to
 * watch), the knockout rounds, medals and honours, the scoring leaders and
 * every nation's roster with your prospects marked. Past tournaments too.
 */
import { useMemo, useState } from "react";
import { useGm } from "./store.ts";
import { wjcPlayers, wjcDays } from "./prospectOffice.ts";
import { groupTable, replayWjcGame, wjcFor, wjcNation, WJC_SEEDS_2027, WJC_STAGE_LABEL, nextSeeds, type WjcGame, type WjcRecord } from "../engine/wjc.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { barColor } from "./teamColors.ts";
import GamePlayback from "./GamePlayback.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import { PageHead, Seg } from "./kit.tsx";

const MEDAL = ["Gold", "Silver", "Bronze"];
const FORMAT = "IIHF rules: ten under-20 national teams, 22 skaters and 3 goalies each, in two groups of five. Each team plays the others in its group once (3 points for a regulation win, 2 for an overtime or shootout win, 1 for an overtime or shootout loss; overtime is 5 minutes of 3-on-3, then a five-round shootout). The top four in each group go to the quarterfinals (1A v 4B, 2A v 3B, 1B v 4A, 2B v 3A) and the two fifth-placed teams play a relegation game; the semifinals are reseeded. Knockout overtime is 10 minutes of 3-on-3 and a shootout, except gold: 20-minute 3-on-3 periods until someone scores.";

export default function WjcPage() {
  const gm = useGm();
  const you = gm.teamTri;
  const years = Object.keys(gm.wjc ?? {}).map(Number).sort((a, b) => b - a);
  const [year, setYear] = useState<number>(years[0] ?? gm.seasonYear);
  const [watching, setWatching] = useState<string | null>(null);
  const [nation, setNation] = useState<string | null>(null);
  const rec: WjcRecord | undefined = gm.wjc?.[year];
  const players = useMemo(() => (rec ? wjcPlayers(rec, gm) : new Map()), [rec, gm]);
  const replay = useMemo(() => (watching && rec ? replayWjcGame(rec, watching, players) : null), [watching, rec, players]);
  const watched = rec?.games.find((g) => g.id === watching);
  const fillers = useMemo(() => new Map((rec?.fillers ?? []).map((f) => [f.id, f])), [rec]);
  const nameOf = (id: number) => rec?.who?.[id]?.name ?? fillers.get(id)?.name ?? `#${id}`;
  const posOf = (id: number) => rec?.who?.[id]?.pos ?? fillers.get(id)?.pos;
  const prev = gm.wjc?.[year - 1];
  const info = rec ?? wjcFor(year, prev?.done ? nextSeeds(prev) : WJC_SEEDS_2027);
  const days = wjcDays(year);

  const header = (
    <PageHead title={info.title} sub={<>{info.place}, {fmtDay(year, days.start)} to Jan 5. {rec?.done ? "Final results." : rec?.named ? "Rosters named." : "Coming up."}</>}
      actions={years.length > 1 ? (
        <select className="field" aria-label="Tournament" value={year} onChange={(e) => { setYear(Number(e.target.value)); setWatching(null); setNation(null); }}>
          {years.map((y) => <option key={y} value={y}>{y + 1} World Juniors</option>)}
        </select>
      ) : undefined} />
  );
  if (!rec) {
    return (
      <>
        {header}
        <section className="sheet sheet-pad">
          <p className="small" style={{ marginBottom: "var(--sp-2)" }}>{FORMAT}</p>
          <p className="small muted">Group A: {info.groups.A.map(wjcNation).join(", ")}. Group B: {info.groups.B.map(wjcNation).join(", ")}. Rosters are named {fmtDay(year, days.named)}; players born in {year + 1 - 20} or later are eligible. NHL clubs keep their regulars; prospects in junior, college, Europe or the minors go.</p>
        </section>
      </>
    );
  }

  const isMine = (id: number) => rec.who?.[id]?.org === you;
  const mineCount = (code: string) => rec.teams.find((t) => t.code === code)!.players.filter(isMine).length;
  const shownNation = nation ?? rec.teams.find((t) => t.players.some(isMine))?.code ?? rec.teams[0].code;
  const team = rec.teams.find((t) => t.code === shownNation)!;
  const nationOfId = new Map(rec.teams.flatMap((t) => t.players.map((id) => [id, t.code] as const)));
  const leaders = Object.entries(rec.stats).map(([id, l]) => ({ id: Number(id), l })).filter((x) => posOf(x.id) !== "G")
    .sort((a, b) => (b.l[1] + b.l[2]) - (a.l[1] + a.l[2]) || b.l[1] - a.l[1]).slice(0, 12);
  const byDay = [...new Set(rec.games.map((g) => g.off))].sort((a, b) => a - b);
  // players in an NHL organization's minors have a profile to open; prospects in the pipeline and juniors don't
  const Who = ({ id }: { id: number }) => (rec.who?.[id]?.org && !gm.pipeline?.players[id] ? <PlayerLink id={id} name={nameOf(id)} /> : <span>{nameOf(id)}</span>);

  return (
    <>
      {header}
      {watching && replay && watched && (
        <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="sheet-head"><h2>{wjcNation(watched.away)} at {wjcNation(watched.home)}</h2><span className="note">{WJC_STAGE_LABEL[watched.stage]}</span>
            <div className="tools"><button className="btn btn-sm btn-quiet" onClick={() => setWatching(null)}>Close</button></div></div>
          <div className="sheet-pad"><GamePlayback key={watching} result={replay} homeTri={watched.home} awayTri={watched.away} nameOf={(id) => nameOf(id).split(" ").slice(1).join(" ") || nameOf(id)} hideBoxUntilDone /></div>
        </section>
      )}

      {rec.done && rec.final && (
        <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="stats">
            {rec.final.slice(0, 3).map((c, i) => (
              <div key={c} className="stat">
                <div className="v" style={{ color: barColor(c) }}>{wjcNation(c)}</div>
                <div className="k">{MEDAL[i]} medal{mineCount(c) ? `, with ${mineCount(c)} of your prospects` : ""}</div>
              </div>
            ))}
          </div>
          <div className="small" style={{ marginTop: "var(--sp-3)", display: "grid", gap: 2 }}>
            {rec.mvp && <div><span className="muted">Tournament MVP:</span> <Who id={rec.mvp.id} /> ({wjcNation(rec.mvp.nation)}), {rec.mvp.detail}</div>}
            {rec.goalie && <div><span className="muted">Best goaltender:</span> <Who id={rec.goalie.id} /> ({wjcNation(rec.goalie.nation)}), {rec.goalie.detail}</div>}
            {rec.relegated && <div><span className="muted">Relegated:</span> {wjcNation(rec.relegated)}, replaced next year by {wjcNation(rec.promoted ?? "")}.</div>}
            <div className="muted">Final standings: {rec.final.map((c, i) => `${i + 1}. ${wjcNation(c)}`).join(", ")}</div>
          </div>
        </section>
      )}

      <p className="small muted" style={{ marginBottom: "var(--sp-3)" }}>Rows striped in your club’s colour have your prospects in them.</p>
      <div className="cols cols-wide" style={{ marginBottom: "var(--sp-4)" }}>
        <section className="sheet">
          <div className="sheet-head"><h2>Schedule and results</h2><span className="note">watch any game played</span></div>
          <div className="cols sheet-body">
            {(["A", "B"] as const).map((g) => (
              <div key={g}>
                <div className="small strong" style={{ marginBottom: 4 }}>Group {g} <span className="faint" style={{ fontWeight: 400 }}>({rec.venues[g === "A" ? 0 : 1]})</span></div>
                <table className="tbl compact inset">
                  <thead><tr><th className="l">Nation</th><th>GP</th><th title="Regulation wins">W</th><th title="Overtime or shootout wins">OTW</th><th title="Overtime or shootout losses">OTL</th><th>L</th><th>Pts</th></tr></thead>
                  <tbody>{groupTable(rec.groups[g], rec.games.filter((x) => x.group === g && x.played), rec.seeds).map((r, i) => (
                    <tr key={r.code} className={mineCount(r.code) ? "mine" : undefined}><td className="l">{i + 1}. {wjcNation(r.code)}</td><td>{r.gp}</td><td>{r.w}</td><td>{r.otw}</td><td>{r.otl}</td><td>{r.l}</td><td className="strong">{r.pts}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            ))}
          </div>
          <table className="tbl compact">
            <tbody>
              {byDay.flatMap((off) => [
                <tr key={`d${off}`} className="group"><td colSpan={5}>{fmtDay(year, days.start + off, true)}</td></tr>,
                ...rec.games.filter((g) => g.off === off).map((g) => <GameRow key={g.id} g={g} onWatch={g.played ? () => { setWatching(g.id); window.scrollTo(0, 0); } : undefined} />),
              ])}
              {!rec.games.some((g) => g.stage === "qf") && <tr className="group"><td colSpan={5}>{fmtDay(year, days.start + 7, true)}: relegation game and quarterfinals; semifinals {fmtDay(year, days.start + 9)}; medal games {fmtDay(year, days.start + 10)}</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="sheet">
          <div className="sheet-head"><h2>Scoring leaders</h2></div>
          {leaders.length === 0 ? <div className="empty">No games yet.</div> : (
            <table className="tbl compact">
              <thead><tr><th className="l">Player</th><th className="l">Nation</th><th>GP</th><th>G</th><th>A</th><th>P</th></tr></thead>
              <tbody>
                {leaders.map(({ id, l }) => (
                  <tr key={id} className={isMine(id) ? "mine" : undefined}>
                    <td className="l"><Who id={id} /></td><td className="l dim">{nationOfId.get(id)}</td>
                    <td>{l[0]}</td><td>{l[1]}</td><td>{l[2]}</td><td className="strong">{l[1] + l[2]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className="sheet">
        <div className="sheet-head">
          <h2>Rosters</h2>
          <div className="tools" style={{ flexWrap: "wrap" }}>
            <Seg label="Nation" value={shownNation} onChange={setNation} options={rec.teams.map((t) => ({ v: t.code, label: `${t.code}${mineCount(t.code) ? ` (${mineCount(t.code)})` : ""}` }))} />
          </div>
        </div>
        {!rec.done && <p className="small muted sheet-pad" style={{ paddingBottom: 0 }}>{FORMAT}</p>}
        <table className="tbl compact">
          <thead><tr><th className="l">{team.name}</th><th className="l">Pos</th><th className="l">Plays for</th><th className="l">NHL rights</th><th>OVR</th><th>GP</th><th title="Goals-assists, or save percentage">Line</th></tr></thead>
          <tbody>
            {team.players.map((id) => {
              const w = rec.who?.[id], f = fillers.get(id);
              const l = rec.stats[id];
              const isG = (w?.pos ?? f?.pos) === "G";
              return (
                <tr key={id} className={isMine(id) ? "mine" : undefined}>
                  <td className="l"><Who id={id} /></td>
                  <td className="l dim">{w?.pos ?? f?.pos}</td>
                  <td className="l small">{w ? w.from : <span className="faint">domestic junior league</span>}</td>
                  <td className="l">{w?.org ? <TeamLink tri={w.org} /> : <span className="faint small">{w ? "draft eligible" : ""}</span>}</td>
                  <td>{w?.ovr ?? f?.overall}</td>
                  <td>{l?.[0] ?? 0}</td>
                  <td className="dim">{!l ? "" : isG ? (l[3] ? (l[4] / l[3]).toFixed(3).replace(/^0/, "") : "") : `${l[1]}-${l[2]}`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}

function GameRow({ g, onWatch }: { g: WjcGame; onWatch?: () => void }) {
  const hw = g.hg > g.ag;
  return (
    <tr>
      <td className="l small faint">{g.stage === "group" ? `Group ${g.group}` : WJC_STAGE_LABEL[g.stage]}</td>
      <td className={`l ${g.played && !hw ? "strong" : g.played ? "dim" : ""}`}>{wjcNation(g.away)}</td>
      <td className="strong" style={{ whiteSpace: "nowrap" }}>{g.played ? <>{g.ag}-{g.hg}{g.end !== "REG" && <span className="faint small"> {g.end}</span>}</> : <span className="faint">at</span>}</td>
      <td className={`l ${g.played && hw ? "strong" : g.played ? "dim" : ""}`}>{g.played ? "at " : ""}{wjcNation(g.home)}</td>
      <td>{onWatch && <button className="btn btn-sm btn-quiet" onClick={onWatch}>Watch</button>}</td>
    </tr>
  );
}
