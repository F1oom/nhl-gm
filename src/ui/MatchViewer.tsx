import { useMemo, useState } from "react";
import leagueData from "../data/generated/league.json";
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

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[]; players: LeaguePlayer[] };
const TEAMS = [...LEAGUE.teams].sort((a, b) => a.name.localeCompare(b.name));
const NAME_BY_ID = new Map(LEAGUE.players.map((p) => [p.id, p.name.split(" ").slice(1).join(" ") || p.name]));
const nameOf = (id: number) => NAME_BY_ID.get(id) ?? `#${id}`;


export default function MatchViewer() {
  const [awayTri, setAwayTri] = useState("BOS");
  const [homeTri, setHomeTri] = useState("TOR");
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e6));

  const lineups = useGm((s) => s.lineups);
  const tactics = useGm((s) => s.tactics);
  const assignments = useGm((s) => s.assignments);
  const myTri = useGm((s) => s.teamTri);
  const pool = usePlayerPool();
  const result: SimResult = useMemo(() => {
    const players = effectivePlayers(pool);
    const minors = minorsSet(players, assignments, myTri);
    const morale = myTeamMorale(peekSeason(), players);
    const coached = { ...aiTacticsMap(players, minors, myTri), ...(myTri && tactics[myTri] ? { [myTri]: tactics[myTri] } : {}) };
    const adj = morale ? moraleAdjustments(morale) : undefined;
    const home = buildSimTeam(players, TEAMS.find((t) => t.tri === homeTri)!, lineups[homeTri], coached[homeTri], minors, adj);
    const away = buildSimTeam(players, TEAMS.find((t) => t.tri === awayTri)!, lineups[awayTri], coached[awayTri], minors, adj);
    return simulateGame(home, away, seed);
  }, [homeTri, awayTri, seed, lineups, tactics, assignments, myTri, pool]);

  return (
    <>
      <PageHead
        title="Exhibition game"
        sub="Pick any two teams and watch a one-off game. It doesn’t count toward the season."
        actions={<>
          <select className="field" aria-label="Away team" value={awayTri} onChange={(e) => setAwayTri(e.target.value)}>
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          <span className="faint">at</span>
          <select className="field" aria-label="Home team" value={homeTri} onChange={(e) => setHomeTri(e.target.value)}>
            {TEAMS.map((t) => <option key={t.tri} value={t.tri}>{t.name}</option>)}
          </select>
          <button className="btn" onClick={() => setSeed(Math.floor(Math.random() * 1e6))}>Play a new game</button>
        </>}
      />
      <GamePlayback result={result} homeTri={homeTri} awayTri={awayTri} nameOf={nameOf} hideBoxUntilDone />
    </>
  );
}
