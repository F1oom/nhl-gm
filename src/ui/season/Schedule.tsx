/**
 * Your team's schedule: every game with its result and running record, box
 * scores for games played (playoffs included), and sim-to-here for upcoming ones.
 */
import { useReducer, useState } from "react";
import { useGm, usePlayerPool, capUsedFor } from "../store.ts";
import { allPlayers, playerById, teamByTri } from "../league.ts";
import { teamColor } from "../teamColors.ts";
import { capForYear, formatCap } from "../../engine/contracts.ts";
import { simDay, type Season } from "../../engine/season/season.ts";
import { expandTeam, strengthLabel, type CompactBox, type PlayerInfo } from "../../engine/season/boxscore.ts";
import type { GameResult } from "../../engine/season/types.ts";
import type { Position } from "../../engine/types.ts";
import { getSeason, simWith, playToGame, playPlayoffNight } from "./seasonSession.ts";
import { simPlayoffDay } from "../../engine/season/playoffs.ts";
import LiveGame from "./LiveGame.tsx";
import type { SimResult } from "../../engine/sim/events.ts";
import BoxScore from "../BoxScore.tsx";
import PlayerLink from "../PlayerLink.tsx";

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
const periodStr = (p: number) => (p <= 3 ? `${p}${["", "st", "nd", "rd"][p]}` : p === 4 ? "OT" : "SO");

function BoxModal({ box, info, onClose }: { box: CompactBox; info: (id: number) => PlayerInfo; onClose: () => void }) {
  const home = teamByTri(box.h.t), away = teamByTri(box.a.t);
  const hc = teamColor(box.h.t).primary, ac = teamColor(box.a.t).primary;
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(4,8,12,0.72)", zIndex: 40, display: "flex", justifyContent: "center", alignItems: "flex-start", padding: "40px 16px", overflowY: "auto" }}>
      <div role="dialog" aria-label="Box score" onClick={(e) => e.stopPropagation()} style={{ width: "min(900px, 100%)", background: "var(--bg)", border: "1px solid #223", borderRadius: 14, padding: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
          <span style={{ fontSize: 20, fontWeight: 800 }}>
            <span style={{ color: ac }}>■</span> {away?.short ?? box.a.t} {box.a.g} <span style={{ color: "var(--muted)" }}>@</span> {box.h.g} {home?.short ?? box.h.t} <span style={{ color: hc }}>■</span>
          </span>
          {box.end !== "REG" && <span style={{ color: "var(--muted)", fontWeight: 700 }}>{box.end}</span>}
          <span style={{ color: "var(--muted)", fontSize: 12.5 }}>
            Periods: {box.periods.map(([h, a]) => `${a}-${h}`).join(" · ")}
          </span>
          <button onClick={onClose} aria-label="Close" style={{ marginLeft: "auto", width: 30, height: 30, borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ background: "var(--panel)", border: "1px solid #223", borderRadius: 12, padding: "10px 14px", marginBottom: 12 }}>
          <div style={{ fontSize: 11, letterSpacing: 1, fontWeight: 700, color: "var(--muted)", marginBottom: 6 }}>SCORING</div>
          {box.goals.length === 0 && <div style={{ color: "var(--muted)", fontSize: 12.5 }}>No goals in regulation or overtime{box.end === "SO" ? " — decided in a shootout" : ""}.</div>}
          {box.goals.map(([p, sec, side, scorer, a1, a2, str, en], i) => {
            const tri = side === 0 ? box.h.t : box.a.t;
            return (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, padding: "3px 0", borderTop: i ? "1px solid #182230" : "none" }}>
                <span style={{ color: "var(--muted)", width: 76 }}>{periodStr(p)} {clockStr(sec)}</span>
                <span style={{ width: 7, height: 7, borderRadius: 2, background: teamColor(tri).primary }} />
                <span style={{ width: 34, color: "var(--muted)" }}>{tri}</span>
                <span style={{ flex: 1 }}>
                  <PlayerLink id={scorer} name={info(scorer).name} bold />
                  {(a1 || a2) ? <span style={{ color: "var(--muted)" }}> ({[a1, a2].filter(Boolean).map((x) => info(x).name).join(", ")})</span> : <span style={{ color: "var(--muted)" }}> (unassisted)</span>}
                </span>
                {str !== 0 && <span style={{ fontSize: 11, color: "#e0a064" }}>{strengthLabel(str) === "PK" ? "SH" : "PP"}</span>}
                {en === 1 && <span style={{ fontSize: 11, color: "#5aa8ff" }}>EN</span>}
              </div>
            );
          })}
        </div>
        <BoxScore away={expandTeam(box.a, info)} home={expandTeam(box.h, info)} awayName={away?.name ?? box.a.t} homeName={home?.name ?? box.h.t} awayColor={ac} homeColor={hc} />
      </div>
    </div>
  );
}

