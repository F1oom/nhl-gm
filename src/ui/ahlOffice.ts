/**
 * The AHL around the NHL's sims: play it up to the same day, hand each
 * player's AHL season to his record when the regular season ends, and report
 * your affiliate's playoff run and the Calder Cup.
 */
import { useGm, type AhlRow, type NewsItem, type NewsCat } from "./store.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import type { Season } from "../engine/season/season.ts";
import { catchUpAhl, peekAhl } from "./ahlSession.ts";
import { ahlClub, affiliateOf, rankAhl, divisionClubs, playoffSpots } from "../engine/ahl.ts";
import { teamByTri } from "./league.ts";

const name = (id: string) => ahlClub(id)?.name ?? id;

export function afterAhl(season: Season) {
  const ev = catchUpAhl(season);
  const s = peekAhl();
  if (!s) return;
  const gm = useGm.getState();
  const mine = gm.teamTri ? affiliateOf(gm.teamTri) : undefined;
  const msgs: InboxMessage[] = [];
  const msg = (id: string, title: string, body: string, tone?: "good" | "warn" | "bad"): InboxMessage => ({ id, kind: "season", year: s.year, when: "Playoffs", title, body, tone, read: false, links: [{ label: "AHL affiliate", view: "affiliate" }] });

  // the regular season is over: every AHL line goes on the player's record, and your affiliate's finish
  if (ev.regularDone && !s.closed) {
    s.closed = true;
    const rows: Record<number, AhlRow> = {};
    for (const [id, st] of Object.entries(s.stats)) if (+id < 9_100_000 || +id >= 9_200_000) rows[+id] = [s.year, st.club, st.gp, st.g, st.a, st.pm, st.pim, st.w, st.l, st.otl, st.sv, st.sa, st.so];
    gm.recordAhlSeason(rows);
    if (mine) {
      const order = rankAhl(divisionClubs(mine.div), s.records);
      const place = order.indexOf(mine.id) + 1;
      const { spots, byes } = playoffSpots(order.length);
      const r = s.records[mine.id];
      msgs.push(msg(`ahl-final-${s.year}`, `${mine.name}: ${place}${place === 1 ? "st" : place === 2 ? "nd" : place === 3 ? "rd" : "th"} in the ${mine.div}`,
        `Your affiliate finished ${r.w}-${r.l}-${r.otl}-${r.sol} (${r.pts} points). ${place <= byes ? "A first-round bye in the Calder Cup playoffs." : place <= spots ? "Into the Calder Cup playoffs, starting with a best-of-three." : "They missed the Calder Cup playoffs."}`,
        place <= spots ? "good" : "warn"));
    }
  }

  // your affiliate's playoff series as they end
  if (s.cup && mine) {
    s.cup.rounds.forEach((round, ri) => round.forEach((sr) => {
      if (!sr.winner || (sr.high !== mine.id && sr.low !== mine.id)) return;
      const won = sr.winner === mine.id;
      const opp = sr.high === mine.id ? sr.low : sr.high;
      const w = Math.max(sr.highWins, sr.lowWins), l = Math.min(sr.highWins, sr.lowWins);
      msgs.push(msg(`ahl-po-${s.year}-${ri}`, won ? (ri === 4 ? `${mine.name} win the Calder Cup!` : `${mine.name} win the ${sr.label}`) : `${mine.name} are out`,
        `${won ? "Beat" : "Lost to"} the ${name(opp)} ${won ? `${w}-${l}` : `${w}-${l}`} in the ${sr.label}.${won && ri === 4 ? " Your prospects have a championship on their résumé." : ""}`, won ? "good" : "warn"));
    }));
  }
  if (msgs.length) gm.postMessages(msgs);

  if (ev.champion && s.cup) {
    const final = s.cup.rounds[4][0];
    const finalist = final.winner === final.high ? final.low : final.high;
    const champ = ahlClub(ev.champion)!;
    const news: NewsItem[] = [{
      id: `n-ahl-cup-${s.year}`, year: s.year, when: "Playoffs", cat: "honour" as NewsCat, weight: champ.nhl === gm.teamTri ? 3 : 2, teams: [champ.nhl],
      title: `The ${champ.name} win the Calder Cup`,
      body: `The ${teamByTri(champ.nhl)?.name ?? champ.nhl}' affiliate beat the ${name(finalist)} ${Math.max(final.highWins, final.lowWins)}-${Math.min(final.highWins, final.lowWins)} in the final for the AHL championship.`,
    }];
    let yours: string | undefined;
    if (mine) {
      const last = s.cup.rounds.flatMap((r, ri) => r.filter((x) => x.high === mine.id || x.low === mine.id).map((x) => ({ x, ri }))).pop();
      yours = !last ? "Missed the playoffs" : last.x.winner === mine.id && last.ri === 4 ? "Won the Calder Cup" : `Lost in the ${s.cup.names[last.ri]}`;
    }
    gm.recordAhlCup({ year: s.year, champion: ev.champion, finalist, yours }, news, []);
  }
}
