/**
 * Glue between the marquee events (engine/marquee.ts) and the live season:
 * each season's events are chosen when it's made (a club whose GM bid to host
 * is likelier to get a game), your inbox hears about them on opening night,
 * the news previews each one a few days out with the forecast, and afterwards
 * covers the result, the crowd and the weather. Your players get a lift from
 * playing in one (more for a win) and the fans love hosting one.
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay, marqueeOf } from "../engine/season/season.ts";
import type { ScheduledGame } from "../engine/season/types.ts";
import { marqueeGames, weatherFor, weatherLine, skyWords, crowdFor, iceWord, KIND_NAME, type MarqueeGame } from "../engine/marquee.ts";
import { nationOf } from "../engine/intl.ts";
import { heatOf, FRESH_RIVALRY } from "../engine/rivalry.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { NATIONS } from "./prospectOffice.ts";
import { useGm, type MoodBoost, type Headline, type NewsItem } from "./store.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { stadiumForUnity } from "../engine/stadiums.ts";

type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const full = (tri: string) => teamByTri(tri)?.name ?? tri;
const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const n = (x: number) => x.toLocaleString("en-US");

/** Morale lift for your players from playing in one, and for how long. */
export const MARQUEE_LIFT = { played: 3, won: 2, days: 14 };
/** What hosting one (or playing in one) does for the fans. */
export const MARQUEE_FANS = { host: 3, played: 1.5 };

/** A season's events, chosen as the season is made: your bid to host counts, rivals meet outdoors, the Global Series goes where a club's players are from. */
export function eventsFor(year: number): MarqueeGame[] {
  const gm = useGm.getState();
  const players = poolOf(gm);
  const count = new Map<string, number>();
  for (const p of players) if (p.team) { const k = `${p.team}:${nationOf(p.id, NATIONS)}`; count.set(k, (count.get(k) ?? 0) + 1); }
  const riv = gm.rivalry ?? FRESH_RIVALRY;
  const rival = (tri: string) => {
    const best = LEAGUE.teams.filter((t) => t.tri !== tri).map((t) => ({ t: t.tri, h: heatOf(riv, tri, t.tri) })).sort((a, b) => b.h - a.h)[0];
    return best && best.h >= 55 ? best.t : null;
  };
  return marqueeGames(year, LEAGUE.teams, {
    bids: gm.teamTri && gm.outdoorBid === year ? [gm.teamTri] : [],
    nationCount: (tri, nation) => count.get(`${tri}:${nation}`) ?? 0,
    rival,
  });
}

/** The marquee event for a scheduled game, with its weather and crowd. */
export function marqueeInfo(season: Season, game: ScheduledGame) {
  const m = marqueeOf(season, game);
  if (!m) return null;
  const w = weatherFor(m, season.seed);
  return { event: m, weather: w, line: weatherLine(m, w), crowd: crowdFor(m, season.seed) };
}

/** The stadium an outdoor game's in, as the 3D view builds it. */
export function outdoorOf(season: Season, game: ScheduledGame) {
  const m = marqueeOf(season, game);
  return m?.outdoor ? stadiumForUnity(m, weatherFor(m, season.seed), season.year) : undefined;
}

/** Bid to host an outdoor game next season (or withdraw the bid). */
export function bidToHost(on: boolean) {
  const gm = useGm.getState();
  gm.setOutdoorBid(on ? gm.seasonYear + 1 : null);
}