export default function Schedule() {
  const [, force] = useReducer((x) => x + 1, 0);
  const [openBox, setOpenBox] = useState<string | null>(null);
  const [live, setLive] = useState<{ res: SimResult; home: string; away: string; label: string } | null>(null);
  const you = useGm((s) => s.teamTri);
  const seasonYear = useGm((s) => s.seasonYear);
  const seasonEpoch = useGm((s) => s.seasonEpoch);
  const offseason = useGm((s) => !!s.draft || !!s.fa);
  const assignments = useGm((s) => s.assignments);
  const deadCap = useGm((s) => s.deadCap);
  const prospects = useGm((s) => s.prospects);
  const pool = usePlayerPool();

  if (!you) return <div style={{ maxWidth: 640, margin: "60px auto", textAlign: "center", color: "var(--muted)" }}>Pick your franchise on the <strong>My Team</strong> tab to see your schedule.</div>;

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
    rows.push({ key: `R${g.id}`, label: `Game ${n}`, day: g.day, home: g.homeTri, away: g.awayTri, result: g.result, gameId: g.id, rec });
  }
  const nextGame = rows.find((r) => !r.result);

  // playoff rows
  const poRows: { title: string; games: Row[] }[] = [];
  season.playoffs?.rounds.forEach((round, ri) => round.forEach((s, si) => {
    if (s.high !== you && s.low !== you) return;
    const order = [s.high, s.high, s.low, s.low, s.high, s.low, s.high];
    const opp = s.high === you ? s.low : s.high;
    const yourWins = s.high === you ? s.highWins : s.lowWins, theirWins = s.high === you ? s.lowWins : s.highWins;
    const status = s.winner ? (s.winner === you ? `won ${yourWins}–${theirWins}` : `lost ${yourWins}–${theirWins}`) : `${yourWins}–${theirWins}`;
    poRows.push({
      title: `${season.playoffs!.roundNames[ri]} vs ${teamByTri(opp)?.short ?? opp} — ${status}`,
      games: s.games.map((res, gi) => ({ key: `P${ri}-${si}-${gi}`, label: `Game ${gi + 1}`, home: order[gi], away: order[gi] === s.high ? s.low : s.high, result: res })),
    });
  }));

  // your next playoff game: your series in the current round, still undecided
  const po = season.playoffs;
  const liveSeries = po && !po.champion ? po.rounds[po.currentRound].find((s) => (s.high === you || s.low === you) && !s.winner) : undefined;
  const eliminated = !!po && po.rounds.flat().some((s) => (s.high === you || s.low === you) && !!s.winner && s.winner !== you);
  const othersStillPlaying = po && !po.champion && !liveSeries && !eliminated && po.rounds[po.currentRound].some((s) => !s.winner);
  const watchPlayoff = () => {
    const night = playPlayoffNight();
    force();
    if (night) setLive({ res: night.res, home: night.home, away: night.away, label: `Playoffs · Game ${Number(night.key.split("-")[2]) + 1}` });
  };
  const simPlayoffNight = () => { simWith((s) => simPlayoffDay(s)); force(); };

  // opening night needs a cap-compliant roster (same rule as the Season page)
  const cap = capForYear(seasonYear);
  const myCap = capUsedFor(you, players, assignments, you, deadCap);
  const blocked = season.phase === "regular" && season.nextGame === 0 && myCap > cap;
  const canSim = season.phase === "regular" && !offseason && !blocked;

  const simTo = (gameId: number) => {
    const game = season.schedule.find((g) => g.id === gameId);
    if (!game) return;
    simWith((s) => { while (s.phase === "regular" && !game.result) simDay(s); });
    force();
  };

  // play the league up to your game, then watch it on the rink
  const watch = (r: Row) => {
    if (r.gameId == null) return;
    const res = playToGame(r.gameId);
    force();
    if (res) setLive({ res, home: r.home, away: r.away, label: `${r.label} · ${r.home === you ? "home" : "away"}` });
  };

  const resultChip = (r: Row) => {
    if (!r.result) return <span style={{ color: "var(--muted)" }}>—</span>;
    const won = r.result.winner === you;
    const mine = r.home === you ? r.result.homeGoals : r.result.awayGoals;
    const theirs = r.home === you ? r.result.awayGoals : r.result.homeGoals;
    const tag = won ? "W" : r.result.endedIn === "REG" ? "L" : "OTL";
    const color = won ? "#4ad17a" : tag === "OTL" ? "#e0a064" : "#e06464";
    return <span><strong style={{ color }}>{tag}</strong> {mine}–{theirs}{r.result.endedIn !== "REG" ? ` ${r.result.endedIn}` : ""}</span>;
  };

  const btn: React.CSSProperties = { padding: "3px 10px", borderRadius: 6, border: "1px solid #2a3a4a", background: "transparent", color: "var(--ink)", cursor: "pointer", fontSize: 11.5 };
  const td: React.CSSProperties = { padding: "5px 8px", fontSize: 12.5, borderTop: "1px solid #182230" };

  const gameRow = (r: Row & { rec?: string }) => {
    const homeGame = r.home === you;
    const opp = homeGame ? r.away : r.home;
    const isNext = nextGame?.key === r.key;
    return (
      <tr key={r.key} style={{ background: isNext ? "#16222e" : undefined }}>
        <td style={{ ...td, color: "var(--muted)" }}>{r.label}</td>
        {r.day !== undefined && <td style={{ ...td, color: "var(--muted)" }}>Day {r.day + 1}</td>}
        <td style={td}>
          <span style={{ color: "var(--muted)", display: "inline-block", width: 20 }}>{homeGame ? "vs" : "@"}</span>
          <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: 2, background: teamColor(opp).primary, marginRight: 6 }} />
          {teamByTri(opp)?.name ?? opp}
        </td>
        <td style={td}>{resultChip(r)}</td>
        {r.day !== undefined && <td style={{ ...td, color: "var(--muted)", fontVariantNumeric: "tabular-nums" }}>{r.rec ?? ""}</td>}
        <td style={{ ...td, textAlign: "right" }}>
          {r.result ? (season.boxes[r.key] ? <button style={btn} onClick={() => setOpenBox(r.key)}>Box score</button> : <span style={{ color: "#456", fontSize: 11 }}>no box</span>)
            : r.gameId != null && canSim ? (
              <span style={{ display: "inline-flex", gap: 6 }}>
                {isNext && <button style={{ ...btn, color: "#fff", background: "#c0392b", border: "none" }} onClick={() => watch(r)} title="Watch this game live on the rink">📺 Watch</button>}
                <button style={{ ...btn, color: "#5aa8ff" }} onClick={() => simTo(r.gameId!)}>{isNext ? "Sim it" : "Sim to here"}</button>
              </span>
            ) : null}
        </td>
      </tr>
    );
  };

  const color = teamColor(you).primary;
  const pts = w * 2 + otl;

  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <span style={{ width: 10, height: 30, borderRadius: 3, background: color }} />
        <h1 style={{ fontSize: 22, margin: 0 }}>{teamByTri(you)?.short} schedule · {season.year}–{String((season.year + 1) % 100).padStart(2, "0")}</h1>
        <span style={{ fontSize: 13 }}><strong>{w}-{l}-{otl}</strong> <span style={{ color: "var(--muted)" }}>· {pts} pts · {rows.filter((r) => r.result).length}/{rows.length} played</span></span>
        {nextGame && canSim && (
          <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8 }}>
            <button onClick={() => watch(nextGame)} style={{ padding: "8px 14px", borderRadius: 8, border: "none", background: "#c0392b", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              📺 Watch next game ({nextGame.home === you ? "vs" : "@"} {nextGame.home === you ? nextGame.away : nextGame.home})
            </button>
            <button onClick={() => simTo(nextGame.gameId!)} style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
              Sim it
            </button>
          </span>
        )}
      </header>
      {blocked && (
        <div style={{ background: "#241a1a", border: "1px solid #9e3f3f", borderRadius: 12, padding: "10px 14px", marginBottom: 14, fontSize: 13 }}>
          🚫 You're {formatCap(myCap - cap)} over the cap — get compliant on <strong>My Team</strong> before opening night.
        </div>
      )}
      {season.phase === "playoffs" && !poRows.length && (
        <div style={{ color: "var(--muted)", fontSize: 12.5, marginBottom: 10 }}>Your season is over — the playoffs go on without you. Sim them from the Season page.</div>
      )}

      {poRows.length > 0 && (
        <div style={{ background: "var(--panel)", border: "1px solid #3a3320", borderRadius: 12, padding: "10px 14px", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 12, letterSpacing: 1, fontWeight: 700, color: "#e8c766" }}>🏆 PLAYOFFS</span>
            {liveSeries && !offseason && (
              <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8 }}>
                <button onClick={watchPlayoff} style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "#c0392b", color: "#fff", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>
                  📺 Watch Game {liveSeries.games.length + 1}
                </button>
                <button onClick={simPlayoffNight} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", fontSize: 12.5, fontWeight: 600, cursor: "pointer" }}>Sim it</button>
              </span>
            )}
            {eliminated && !po?.champion && <span style={{ marginLeft: "auto", fontSize: 12, color: "var(--muted)" }}>Eliminated — the rest of the playoffs sim from the Season page</span>}
            {po?.champion === you && <span style={{ marginLeft: "auto", fontSize: 12.5, color: "#e8c766", fontWeight: 700 }}>🏆 Stanley Cup champions!</span>}
            {othersStillPlaying && !offseason && (
              <span style={{ marginLeft: "auto", display: "inline-flex", gap: 8, alignItems: "center", fontSize: 12, color: "var(--muted)" }}>
                Waiting on the other series
                <button onClick={simPlayoffNight} style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid #2a3a4a", background: "#1a2430", color: "var(--ink)", fontSize: 12, cursor: "pointer" }}>Sim a night</button>
              </span>
            )}
          </div>
          {poRows.map((s) => (
            <div key={s.title} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 600, margin: "6px 0 2px" }}>{s.title}</div>
              <table style={{ width: "100%", borderCollapse: "collapse" }}><tbody>{s.games.map(gameRow)}</tbody></table>
            </div>
          ))}
        </div>
      )}

      <div style={{ background: "var(--panel)", border: "1px solid #223", borderRadius: 12, padding: "6px 14px 10px", overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr style={{ color: "var(--muted)", fontSize: 11, textAlign: "left" }}>
              <th style={{ padding: "8px 8px 4px" }}>#</th><th style={{ padding: "8px 8px 4px" }}>Date</th><th style={{ padding: "8px 8px 4px" }}>Opponent</th>
              <th style={{ padding: "8px 8px 4px" }}>Result</th><th style={{ padding: "8px 8px 4px" }}>Record</th><th />
            </tr>
          </thead>
          <tbody>{rows.map(gameRow)}</tbody>
        </table>
      </div>

      {openBox && season.boxes[openBox] && <BoxModal box={season.boxes[openBox]} info={info} onClose={() => setOpenBox(null)} />}
      {live && <LiveGame result={live.res} homeTri={live.home} awayTri={live.away} label={live.label} onClose={() => setLive(null)} />}
    </div>
  );
}
