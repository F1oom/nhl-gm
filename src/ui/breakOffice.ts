/**
 * Glue between the midseason break (engine/intl.ts, engine/intlRun.ts) and the
 * live season: rosters are named three weeks out (your players picked get a
 * lift), the event is played when the season reaches the break, a few players
 * come back hurt from the best-on-best tournaments, and the results reach your
 * inbox, the headlines and the players' honours.
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { breakFor, pickRosters, nationOf, nationName, ROSTER_LEAD_DAYS } from "../engine/intl.ts";
import { seasonCalendar } from "../engine/season/calendar.ts";
import { playBreak, type BreakRecord } from "../engine/intlRun.ts";
import { NATIONS } from "./prospectOffice.ts";
import { Rng } from "../engine/sim/rng.ts";
import { useGm, type MoodBoost, type Headline } from "./store.ts";
import { allPlayers, teamByTri, TEAMS } from "./league.ts";
import type { InboxMessage } from "./inboxTypes.ts";

type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** The season day the break falls on. */
export const breakDay = (season: Season) => seasonCalendar(season.year).breakStart;

/** This season's event (named in advance), with the host club for an All-Star year. */
export function breakInfo(year: number) {
  return breakFor(year, (feb) => TEAMS[(feb * 7) % TEAMS.length].name);
}

/** Where the sim should pause: the break day, if the break is still to come this season. */
export function breakStop(season: Season): number {
  const gm = useGm.getState();
  return gm.breaks?.[season.year]?.played ? Infinity : breakDay(season);
}

/** After a sim: name the rosters when it's time, and play the event once the season reaches the break. */
export function afterBreak(season: Season) {
  const gm = useGm.getState();
  const you = gm.teamTri;
  if (!you || season.year !== gm.seasonYear) return;
  const day = currentDay(season);
  const bd = breakDay(season);
  const past = season.phase !== "regular";
  let rec = gm.breaks?.[season.year];
  const msgs: Omit<InboxMessage, "read">[] = [];
  const heads: Headline[] = [];
  const boosts: MoodBoost[] = [];
  const players = poolOf(gm);
  const byId = new Map(players.map((p) => [p.id, p]));

  if (!rec && (past || day >= bd - ROSTER_LEAD_DAYS)) {
    const info = breakInfo(season.year);
    const hurt = (id: number) => { const i = season.injuries[id]; return !!i && i.returnDay > bd; };
    const pool = players.filter((p) => p.team && p.team !== "FA" && TEAMS.some((t) => t.tri === p.team))
      .map((p) => ({ id: p.id, pos: p.pos, overall: p.overall, nation: nationOf(p.id, NATIONS), available: !hurt(p.id) }));
    const { teams, fillers } = pickRosters(info, pool);
    rec = { ...info, day: bd, teams, fillers, played: false, games: [], stats: {}, podium: [] };
    gm.setBreak(rec);
    const mine = teams.flatMap((t) => t.players.filter((id) => byId.get(id)?.team === you).map((id) => ({ id, code: t.code })));
    const label = info.kind === "allstar" ? "Named an All-Star" : `Picked for ${info.kind === "olympics" ? "the Olympics" : info.kind === "worldcup" ? "the World Cup" : "the 4 Nations"}`;
    if (mine.length) boosts.push({ year: season.year, until: bd + 14, label, ids: Object.fromEntries(mine.map((m) => [m.id, info.kind === "allstar" ? 3 : 4])) });
    msgs.push({ id: `break-rosters-${season.year}`, kind: "league", year: season.year, when: `Day ${Math.min(day, bd)}`, tone: mine.length ? "good" : undefined,
      title: `${info.title}: rosters named`,
      body: `${info.kind === "allstar" ? `The All-Stars are in for ${info.place}: Canada, the United States, Sweden, Finland and a World team play a 3-on-3 tournament.` : info.kind === "worldcup" ? `Eight nations have named their World Cup of Hockey rosters: two groups of four${info.place.startsWith("Calgary") ? ", in Calgary and Prague, with the semifinals and final in Edmonton" : ""}.` : info.kind === "olympics" ? `Twelve nations have named their Olympic rosters for ${info.place}.` : "Canada, the United States, Sweden and Finland have named their 4 Nations rosters."} `
        + (mine.length ? `From your club: ${list(mine.map((m) => `${byId.get(m.id)!.name} (${nationName(m.code)})`))}.` : "None of your players made it."),
      links: [{ label: "See the rosters", view: "break" }] });
  }

  if (rec && !rec.played && (past || day >= bd)) {
    const done = playBreak(rec, players, (id) => nationOf(id, NATIONS));
    // the best-on-best tournaments are hard on the body: a few come back hurt
    const injured: number[] = [];
    if (done.kind !== "allstar" && !past) {
      const rng = new Rng(season.year * 31337 + 1);
      for (const t of done.teams) for (const id of t.players) {
        const p = byId.get(id);
        if (!p || !rng.chance(0.012)) continue;
        const out = 6 + rng.int(0, 24);
        season.injuries[id] = { playerId: id, name: p.name, team: p.team, pos: p.pos, type: ["lower body", "upper body", "knee", "shoulder", "hand"][rng.int(0, 4)], severity: out >= 20 ? "moderate" : "minor", day: bd, returnDay: bd + out };
        injured.push(id);
      }
    }
    const final: BreakRecord = { ...done, injured };
    gm.setBreak(final);
    const gold = nationName(final.podium[0]), silver = nationName(final.podium[1]);
    const mineIds = new Set(final.teams.flatMap((t) => t.players).filter((id) => byId.get(id)?.team === you));
    const winners = final.teams.find((t) => t.code === final.podium[0])?.players.filter((id) => mineIds.has(id)) ?? [];
    if (winners.length && final.kind !== "allstar") boosts.push({ year: season.year, until: bd + 30, label: final.kind === "olympics" ? "Won Olympic gold" : final.kind === "worldcup" ? "Won the World Cup" : "Won the 4 Nations", ids: Object.fromEntries(winners.map((id) => [id, 6])) });
    const hurtMine = injured.filter((id) => mineIds.has(id));
    const lead = final.kind === "olympics" ? `${gold} win Olympic gold, beating ${silver} in the final; ${nationName(final.podium[2])} take bronze.`
      : final.kind === "fournations" ? `${gold} win the 4 Nations, beating ${silver} in the final.`
      : final.kind === "worldcup" ? `${gold} win the World Cup of Hockey, beating ${silver} in the final${final.place.startsWith("Calgary") ? " in Edmonton" : ""}.`
      : `${gold} win the All-Star tournament, beating ${silver} in the final.`;
    msgs.push({ id: `break-result-${season.year}`, kind: "league", year: season.year, when: final.kind === "olympics" ? "Olympic break" : final.kind === "fournations" ? "4 Nations break" : final.kind === "worldcup" ? "World Cup break" : "All-Star Weekend",
      tone: winners.length ? "good" : hurtMine.length ? "warn" : undefined, title: `${final.title}: ${gold} win`,
      body: `${lead}${final.mvp ? ` MVP: ${final.mvp.name} (${nationName(final.mvp.nation)}), ${final.mvp.detail}.` : ""}${winners.length ? ` Your ${list(winners.map((id) => byId.get(id)!.name))} ${winners.length === 1 ? "comes home a winner" : "come home winners"}.` : ""}${hurtMine.length ? ` ${list(hurtMine.map((id) => byId.get(id)!.name))} came back hurt.` : ""}${final.skills?.length ? ` Skills: ${final.skills.map((s) => `${s.event}, ${s.name}`).join("; ")}.` : ""}`,
      links: [{ label: "See the results", view: "break" }] });
    heads.push({ id: `h-break-${season.year}`, year: season.year, when: final.kind === "allstar" ? "All-Star Weekend" : "Midseason break", text: lead, source: "intl" });
    for (const id of hurtMine) heads.push({ id: `h-break-inj-${season.year}-${id}`, year: season.year, when: "Midseason break", text: `${byId.get(id)!.name} hurt at the ${final.kind === "olympics" ? "Olympics" : final.kind === "worldcup" ? "World Cup" : "4 Nations"}`, tone: "bad", source: "intl" });
  }

  if (boosts.length) useGm.getState().addBoosts(boosts);
  if (heads.length) useGm.getState().pushHeadlines(heads);
  if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false })));
}

