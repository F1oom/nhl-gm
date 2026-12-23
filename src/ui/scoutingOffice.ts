/**
 * The scouting desk: what you know about any player (see engine/proScouting),
 * your scouts' trips around the hockey world (engine/scoutTrips) and the
 * reports they bring back, your scouting list, the scouting director who can
 * run it all for you, and each player's availability as the league sees it.
 */
import { yearsSigned } from "../engine/contracts.ts";
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { fmtDay } from "../engine/season/calendar.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { minorsSet } from "../engine/minors.ts";
import { knowledgeOf, proReport, rangeText, type Known } from "../engine/proScouting.ts";
import { scoutReport, perceivedValue, consensusValue, type ScoutReport } from "../engine/offseason/scouting.ts";
import { generateProspectClass } from "../engine/offseason/prospects.ts";
import { REGION, REGIONS, TRIP_DAYS, makeScouts, scoutDays, autoRegion, prospectRegion, proRegion, type RegionId, type Scout, type Target } from "../engine/scoutTrips.ts";
import { nationOf } from "../engine/intl.ts";
import { ageAtDraft, prospectFromDraft } from "../engine/pipeline.ts";
import nationsTable from "../data/generated/nations.json";
import { valueOfPlayer } from "../engine/trades.ts";
import { useGm, FRESH_PRO_SCOUT, FRESH_SCOUT_DESK, draftClassYear, type ScoutDesk, type ScoutLog } from "./store.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";

type Gm = ReturnType<typeof useGm.getState>;
export interface Seen { known: Known; report: ScoutReport }
const NATIONS = nationsTable as unknown as Record<string, string>;
const poolOf = (gm: Gm) => allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });

/** A function that tells you what you know about each player right now. */
export function knower(gm: Gm, players: LeaguePlayer[]): (p: LeaguePlayer) => Seen {
  const minors = new Set<number>();
  for (const t of LEAGUE.teams) for (const id of minorsSet(players, gm.assignments, t.tri)) minors.add(id);
  const you = gm.teamTri;
  const division = you ? new Set(LEAGUE.teams.filter((t) => t.division === LEAGUE.teams.find((x) => x.tri === you)?.division).map((t) => t.tri)) : new Set<string>();
  const scouted = (gm.proScout ?? FRESH_PRO_SCOUT).known;
  return (p) => {
    const known = knowledgeOf(p, { you, scouted, inMinors: minors.has(p.id), divisionRival: division.has(p.team) });
    return { known, report: proReport(p, known) };
  };
}

// --- where everyone plays ---------------------------------------------------------------

let classCache: { year: number; players: LeaguePlayer[] } | null = null;
/** The draft class your amateur scouts are watching: the one being drafted now, else next summer's. */
export function draftClass(gm: Gm): LeaguePlayer[] {
  if (gm.draft) return gm.draft.pool;
  const year = draftClassYear(gm);
  if (classCache?.year !== year) classCache = { year, players: generateProspectClass(year, 240, year) };
  return classCache.players;
}
/** A draft prospect's birthday and amateur club: the ones he'll carry once he's drafted. */
export const prospectHome = (p: LeaguePlayer, year: number) => prospectFromDraft(p, "", year, 1, nationOf(p.id, NATIONS));
/** His age on the day of his draft. */
export const draftAge = (p: LeaguePlayer, year: number) => ageAtDraft(prospectHome(p, year).born, year);
export const prospectRegionOf = (p: LeaguePlayer): RegionId => prospectRegion(prospectHome(p, 2000).league, nationOf(p.id, NATIONS)); // (the year only dates his birthday)
const conferenceOf = (tri: string) => LEAGUE.teams.find((t) => t.tri === tri)?.conference ?? null;
const minorsOf = (gm: Gm, players: LeaguePlayer[]) => { const m = new Set<number>(); for (const t of LEAGUE.teams) for (const id of minorsSet(players, gm.assignments, t.tri)) m.add(id); return m; };
export const proRegionOf = (p: LeaguePlayer, minors: Set<number>): RegionId => proRegion(p.team && p.team !== "FA" ? conferenceOf(p.team) : null, minors.has(p.id) || !p.team || p.team === "FA");

