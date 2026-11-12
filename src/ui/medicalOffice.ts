/**
 * The medical room: rushing a player back, long-term injured reserve, and what
 * happens around each sim (AI clubs use LTIR too, players come back, setbacks
 * come to light).
 */
import { useGm, capUsedFor, currentCap } from "./store.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { allPlayers } from "./league.ts";
import { currentDay, type Season } from "../engine/season/season.ts";
import type { Injury } from "../engine/season/injuries.ts";
import { canRush, aggravationChance, hurtPenalty, ltirLimit, ltirRelief, rangeLabel, typeOf, LTIR_DAYS, LTIR_GAMES, type LtirSpot } from "../engine/medical.ts";
import { saveSeason } from "./season/seasonSession.ts";
import { onLtir } from "../engine/minors.ts";

const fmt = (n: number) => `$${(n / 1e6).toFixed(2)}M`;
const active = (season: Season, id: number): Injury | undefined => { const i = season.injuries[id]; return i && i.returnDay > currentDay(season) ? i : undefined; };

/** Games a club plays from `from` (inclusive) up to `to` (exclusive). */
function gamesBetween(season: Season, team: string, from: number, to: number): number {
  return season.schedule.filter((g) => g.day >= from && g.day < to && (g.homeTri === team || g.awayTri === team)).length;
}

/** Can he go on LTIR now? The club goes by its own estimate: at least 24 days and 10 games out. */
export function ltirCheck(season: Season, id: number): { ok: boolean; why: string; relief: number; seasonEnding: boolean } {
  const gm = useGm.getState();
  const i = active(season, id);
  const p = allPlayers(gm).find((x) => x.id === id);
  const hit = p?.contract?.capHit ?? 0;
  if (!i || !p) return { ok: false, why: "He isn't hurt.", relief: 0, seasonEnding: false };
  if (gm.ltir?.[id]) return { ok: false, why: "He's already on LTIR.", relief: gm.ltir[id].relief, seasonEnding: gm.ltir[id].seasonEnding };
  if (onLtir(p)) return { ok: false, why: "He opened the season on LTIR: his cap hit is already relieved.", relief: hit, seasonEnding: p.injury === "OUT" };
  const today = currentDay(season);
  const expectedBack = i.day + (i.est?.[1] ?? i.returnDay - i.day);
  const seasonEnding = !!typeOf(i.type)?.seasonEnding || expectedBack > season.totalDays;
  const relief = ltirRelief(hit, ltirLimit(season.year, currentCap(gm)), seasonEnding);
  if (season.phase !== "regular") return { ok: false, why: "LTIR placements are for the regular season.", relief, seasonEnding };
  const days = expectedBack - i.day, games = gamesBetween(season, p.team, i.day, expectedBack); // his club now (he may have been traded since)
  if (days < LTIR_DAYS || games < LTIR_GAMES) return { ok: false, why: `He has to be expected out ${LTIR_DAYS} days and ${LTIR_GAMES} games (about ${Math.max(0, expectedBack - today)} more days on the trainer's estimate).`, relief, seasonEnding };
  return { ok: true, why: "", relief, seasonEnding };
}

/** Put him on LTIR: his cap hit is relieved (capped at the limit unless he's out for the season). */
export function placeOnLtir(season: Season, id: number): string | null {
  const c = ltirCheck(season, id);
  if (!c.ok) return c.why;
  const team = allPlayers(useGm.getState()).find((x) => x.id === id)!.team; // his club now, not when he was hurt
  useGm.getState().setLtir(id, { team, year: season.year, since: currentDay(season), relief: c.relief, seasonEnding: c.seasonEnding });
  return null;
}

/** Cap room he'd need to come off LTIR (0 if he fits). */
export function activationShortfall(id: number): number {
  const gm = useGm.getState();
  const spot = gm.ltir?.[id];
  if (!spot) return 0;
  const without = { ...gm.ltir }; delete without[id];
  const players = allPlayers({ ...gm, ltir: without });
  return Math.max(0, capUsedFor(spot.team, players, gm.assignments, gm.teamTri, gm.deadCap) - currentCap(gm));
}

/** Bring him off LTIR (he has to be healed, and you have to fit him under the cap). */
export function activateFromLtir(season: Season, id: number): string | null {
  const gm = useGm.getState();
  const spot = gm.ltir?.[id];
  if (!spot) return "He isn't on LTIR.";
  if (active(season, id)) return "He isn't healed yet.";
  if (spot.seasonEnding && season.phase !== "regular") return "A season-ending LTIR placement rules him out of the playoffs.";
  const short = activationShortfall(id);
  if (short > 0) return `You'd be ${fmt(short)} over the cap. Make room first.`;
  gm.setLtir(id, null);
  return null;
}

/** LTIR players who can't play: healed but not activated, or placed for the season (and so out of the playoffs). */
export function ltirOut(season: Season): number[] {
  const gm = useGm.getState();
  return Object.entries(gm.ltir ?? {}).filter(([id, s]) => s.year === season.year && (!active(season, +id) || (s.seasonEnding && season.phase !== "regular"))).map(([id]) => +id);
}

