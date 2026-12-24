/** Your old trades, looked back at (engine/dealLookback.ts): what became of everything in them, and who's come out ahead. */
import { addLines, isPick, lineText, NO_LINE, production, verdictOf, type DealAsset, type DealVerdict, type Line } from "../engine/dealLookback.ts";
import { pickValue, playerTradeValue, valueOfPlayer } from "../engine/trades.ts";
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { ageDec31 } from "../engine/pipeline.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { tradablePickYear, type GmState, type YourTrade } from "./store.ts";
import { ord } from "../engine/rankings.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import type { Position } from "../engine/types.ts";

export interface LookLine {
  key: string; player?: { id: number; name: string }; label: string /* the pick, or who he was then */; picked?: string /* "used on" */;
  did: string; now: string; worth: number; // (what he's done since plus what he's worth now)
}
export interface LookBack { deal: YourTrade; n: number; when: string; you: string; got: LookLine[]; gave: LookLine[]; yours: number; theirs: number; then: { yours: number; theirs: number } | null; verdict: DealVerdict; partial: boolean }

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
export const pickWords = (id: string) => { const [tri, year, r] = id.split("-"); return `${short(tri)}’${short(tri).endsWith("s") ? "" : "s"} ${year} ${ord(Number(r.slice(1)))}-round pick`; };