/** The players a trip to a region could look at, and how much you know about each. */
export function targetsIn(gm: Gm, region: RegionId): { targets: Target[]; byId: Map<number, LeaguePlayer>; base: Map<number, number> } {
  const watch = new Set((gm.scoutDesk ?? FRESH_SCOUT_DESK).watch);
  const byId = new Map<number, LeaguePlayer>(), base = new Map<number, number>();
  const targets: Target[] = [];
  if (REGION[region].kind === "amateur") {
    const cls = draftClass(gm);
    const rank = new Map([...cls].sort((a, b) => consensusValue(b) - consensusValue(a)).map((p, i) => [p.id, i + 1]));
    const year = draftClassYear(gm);
    const levels = gm.scouting.year === year ? gm.scouting.levels : {};
    for (const p of cls) {
      if (prospectRegionOf(p) !== region) continue;
      byId.set(p.id, p); base.set(p.id, levels[p.id] ?? 0);
      targets.push({ id: p.id, level: levels[p.id] ?? 0, listed: watch.has(p.id), draw: 0.03 + Math.exp(-((rank.get(p.id) ?? 240) - 1) / 30) });
    }
    return { targets, byId, base };
  }
  const players = poolOf(gm).filter((p) => p.team !== gm.teamTri);
  const minors = minorsOf(gm, players);
  const know = knower(gm, players);
  const scouted = (gm.proScout ?? FRESH_PRO_SCOUT).known;
  for (const p of players) {
    if (proRegionOf(p, minors) !== region) continue;
    const level = Math.max(know(p).known.level, scouted[p.id] ?? 0);
    if (level >= 3) continue; // nothing left to learn (his ceiling's reached, or you've a full report)
    const age = p.age ?? 27;
    byId.set(p.id, p); base.set(p.id, level);
    targets.push({ id: p.id, level, listed: watch.has(p.id), draw: (age <= 23 ? 2 : age < 27 ? 1.3 : 0.6) * Math.exp((p.overall - 70) / 12) });
  }
  return { targets, byId, base };
}

/** The pro region a player is scouted in (his club's conference, or the minors and free agents). */
export function proRegionName(gm: Gm, p: LeaguePlayer): string {
  const players = poolOf(gm);
  return REGION[proRegionOf(p, minorsOf(gm, players))].name;
}

/** How much is left to learn in each region (what the scouting director goes by). */
export function regionNeeds(gm: Gm): Partial<Record<RegionId, number>> {
  const out: Partial<Record<RegionId, number>> = {};
  for (const r of REGIONS) out[r.id] = targetsIn(gm, r.id).targets.reduce((t, x) => t + (3 - x.level) * x.draw * (x.listed ? 4 : 1), 0);
  return out;
}

// --- the staff and the calendar ------------------------------------------------------------

/** Your scouting staff (made for your club the first time you need it, and again if you move to another club). */
export function deskOf(gm: Gm = useGm.getState()): ScoutDesk {
  const d = gm.scoutDesk ?? FRESH_SCOUT_DESK;
  if (!gm.teamTri || d.team === gm.teamTri) return d;
  const fresh: ScoutDesk = { ...d, team: gm.teamTri, scouts: makeScouts(gm.teamTri), windows: {}, ...(d.team ? { watch: [], log: [] } : {}) };
  gm.setScoutDesk(() => fresh);
  return fresh;
}

/** In the regular season trips take a week of game days; otherwise (playoffs, the draft, free agency, the summer) each scout makes one trip per stretch, and it's done at once. */
function clockOf(gm: Gm, season: Season | null): { day: number | null; window: string; label: string } {
  const inSeason = !!season && season.year === gm.seasonYear && season.phase === "regular" && !gm.draft && !gm.fa;
  const stretch = gm.draft ? "draft" : gm.fa ? "fa" : season && season.year === gm.seasonYear ? season.phase : "summer";
  return { day: inSeason ? currentDay(season!) : null, window: `${gm.seasonYear}-${stretch}`, label: inSeason ? `Day ${currentDay(season!)}` : stretch === "playoffs" ? "Playoffs" : stretch === "draft" ? "Draft" : stretch === "fa" ? "Free agency" : "Offseason" };
}

/** Whether a scout can go out right now, and why not. */
export function canSend(s: Scout, gm: Gm = useGm.getState()): string | null {
  if (s.trip) return `He’s in ${REGION[s.trip.region].name} until ${s.trip.instant ? "his report’s written" : fmtDay(s.trip.year, s.trip.until)}.`;
  const c = clockOf(gm, peekSeason());
  if (c.day == null && deskOf(gm).windows[s.id] === c.window) return "He’s made his trip for this stretch of the offseason.";
  return null;
}

