/** An exhibition: any two clubs, in any of their jerseys, for a game that doesn’t count. */
import { useState } from "react";
import leagueData from "../data/leagueData.ts";
import { buildSimTeam, type LeaguePlayer, type LeagueTeam } from "../engine/roster.ts";
import { simulateGame } from "../engine/sim/engine.ts";
import { minorsSet } from "../engine/minors.ts";
import { aiTacticsMap } from "../engine/aiCoach.ts";
import { myTeamMorale, peekSeason } from "./season/seasonSession.ts";
import { moraleAdjustments } from "./morale.ts";
import type { SimResult } from "../engine/sim/events.ts";
import { useGm, usePlayerPool } from "./store.ts";
import { effectivePlayers } from "./league.ts";
import GamePlayback from "./GamePlayback.tsx";
import { PageHead } from "./kit.tsx";
import Arena from "./Arena.tsx";
import Matchup from "./Matchup.tsx";
import { USUAL } from "./kitRoom.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const TEAMS = [...LEAGUE.teams].sort((a, b) => a.name.localeCompare(b.name));
const NAME_BY_ID = new Map(LEAGUE.players.map((p) => [p.id, p.name.split(" ").slice(1).join(" ") || p.name]));
const nameOf = (id: number) => NAME_BY_ID.get(id) ?? `#${id}`;


export default function MatchViewer() {
  const [awayTri, setAwayTri] = useState("BOS");
  const [homeTri, setHomeTri] = useState("TOR");
  const [jerseys, setJerseys] = useState(USUAL);
  const [result, setResult] = useState<SimResult | null>(null); // the game that's on
  const pick = (home: string, away: string) => { setHomeTri(home); setAwayTri(away); setJerseys(USUAL); };

  const lineups = useGm((s) => s.lineups);
  const tactics = useGm((s) => s.tactics);
  const assignments = useGm((s) => s.assignments);
  const myTri = useGm((s) => s.teamTri);
  const pool = usePlayerPool();
  const start = () => {
    const players = effectivePlayers(pool);
    const minors = minorsSet(players, assignments, myTri);
    const morale = myTeamMorale(peekSeason(), players);
    const coached = { ...aiTacticsMap(players, minors, myTri), ...(myTri && tactics[myTri] ? { [myTri]: tactics[myTri] } : {}) };
    const adj = morale ? moraleAdjustments(morale) : undefined;
    const home = buildSimTeam(players, TEAMS.find((t) => t.tri === homeTri)!, lineups[homeTri], coached[homeTri], minors, adj);
    const away = buildSimTeam(players, TEAMS.find((t) => t.tri === awayTri)!, lineups[awayTri], coached[awayTri], minors, adj);
    setResult(simulateGame(home, away, Math.floor(Math.random() * 1e6)));
  };

  return (
    <>
      <PageHead
        title="Exhibition game"
        sub="Pick any two teams and what they wear, and watch a one-off game. It doesn’t count toward the season."
        actions={<>
          <select className="field" aria-label="Away team" value={awayTri} onChange={(e) => pick(homeTri, e.target.value)}>
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          <span className="faint">at</span>
          <select className="field" aria-label="Home team" value={homeTri} onChange={(e) => pick(e.target.value, awayTri)}>
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          <button className="btn btn-primary" onClick={start}>Start the game</button>
        </>}
      />
      <section className="sheet sheet-pad"><Matchup home={homeTri} away={awayTri} value={jerseys} onChange={setJerseys} /></section>
      {result && (
        <Arena title={`Exhibition: ${result.away.teamId} at ${result.home.teamId}`} onLeave={() => setResult(null)}>
          <GamePlayback key={result.seed} result={result} homeTri={homeTri} awayTri={awayTri} jerseys={jerseys} nameOf={nameOf} hideBoxUntilDone onLeave={() => setResult(null)} leaveLabel={myTri ? "Back to the office" : "Leave"}
            again={<button type="button" className="btn" onClick={start}>Play another</button>} />
        </Arena>
      )}
    </>
  );
}
