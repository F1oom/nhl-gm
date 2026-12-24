/** Your clubs' yearbooks: one written as each season ends, and what can be pieced together for seasons from before they were kept. */
import { useGm, captaincyFor, type SeasonRecord } from "./store.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import type { Season } from "../engine/season/season.ts";
import type { SeasonPlayerStat } from "../engine/season/types.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { bigNights, bookGames, bookSeries, type BookPlayer, type BookTrade, type Yearbook } from "../engine/yearbook.ts";
import { buildReview, honoursOf } from "./reviewOffice.ts";
import { lookBack, verdictText } from "./dealOffice.ts";
import { peekSeason } from "./season/seasonSession.ts";
type Gm = ReturnType<typeof useGm.getState>;

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const tradeKey = (t: Gm["yourTrades"][number]) => `${t.year}|${t.partner}|${t.received.join()}|${t.sent.join()}|${t.picksReceived}|${t.picksSent}`;

function trades(gm: Gm, year: number, team: string): BookTrade[] {
  const side = (names: string[], picks: number) => [...names, ...(picks ? [plural(picks, "pick")] : [])].join(", ") || "nothing";
  return (gm.yourTrades ?? []).filter((t) => t.year === year && (t.team ?? team) === team && t.partner !== team).map((t) => ({
    when: t.offseason ? "Summer" : t.day != null ? fmtDay(year, t.day) : "In season", partner: t.partner, got: side(t.received, t.picksReceived), gave: side(t.sent, t.picksSent), key: tradeKey(t),
  }));
}
const line = (s: SeasonPlayerStat) => (s.pos === "G" ? [s.gp, s.gWins, s.gLosses, s.gOtl, s.saves, s.shotsAgainst, s.shutouts] : [s.gp, s.g, s.a, s.pm, s.pim]);

/** Write up a finished season. */
export function makeYearbook(season: Season, gm: Gm): Yearbook | null {
  const rv = buildReview(season, gm);
  if (!rv) return null;
  const tri = rv.tri, everyone = allPlayers(gm), names = new Map(everyone.map((p) => [p.id, p.name]));
  const nameOf = (id: number) => season.playerStats[id]?.name ?? season.playoffStats[id]?.name ?? names.get(id) ?? "A player since gone";
  const captain = captaincyFor(gm, tri, everyone.filter((p) => p.team === tri)).captain;
  const players: BookPlayer[] = Object.values(season.playerStats).filter((s) => s.team === tri && s.gp > 0).map((s) => {
    const po = season.playoffStats[s.id];
    return { id: s.id, name: s.name, pos: s.pos, s: line(s), ...(po?.gp && po.team === tri ? { po: line(po) } : {}) };
  });
  const moments = [...rv.story.filter((s) => s.kind === "moment").map(({ order, when, title, text, tone }) => ({ order, when, title, text, ...(tone ? { tone } : {}) })),
    ...bigNights(season, tri, nameOf, short, (d) => fmtDay(season.year, d))].sort((a, b) => a.order - b.order);
  const owner = rv.story.find((s) => s.kind === "owner");
  return {
    year: season.year, team: tri, result: rv.result, record: rv.record, leagueRank: rv.leagueRank, divRank: rv.divRank, projected: rv.projected,
    ...(captain != null ? { captain: nameOf(captain) } : {}), moments, honours: rv.honours, games: bookGames(season, tri), series: bookSeries(season, tri, nameOf),
    trades: trades(gm, season.year, tri), players, ...(owner ? { owner: `${owner.title}. ${owner.text}` } : {}),
  };
}

/** Put the season's yearbook on the shelf, once, when it's over. */
export function keepYearbook(season: Season | null = peekSeason()) {
  const gm = useGm.getState();
  if (!season || season.phase !== "complete" || !season.playoffs?.champion || gm.yearbooks?.[season.year]) return;
  const team = gm.history.find((h) => h.year === season.year)?.userTeam; // (whoever you ran then, if you've changed clubs since)
  const book = team ? makeYearbook(season, { ...gm, teamTri: team }) : null;
  if (book) useGm.setState((s) => ({ yearbooks: { ...(s.yearbooks ?? {}), [season.year]: book } }));
}

/** A season from before yearbooks were kept. */
function earlyBook(gm: Gm, h: SeasonRecord): Yearbook | null {
  const tri = h.userTeam, r = tri ? h.teams?.[tri] : undefined;
  if (!tri || !r) return null;
  const order = LEAGUE.teams.map((t) => t.tri).filter((t) => h.teams![t]).sort((a, b) => h.teams![b].pts - h.teams![a].pts || h.teams![b].w - h.teams![a].w);
  const players: BookPlayer[] = allPlayers(gm).flatMap((p) => (gm.careers[p.id] ?? []).filter((c) => c[0] === h.year && c[1] === tri && c[2] > 0).map((c) => ({ id: p.id, name: p.name, pos: p.pos, s: p.pos === "G" ? [c[2], c[8], c[9], c[10], c[11], c[12], c[13]] : [c[2], c[3], c[4], c[5], c[6]] })));
  return { year: h.year, team: tri, result: h.userResult, record: { w: r.w, l: r.l, otl: r.otl, pts: r.pts, gf: r.gf, ga: r.ga }, leagueRank: order.indexOf(tri) + 1, divRank: null, moments: [], honours: honoursOf(h.awards, tri), games: [], series: [], trades: trades(gm, h.year, tri), players, early: true };
}

/** Every season of yours that's over, newest first. */
export function yearbooks(gm: Gm): Yearbook[] {
  const kept = gm.yearbooks ?? {};
  return [...Object.values(kept), ...gm.history.filter((h) => !kept[h.year]).flatMap((h) => earlyBook(gm, h) ?? [])].sort((a, b) => b.year - a.year);
}
/** How each of a book's trades looks today, while your trade log still has it. */
export function tradesNow(gm: Gm, book: Yearbook): Map<string, { text: string; word: string }> {
  return new Map(lookBack(gm, peekSeason()).filter((x) => x.deal.year === book.year).map((x) => [tradeKey(x.deal), { text: verdictText(x), word: x.verdict.word }]));
}