/** What rushing him back would mean, for the button and its warning. */
export function rushInfo(season: Season, id: number): { ok: boolean; why: string; penalty: number; risk: number } {
  const i = active(season, id);
  const today = currentDay(season);
  if (!i) return { ok: false, why: "He isn't hurt.", penalty: 0, risk: 0 };
  if (useGm.getState().ltir?.[id]) return { ok: false, why: "Take him off LTIR first (he'd have to fit under the cap).", penalty: 0, risk: 0 };
  if (!canRush(i, today)) return { ok: false, why: typeOf(i.type)?.seasonEnding ? "Nobody comes back early from this." : "Too soon: he's not a third of the way through his recovery.", penalty: 0, risk: 0 };
  const r = { since: today, until: i.returnDay, type: i.type, total: i.returnDay - i.day };
  return { ok: true, why: "", penalty: hurtPenalty(r, today), risk: aggravationChance(r, today, season.medical?.[i.team]?.aggravation ?? 1) };
}

/** Rush him back: available tonight, playing hurt until he'd have healed. */
export function rushBack(season: Season, id: number): string | null {
  const info = rushInfo(season, id);
  if (!info.ok) return info.why;
  const i = season.injuries[id];
  const today = currentDay(season);
  (season.rushed ??= {})[id] = { since: today, until: i.returnDay, type: i.type, total: i.returnDay - i.day };
  season.injuries[id] = { ...i, returnDay: today };
  saveSeason();
  return null;
}

/** Around each sim: AI clubs place and activate LTIR players; yours come back if they fit; setbacks come to light. */
export function afterMedical(season: Season) {
  const gm = useGm.getState();
  const you = gm.teamTri;
  const today = currentDay(season);
  const players = allPlayers(gm);
  const byId = new Map(players.map((p) => [p.id, p]));
  const msgs: InboxMessage[] = [];
  const at = season.phase === "regular" ? `Day ${today}` : "Playoffs";
  // stale placements from another season
  for (const [id, s] of Object.entries(gm.ltir ?? {})) if (s.year !== season.year) gm.setLtir(+id, null);
  // AI clubs: long injuries to real contracts go on LTIR; healed players come off
  if (season.phase === "regular") {
    for (const i of Object.values(season.injuries)) {
      const team = byId.get(i.playerId)?.team;
      if (!team || team === "FA" || team === you || i.returnDay <= today || useGm.getState().ltir?.[i.playerId]) continue;
      if ((byId.get(i.playerId)?.contract?.capHit ?? 0) < 1_500_000) continue;
      if (ltirCheck(season, i.playerId).ok) placeOnLtir(season, i.playerId);
    }
  }
  for (const [id, s] of Object.entries(useGm.getState().ltir ?? {})) {
    if (s.team === you || active(season, +id) || (s.seasonEnding && season.phase !== "regular")) continue;
    gm.setLtir(+id, null);
  }
  // yours: back from LTIR when healed, if he fits under the cap
  for (const [id, s] of Object.entries(useGm.getState().ltir ?? {})) {
    if (s.team !== you || active(season, +id) || (s.seasonEnding && season.phase !== "regular")) continue;
    const p = byId.get(+id);
    const err = activateFromLtir(season, +id);
    if (!err) msgs.push({ id: `ltir-back-${season.year}-${id}`, kind: "injury", year: season.year, when: at, tone: "good", read: false, title: `${p?.name ?? "A player"} comes off LTIR`, body: `He's healed and back on the cap. His ${fmt(s.relief)} of relief is gone.`, links: [{ label: "Medical room", view: "medical" }] });
    else msgs.push({ id: `ltir-stuck-${season.year}-${id}`, kind: "injury", year: season.year, when: at, tone: "warn", read: false, title: `${p?.name ?? "A player"} is healed but can't come off LTIR`, body: `${err} Until then he sits, and his cap relief stays.`, links: [{ label: "Medical room", view: "medical" }, { label: "Roster", view: "team" }] });
  }
  // setbacks to your players come to light when he'd have been back
  for (const i of Object.values(season.injuries)) {
    if (byId.get(i.playerId)?.team !== you || !i.setbackDay || i.setbackDay > today || i.returnDay <= today) continue;
    msgs.push({ id: `setback-${season.year}-${i.playerId}-${i.day}`, kind: "injury", year: season.year, when: `Day ${i.setbackDay}`, tone: "bad", read: false,
      title: `A setback for ${i.name}`, body: `${i.name}'s ${i.type} isn't healing as hoped. The trainer now has him out ${rangeLabel([Math.max(1, i.returnDay - today - 2), i.returnDay - today + 3])} more.`, links: [{ label: "Medical room", view: "medical" }] });
  }
  if (msgs.length) gm.postMessages(msgs);
}

/** The club's estimate of how long he's out, from today. */
export function estimateFromToday(i: Injury, today: number): string {
  if (i.setbackDay && i.setbackDay <= today) return rangeLabel([Math.max(1, i.returnDay - today - 2), i.returnDay - today + 3]);
  if (!i.est) return rangeLabel([Math.max(1, i.returnDay - today - 2), i.returnDay - today + 2]);
  const lo = Math.max(1, i.day + i.est[0] - today), hi = Math.max(lo + 1, i.day + i.est[1] - today);
  return rangeLabel([lo, hi]);
}
export type { LtirSpot };