/** Send a scout to a region: a week of games in season, or his one trip of this offseason stretch (done at once). */
export function sendScout(scoutId: string, region: RegionId): string | null {
  const gm = useGm.getState();
  const d = deskOf(gm);
  const s = d.scouts.find((x) => x.id === scoutId);
  if (!s) return "No such scout.";
  if (REGION[region].kind !== s.kind) return s.kind === "amateur" ? "He’s an amateur scout: send him to the junior and European leagues." : "He’s a pro scout: send him to the NHL or the minors.";
  const why = canSend(s, gm);
  if (why) return why;
  const c = clockOf(gm, peekSeason());
  const trip = c.day == null
    ? { region, from: 0, until: TRIP_DAYS, done: 0, year: gm.seasonYear, seen: {}, instant: true }
    : { region, from: c.day, until: c.day + TRIP_DAYS, done: c.day, year: gm.seasonYear, seen: {} };
  gm.setScoutDesk((x) => ({ ...x, scouts: x.scouts.map((y) => (y.id === scoutId ? { ...y, trip } : y)), windows: c.day == null ? { ...x.windows, [scoutId]: c.window } : x.windows }));
  runScouting();
  return null;
}

/** Your scouting director runs it, or you do. */
export const setAutoScouting = (on: boolean) => { useGm.getState().setScoutDesk((d) => ({ ...d, auto: on })); if (on) runScouting(); };

// --- trips run, reports come in ------------------------------------------------------------

/** Scouting after a sim (or when you open the scouting page): trips go on, scouts come back with reports, and the scouting director sends the idle ones out if he runs it. */
export function runScouting(season: Season | null = peekSeason()) {
  const gm0 = useGm.getState();
  if (!gm0.teamTri) return;
  deskOf(gm0);
  // reports from the old one-click system still owed to an older save
  if (season && season.year === gm0.seasonYear) gm0.completeScouting(currentDay(season), season.year, season.phase !== "regular");
  const c = clockOf(useGm.getState(), season);
  const back: ScoutLog[] = [];
  // trips run up to today; in a long sim the scouting director chains them, each starting the day the last one ended.
  // A sim that ran past the end of the regular season still gets its trips up to the last day of it.
  const seasonOver = !!season && season.year === useGm.getState().seasonYear && season.phase !== "regular";
  const limit = c.day ?? (seasonOver ? season!.totalDays : null);
  const finishedAt: Record<string, number> = {};
  for (let pass = 0; pass < 60; pass++) {
    let d = deskOf();
    for (const s0 of d.scouts) {
      if (!s0.trip) continue;
      const s: Scout = { ...s0, trip: { ...s0.trip, seen: { ...s0.trip.seen } } };
      const trip = s.trip!;
      const old = trip.year !== useGm.getState().seasonYear;
      const to = trip.instant || old ? trip.until : limit == null ? trip.until : c.day == null ? trip.until : Math.min(trip.until, limit);
      const watched = trip.instant || old || limit == null ? to - trip.done : Math.max(0, Math.min(to, limit) - trip.done); // (no games after the regular season's last day)
      const gm = useGm.getState();
      const { targets, byId, base } = targetsIn(gm, trip.region);
      if (to > trip.done) {
        const gains = scoutDays(s, trip, trip.done, watched, targets);
        if (REGION[trip.region].kind === "amateur") gm.addScouting(draftClassYear(gm), gains, {});
        else {
          // a pro report builds on what you already knew about him
          const known = (gm.proScout ?? FRESH_PRO_SCOUT).known, delta: Record<number, number> = {};
          for (const [id, g] of Object.entries(gains)) delta[Number(id)] = (base.get(Number(id)) ?? 0) + g - (known[Number(id)] ?? 0);
          gm.addScouting(draftClassYear(gm), {}, delta);
        }
        trip.done = to;
      }
      const done = trip.done >= trip.until;
      if (done) { back.push(reportFor(s, byId, trip.instant || c.day == null ? c.label : `Day ${trip.until}`)); finishedAt[s.id] = trip.instant ? -1 : trip.until; }
      useGm.getState().setScoutDesk((x) => ({ ...x, scouts: x.scouts.map((y) => (y.id === s.id ? { ...s, trip: done ? null : trip } : y)) }));
    }
    // the scouting director sends anyone idle back out
    d = deskOf();
    if (!d.auto) break;
    let more = false;
    for (const s of d.scouts) {
      if (s.trip || canSend(s)) continue;
      const region = autoRegion(s, deskOf().scouts, regionNeeds(useGm.getState()));
      const fin = finishedAt[s.id] != null && finishedAt[s.id] >= 0 ? finishedAt[s.id] : null;
      const from = c.day != null ? Math.min(c.day, fin ?? c.day) : limit != null && fin != null && fin < limit ? fin : null;
      sendTripQuiet(s.id, region, c, from);
      if (from == null || c.day == null || from + TRIP_DAYS <= c.day) more = true; // it can run (and finish) on the next pass
    }
    if (!more) break;
  }
  if (!back.length) return;
  const gm = useGm.getState();
  gm.setScoutDesk((x) => ({ ...x, log: [...[...back].reverse(), ...x.log].slice(0, 80) }));
  const many = back.length > 4;
  gm.postMessages([{
    id: `scouts-${gm.seasonYear}-${c.label}-${back.length}-${back.map((b) => b.scout + b.when).join("-")}`.slice(0, 200), kind: "player", year: gm.seasonYear, when: c.label, read: false,
    title: back.length === 1 ? back[0].title : `${back.length} scouting reports are in`,
    body: many ? `${back.map((b) => `${b.title} (${b.when})`).join("; ")}. Their reports are on the Scouting page.`
      : back.map((b) => (back.length === 1 ? b.body : `${b.title}. ${b.body}`)).join(String.fromCharCode(10, 10)),
    links: [{ label: "Scouting", view: "scouting" }],
  }]);
}
function sendTripQuiet(scoutId: string, region: RegionId, c: { day: number | null; window: string }, from: number | null = c.day) {
  const gm = useGm.getState();
  const trip = from == null
    ? { region, from: 0, until: TRIP_DAYS, done: 0, year: gm.seasonYear, seen: {}, instant: true }
    : { region, from, until: from + TRIP_DAYS, done: from, year: gm.seasonYear, seen: {} };
  gm.setScoutDesk((x) => ({ ...x, scouts: x.scouts.map((y) => (y.id === scoutId ? { ...y, trip } : y)), windows: from == null ? { ...x.windows, [scoutId]: c.window } : x.windows }));
}

