/**
 * The Stanley Cup bracket: all four rounds from the first night, East on the
 * left and West on the right, meeting at the Final in the middle. Once the Cup
 * is won the champion's crest takes the centre. On a narrow screen the rounds
 * stack, East beside West.
 */
import { count } from "../../engine/words.ts";
import type { Series } from "../../engine/season/playoffs.ts";
import type { Season } from "../../engine/season/season.ts";
import { computeConnSmythe } from "../../engine/season/awards.ts";
import TeamLogo from "../TeamLogo.tsx";
import PlayerLink from "../PlayerLink.tsx";
import { teamByTri } from "../league.ts";

/** Who won the Cup, over whom, and the playoff MVP (null until it's won). */
export function cupOf(season: Season) {
  const po = season.playoffs, tri = po?.champion;
  if (!po || !tri) return null;
  const final = po.rounds[po.rounds.length - 1][0];
  const loser = final.high === tri ? final.low : final.high;
  const mvp = computeConnSmythe(season.playoffStats ?? {}, tri);
  const st = mvp ? season.playoffStats?.[mvp.playerId] : undefined;
  const line = !st ? "" : st.pos === "G" ? `${st.gWins} wins and a ${(st.saves / Math.max(1, st.shotsAgainst)).toFixed(3).replace(/^0/, "")} save percentage` : `${count(st.p, "point")} in ${count(st.gp, "game")}`;
  return { tri, name: teamByTri(tri)?.name ?? tri, loser, wins: Math.max(final.highWins, final.lowWins), losses: Math.min(final.highWins, final.lowWins), mvp, line, year: season.year + 1 };
}

/** "Conn Smythe: Nick Suzuki, 39 points in 27 games" */
export function SmytheLine({ cup }: { cup: NonNullable<ReturnType<typeof cupOf>> }) {
  return cup.mvp ? <>Conn Smythe: <PlayerLink id={cup.mvp.playerId} name={cup.mvp.name} />{cup.line && `, ${cup.line}`}</> : null;
}

function SeriesBox({ s, mine }: { s?: Series; mine?: string | null }) {
  const row = (tri?: string, wins?: number) => {
    const won = !!tri && s?.winner === tri, out = !!s?.winner && !won;
    return (
      <div className={`bk-row${won ? " won" : out ? " out" : ""}${tri && tri === mine ? " mine" : ""}`} title={tri ? teamByTri(tri)?.name : undefined}>
        {tri ? <><TeamLogo tri={tri} size={20} /><span>{tri}</span><span className="bk-wins">{wins}</span></> : <span className="faint">To be decided</span>}
      </div>
    );
  };
  return <div className="bk-series">{row(s?.high, s?.highWins)}{row(s?.low, s?.lowWins)}</div>;
}

export default function PlayoffBracket({ season, mine }: { season: Season; mine?: string | null }) {
  const po = season.playoffs!;
  const cup = cupOf(season);
  // each round is drawn East first, so the first half of a round's series are the East's
  const half = (round: number, west: boolean) => { const n = [4, 2, 1][round]; return Array.from({ length: n }, (_, i) => po.rounds[round]?.[(west ? n : 0) + i]); };
  const col = (round: number, west: boolean) => (
    <div className={`bk-col r${round}`}>
      <h3>{round === 2 ? (west ? "West final" : "East final") : <><span className="bk-conf">{west ? "West, " : "East, "}{round ? "second round" : "first round"}</span><span className="bk-wide">{round ? "Second round" : "First round"}</span></>}</h3>
      <div className="bk-list">{half(round, west).map((s, i) => <SeriesBox key={i} s={s} mine={mine} />)}</div>
    </div>
  );
  return (
    <section>
      <h2 style={{ fontSize: "var(--fs-xl)", marginBottom: "var(--sp-4)" }}>Stanley Cup playoffs</h2>
      <div className="bracket">
        {col(0, false)}{col(1, false)}{col(2, false)}
        <div className="bk-cup">
          {cup ? <>
            <TeamLogo tri={cup.tri} size={110} />
            <strong>{cup.name}</strong>
            <span>{cup.year} Stanley Cup champions</span>
            <span className="bk-score">{cup.wins}–{cup.losses} over {cup.loser}</span>
            <span className="small"><SmytheLine cup={cup} /></span>
          </> : <><h3>Stanley Cup Final</h3><SeriesBox s={po.rounds[3]?.[0]} mine={mine} /></>}
        </div>
        {col(2, true)}{col(1, true)}{col(0, true)}
      </div>
    </section>
  );
}
