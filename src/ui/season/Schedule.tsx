/**
 * Your team's schedule: a calendar of the season (or a list) with every game,
 * its date, result and running record, box scores for games played (playoffs
 * included), and sim-to-here for upcoming ones.
 */
import { count } from "../../engine/words.ts";
import { useReducer, useState } from "react";
import Modal from "../Modal.tsx";
import { useGm, usePlayerPool, capUsedFor, openingAllowance } from "../store.ts";
import { allPlayers, playerById, teamByTri } from "../league.ts";
import { teamColor } from "../teamColors.ts";
import { capForYear, formatCap } from "../../engine/contracts.ts";
import { simDay, currentDay, type Season } from "../../engine/season/season.ts";
import { fmtDay } from "../../engine/season/calendar.ts";
import ScheduleCalendar from "./ScheduleCalendar.tsx";
import { expandTeam, strengthLabel, unpackShots, unpackPens, type CompactBox, type PlayerInfo } from "../../engine/season/boxscore.ts";
import { penaltyText } from "../penaltyText.ts";
import { SHOT_TYPE_LABEL, shotDistance } from "../../engine/sim/shotLoc.ts";
import { GameShotMap } from "../ShotMap.tsx";
import type { GameResult } from "../../engine/season/types.ts";
import type { Position } from "../../engine/types.ts";
import { canResumeLive, getSeason, simLong, simWith, startLiveGame, startLivePlayoff, type LiveGame as LiveHandle } from "./seasonSession.ts";
import { homeOf, simPlayoffDay } from "../../engine/season/playoffs.ts";
import LiveGame from "./LiveGame.tsx";
import BoxScore from "../BoxScore.tsx";
import PlayerLink from "../PlayerLink.tsx";
import TeamLink from "../TeamLink.tsx";
import { PageHead, TeamTag, Seg, seasonLabel } from "../kit.tsx";
import MarqueePanel from "./MarqueePanel.tsx";
import { marqueeInfo } from "../marqueeOffice.ts";
import HighlightsButton from "../HighlightReel.tsx";

interface Row {
  key: string; // box-score key
  label: string; // "Game 12" / "Game 3"
  day?: number;
  home: string;
  away: string;
  result?: GameResult;
  gameId?: number; // regular season only
}

const clockStr = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const periodStr = (p: number) => (p <= 3 ? `${p}${["", "st", "nd", "rd"][p]}` : p === 4 ? "OT" : `${p - 3}OT`);

