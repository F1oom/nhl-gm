/**
 * Development arcs during the season: at two checkpoints (about a third and
 * two thirds of the way through), a young player tearing it up can break out
 * on the spot and a veteran who's lost it can hit the wall. Turns go in the
 * news, and yours in the inbox.
 */
import { useGm, FRESH_ARCS, type NewsItem, type NewsCat } from "./store.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { currentDay, type Season } from "../engine/season/season.ts";
import { arcOf, midseasonTurn, performance, ahlPerformance, arcStory, type ArcEvent } from "../engine/arcs.ts";
import { ahlLine } from "./ahlSession.ts";
import { ahlClub } from "../engine/ahl.ts";
import { Rng } from "../engine/sim/rng.ts";

export const CHECKPOINTS = [0.35, 0.65];

export function afterArcs(season: Season) {
  // (also when the season was simmed past them in one go)
  const gm = useGm.getState();
  const arcs = gm.arcs ?? FRESH_ARCS;
  let done = arcs.mid.year === season.year ? arcs.mid.done : 0;
  const frac = currentDay(season) / season.totalDays;
  if (done >= CHECKPOINTS.length || frac < CHECKPOINTS[done]) return;
  const players = allPlayers(gm);
  const turnedThisYear = new Set(arcs.log.filter((e) => e.year === season.year && e.when !== "Offseason").map((e) => e.id));
  const events: ArcEvent[] = [];
  while (done < CHECKPOINTS.length && frac >= CHECKPOINTS[done]) {
    const rng = new Rng(season.year * 7919 + done * 104729 + 11);
    for (const p of players) {
      if (!p.team || p.team === "FA" || turnedThisYear.has(p.id)) continue;
      const st = season.playerStats[p.id];
      const al = ahlLine(p.id);
      // NHL production, or the AHL's for a player who's mostly been there
      const inAhl = (!st || st.gp < 10) && !!al && al.gp >= 20;
      if (!st && !inAhl) continue;
      const perf = inAhl ? ahlPerformance(p, { gp: al!.gp, p: al!.p, saves: al!.sv, shotsAgainst: al!.sa }, 20) : performance(p, st!, 20);
      const t = midseasonTurn({ age: p.age ?? 27, pos: p.pos, overall: p.overall, potential: p.potential ?? p.overall, arc: arcOf(p.id), gp: inAhl ? al!.gp : st!.gp, perf }, rng);
      if (!t?.kind) continue;
      turnedThisYear.add(p.id);
      events.push({ id: p.id, name: p.name, team: p.team, pos: p.pos, age: p.age ?? 27, year: season.year, when: `Day ${currentDay(season)}`, kind: t.kind, d: t.d, pot: t.pot, ovr: Math.max(30, Math.min(99, p.overall + t.d)), ...(inAhl ? { ahl: ahlClub(al!.club)?.name } : {}) });
    }
    done++;
  }
  const club = (tri: string) => teamByTri(tri)?.name ?? tri;
  const news: NewsItem[] = events.filter((e) => e.team === gm.teamTri || e.ovr >= 74 || e.kind === "midBreakout").slice(0, 8).map((e) => ({
    id: `n-arc-${e.id}-${e.year}-mid`, year: e.year, when: e.when, cat: "column" as NewsCat, weight: e.team === gm.teamTri ? 3 : 2, teams: [e.team], players: [e.id], ...arcStory(e, club(e.team)),
  }));
  const msgs: InboxMessage[] = events.filter((e) => e.team === gm.teamTri).map((e) => {
    const st = arcStory(e, club(e.team));
    return { id: `arc-${e.id}-${e.year}-mid`, kind: "player", year: e.year, when: e.when, title: st.title, body: st.body, tone: e.d > 0 ? "good" : "warn", read: false, links: [{ label: "Player", playerId: e.id }] };
  });
  gm.applyArcTurns(events, news, msgs, season.year, done);
}