/** A player's honours from the breaks (for his profile). */
export function breakHonours(breaks: Record<number, BreakRecord> | undefined, id: number): string[] {
  const out: string[] = [];
  const label = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;
  for (const rec of Object.values(breaks ?? {})) {
    if (!rec.played) continue;
    const team = rec.teams.find((t) => t.players.includes(id));
    if (!team) continue;
    const place = rec.podium.indexOf(team.code);
    if (rec.kind === "olympics") out.push(place === 0 ? `Olympic gold (${team.name}) ${rec.year + 1}` : place === 1 ? `Olympic silver (${team.name}) ${rec.year + 1}` : place === 2 ? `Olympic bronze (${team.name}) ${rec.year + 1}` : `Olympian (${team.name}) ${rec.year + 1}`);
    else if (rec.kind === "worldcup") out.push(place === 0 ? `World Cup of Hockey champion (${team.name}) ${rec.year + 1}` : `World Cup of Hockey (${team.name}) ${rec.year + 1}`);
    else if (rec.kind === "fournations") out.push(place === 0 ? `4 Nations champion (${team.name}) ${rec.year + 1}` : `4 Nations (${team.name}) ${rec.year + 1}`);
    else out.push(`All-Star ${label(rec.year)}`);
    const ev = rec.kind === "allstar" ? "All-Star" : rec.kind === "olympics" ? "Olympic" : rec.kind === "worldcup" ? "World Cup" : "4 Nations";
    if (rec.mvp?.id === id) out.push(`${ev} MVP ${rec.year + 1}`);
    if (rec.goalie?.id === id) out.push(`${ev} best goaltender ${rec.year + 1}`);
    for (const s of rec.skills ?? []) if (s.id === id) out.push(`${s.event} winner ${rec.year + 1}`);
  }
  return out;
}

export const clubShort = (tri: string) => teamByTri(tri)?.short ?? tri;
