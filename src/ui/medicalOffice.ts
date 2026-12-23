/**
 * The medical room: rushing a player back, injured reserve, and what happens
 * around each sim (AI clubs use LTIR too, players come back, setbacks come to
 * light). A player out a week or more goes on IR by himself and stops counting
 * toward the 23; LTIR also takes his cap hit off the books, until he's healed.
 * He comes back once his club fits him under the cap: until then he sits.
 */
import { count } from "../engine/words.ts";
import { useGm, currentCap } from "./store.ts";
import type { InboxMessage } from "./inboxTypes.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { currentDay, type Season } from "../engine/season/season.ts";
import type { Injury } from "../engine/season/injuries.ts";
import { canRush, aggravationChance, hurtPenalty, ltirLimit, ltirRelief, rangeLabel, typeOf, LTIR_DAYS, LTIR_GAMES, type LtirSpot } from "../engine/medical.ts";
import { saveSeason } from "./season/seasonSession.ts";
import { onLtir, minorsSet } from "../engine/minors.ts";
import { shortfallWith } from "./rosterRoom.ts";
import { stancesNow, tradeAway } from "./deskOffice.ts";
import { valueOfPlayer } from "../engine/trades.ts";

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
  if (!i || !p) return { ok: false, why: "He isn’t hurt.", relief: 0, seasonEnding: false };
  if (gm.ltir?.[id]) return { ok: false, why: "He’s already on LTIR.", relief: gm.ltir[id].relief, seasonEnding: gm.ltir[id].seasonEnding };
  if (onLtir(p)) return { ok: false, why: "He opened the season on LTIR: his cap hit is already relieved.", relief: hit, seasonEnding: p.injury === "OUT" };
  const today = currentDay(season);
  const expectedBack = i.day + (i.est?.[1] ?? i.returnDay - i.day);
  const seasonEnding = !!typeOf(i.type)?.seasonEnding || expectedBack > season.totalDays;
  const relief = ltirRelief(hit, ltirLimit(season.year, currentCap(gm)), seasonEnding);
  if (season.phase !== "regular") return { ok: false, why: "LTIR placements are for the regular season.", relief, seasonEnding };
  const days = expectedBack - i.day, games = gamesBetween(season, p.team, i.day, expectedBack); // his club now (he may have been traded since)
  if (days < LTIR_DAYS || games < LTIR_GAMES) return { ok: false, why: `He has to be expected out ${LTIR_DAYS} days and ${LTIR_GAMES} games (about ${count(Math.max(0, expectedBack - today), "more day")} on the trainer’s estimate).`, relief, seasonEnding };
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
export const activationShortfall = (id: number): number => shortfallWith(useGm.getState(), id);

const IR_DAYS = 7; // out a week or more: injured reserve
const nameOf = (tri: string) => teamByTri(tri)?.name ?? tri;

/** An AI club makes cap room for a healed player: it trades away the least of its contracts that covers it. */
function tradeForRoom(season: Season, tri: string, back: { id: number; name: string }): boolean {
  const gm = useGm.getState(), today = currentDay(season);
  if (season.phase !== "regular" || (gm.tradeDeadline.passed && gm.tradeDeadline.year === season.year)) return false;
  const need = shortfallWith(gm, back.id), rooms = stancesNow(gm, season).filter((s) => s.tri !== tri && s.tri !== gm.teamTri);
  const chips = allPlayers(gm).filter((p) => p.team === tri && p.id !== back.id && p.pos !== "G" && !p.injury && p.ltirRelief == null && !active(season, p.id) && !gm.holdouts?.[p.id]
    && p.contract && !p.contract.unsigned && p.contract.clause !== "NMC" && p.contract.capHit >= need + 1_000_000) // (someone cheap comes up in his place)
    .sort((a, b) => Number(a.contract!.capHit > need + 3_000_000) - Number(b.contract!.capHit > need + 3_000_000) || valueOfPlayer(a) - valueOfPlayer(b)).slice(0, 4); // no more salary than it has to
  for (const p of chips) {
    const buyers = rooms.filter((s) => s.room >= p.contract!.capHit + 500_000).map((s) => s.tri);
    const d = buyers.length ? tradeAway(season, p.id, buyers) : null;
    if (!d) continue;
    useGm.getState().postNews([{ id: `n-caproom-${season.year}-${p.id}-${today}`, year: season.year, when: `Day ${today}`, cat: "move", weight: 2, teams: [d.buyer, d.seller], players: [p.id],
      title: `${nameOf(d.seller)} send ${p.name} to the ${nameOf(d.buyer)}`, body: `With ${back.name} healthy again, the ${nameOf(d.seller)} had to clear cap room. ${p.name} (${fmt(p.contract!.capHit)}) goes to the ${nameOf(d.buyer)}.` }]);
    if (activationShortfall(back.id) <= 0) return true;
  }
  return false;
}

