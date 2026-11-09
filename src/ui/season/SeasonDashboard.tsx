import { useEffect, useReducer, useRef } from "react";
import leagueData from "../../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../../engine/roster.ts";
import { createSeason, simDay, simRegularSeason, currentDay, activeInjuries, type Season } from "../../engine/season/season.ts";
import { simPlayoffRound, simPlayoffs } from "../../engine/season/playoffs.ts";
import { rank, conferenceField } from "../../engine/season/standings.ts";
import StandingsTable from "./StandingsTable.tsx";
import Leaders from "./Leaders.tsx";
import PlayoffBracket from "./PlayoffBracket.tsx";
import { useGm } from "../store.ts";
import { effectivePlayers } from "../league.ts";
import { DEADLINE_FRACTION } from "../../engine/season/deadline.ts";
import { computeAwards } from "../../engine/season/awards.ts";
import { teamColor } from "../teamColors.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const DIVISIONS = ["Metropolitan", "Atlantic", "Central", "Pacific"];
const shortName = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri)?.short ?? tri;

function makeSeason(seed: number, year: number) {
  // Trades, development, drafted rookies, and your custom lineups are all applied.
  const gm = useGm.getState();
  const players = effectivePlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired });
  return createSeason(players, LEAGUE.teams, year, seed, gm.lineups);
}