/** After a sim: announce the season's events, preview each a few days out, cover each once it's played. */
export function afterMarquee(season: Season) {
  const gm = useGm.getState();
  const you = gm.teamTri;
  const events = season.marquee ?? [];
  if (!you || season.year !== gm.seasonYear || !events.length) return;
  const y = season.year;
  const day = season.phase === "regular" ? currentDay(season) : season.totalDays;
  const flags = new Set(gm.storyFlags ?? []);
  const fresh: string[] = [];
  const flag = (f: string) => { if (flags.has(f)) return false; flags.add(f); fresh.push(f); return true; };
  const msgs: Omit<InboxMessage, "read">[] = [];
  const news: NewsItem[] = [];
  const heads: Headline[] = [];
  const boosts: MoodBoost[] = [];
  let fans = 0;
  const when = (d: number) => fmtDay(y, d, true);
  const vs = (e: MarqueeGame) => (e.kind === "global" ? `${full(e.away)} vs. ${full(e.home)}` : `${full(e.away)} at ${full(e.home)}`);

  // opening night: the season's slate, and a note if you're in one
  if (flag(`mq-slate-${y}`)) {
    const mine = events.filter((e) => e.home === you || e.away === you);
    msgs.push({
      id: `mq-slate-${y}`, kind: "league", year: y, when: `Day ${Math.max(1, day)}`, tone: mine.length ? "good" : undefined,
      title: mine.length ? `You’re in the ${mine[0].name}${mine[0].kind === "global" ? ` in ${mine[0].city}` : ""}` : "This season’s outdoor games and Global Series",
      body: events.map((e) => `${e.name}${e.kind === "global" ? ` (${e.city})` : ""}: ${vs(e)}, ${when(e.day)}, ${e.venue}${e.kind !== "global" ? `, ${e.city}` : ""}.`).join(" ")
        + (mine.length ? (mine[0].kind === "global" ? ` Your club flies over a couple of days early and is back a couple of days after.` : ` Your club practises at the stadium the day before; the players are looking forward to it.`) : ""),
      links: [{ label: "Schedule", view: "schedule" }],
    });
  }

  for (const e of events) {
    const g = season.schedule.find((x) => x.day === e.day && x.homeTri === e.home && x.awayTri === e.away);
    if (!g) continue;
    const w = weatherFor(e, season.seed);
    const mine = e.home === you || e.away === you;
    // a few days out: the preview and the forecast
    if (!g.result && day >= e.day - 3 && day <= e.day && flag(`mq-pre-${e.id}`)) {
      news.push({
        id: `n-${y}-mq-pre-${e.id}`, year: y, when: `Day ${Math.max(1, day)}`, cat: "event", weight: mine ? 3 : 2, teams: [e.home, e.away],
        title: `${e.name}: ${vs(e)} on ${when(e.day)}`,
        body: e.outdoor
          ? `${e.venue} in ${e.city} is set for the ${e.name}, with about ${n(e.capacity)} expected${e.roof ? " and the roof closed" : ""}. ${e.roof ? "" : `The forecast: ${w.temp}°C ${skyWords(w)}. `}Both clubs will wear special jerseys for the occasion.`
          : `The ${full(e.home)} and ${full(e.away)} play in ${e.city} at ${e.venue}, the NHL’s regular season in Europe. Both clubs arrived a couple of days early to shake off the travel.`,
      });
    }
    if (!g.result || !flag(`mq-post-${e.id}`)) continue;
    const r = g.result;
    const winner = r.winner, loser = winner === e.home ? e.away : e.home;
    const wg = Math.max(r.homeGoals, r.awayGoals), lg = Math.min(r.homeGoals, r.awayGoals);
    const crowd = crowdFor(e, season.seed);
    const ot = r.endedIn === "OT" ? " in overtime" : r.endedIn === "SO" ? " in a shootout" : "";
    const scene = e.outdoor && !e.roof ? ` It was ${weatherLine(e, w)}, and the ice was ${iceWord(w.ice[2])} by the third period.` : "";
    const text = `The ${short(winner)} beat the ${short(loser)} ${wg}-${lg}${ot} in the ${e.name}${e.kind === "global" ? ` in ${e.city}` : ""}`;
    news.push({
      id: `n-${y}-mq-post-${e.id}`, year: y, when: `Day ${Math.max(1, e.day)}`, cat: "event", weight: mine ? 4 : 3, teams: [e.home, e.away],
      title: text,
      body: `${text}, in front of ${n(crowd)} at ${e.venue}.${scene}`,
    });
    heads.push({ id: `h-mq-${e.id}`, year: y, when: `Day ${Math.max(1, e.day)}`, text, tone: mine ? (winner === you ? "good" : "bad") : undefined, source: "game" });
    if (!mine) continue;
    const won = winner === you;
    const ids = poolOf(gm).filter((p) => p.team === you).map((p) => p.id);
    boosts.push({ year: y, until: e.day + MARQUEE_LIFT.days, label: won ? `Won the ${e.name}` : `Played in the ${e.name}`, ids: Object.fromEntries(ids.map((id) => [id, MARQUEE_LIFT.played + (won ? MARQUEE_LIFT.won : 0)])) });
    fans += e.home === you && e.kind !== "global" ? MARQUEE_FANS.host : MARQUEE_FANS.played;
    msgs.push({
      id: `mq-post-${e.id}`, kind: "season", year: y, when: `Day ${Math.max(1, e.day)}`, tone: won ? "good" : undefined,
      title: won ? `${KIND_NAME[e.kind]} win` : `${KIND_NAME[e.kind]}: a loss, but a day to remember`,
      body: `${text}, in front of ${n(crowd)}.${scene} The players will be talking about it for a while${won ? ", all the more after the win" : ""}${e.home === you && e.kind !== "global" ? ", and the fans loved having it at home" : ""}.`,
      links: [{ label: "Box score", view: "schedule" }],
    });
  }

  if (fresh.length) useGm.getState().addStoryFlags(fresh);
  if (boosts.length) { useGm.getState().rollPress(y); useGm.getState().addBoosts(boosts); } // a new season's press state first, so the lift isn't cleared with last season's
  if (fans) { const f = useGm.getState().fans; useGm.getState().setFans((f.year === y ? f.value : 55) + fans, f.year === y ? f.day : 0, y); }
  if (heads.length) useGm.getState().pushHeadlines(heads);
  if (news.length) useGm.getState().postNews(news);
  if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false })));
}
