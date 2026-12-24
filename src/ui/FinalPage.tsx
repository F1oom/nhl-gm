/** After the horn: the score, the three stars, and everybody's night. */
import { useMemo, type ReactNode } from "react";
import type { SimResult } from "../engine/sim/events.ts";
import { eventShots } from "../engine/season/boxscore.ts";
import { threeStars } from "../engine/threeStars.ts";
import { nationName } from "../engine/intl.ts";
import BoxScore from "./BoxScore.tsx";
import { Row, tvStyle } from "./Broadcast.tsx";
import { teamByTri } from "./league.ts";
import { GameShotMap } from "./ShotMap.tsx";
import TeamLogo, { hasLogo } from "./TeamLogo.tsx";

const STAR = ["First star", "Second star", "Third star"];

export default function FinalPage({ result, homeColor, awayColor, nameOf, actions }: { result: SimResult; homeColor: string; awayColor: string; nameOf: (id: number) => string; actions?: ReactNode }) {
  const { home, away } = result, stars = useMemo(() => threeStars(result), [result]);
  const club = (tri: string) => teamByTri(tri)?.short ?? nationName(tri), full = (tri: string) => teamByTri(tri)?.name ?? nationName(tri);
  const how = result.endedIn === "SO" ? "Final, in a shootout" : result.endedIn === "OT" ? "Final, in overtime" : "Final";
  const side = (b: typeof home, goals: number) => (
    <div className={`final-club${b.teamId === result.winner ? " won" : ""}`} style={tvStyle(b.teamId)}>
      <span className="matchup-crest">{hasLogo(b.teamId) ? <TeamLogo tri={b.teamId} size={96} /> : <b className="tv-code" aria-hidden="true">{b.teamId}</b>}</span>
      <span className="final-name">{club(b.teamId)}<small>{b.shots} shots</small></span>
      <b className="final-goals num">{goals}</b>
    </div>
  );
  return (
    <div className="arena-page">
      <header className="final">
        <h2 className="sr-only">{club(away.teamId)} {result.final.away}, {club(home.teamId)} {result.final.home}. {how}</h2>
        {side(away, result.final.away)}
        {side(home, result.final.home)}
        <p className="final-how">{how}</p>
        {actions && <div className="row-wrap final-do">{actions}</div>}
      </header>
      <section className="final-stars" aria-label="The three stars">
        {stars.map((s, i) => <Row key={s.id} tri={s.team} id={s.id} name={s.name} title={STAR[i]}>{s.line}</Row>)}
      </section>
      <GameShotMap homeTri={home.teamId} awayTri={away.teamId} homeColor={homeColor} awayColor={awayColor} home={eventShots(result, home.teamId)} away={eventShots(result, away.teamId)} nameOf={nameOf} />
      <BoxScore away={away} home={home} awayName={full(away.teamId)} homeName={full(home.teamId)} awayColor={awayColor} homeColor={homeColor} />
    </div>
  );
}