/**
 * Bring the injured reserve lists up to date (before and after every sim): new long absences go on, healed players come
 * off, LTIR players only once they fit under the cap (in the playoffs there's none to fit under). Returns your players
 * back from LTIR, and those healed with no room for them.
 */
export function syncReserve(season: Season): { back: { id: number; relief: number }[]; stuck: number[] } {
  const back: { id: number; relief: number }[] = [], stuck: number[] = [];
  let gm = useGm.getState();
  const you = gm.teamTri, today = currentDay(season), regular = season.phase === "regular";
  if (season.year !== gm.seasonYear || season.phase === "complete" || gm.draft || gm.fa) return { back, stuck };
  const players = allPlayers(gm), byId = new Map(players.map((p) => [p.id, p]));
  for (const p of players) {
    if (!p.injury || active(season, p.id) || (p.injury === "OUT" && !regular)) continue;
    // hurt when the league began, on LTIR since: the same rules as anyone placed there later
    if (onLtir(p) && !gm.ltir?.[p.id] && p.team && p.team !== "FA") gm.setLtir(p.id, { team: p.team, year: season.year, since: 0, relief: p.contract?.capHit ?? 0, seasonEnding: false });
    gm.setReserve(p.id, false);
  }
  for (const [key, spot] of Object.entries(useGm.getState().ltir ?? {})) {
    const id = +key, p = byId.get(id);
    if (spot.year !== season.year || !p?.team || p.team === "FA") { gm.setLtir(id, null); continue; }
    if (spot.team !== p.team) gm.setLtir(id, { ...spot, team: p.team }); // traded while he was out
    if (active(season, id) || (spot.seasonEnding && !regular)) continue;
    let fits = !regular || activationShortfall(id) <= 0;
    if (!fits && p.team !== you && (spot.tried == null || today - spot.tried >= 7)) {
      gm.setLtir(id, { ...spot, team: p.team, tried: today });
      fits = tradeForRoom(season, p.team, p);
    }
    if (fits) { gm.setLtir(id, null); if (p.team === you) back.push({ id, relief: spot.relief }); }
    else if (p.team === you) stuck.push(id);
  }
  gm = useGm.getState();
  const fresh = Object.values(season.injuries).filter((i) => { const p = byId.get(i.playerId); return i.returnDay > today && !!p?.team && p.team !== "FA" && !p.injury && (i.est?.[1] ?? i.returnDay - i.day) >= IR_DAYS; });
  if (fresh.length) {
    const minors = minorsSet(players, gm.assignments, you);
    for (const i of fresh) if (!minors.has(i.playerId)) gm.setReserve(i.playerId, true);
  }
  return { back, stuck };
}

/** Your LTIR players due back within a week with no cap room for them. */
export function backSoon(season: Season): { id: number; name: string; over: number; days: number }[] {
  const gm = useGm.getState(), today = currentDay(season);
  if (season.phase !== "regular") return [];
  return allPlayers(gm).filter((p) => p.team === gm.teamTri && (onLtir(p) || p.ltirRelief != null)).flatMap((p) => {
    const i = active(season, p.id), days = i ? i.returnDay - today : 0;
    const over = i && days <= 7 ? activationShortfall(p.id) : 0;
    return over > 0 ? [{ id: p.id, name: p.name, over, days }] : [];
  });
}