/** What a scout says when he's back: who he saw, the full reports he finished, and who looks better (or worse) than people think. */
function reportFor(s: Scout, byId: Map<number, LeaguePlayer>, when: string): ScoutLog {
  const gm = useGm.getState();
  const trip = s.trip!;
  const r = REGION[trip.region];
  const seen = Object.keys(trip.seen).map(Number).filter((id) => byId.has(id));
  const games = trip.until - trip.from;
  const head = `He spent ${games} days in ${r.where} and got a good look at ${seen.length} player${seen.length === 1 ? "" : "s"}.`;
  let body = head;
  if (r.kind === "amateur") {
    const cls = draftClass(gm);
    const year = draftClassYear(gm);
    const lv = (id: number) => Math.floor((gm.scouting.year === year ? gm.scouting.levels[id] ?? 0 : 0) + 1e-9);
    const cons = new Map([...cls].sort((a, b) => consensusValue(b) - consensusValue(a)).map((p, i) => [p.id, i + 1]));
    const mine = new Map([...cls].sort((a, b) => perceivedValue(b, scoutReport(b, lv(b.id))) - perceivedValue(a, scoutReport(a, lv(a.id)))).map((p, i) => [p.id, i + 1]));
    const line = (p: LeaguePlayer) => { const rp = scoutReport(p, lv(p.id)); return `${p.name} (${p.pos}, ${p.age})`.concat(rp.exact ? `: ${rp.ovr} now, potential ${rp.pot}` : `: about ${rp.ovr} now, potential ${rangeText(rp.potLo, rp.potHi)}`); };
    const full = seen.filter((id) => lv(id) >= 3).map((id) => byId.get(id)!);
    const sleepers = seen.map((id) => byId.get(id)!).filter((p) => lv(p.id) >= 1 && (cons.get(p.id)! - mine.get(p.id)!) >= 15).sort((a, b) => (cons.get(b.id)! - mine.get(b.id)!) - (cons.get(a.id)! - mine.get(a.id)!)).slice(0, 3);
    const doubts = seen.map((id) => byId.get(id)!).filter((p) => lv(p.id) >= 1 && cons.get(p.id)! <= 40 && mine.get(p.id)! - cons.get(p.id)! >= 20).slice(0, 2);
    if (full.length) body += ` Full reports on ${full.slice(0, 5).map((p) => p.name).join(", ")}${full.length > 5 ? ` and ${full.length - 5} more` : ""}.`;
    if (sleepers.length) body += ` Better than people think: ${sleepers.map((p) => `${line(p)}; the consensus has him #${cons.get(p.id)}, we’d have him #${mine.get(p.id)}`).join(". ")}.`;
    if (doubts.length) body += ` Not sold: ${doubts.map((p) => `${p.name}, #${cons.get(p.id)} on the consensus board, #${mine.get(p.id)} on ours`).join("; ")}.`;
    if (!full.length && !sleepers.length && !doubts.length && seen.length) body += ` Nothing that changes the board yet: ${seen.slice(0, 3).map((id) => line(byId.get(id)!)).join("; ")}.`;
  } else {
    const know = knower(gm, poolOf(gm));
    const seenP = seen.map((id) => byId.get(id)!).map((p) => ({ p, rp: know(p).report, full: know(p).known.level >= 3 }));
    const full = seenP.filter((x) => x.full);
    const best = [...seenP].sort((a, b) => b.rp.pot - a.rp.pot).slice(0, 3);
    if (full.length) body += ` Full reports on ${full.slice(0, 5).map((x) => x.p.name).join(", ")}${full.length > 5 ? ` and ${full.length - 5} more` : ""}.`;
    if (best.length) body += ` The most upside: ${best.map(({ p, rp }) => `${p.name} (${p.pos}, ${p.age}, ${teamByTri(p.team)?.short ?? "free agent"}): ${rp.ovrLo === rp.ovrHi ? rp.ovr : `about ${rp.ovr}`} now, potential ${rangeText(rp.potLo, rp.potHi)}`).join("; ")}.`;
  }
  return { year: gm.seasonYear, when, scout: s.name, region: trip.region, title: `${s.name} is back from ${r.name}`, body };
}