export default function SeasonDashboard() {
  const [, force] = useReducer((x) => x + 1, 0);
  const seasonYear = useGm((s) => s.seasonYear);
  const seasonEpoch = useGm((s) => s.seasonEpoch);
  const enterOffseason = useGm((s) => s.enterOffseason);
  const runTradeDeadline = useGm((s) => s.runTradeDeadline);
  const deadline = useGm((s) => s.tradeDeadline);
  const myTeam = useGm((s) => s.teamTri);
  const recordSeason = useGm((s) => s.recordSeason);
  const draftActive = useGm((s) => !!s.draft);
  const faActive = useGm((s) => !!s.fa);
  const draftIncomplete = useGm((s) => !!s.draft && s.draft.onClock < s.draft.order.length);
  const seasonRef = useRef<{ epoch: number; season: Season } | null>(null);
  if (!seasonRef.current || seasonRef.current.epoch !== seasonEpoch) {
    seasonRef.current = { epoch: seasonEpoch, season: makeSeason(seasonYear * 1000 + 1, seasonYear) };
  }
  const season = seasonRef.current.season;
  const deadlineDay = Math.floor(season.totalDays * DEADLINE_FRACTION);
  const deadlineRunThisYear = deadline.passed && deadline.year === seasonYear;

  const run = (fn: (s: Season) => void) => {
    fn(season);
    if (currentDay(season) >= deadlineDay && !(useGm.getState().tradeDeadline.passed && useGm.getState().tradeDeadline.year === seasonYear)) {
      runTradeDeadline(season.records); // the league makes its deadline moves
    }
    force();
  };
  const newSeason = () => { seasonRef.current = { epoch: seasonEpoch, season: makeSeason(Math.floor(Math.random() * 1e6), seasonYear) }; force(); };
  const goOffseason = () => {
    const worstFirst = rank(LEAGUE.teams.map((t) => t.tri), season.records).reverse();
    enterOffseason(worstFirst);
  };

  // playoff-cut highlighting
  const clinch = new Set<string>();
  const wildcard = new Set<string>();
  if (season.records[LEAGUE.teams[0].tri].gp > 0) {
    for (const conf of ["Eastern", "Western"]) {
      const f = conferenceField(LEAGUE.teams, season.records, conf);
      [f[0].high, f[1].high, f[1].low, f[2].high, f[3].high, f[3].low].forEach((t) => clinch.add(t));
      [f[0].low, f[2].low].forEach((t) => wildcard.add(t));
    }
  }

  const btn: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, border: "1px solid #2a3a4a", cursor: "pointer", background: "var(--accent)", color: "#fff", fontSize: 13, fontWeight: 600 };
  const btn2: React.CSSProperties = { ...btn, background: "#1a2430", color: "var(--ink)" };

  const day = currentDay(season);
  const phaseLabel = season.phase === "regular" ? `Day ${day} / ${season.totalDays}` : season.phase === "playoffs" ? "Playoffs" : "Season complete";

  const recent = season.schedule.slice(Math.max(0, season.nextGame - 8), season.nextGame).reverse();

  const injuries = activeInjuries(season);
  const myInjuries = myTeam ? injuries.filter((i) => i.team === myTeam) : [];
  const shownInjuries = [...myInjuries, ...injuries.filter((i) => i.team !== myTeam)].slice(0, 14);
  const injDay = currentDay(season);

  const complete = season.phase === "complete";
  const champion = season.playoffs?.champion ?? null;
  const awards = complete ? computeAwards(season.playerStats, season.records) : null;
  const userResult = (() => {
    if (!myTeam || !complete) return "";
    if (champion === myTeam) return "🏆 Won the Stanley Cup";
    const po = season.playoffs;
    if (po) {
      for (let r = po.rounds.length - 1; r >= 0; r--) {
        const series = po.rounds[r].find((s) => s.high === myTeam || s.low === myTeam);
        if (series) return series.winner && series.winner !== myTeam ? `Lost in the ${po.roundNames[r]}` : `Reached the ${po.roundNames[r]}`;
      }
    }
    return "Missed the playoffs";
  })();

  useEffect(() => {
    if (complete && awards && champion) {
      recordSeason({ year: season.year, champion, userTeam: myTeam, userResult, awards });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [complete, season.year]);

  return (
    <div style={{ maxWidth: 1160, margin: "0 auto", padding: "20px 20px 60px" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>🏒 {season.year}–{(season.year + 1) % 100} Season</h1>
        <span style={{ color: "var(--muted)", fontSize: 13 }}>{phaseLabel}</span>
        {season.phase === "regular" && (
          deadlineRunThisYear
            ? <span style={{ fontSize: 12, color: "#e0a064", fontWeight: 600 }}>🔒 Trade deadline passed</span>
            : <span style={{ fontSize: 12, color: day >= deadlineDay - 10 ? "#e0a064" : "var(--muted)", fontWeight: 600 }}>🔄 Trade deadline in {Math.max(0, deadlineDay - day)}d</span>
        )}
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          {season.phase === "regular" && <>
            <button style={btn} onClick={() => run(simDay)}>Sim Day</button>
            <button style={btn2} onClick={() => run((s) => { for (let i = 0; i < 7 && s.phase === "regular"; i++) simDay(s); })}>Sim Week</button>
            <button style={btn2} onClick={() => run(simRegularSeason)}>Sim to Playoffs</button>
          </>}
          {season.phase === "playoffs" && <>
            <button style={btn} onClick={() => run(simPlayoffRound)}>Sim Round</button>
            <button style={btn2} onClick={() => run(simPlayoffs)}>Sim to Cup</button>
          </>}
          {season.phase === "complete" && !draftActive && !faActive && (
            <button style={btn} onClick={goOffseason}>Enter Offseason →</button>
          )}
          {(draftActive || faActive) && (
            <span style={{ fontSize: 13, color: "#d8a13a", fontWeight: 600, alignSelf: "center" }}>
              Offseason in progress — open the {draftIncomplete ? "Draft" : "Free Agency"} tab
            </span>
          )}
          <button style={btn2} onClick={newSeason}>↻ Replay Season</button>
        </div>
      </header>

      {season.playoffs && (
        <div style={{ marginBottom: 18 }}>
          <PlayoffBracket playoffs={season.playoffs} nameOf={shortName} />
        </div>
      )}

      {complete && awards && (
        <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #3a3320", padding: "14px 18px", marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
            <h3 style={{ fontSize: 14, letterSpacing: 1, color: "#e8c766", margin: 0 }}>🏆 {season.year}–{(season.year + 1) % 100} AWARDS</h3>
            {champion && <span style={{ fontSize: 13 }}><strong style={{ color: "#e8c766" }}>{shortName(champion)}</strong> win the Stanley Cup</span>}
            {userResult && <span style={{ marginLeft: "auto", fontSize: 12.5, color: "var(--muted)" }}>Your season: <span style={{ color: "var(--ink)" }}>{userResult}</span></span>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
            {[
              { t: "Presidents' Trophy", n: shortName(awards.presidentsTeam), tm: awards.presidentsTeam, d: awards.presidentsDetail },
              ...(awards.hart ? [{ t: "Hart (MVP)", n: awards.hart.name, tm: awards.hart.team, d: `${awards.hart.team} · ${awards.hart.detail}` }] : []),
              ...(awards.artRoss ? [{ t: "Art Ross", n: awards.artRoss.name, tm: awards.artRoss.team, d: `${awards.artRoss.team} · ${awards.artRoss.detail}` }] : []),
              ...(awards.rocket ? [{ t: "Rocket Richard", n: awards.rocket.name, tm: awards.rocket.team, d: `${awards.rocket.team} · ${awards.rocket.detail}` }] : []),
              ...(awards.norris ? [{ t: "Norris (top D)", n: awards.norris.name, tm: awards.norris.team, d: `${awards.norris.team} · ${awards.norris.detail}` }] : []),
              ...(awards.vezina ? [{ t: "Vezina (top G)", n: awards.vezina.name, tm: awards.vezina.team, d: `${awards.vezina.team} · ${awards.vezina.detail}` }] : []),
            ].map((a) => (
              <div key={a.t} style={{ background: "#141a22", borderRadius: 8, border: "1px solid #223", padding: "8px 10px", display: "flex", gap: 8, alignItems: "flex-start" }}>
                <span style={{ width: 4, alignSelf: "stretch", borderRadius: 2, background: teamColor(a.tm).primary, flexShrink: 0 }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10.5, letterSpacing: 0.5, color: "#e8c766", textTransform: "uppercase" }}>{a.t}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.n}</div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>{a.d}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2.2fr) minmax(240px, 1fr)", gap: 16, alignItems: "start" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
          {DIVISIONS.map((d) => {
            const tris = rank(LEAGUE.teams.filter((t) => t.division === d).map((t) => t.tri), season.records);
            return <StandingsTable key={d} title={d} rows={tris.map((tri) => season.records[tri])} nameOf={shortName} clinch={clinch} wildcard={wildcard} />;
          })}
        </div>

        <div style={{ display: "grid", gap: 14 }}>
          {deadlineRunThisYear && (
            <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #3a2e1e", padding: "12px 14px" }}>
              <h3 style={{ fontSize: 13, letterSpacing: 1, color: "#e0a064", margin: "0 0 8px" }}>🔥 TRADE DEADLINE</h3>
              {deadline.report.length === 0 && <div style={{ color: "var(--muted)", fontSize: 12.5 }}>Quiet deadline — no major moves.</div>}
              {deadline.report.map((d) => (
                <div key={d.playerId} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 0", borderTop: "1px solid #182230", fontSize: 12 }}>
                  <span style={{ width: 6, height: 6, borderRadius: 2, background: teamColor(d.toTeam).primary, flexShrink: 0 }} />
                  <span style={{ flex: 1 }}>
                    <strong>{d.playerName}</strong> <span style={{ color: "var(--muted)" }}>({d.pos} {d.overall})</span>{" "}
                    {d.fromTeam} <span style={{ color: "var(--muted)" }}>→</span> {d.toTeam}
                  </span>
                  <span style={{ color: "var(--muted)", fontSize: 11, flexShrink: 0 }}>{d.pickLabel}</span>
                </div>
              ))}
            </div>
          )}
          <Leaders stats={season.playerStats} />
          {injuries.length > 0 && (
            <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
              <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>
                🚑 INJURIES ({injuries.length}{myInjuries.length > 0 ? ` · ${myInjuries.length} on your team` : ""})
              </h3>
              {shownInjuries.map((i) => {
                const mine = i.team === myTeam;
                return (
                  <div key={i.playerId} style={{ display: "flex", alignItems: "center", gap: 6, padding: "4px 0", borderTop: "1px solid #182230", fontSize: 12, background: mine ? "#17241b" : "transparent" }}>
                    <span style={{ width: 6, height: 6, borderRadius: 2, background: teamColor(i.team).primary, flexShrink: 0 }} />
                    <span style={{ color: "var(--muted)", width: 22 }}>{i.pos}</span>
                    <span style={{ flex: 1 }}>{i.name} <span style={{ color: "var(--muted)" }}>({i.team})</span></span>
                    <span style={{ color: "var(--muted)", fontSize: 11 }}>{i.type}</span>
                    <span style={{ color: "#e0a064", fontSize: 11, width: 52, textAlign: "right" }}>out {Math.max(1, i.returnDay - injDay)}d</span>
                  </div>
                );
              })}
              {injuries.length > shownInjuries.length && <div style={{ color: "var(--muted)", fontSize: 11, paddingTop: 6 }}>+{injuries.length - shownInjuries.length} more</div>}
            </div>
          )}
          <div style={{ background: "var(--panel)", borderRadius: 12, border: "1px solid #223", padding: "12px 14px" }}>
            <h3 style={{ fontSize: 13, letterSpacing: 1, color: "var(--muted)", margin: "0 0 8px" }}>LATEST RESULTS</h3>
            {recent.length === 0 && <div style={{ color: "var(--muted)", fontSize: 13 }}>Press “Sim Day” to begin the season.</div>}
            {recent.map((g) => g.result && (
              <div key={g.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, padding: "4px 0", borderTop: "1px solid #182230" }}>
                <span>{g.awayTri} {g.result.awayGoals} — {g.result.homeGoals} {g.homeTri}</span>
                <span style={{ color: "var(--muted)" }}>{g.result.endedIn !== "REG" ? g.result.endedIn : ""}</span>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.6 }}>
            <span style={{ display: "inline-block", width: 8, height: 8, background: "#2f9e5e", borderRadius: 2, marginRight: 5 }} /> division spot&nbsp;&nbsp;
            <span style={{ display: "inline-block", width: 8, height: 8, background: "#d8a13a", borderRadius: 2, marginRight: 5 }} /> wild card
          </div>
        </div>
      </div>
    </div>
  );
}