export function lookBack(gm: GmState, season: Season | null): LookBack[] {
  const trades = gm.yourTrades ?? [];
  const people = new Map<number, LeaguePlayer>(allPlayers(gm).map((p) => [p.id, p]));
  const live = season && season.year === gm.seasonYear ? season : null;
  const next = tradablePickYear(gm), summer = !!(gm.draft || gm.fa);
  const nowAt = gm.seasonYear + (summer ? 1 : live ? Math.min(1, currentDay(live) / Math.max(1, live.totalDays)) : 0);

  /** What a player's done for a club since a deal: whole seasons after it, and what's left of the one it was made in. */
  const since = (id: number, club: string, t: { year: number; offseason: boolean }, i: number, base?: Line, sure = true): Line => {
    // (moved on in the middle of a season, in another of your trades: that season's stats are listed with his new club, so his part of them is what he had that day)
    const left = trades.slice(i + 1).flatMap((x) => (x.offseason ? [] : (x.team === club ? x.out : x.partner === club ? x.in : undefined)?.flatMap((a) => (!isPick(a) && a.id === id && a.base ? [{ year: x.year, line: a.base }] : [])) ?? []))[0];
    let sum: Line = NO_LINE; const rows = gm.careers[id] ?? [];
    const add = (year: number, team: string, line: Line) => {
      if (left && year === left.year && team !== club) { team = club; line = left.line; }
      if (left && year > left.year) return;
      if (year < t.year || team !== club || (year === t.year && !t.offseason && !sure)) return;
      sum = addLines(sum, year === t.year && !t.offseason && base ? addLines(line, base, -1) : line);
    };
    for (const r of rows) add(r[0], r[1], [r[2], r[3], r[4], r[11], r[12], r[8]]);
    const s = live?.playerStats[id];
    if (s && live && !rows.some((r) => r[0] === live.year)) add(live.year, s.team, [s.gp, s.g, s.a, s.saves, s.shotsAgainst, s.gWins]);
    return sum;
  };
  /** Where he is, and what he's worth to the club that got him. */
  const standing = (id: number, club: string, i: number, youGot: boolean): { now: string; worth: number } => {
    const p = people.get(id), pro = gm.pipeline?.players[id];
    if (p && p.team === club) return { now: "", worth: Math.max(0, valueOfPlayer(p)) };
    if (!p && pro && pro.team === club) return { now: `in ${youGot ? "your" : "their"} system`, worth: Math.max(0, playerTradeValue(pro.ovr, ageDec31(pro.born, gm.seasonYear), pro.pot)) };
    // traded on by you: he's worth what he was when he went (his return's in that deal)
    const on = youGot ? trades.slice(i + 1).find((x) => x.team === club && x.out?.some((a) => !isPick(a) && a.id === id)) : undefined;
    if (on) { const a = on.out!.find((x) => !isPick(x) && x.id === id)!; return { now: `traded on to the ${short(on.partner)}`, worth: Math.max(0, a.val) }; }
    if ((gm.retired ?? []).includes(id)) return { now: "retired", worth: 0 };
    const team = p?.team ?? pro?.team;
    return { now: team && teamByTri(team) ? `now with the ${short(team)}` : "gone from the league", worth: 0 };
  };
  const one = (a: DealAsset, club: string, t: YourTrade, i: number, youGot: boolean): LookLine => {
    if (!isPick(a)) {
      const l = since(a.id, club, t, i, a.base), s = standing(a.id, club, i, youGot);
      return { key: `p${a.id}`, player: { id: a.id, name: a.name }, label: `${a.pos}, ${a.age} at the time, ${a.ovr} OVR`, did: lineText(a.pos, l), now: s.now, worth: production(a.pos, l) + s.worth };
    }
    // the pick: used on somebody, swapped for a later one, or still to come
    let id = a.pick, r = gm.pickResults?.[id], label = pickWords(id) + (a.top ? `, top-${a.top} protected` : "");
    for (let k = 0; r && "instead" in r && k < 6; k++) { id = r.instead; r = gm.pickResults?.[id]; label += `; it was protected, so it became the ${id.split("-")[1]} first`; }
    const to = a.to ?? club;
    if (a.to) label += `, to the ${short(a.to)} for keeping salary`;
    if (r && "name" in r) {
      if (r.by !== to) return { key: id, player: { id: r.id, name: r.name }, label, picked: `${ord(r.overall)} overall`, did: `the ${short(r.by)} had the pick by then`, now: "", worth: youGot ? soldPick(id, club, i) : 0 };
      const l = since(r.id, to, { year: Number(id.split("-")[1]), offseason: true }, i), s = standing(r.id, to, i, youGot);
      return { key: id, player: { id: r.id, name: r.name }, label, picked: `${r.pos}, ${ord(r.overall)} overall`, did: l[0] ? lineText(r.pos, l) : "hasn’t played in the NHL yet", now: s.now, worth: production(r.pos, l) + s.worth };
    }
    const [tri, year, round] = id.split("-"), owner = gm.pickOwners[id] ?? tri;
    if (Number(year) < next) return { key: id, label, did: "used, but on whom wasn’t noted", now: "", worth: a.val };
    if (owner !== to) return { key: id, label, did: `not used yet; the ${short(owner)} have it now`, now: "", worth: youGot ? soldPick(id, club, i) : 0 };
    return { key: id, label, did: "not used yet", now: "", worth: pickValue(Number(round.slice(1)), undefined, Number(year) - next, gm.pickTop[id]) };
  };
  /** A pick you traded on before it was used: what it was worth then. */
  const soldPick = (id: string, club: string, i: number): number => trades.slice(i + 1).find((x) => x.team === club && x.out?.some((a) => isPick(a) && a.pick === id))?.out!.find((a) => isPick(a) && a.pick === id)?.val ?? 0;

  /** A deal from before the game kept the whole of it: the names are all there is, so the player's found by his. */
  const byName = new Map<string, LeaguePlayer | null>(); for (const p of people.values()) byName.set(p.name, byName.has(p.name) ? null : p);
  const old = (names: string[], picks: number, club: string, t: YourTrade, i: number, youGot: boolean): LookLine[] => [
    ...names.map((name): LookLine => {
      const p = byName.get(name); if (!p) return { key: name, label: "", player: undefined, did: `${name}: no longer in the league`, now: "", worth: 0 };
      const l = since(p.id, club, t, i, undefined, false), s = standing(p.id, club, i, youGot);
      return { key: `p${p.id}`, player: { id: p.id, name }, label: p.pos, did: l[0] ? lineText(p.pos as Position, l) : "no games counted yet", now: s.now, worth: production(p.pos as Position, l) + s.worth };
    }),
    ...(picks ? [{ key: "picks", label: picks === 1 ? "A draft pick" : `${picks} draft picks`, did: picks === 1 ? "which one wasn’t noted back then" : "which ones weren’t noted back then", now: "", worth: 0 }] : []),
  ];

  return trades.map((t, i): LookBack => {
    const you = t.team ?? gm.teamTri ?? "", full = !!t.in && !!t.out;
    const got = full ? t.in!.map((a) => one(a, you, t, i, true)) : old(t.received, t.picksReceived, you, t, i, true);
    const gave = full ? t.out!.map((a) => one(a, t.partner, t, i, false)) : old(t.sent, t.picksSent, t.partner, t, i, false);
    const sum = (x: LookLine[]) => x.reduce((n, l) => n + l.worth, 0), val = (x: DealAsset[]) => x.reduce((n, a) => n + Math.max(0, a.val), 0);
    const yours = sum(got), theirs = sum(gave), made = t.year + (t.offseason || t.day == null || !live ? (t.offseason ? 0 : 0.5) : Math.min(1, t.day / Math.max(1, live.totalDays)));
    return {
      deal: t, n: i, you, got, gave, yours, theirs, when: t.offseason ? `Summer ${t.year}` : t.day != null ? fmtDay(t.year, t.day, true) + `, ${t.year}–${String((t.year + 1) % 100).padStart(2, "0")}` : `${t.year}–${String((t.year + 1) % 100).padStart(2, "0")}`,
      then: full ? { yours: val(t.in!), theirs: val(t.out!) } : null, verdict: verdictOf(yours, theirs, nowAt - made), partial: !full,
    };
  }).reverse();
}

/** The verdict, in words. */
export function verdictText(x: LookBack): string {
  const them = `the ${short(x.deal.partner)}`, { word, early } = x.verdict;
  const say = word === "won" ? "You won this one" : word === "ahead" ? "You’re ahead" : word === "even" ? "About even" : word === "behind" ? `${them.replace(/^t/, "T")} are ahead` : `${them.replace(/^t/, "T")} won this one`;
  return early ? (word === "even" ? "Early days: about even" : `Early days: ${word === "won" || word === "ahead" ? "you’re ahead" : `${them} are ahead`}`) : say;
}