/** After a sim: the scouting desk's day (trips, reports, the scouting director's assignments). */
export function afterScouting(season: Season) {
  if (season.year !== useGm.getState().seasonYear) return;
  runScouting(season);
}

// --- availability ------------------------------------------------------------------------------

export type Availability = { label: string; tone: "good" | "warn" | "bad" | "" ; tip: string };

/** How available a player is: free agents, pending free agents, trade bait, players who want out, and the ones a club won't move. */
export function availabilityOf(p: LeaguePlayer, o: { you: string | null; holdout: boolean; bait: Set<number>; core: Set<number> }): Availability | null {
  if (p.team === o.you) return null;
  if (!p.team || p.team === "FA") return { label: "Free agent", tone: "good", tip: "Unsigned: anyone can sign him" };
  if (o.holdout) return { label: "Wants out", tone: "good", tip: "Holding out for a trade: his club has to move him" };
  if (o.bait.has(p.id)) return { label: "Trade bait", tone: "good", tip: "His club is listening on him" };
  if (o.core.has(p.id)) return { label: "Untouchable", tone: "bad", tip: "One of his club’s cornerstones: it would take a huge offer" };
  if (p.contract && yearsSigned(p.contract) <= 1) return { label: `Pending ${p.contract.expiryStatus}`, tone: p.contract.expiryStatus === "UFA" ? "warn" : "", tip: p.contract.expiryStatus === "UFA" ? "In the last year of his deal: free to leave in the summer" : "In the last year of his deal: a restricted free agent in the summer" };
  return null;
}

/** Each club's cornerstones: its two most valuable players. */
export function cornerstones(players: LeaguePlayer[]): Set<number> {
  const out = new Set<number>();
  const byTeam = new Map<string, LeaguePlayer[]>();
  for (const p of players) if (p.team && p.team !== "FA") (byTeam.get(p.team) ?? byTeam.set(p.team, []).get(p.team)!).push(p);
  for (const ps of byTeam.values()) ps.sort((a, b) => valueOfPlayer(b) - valueOfPlayer(a)).slice(0, 2).forEach((p) => out.add(p.id));
  return out;
}

export { rangeText, TRIP_DAYS };
