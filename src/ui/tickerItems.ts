/**
 * What runs along the bottom of the screen (Ticker.tsx): the last scores, the league's leaders, the news, tonight's
 * games, the standings, your club, streaks, trades and injuries; in the playoffs the series, and in the summer the draft.
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { compareRecords, rank } from "../engine/season/standings.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { ord } from "../engine/rankings.ts";
import { formatCap } from "../engine/contracts.ts";
import type { SeasonPlayerStat } from "../engine/season/types.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import { capUsedFor, currentCap, type GmState } from "./store.ts";
import type { View } from "./nav.ts";

/** Where a click takes you. */
export type TickerGo = { view: View } | { club: string } | { player: number };
/** Words, a club's crest, or words that stand out. */
export type Bit = string | { logo: string } | { b: string };
export interface TickerItem { key: string; bits: Bit[]; go: TickerGo; yours?: boolean }
export interface TickerPart { name: string; items: TickerItem[] }

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const pct = (s: SeasonPlayerStat) => (s.shotsAgainst ? s.saves / s.shotsAgainst : 0);
const ROUND = ["First round", "Second round", "Conference final", "Stanley Cup Final"];

export function tickerParts(gm: GmState, season: Season | null): TickerPart[] {
  const you = gm.teamTri ?? "", parts: TickerPart[] = [], summer = !!(gm.draft || gm.fa);
  const add = (name: string, items: TickerItem[]) => { if (items.length) parts.push({ name, items }); };
  const s = season && season.year === gm.seasonYear ? season : null, on = s && !summer ? s : null;

  if (on) {
    const po = on.playoffs;
    if (po && on.phase !== "regular") {
      if (po.champion) add("Stanley Cup", [{ key: "cup", bits: [{ logo: po.champion }, { b: `The ${short(po.champion)} win the Stanley Cup` }], go: { club: po.champion } }]);
      const round = po.rounds[po.currentRound] ?? po.rounds[po.rounds.length - 1] ?? [];
      add(ROUND[Math.min(3, po.rounds.length - 1)], round.map((x): TickerItem => {
        const [hi, lo] = [x.highWins, x.lowWins], lead = hi >= lo ? x.high : x.low, g = x.games.at(-1);
        const say = x.winner ? `${short(x.winner)} win it ${Math.max(hi, lo)}–${Math.min(hi, lo)}` : hi + lo === 0 ? "starts tonight" : hi === lo ? `tied ${hi}–${lo}` : `${short(lead)} lead ${Math.max(hi, lo)}–${Math.min(hi, lo)}`;
        return { key: `s${x.high}${x.low}`, bits: [{ logo: x.high }, { b: x.high }, "v", { logo: x.low }, { b: x.low }, say, ...(g && !x.winner ? [`(last: ${g.winner} ${Math.max(g.homeGoals, g.awayGoals)}–${Math.min(g.homeGoals, g.awayGoals)}${g.endedIn === "OT" ? " in overtime" : ""})`] : [])], go: { view: "season" }, yours: x.high === you || x.low === you };
      }));
    }
    // the last night that's been played, yours first
    const at = Math.min(on.nextGame, on.schedule.length) - 1, lastDay = on.schedule[at]?.day;
    if (on.phase === "regular" && lastDay != null) add(`Scores, ${fmtDay(on.year, lastDay, true)}`, on.schedule.slice(Math.max(0, at - 20), on.nextGame).filter((g) => g.day === lastDay && g.result).map((g): TickerItem => {
      const r = g.result!, home = r.winner === g.homeTri, side = (tri: string, n: number, won: boolean): Bit[] => [{ logo: tri }, won ? { b: `${tri} ${n}` } : `${tri} ${n}`];
      return { key: `g${g.id}`, bits: [...side(g.awayTri, r.awayGoals, !home), ...side(g.homeTri, r.homeGoals, home), ...(r.endedIn === "REG" ? [] : [r.endedIn])], go: g.homeTri === you || g.awayTri === you ? { view: "schedule" } : { club: r.winner }, yours: g.homeTri === you || g.awayTri === you };
    }).sort((a, b) => Number(!!b.yours) - Number(!!a.yours)));

    // the leaders
    const stats = Object.values(on.phase === "regular" ? on.playerStats : Object.keys(on.playoffStats).length ? on.playoffStats : on.playerStats), games = Math.max(...Object.values(on.records).map((r) => r.gp), 1);
    const few = on.phase === "regular" ? Math.max(3, games * 0.35) : 3;
    const top = (list: SeasonPlayerStat[], by: (x: SeasonPlayerStat) => number, say: (x: SeasonPlayerStat) => string, n: number, what: string): TickerItem[] =>
      [...list].filter((x) => by(x) > 0).sort((a, b) => by(b) - by(a) || a.gp - b.gp).slice(0, n).map((x, i) => ({ key: `${what}${x.id}`, bits: [...(i === 0 ? [`${what}:`] : []), { logo: x.team }, { b: x.name }, say(x)], go: { player: x.id }, yours: x.team === you }));
    const sk = stats.filter((x) => x.pos !== "G"), go = stats.filter((x) => x.pos === "G");
    if (stats.length) add(on.phase === "regular" ? "Leaders" : "Playoff leaders", [
      ...top(sk, (x) => x.p, (x) => `${x.p}`, 5, "Points"), ...top(sk, (x) => x.g, (x) => `${x.g}`, 3, "Goals"), ...top(sk, (x) => x.a, (x) => `${x.a}`, 3, "Assists"),
      ...top(go, (x) => x.gWins, (x) => `${x.gWins}`, 3, "Wins"), ...top(go.filter((x) => x.gp >= few), pct, (x) => pct(x).toFixed(3).replace(/^0/, ""), 3, "Save percentage"),
    ]);
  }

  // the news, newest first (your own club's stories marked)
  const seen = new Set<string>();
  add("News", gm.news.filter((x) => x.year >= gm.seasonYear - (summer ? 0 : 1) && !seen.has(x.title) && seen.add(x.title)).slice(0, 8).map((x) => ({ key: `n${x.id}`, bits: [...(x.teams.length === 1 ? [{ logo: x.teams[0] }] : []), x.title], go: { view: "news" as View }, yours: x.teams.includes(you) })));

  if (on && on.phase === "regular") {
    const day = currentDay(on), tonight = on.schedule.slice(on.nextGame, on.nextGame + 20).filter((g) => g.day === day && !g.result);
    const rec = (tri: string) => { const r = on.records[tri]; return `${r.w}–${r.l}–${r.otl}`; };
    add(`Next up, ${fmtDay(on.year, day, true)}`, tonight.sort((a, b) => Number(b.homeTri === you || b.awayTri === you) - Number(a.homeTri === you || a.awayTri === you)).map((g) => ({ key: `t${g.id}`, bits: [{ logo: g.awayTri }, { b: g.awayTri }, rec(g.awayTri), "at", { logo: g.homeTri }, { b: g.homeTri }, rec(g.homeTri)], go: g.homeTri === you || g.awayTri === you ? { view: "schedule" as View } : { club: g.homeTri }, yours: g.homeTri === you || g.awayTri === you })));

    const recs = Object.values(on.records);
    if (recs.some((r) => r.gp > 0)) {
      const divs = [...new Set(LEAGUE.teams.map((t) => t.division))];
      add("Standings", divs.map((d) => {
        const three = rank(LEAGUE.teams.filter((t) => t.division === d).map((t) => t.tri), on.records).slice(0, 3);
        return { key: `d${d}`, bits: [`${d}:`, ...three.flatMap((t, i): Bit[] => [{ logo: t }, { b: `${i + 1}. ${short(t)}` }, `${on.records[t].pts}${i < 2 ? "," : ""}`])], go: { view: "season" as View }, yours: three.includes(you) };
      }));
      // hot and cold
      const runs = recs.filter((r) => Math.abs(r.streak) >= 4).sort((a, b) => Math.abs(b.streak) - Math.abs(a.streak) || compareRecords(a, b)).slice(0, 6);
      add("Streaks", runs.map((r) => ({ key: `k${r.tri}`, bits: [{ logo: r.tri }, { b: short(r.tri) }, r.streak > 0 ? `have won ${r.streak} in a row` : `have lost ${-r.streak} in a row`], go: { club: r.tri }, yours: r.tri === you })));
    }
  }

  // your club
  if (you) {
    const mine: TickerItem[] = [], people = allPlayers(gm), room = currentCap(gm) - capUsedFor(you, people, gm.assignments, you, gm.deadCap);
    if (on) {
      const r = on.records[you], div = teamByTri(you)?.division, place = rank(LEAGUE.teams.filter((t) => t.division === div).map((t) => t.tri), on.records).indexOf(you) + 1;
      if (r?.gp) mine.push({ key: "me", bits: [{ logo: you }, { b: `${r.w}–${r.l}–${r.otl}` }, `${r.pts} points, ${ord(place)} in the ${div}`], go: { view: "season" } });
      const best = Object.values(on.playerStats).filter((x) => x.team === you && x.pos !== "G").sort((a, b) => b.p - a.p)[0];
      if (best?.p) mine.push({ key: "best", bits: ["Leading scorer:", { b: best.name }, `${best.g} goal${best.g === 1 ? "" : "s"}, ${best.a} assist${best.a === 1 ? "" : "s"}`], go: { player: best.id } });
    }
    mine.push({ key: "cap", bits: [room >= 0 ? "Cap space:" : "Over the cap by", { b: formatCap(Math.abs(room)) }], go: { view: "team" } });
    if (gm.tradeOffers.length) mine.push({ key: "offers", bits: [{ b: `${gm.tradeOffers.length} trade offer${gm.tradeOffers.length === 1 ? "" : "s"}` }, "waiting for an answer"], go: { view: "trades" } });
    add(short(you), mine.map((x) => ({ ...x, yours: true })));
  }

  if (on) {
    const day = currentDay(on);
    add("Injuries", (on.injuryLog ?? []).filter((i) => i.returnDay > day && day - i.day <= 21).sort((a, b) => b.day - a.day).slice(0, 5).map((i) => { const left = i.returnDay - day, wk = Math.round(left / 7); return { key: `i${i.playerId}${i.day}`, bits: [{ logo: i.team }, { b: i.name }, i.returnDay > on.totalDays ? "out for the season" : wk < 1 ? "back within the week" : `out ${wk} more week${wk === 1 ? "" : "s"}`], go: { player: i.playerId }, yours: i.team === you }; }));
  }
  const d = gm.draft;
  if (d?.picks.length) add(`${d.year} draft`, d.picks.slice(-10).reverse().map((p) => ({ key: `p${p.overall}`, bits: [`${ord(p.overall)}:`, { logo: p.team }, { b: p.playerName }], go: { view: "draft" as View }, yours: p.team === you })));
  add("Trades", gm.transactions.filter((t) => t.year === gm.seasonYear).slice(-5).reverse().map((t, i) => ({ key: `x${t.year}${t.day}${i}`, bits: [{ logo: t.teams[0] }, { logo: t.teams[1] }, t.text], go: { view: (on ? "season" : "news") as View }, yours: t.teams.includes(you) })));
  return parts;
}