/** Bring him off LTIR (he has to be healed, and you have to fit him under the cap). */
export function activateFromLtir(season: Season, id: number): string | null {
  const gm = useGm.getState();
  const spot = gm.ltir?.[id];
  if (!spot) return "He isn’t on LTIR.";
  if (active(season, id)) return "He isn’t healed yet.";
  if (spot.seasonEnding && season.phase !== "regular") return "A season-ending LTIR placement rules him out of the playoffs.";
  const short = season.phase === "regular" ? activationShortfall(id) : 0;
  if (short > 0) return `You’d be ${fmt(short)} over the cap. Make room first.`;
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
  if (!i) return { ok: false, why: "He isn’t hurt.", penalty: 0, risk: 0 };
  if (useGm.getState().ltir?.[id]) return { ok: false, why: "Take him off LTIR first (he’d have to fit under the cap).", penalty: 0, risk: 0 };
  if (!canRush(i, today)) return { ok: false, why: typeOf(i.type)?.seasonEnding ? "Nobody comes back early from this." : "Too soon: he’s not a third of the way through his recovery.", penalty: 0, risk: 0 };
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
  if (useGm.getState().playerMods[id]?.ir) useGm.getState().setReserve(id, false);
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
  // healed players come off injured reserve, new long absences go on it
  const { back, stuck } = syncReserve(season);
  // AI clubs: long injuries to real contracts go on LTIR
  if (season.phase === "regular") {
    for (const i of Object.values(season.injuries)) {
      const team = byId.get(i.playerId)?.team;
      if (!team || team === "FA" || team === you || onLtir(byId.get(i.playerId)!) || i.returnDay <= today || useGm.getState().ltir?.[i.playerId]) continue;
      if ((byId.get(i.playerId)?.contract?.capHit ?? 0) < 1_500_000) continue;
      if (ltirCheck(season, i.playerId).ok) placeOnLtir(season, i.playerId);
    }
  }
  // yours: back from LTIR when healed, if he fits under the cap
  const links = [{ label: "Medical room", view: "medical" as const }, { label: "Roster", view: "team" as const }];
  for (const { id, relief } of back) { const p = byId.get(id); msgs.push({ id: `ltir-back-${season.year}-${id}`, kind: "injury", year: season.year, when: at, tone: "good", read: false, title: `${p?.name ?? "A player"} comes off LTIR`, body: `He’s healed and back on the cap. His ${fmt(relief)} of relief is gone.`, links: [{ label: "Medical room", view: "medical" }] }); }
  for (const id of stuck) { const p = byId.get(id); msgs.push({ id: `ltir-stuck-${season.year}-${id}`, kind: "injury", year: season.year, when: at, tone: "warn", read: false, title: `${p?.name ?? "A player"} is healed but can’t come off LTIR`, body: `You’d be ${fmt(activationShortfall(id))} over the cap with him back. Make room for him: until then he sits, and his cap relief stays.`, links }); }
  // and a week's notice before it comes to that
  for (const x of backSoon(season)) msgs.push({ id: `ltir-soon-${season.year}-${x.id}`, kind: "injury", year: season.year, when: at, tone: "warn", read: false, title: `${x.name} is nearly back, and you have no room for him`,
    body: `He should be healthy in about ${x.days <= 1 ? "a day" : x.days === 7 ? "a week" : `${x.days} days`}. His cap relief ends then, and you’d be ${fmt(x.over)} over. Make room now, or he stays on LTIR and can’t play.`, links });
  // setbacks to your players come to light when he'd have been back
  for (const i of Object.values(season.injuries)) {
    if (byId.get(i.playerId)?.team !== you || !i.setbackDay || i.setbackDay > today || i.returnDay <= today) continue;
    msgs.push({ id: `setback-${season.year}-${i.playerId}-${i.day}`, kind: "injury", year: season.year, when: `Day ${i.setbackDay}`, tone: "bad", read: false,
      title: `A setback for ${i.name}`, body: `${i.name}'s ${i.type} isn’t healing as hoped. The trainer now has him out ${rangeLabel([Math.max(1, i.returnDay - today - 2), i.returnDay - today + 3])} more.`, links: [{ label: "Medical room", view: "medical" }] });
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
/** How long he's out, to go beside his name ("out 8 to 9 weeks"), or null if he's healthy or the season's over. */
export function outFor(season: Season | null, id: number): string | null {
  const gm = useGm.getState(), i = season && season.year === gm.seasonYear && season.phase !== "complete" && !gm.draft && !gm.fa ? active(season, id) : undefined;
  if (!i) return null;
  if (i.severity === "season-ending" || typeOf(i.type)?.seasonEnding) return "out for the season";
  const est = estimateFromToday(i, currentDay(season!));
  return est === "Day-to-day" ? "hurt, day to day" : `out ${est.replace(/(\d)-(\d)/, "$1 to $2").replace(/^A/, "a")}`;
}
export type { LtirSpot };