function BoxModal({ game, box, info, onClose, scene }: { game: string; box: CompactBox; info: (id: number) => PlayerInfo; onClose: () => void; scene?: string }) {
  const home = teamByTri(box.h.t), away = teamByTri(box.a.t);
  const hs = unpackShots(box.h), as = unpackShots(box.a);
  // each goal's shot, in order, from the saved shot map
  const goalShots = [hs.filter((s) => s.result === "goal"), as.filter((s) => s.result === "goal")];
  const seen = [0, 0];
  // penalty shots (and goals awarded in their place): who took it, the foul, and how it went
  const pens = unpackPens(box);
  const shots = pens.filter((p) => p.kind === "ps" || p.kind === "awarded").map((p) => {
    const g = box.goals.find(([gp, gs, side, scorer, , , , flag]) => gp === p.period && gs === p.sec && (side === 0 ? box.h.t : box.a.t) !== p.team && scorer === p.drawnBy && (flag === 2 || flag === 3));
    return { ...p, scored: !!g };
  });
  return (
    <Modal open onClose={onClose} title={`Box score: ${away?.name ?? box.a.t} at ${home?.name ?? box.h.t}`}>
        <div className="dialog-head">
          <h2 className="dialog-title row" style={{ gap: "var(--sp-3)" }}>
            <TeamTag tri={box.a.t} label={away?.short ?? box.a.t} /> <span className="num">{box.a.g}</span>
            <span className="faint" style={{ fontWeight: 400 }}>at</span>
            <span className="num">{box.h.g}</span> <TeamTag tri={box.h.t} label={home?.short ?? box.h.t} />
            {box.end !== "REG" && <span className="badge">{box.end}</span>}
          </h2>
          <span className="small muted">By period: {box.periods.map(([h, a]) => `${a}–${h}`).join(", ")}{scene ? <><br />{scene}</> : null}</span>
          <HighlightsButton game={game} className="btn dialog-x" />
          <button className="btn btn-quiet" onClick={onClose} aria-label="Close box score">Close</button>
        </div>
        <div className="dialog-body stack">
          <section className="sheet">
            <div className="sheet-head"><h3>Scoring</h3></div>
            {box.goals.length === 0 ? <div className="empty">No goals in regulation or overtime{box.end === "SO" ? ". Decided in a shootout." : "."}</div> : (
              <table className="tbl compact">
                <tbody>
                  {box.goals.map(([p, sec, side, scorer, a1, a2, str, en], i) => {
                    const tri = side === 0 ? box.h.t : box.a.t;
                    const shot = goalShots[side][seen[side]++];
                    return (
                      <tr key={i}>
                        <td className="l dim" style={{ width: 90 }}>{periodStr(p)} {clockStr(sec)}</td>
                        <td className="l" style={{ width: 60 }}><TeamLink tri={tri} /></td>
                        <td className="l">
                          <PlayerLink id={scorer} name={info(scorer).name} bold />
                          <span className="muted"> {(a1 || a2) ? `(${[a1, a2].filter(Boolean).map((x) => info(x).name).join(", ")})` : "(unassisted)"}</span>
                          {shot && shot.shooter === scorer && <span className="faint small"> {SHOT_TYPE_LABEL[shot.type]}, {Math.round(shotDistance(shot))} ft</span>}
                        </td>
                        <td>
                          {str !== 0 && <span className="badge warn">{strengthLabel(str) === "PK" ? "SH" : "PP"}</span>}
                          {en === 1 && <span className="badge accent" style={{ marginLeft: 4 }}>EN</span>}
                          {en === 2 && <span className="badge accent" style={{ marginLeft: 4 }} title="Penalty shot">PS</span>}
                          {en === 3 && <span className="badge accent" style={{ marginLeft: 4 }} title="Awarded for a foul on a breakaway with the goalie pulled">Awarded</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
          {shots.length > 0 && (
            <section className="sheet">
              <div className="sheet-head"><h3>Penalty shots</h3><span className="note">{shots.filter((s) => s.kind === "ps").length} taken, {shots.filter((s) => s.kind === "ps" && s.scored).length} scored</span></div>
              <table className="tbl compact">
                <tbody>
                  {shots.map((p, i) => {
                    const tri = p.team === box.h.t ? box.a.t : box.h.t; // the shooter's club
                    return (
                      <tr key={i}>
                        <td className="l dim" style={{ width: 90 }}>{periodStr(p.period)} {clockStr(p.sec)}</td>
                        <td className="l" style={{ width: 60 }}><TeamLink tri={tri} /></td>
                        <td className="l">
                          {p.drawnBy ? <PlayerLink id={p.drawnBy} name={info(p.drawnBy).name} bold /> : "The puck carrier"}
                          <span className="muted">, hauled down by {info(p.offender).name} ({p.infraction.toLowerCase()})</span>
                        </td>
                        <td>{p.kind === "awarded" ? <span className="badge accent">Goal awarded</span> : p.scored ? <span className="badge accent">Scored</span> : <span className="badge">Stopped</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
          {pens.some((p) => p.kind !== "ps" && p.kind !== "awarded") && (
            <section className="sheet">
              <div className="sheet-head"><h3>Penalties</h3><span className="note">{box.a.t} {box.a.pim} PIM, {box.h.t} {box.h.pim} PIM</span></div>
              <table className="tbl compact">
                <tbody>
                  {pens.filter((p) => (p.kind !== "fight" || p.won) && p.kind !== "ps" && p.kind !== "awarded").map((p, i) => (
                    <tr key={i}>
                      <td className="l dim" style={{ width: 90 }}>{periodStr(p.period)} {clockStr(p.sec)}</td>
                      <td className="l" style={{ width: 60 }}><TeamLink tri={p.team} /></td>
                      <td className="l">{penaltyText(p, (id) => info(id).name).text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {(hs.length > 0 || as.length > 0) && <GameShotMap homeTri={box.h.t} awayTri={box.a.t} home={hs} away={as} nameOf={(id) => info(id).name} />}
          <BoxScore away={expandTeam(box.a, info, box.pens?.filter((p) => p[2] === 1))} home={expandTeam(box.h, info, box.pens?.filter((p) => p[2] === 0))} awayName={away?.name ?? box.a.t} homeName={home?.name ?? box.h.t} awayColor={teamColor(box.a.t).primary} homeColor={teamColor(box.h.t).primary} />
        </div>
    </Modal>
  );
}

export default function Schedule() {
  const [, force] = useReducer((x) => x + 1, 0);
  const [openBox, setOpenBox] = useState<string | null>(null);
  const [live, setLive] = useState<LiveHandle | null>(null);
  const [view, setView] = useState<"calendar" | "list">("calendar");
  const you = useGm((s) => s.teamTri);
  const seasonYear = useGm((s) => s.seasonYear);
  const seasonEpoch = useGm((s) => s.seasonEpoch);
  const offseason = useGm((s) => !!s.draft || !!s.fa);
  const assignments = useGm((s) => s.assignments);
  const deadCap = useGm((s) => s.deadCap);
  const prospects = useGm((s) => s.prospects);
  const pool = usePlayerPool();

  if (!you) return <><PageHead title="Schedule" /><div className="empty">Pick your franchise under Roster & Lines to see your schedule.</div></>;

  const season: Season = getSeason(seasonEpoch, seasonYear);
  const players = allPlayers(pool);
  const byId = new Map(players.map((p) => [p.id, p]));
  const info = (id: number): PlayerInfo => {
    const p = byId.get(id) ?? prospects.find((x) => x.id === id) ?? playerById(id);
    return { name: p?.name ?? `#${id}`, pos: (p?.pos ?? "C") as Position };
  };

  // regular season rows + running record
  const rows: (Row & { rec?: string })[] = [];
  let w = 0, l = 0, otl = 0, n = 0;
  for (const g of season.schedule) {
    if (g.homeTri !== you && g.awayTri !== you) continue;
    n++;
    let rec: string | undefined;
    if (g.result) {
      if (g.result.winner === you) w++; else if (g.result.endedIn === "REG") l++; else otl++;
      rec = `${w}-${l}-${otl}`;
    }
    rows.push({ key: `R${g.id}`, label: `${n}`, day: g.day, home: g.homeTri, away: g.awayTri, result: g.result, gameId: g.id, rec });
  }
  const nextGame = rows.find((r) => !r.result);

  // playoff rows
  const poRows: { title: string; games: Row[] }[] = [];
  season.playoffs?.rounds.forEach((round, ri) => round.forEach((s, si) => {
    if (s.high !== you && s.low !== you) return;
    const opp = s.high === you ? s.low : s.high;
    const yourWins = s.high === you ? s.highWins : s.lowWins, theirWins = s.high === you ? s.lowWins : s.highWins;
    const status = s.winner ? (s.winner === you ? `won ${yourWins}–${theirWins}` : `lost ${yourWins}–${theirWins}`) : `series ${yourWins}–${theirWins}`;
    poRows.push({
      title: `${season.playoffs!.roundNames[ri]} against the ${teamByTri(opp)?.short ?? opp}, ${status}`,
      games: s.games.map((res, gi) => ({ key: `P${ri}-${si}-${gi}`, label: `${gi + 1}`, home: homeOf(s, gi), away: homeOf(s, gi) === s.high ? s.low : s.high, result: res })),
    });
  }));

  // your next playoff game: your series in the current round, still undecided
  const po = season.playoffs;
  const liveSeries = po && !po.champion ? po.rounds[po.currentRound].find((s) => (s.high === you || s.low === you) && !s.winner) : undefined;
  const begunPlayoff = !!po && !!liveSeries && canResumeLive(`p${po.currentRound}-${po.rounds[po.currentRound].indexOf(liveSeries)}-${liveSeries.games.length}`);
  const eliminated = !!po && po.rounds.flat().some((s) => (s.high === you || s.low === you) && !!s.winner && s.winner !== you);
  const othersStillPlaying = po && !po.champion && !liveSeries && !eliminated && po.rounds[po.currentRound].some((s) => !s.winner);
  const watchPlayoff = () => {
    const g = startLivePlayoff();
    force();
    if (g) setLive(g);
  };
  const simPlayoffNight = () => { simWith((s) => simPlayoffDay(s)); force(); };

  // opening night needs a cap-compliant roster (same rule as the Standings page)
  const cap = capForYear(seasonYear);
  const myCap = capUsedFor(you, players, assignments, you, deadCap);
  const blocked = season.phase === "regular" && season.nextGame === 0 && myCap > cap + openingAllowance(you, season.year);
  const canSim = season.phase === "regular" && !offseason && !blocked;

  const simTo = (gameId: number) => {
    const game = season.schedule.find((g) => g.id === gameId);
    if (!game) return;
    void simLong((s) => { if (s.phase !== "regular" || game.result) return false; simDay(s); return true; }, game.day).then(force);
  };

  // play the league up to your game, then watch it on the rink
  const watch = (r: Row) => {
    if (r.gameId == null) return;
    const g = startLiveGame(r.gameId, `Game ${r.label}, ${r.home === you ? "home" : "away"}`);
    force();
    if (g) setLive(g);
  };

  const result = (r: Row) => {
    if (!r.result) return <span className="faint">-</span>;
    const won = r.result.winner === you;
    const mine = r.home === you ? r.result.homeGoals : r.result.awayGoals;
    const theirs = r.home === you ? r.result.awayGoals : r.result.homeGoals;
    const tag = won ? "W" : r.result.endedIn === "REG" ? "L" : "OTL";
    return <span><strong className={won ? "good-t" : tag === "OTL" ? "warn-t" : "bad-t"} style={{ display: "inline-block", width: 32 }}>{tag}</strong>{mine}-{theirs}{r.result.endedIn !== "REG" ? <span className="faint"> {r.result.endedIn}</span> : null}</span>;
  };

  const gameRow = (r: Row & { rec?: string }) => {
    const homeGame = r.home === you;
    const opp = homeGame ? r.away : r.home;
    const isNext = nextGame?.key === r.key;
    return (
      <tr key={r.key} className={isNext ? "marked" : undefined}>
        <td className="l dim" style={{ width: 36 }}>{r.label}</td>
        {r.day !== undefined && <td className="l dim" style={{ width: 90 }}>{fmtDay(season.year, r.day, true)}</td>}
        <td className="l"><span className="faint" style={{ display: "inline-block", width: 22 }}>{homeGame ? "vs" : "at"}</span><TeamLink tri={opp} label={teamByTri(opp)?.name ?? opp} />{mqOf(r) && <span className="badge accent" style={{ marginLeft: 6 }} title={`${mqOf(r)!.event.venue}, ${mqOf(r)!.event.city}`}>{mqOf(r)!.event.name}</span>}</td>
        <td className="l">{result(r)}</td>
        {r.day !== undefined && <td className="dim">{r.rec ?? ""}</td>}
        <td>
          {r.result ? (season.boxes[r.key] ? <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}><HighlightsButton game={r.key} /><button className="btn btn-sm btn-quiet" onClick={() => setOpenBox(r.key)}>Box score</button></span> : null)
            : r.gameId != null && canSim ? (
              <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}>
                {isNext && <button className="btn btn-sm btn-primary" onClick={() => watch(r)} title="Coach this game live from the bench">Coach live</button>}
                <button className="btn btn-sm btn-quiet" onClick={() => simTo(r.gameId!)}>{!isNext ? "Sim to here" : canResumeLive(`g${r.gameId}`) ? "Sim the rest" : "Sim it"}</button>
              </span>
            ) : null}
        </td>
      </tr>
    );
  };

  // an outdoor game or Global Series game, with its weather and crowd
  const mqOf = (r: Row) => { const g = r.gameId != null ? season.schedule.find((x) => x.id === r.gameId) : undefined; return g ? marqueeInfo(season, g) : null; };
  const sceneOf = (key: string) => {
    const g = key.startsWith("R") ? season.schedule.find((x) => x.id === Number(key.slice(1))) : undefined;
    const m = g ? marqueeInfo(season, g) : null;
    return m ? `${m.event.name}, ${m.event.venue}, ${m.event.city}. Attendance ${m.crowd.toLocaleString("en-US")}. ${m.line}.` : undefined;
  };

  const pts = w * 2 + otl;
  const played = rows.filter((r) => r.result).length;
  const nextOpp = nextGame ? (nextGame.home === you ? nextGame.away : nextGame.home) : null;

  return (
    <>
      <PageHead
        title="Schedule"
        sub={`${teamByTri(you)?.name}, ${seasonLabel(season.year)}. ${w}-${l}-${otl}, ${count(pts, "point")}, ${played} of ${rows.length} played.`}
        actions={nextGame && canSim && nextOpp ? <>
          <button className="btn btn-primary" onClick={() => watch(nextGame)}>{nextGame.gameId != null && canResumeLive(`g${nextGame.gameId}`) ? "Pick up your live game" : "Coach next game live"}, {nextGame.home === you ? "vs" : "at"} {teamByTri(nextOpp)?.short}</button>
          <button className="btn" onClick={() => simTo(nextGame.gameId!)}>{canResumeLive(`g${nextGame.gameId}`) ? "Sim the rest" : "Sim it"}</button>
        </> : undefined}
      />
      <div className="stack">
        {blocked && <div className="callout bad">You’re {formatCap(myCap - cap)} over the cap. Get under it from Roster & Lines before opening night.</div>}
        {season.phase === "playoffs" && !poRows.length && <div className="callout"><span className="muted">Your season is over. The playoffs go on without you; sim them from Standings.</span></div>}

        {poRows.length > 0 && (
          <section className="sheet">
            <div className="sheet-head">
              <h2>Playoffs</h2>
              {po?.champion === you && <span className="note accent-t" style={{ fontWeight: 600 }}>Stanley Cup champions</span>}
              {eliminated && !po?.champion && <span className="note">Eliminated. The rest of the playoffs sim from Standings.</span>}
              <div className="tools">
                {liveSeries && !offseason && <>
                  <button className="btn btn-sm btn-primary" onClick={watchPlayoff}>{begunPlayoff ? "Pick up your live game" : `Coach game ${liveSeries.games.length + 1} live`}</button>
                  <button className="btn btn-sm" onClick={simPlayoffNight}>{begunPlayoff ? "Sim the rest" : "Sim it"}</button>
                </>}
                {othersStillPlaying && !offseason && <>
                  <span className="small muted">Waiting on the other series</span>
                  <button className="btn btn-sm" onClick={simPlayoffNight}>Sim a night</button>
                </>}
              </div>
            </div>
            {poRows.map((s) => (
              <div key={s.title}>
                <div className="small" style={{ fontWeight: 600, padding: "var(--sp-3) var(--edge) 0" }}>{s.title}</div>
                <table className="tbl compact"><tbody>{s.games.map(gameRow)}</tbody></table>
              </div>
            ))}
          </section>
        )}

        <MarqueePanel season={season} you={you} onBox={(k) => setOpenBox(k)} />

        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ fontSize: "var(--fs-md)" }}>Regular season</h2>
          <Seg label="Schedule view" value={view} onChange={setView} options={[{ v: "calendar", label: "Calendar" }, { v: "list", label: "List" }]} />
        </div>
        {view === "calendar" ? (
          <ScheduleCalendar season={season} you={you} rows={rows} nextKey={nextGame?.key} canSim={canSim} today={currentDay(season)}
            onWatch={watch} onSimTo={simTo} onBox={setOpenBox} />
        ) : (
        <section className="sheet">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr><th className="l">Game</th><th className="l">Date</th><th className="l">Opponent</th><th className="l">Result</th><th>Record</th><th /></tr>
              </thead>
              <tbody>{rows.map(gameRow)}</tbody>
            </table>
          </div>
        </section>
        )}
      </div>

      {openBox && season.boxes[openBox] && <BoxModal game={openBox} box={season.boxes[openBox]} info={info} scene={sceneOf(openBox)} onClose={() => setOpenBox(null)} />}
      {live && <LiveGame game={live} onClose={() => { setLive(null); force(); }} />}
    </>
  );
}
