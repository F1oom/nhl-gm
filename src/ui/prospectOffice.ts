/**
 * The prospect desk: seeds every club's real pipeline, runs the World Junior
 * Championship alongside the season (rosters named December 12, games from
 * December 26 to January 5), and keeps you posted on your prospects: a
 * monthly report on how they're doing in their leagues, and a spring reminder
 * of whose rights are about to run out.
 */
import { count } from "../engine/words.ts";
import prospectsData from "../data/generated/prospects.json";
import nationsData from "../data/generated/nations.json";
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { dateOf } from "../engine/season/calendar.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import type { Position } from "../engine/types.ts";
import { nationOf } from "../engine/intl.ts";
import { minorsSet } from "../engine/minors.ts";
import { generateProspectClass } from "../engine/offseason/prospects.ts";
import { lineOn, leagueName, prospectToPlayer, ageIn, type Prospect, type ProspectLine } from "../engine/pipeline.ts";
import { wjcFor, scheduleWjc, pickWjcRosters, advanceWjc, nextSeeds, wjcBornFrom, wjcNation, WJC_SEEDS_2027, WJC_DAYS, type WjcRecord, type WjcCandidate } from "../engine/wjc.ts";
import { Rng } from "../engine/sim/rng.ts";
import { skaterAttrs, goalieAttrs } from "../engine/offseason/prospects.ts";
import { useGm, type NewsItem, type FarmNote } from "./store.ts";
import { allPlayers, teamByTri, TEAMS } from "./league.ts";
import type { InboxMessage } from "./inboxTypes.ts";

type Gm = ReturnType<typeof useGm.getState>;
/** Nationalities: NHL players from the nations data, plus every real prospect (so a Czech prospect in the minors plays for Czechia). */
export const NATIONS: Record<string, string> = {
  ...Object.fromEntries((prospectsData as unknown as { players: { id: number; nation: string }[] }).players.map((p) => [p.id, p.nation])),
  ...(nationsData as unknown as Record<string, string>),
};
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

interface RawProspect { id: number; name: string; pos: Position; shoots: "L" | "R"; born: string; nation: string; team: string; draft: Prospect["draft"]; league: string; club: string; ovr: number; pot: number; status: "unsigned" | "signed" | "ahl"; mustSignBy: string | null; contract?: { capHit: number; years: number }; ncaaYear?: number; history: ProspectLine[] }

/** Seed the real pipeline the first time (only for the 2026-27 season the data describes). */
export function ensurePipeline() {
  const gm = useGm.getState();
  if (gm.pipeline?.year) { fixPositions(); return; }
  const players: Record<number, Prospect> = {};
  const pros: LeaguePlayer[] = [];
  if (gm.seasonYear === 2026) {
    const taken = new Set(poolOf(gm).map((p) => p.id));
    for (const r of (prospectsData as unknown as { players: RawProspect[] }).players) {
      if (taken.has(r.id)) continue;
      const contract = r.contract ? { capHit: r.contract.capHit, yearsTotal: r.contract.years, yearsRemaining: r.contract.years, clause: "none" as const, entryLevel: true, expiryStatus: "RFA" as const } : undefined;
      const p: Prospect = { id: r.id, name: r.name, pos: r.pos, shoots: r.shoots, born: r.born, nation: r.nation, team: r.team, draft: r.draft, league: r.league, club: r.club, ovr: r.ovr, pot: r.pot,
        status: r.status === "unsigned" ? "unsigned" : "signed", contract, mustSignBy: r.mustSignBy, history: r.history, ...(r.ncaaYear ? { ncaaYear: r.ncaaYear } : {}), real: true };
      if (r.status === "ahl") pros.push(prospectToPlayer(p, 2026, contract));
      else players[p.id] = p;
    }
  }
  gm.seedPipeline(players, pros, gm.seasonYear);
}

/**
 * A save made before the prospect data took positions from the NHL keeps a few defencemen as forwards (David
 * Reinbacher among them): put them back on the blue line, in the pipeline and in the minors. Only a forward/defence
 * mix-up is fixed; a centre the data calls a winger is a lineup choice.
 */
function fixPositions() {
  const gm = useGm.getState();
  const real = new Map((prospectsData as unknown as { players: RawProspect[] }).players.map((r) => [r.id, r.pos]));
  const group = (x: string) => (x === "D" ? "D" : x === "G" ? "G" : "F");
  const wrong = (id: number, pos: string) => { const r = real.get(id); return r && group(r) !== group(pos) ? r : null; };
  let changed = false;
  const players = { ...(gm.pipeline?.players ?? {}) };
  for (const [id, p] of Object.entries(players)) { const r = wrong(Number(id), p.pos); if (r) { players[Number(id)] = { ...p, pos: r }; changed = true; } }
  const pros = gm.prospects.map((p) => { const r = wrong(p.id, p.pos); if (!r) return p; changed = true; return { ...p, pos: r }; });
  if (changed) useGm.setState({ pipeline: { ...gm.pipeline!, players }, prospects: pros });
}

/** Today's date for the prospect leagues: the sim's date in season, opening night before it starts, the end of the season after it. */
export function prospectDate(season: Season | null, year: number, offseason: boolean): Date {
  if (season && season.year === year && season.phase === "regular") return dateOf(year, currentDay(season));
  if (!offseason && (!season || season.year !== year)) return dateOf(year, 0);
  return new Date(Date.UTC(year + 1, 5, 30));
}
/** A prospect's line this season as of today. */
export function prospectLine(p: Prospect, season: Season | null, year: number, offseason = false): ProspectLine {
  return lineOn(p, year, prospectDate(season, year, offseason));
}

const lineText = (l: ProspectLine, pos: Position) => (pos === "G" ? (l.gp ? `${l.gp} GP, ${l.svp?.toFixed(3).replace(/^0/, "")} SV%` : "hasn’t played") : `${l.g}-${l.a}-${l.p} in ${count(l.gp, "game")}`);

// ---- the World Juniors -----------------------------------------------------

/** December 12 (rosters) and December 26 (puck drop) as season days. */
export function wjcDays(year: number) {
  const day = (m: number, d: number, y = year) => Math.round((Date.UTC(y, m, d) - dateOf(year, 0).getTime()) / 86_400_000);
  return { named: day(11, 12), start: day(11, 26) };
}

/** Everyone who might be picked: prospects in the pipeline, young players in the minors (NHL clubs keep their regulars), and next summer's draft class. */
function candidates(gm: Gm, season: Season, info: ReturnType<typeof wjcFor>) {
  const born = wjcBornFrom(info.year);
  const field = new Set([...info.groups.A, ...info.groups.B]);
  const who: WjcRecord["who"] = {};
  const pool: WjcCandidate[] = [];
  const hurt = (id: number) => !!season.injuries[id] && season.injuries[id].returnDay > wjcDays(info.year).start;
  for (const p of Object.values(gm.pipeline?.players ?? {})) {
    if (Number(p.born.slice(0, 4)) < born || !field.has(p.nation)) continue;
    pool.push({ id: p.id, pos: p.pos, overall: p.ovr, nation: p.nation, available: true });
    who[p.id] = { name: p.name, pos: p.pos, ovr: p.ovr, org: p.team, from: `${p.club} (${leagueName(p.league)})` };
  }
  const players = poolOf(gm);
  const minors = new Set<number>();
  for (const t of TEAMS) for (const id of minorsSet(players, gm.assignments, t.tri)) minors.add(id);
  for (const p of players) {
    if (!p.team || p.team === "FA" || !minors.has(p.id)) continue;
    const y = p.birthDate ? Number(p.birthDate.slice(0, 4)) : info.year - (p.age ?? 30);
    const nation = nationOf(p.id, NATIONS);
    if (y < born || !field.has(nation)) continue;
    pool.push({ id: p.id, pos: p.pos, overall: p.overall, nation, available: !hurt(p.id) });
    who[p.id] = { name: p.name, pos: p.pos, ovr: p.overall, org: p.team, from: `${teamByTri(p.team)?.short ?? p.team} minors` };
  }
  for (const p of generateProspectClass(info.year + 1)) {
    const nation = nationOf(p.id, NATIONS);
    if (!field.has(nation)) continue;
    const ovr = p.overall - 1;
    pool.push({ id: p.id, pos: p.pos, overall: ovr, nation, available: true });
    who[p.id] = { name: p.name, pos: p.pos, ovr, org: "", from: `${info.year + 1} draft prospect` };
  }
  return { pool, who };
}

/** The players as the sim needs them: rebuilt from the ratings at selection, so replays match. */
export function wjcPlayers(rec: WjcRecord, gm: Gm): Map<number, LeaguePlayer> {
  const real = new Map(poolOf(gm).map((p) => [p.id, p]));
  const m = new Map<number, LeaguePlayer>();
  for (const [k, w] of Object.entries(rec.who ?? {})) {
    const id = Number(k);
    const r = real.get(id);
    if (r && r.overall === w.ovr) { m.set(id, r); continue; }
    const rng = new Rng(id * 31 + 11);
    m.set(id, { id, name: w.name, team: "", pos: w.pos, age: 18, overall: w.ovr, shoots: "L",
      skater: w.pos === "G" ? null : skaterAttrs(w.ovr, w.pos, rng), goalie: w.pos === "G" ? goalieAttrs(w.ovr, rng) : null });
  }
  return m;
}

function startWjc(gm: Gm, season: Season): WjcRecord {
  const prev = gm.wjc?.[season.year - 1];
  const info = wjcFor(season.year, prev?.done ? nextSeeds(prev) : WJC_SEEDS_2027);
  const { pool, who } = candidates(gm, season, info);
  const { teams, fillers } = pickWjcRosters(info, pool);
  const picked = new Set(teams.flatMap((t) => t.players));
  const keep: WjcRecord["who"] = {};
  for (const id of picked) if (who[id]) keep[id] = who[id];
  return { ...scheduleWjc(info), named: true, teams, fillers, who: keep };
}

/** After a sim: name the World Junior rosters on December 12, then play each day's games as the season reaches them. */
export function afterProspects(season: Season) {
  ensurePipeline();
  let gm = useGm.getState();
  const you = gm.teamTri;
  if (!you || season.year !== gm.seasonYear) return;
  const day = season.phase === "regular" ? currentDay(season) : 999;
  const days = wjcDays(season.year);
  const msgs: Omit<InboxMessage, "read">[] = [];
  const news: NewsItem[] = [];
  const mine = (rec: WjcRecord, id: number) => rec.who?.[id]?.org === you;

  let rec = gm.wjc?.[season.year];
  if (!rec && day >= days.named) {
    rec = startWjc(gm, season);
    gm.setWjc(rec);
    const yours = rec.teams.flatMap((t) => t.players.filter((id) => mine(rec!, id)).map((id) => `${rec!.who[id].name} (${wjcNation(t.code)})`));
    const named: Record<number, FarmNote[]> = {};
    for (const t of rec.teams) for (const id of t.players) if (mine(rec, id)) named[id] = [{ year: season.year, when: "World Juniors", text: `Named to ${wjcNation(t.code)}'s team for ${rec.title} in ${rec.place}, December 26 to January 5.`, tone: "good" }];
    gm.addFarmNotes(named);
    msgs.push({ id: `wjc-rosters-${season.year}`, kind: "league", year: season.year, when: `Day ${Math.min(day, days.named)}`, tone: yours.length ? "good" : undefined,
      title: `${rec.title}: rosters named`,
      body: `Ten nations have named their under-20 teams for ${rec.place}, December 26 to January 5. ${yours.length ? `From your system: ${list(yours)}.` : "None of your prospects made a team."}`,
      links: [{ label: "World Juniors", view: "wjc" }] });
  }
  if (rec && rec.named && !rec.done && day >= days.start) {
    const before = rec;
    const players = wjcPlayers(rec, gm);
    rec = advanceWjc(rec, day - days.start, players);
    gm.setWjc(rec);
    const groupsDone = (r: WjcRecord) => r.games.filter((g) => g.stage === "group" && g.played).length === 20;
    if (!groupsDone(before) && groupsDone(rec)) {
      const lines = rec.teams.flatMap((t) => t.players.filter((id) => mine(rec!, id) && rec!.stats[id]?.[0]).map((id) => {
        const l = rec!.stats[id]; const w = rec!.who[id];
        return w.pos === "G" ? `${w.name} (${t.code}) ${l[3] ? (l[4] / l[3]).toFixed(3).replace(/^0/, "") : "-"} SV%` : `${w.name} (${t.code}) ${l[1]}-${l[2]}-${l[1] + l[2]}`;
      }));
      msgs.push({ id: `wjc-groups-${season.year}`, kind: "league", year: season.year, when: "World Juniors", title: `World Juniors: the quarterfinals are set`,
        body: `The preliminary round is over. ${lines.length ? `Your prospects so far: ${list(lines)}.` : ""}`.trim(), links: [{ label: "World Juniors", view: "wjc" }] });
    }
    if (rec.done && rec.final) {
      const [g, s, b] = rec.final;
      const gold = rec.teams.find((t) => t.code === g)!;
      const medals = rec.final.slice(0, 3).flatMap((code, i) => rec!.teams.find((t) => t.code === code)!.players.filter((id) => mine(rec!, id)).map((id) => ({ id, medal: ["gold", "silver", "bronze"][i] })));
      msgs.push({ id: `wjc-final-${season.year}`, kind: "league", year: season.year, when: "World Juniors", tone: medals.length ? "good" : undefined,
        title: `${rec.title}: ${wjcNation(g)} win gold`,
        body: `${wjcNation(g)} beat ${wjcNation(s)} for gold; ${wjcNation(b)} take bronze. ${rec.mvp ? `MVP: ${rec.mvp.name} (${wjcNation(rec.mvp.nation)}), ${rec.mvp.detail}. ` : ""}${medals.length ? `Medals for your prospects: ${list(medals.map((m) => `${rec!.who[m.id].name} (${m.medal})`))}. ` : ""}${rec.relegated ? `${wjcNation(rec.relegated)} are relegated; ${wjcNation(rec.promoted ?? "")} come up for next year.` : ""}`.trim(),
        links: [{ label: "World Juniors", view: "wjc" }] });
      news.push({ id: `n-wjc-${season.year}`, year: season.year, when: "World Juniors", cat: "honour", weight: 3, teams: [...new Set(gold.players.map((id) => rec!.who?.[id]?.org).filter((x): x is string => !!x))],
        title: `${wjcNation(g)} win World Junior gold`,
        body: `${wjcNation(g)} beat ${wjcNation(s)} in the gold medal game at ${rec.place}. ${rec.mvp ? `${rec.mvp.name} was the tournament’s MVP (${rec.mvp.detail}).` : ""} ${rec.relegated ? `${wjcNation(rec.relegated)} drop to Division I A after losing the relegation game.` : ""}`.trim() });
      // how your prospects did, on their cards
      const wjcNotes: Record<number, FarmNote[]> = {};
      for (const t of rec.teams) for (const id of t.players) {
        const l = rec.stats[id];
        if (!mine(rec, id) || !l) continue;
        const place = rec.final.indexOf(t.code);
        const line = rec.who[id].pos === "G" ? (l[3] ? `a ${(l[4] / l[3]).toFixed(3).replace(/^0/, "")} save percentage in ${count(l[0], "game")}` : `no games played`) : `${l[1]}-${l[2]}-${l[1] + l[2]} in ${count(l[0], "game")}`;
        wjcNotes[id] = [{ year: season.year, when: "World Juniors", text: `World Juniors with ${wjcNation(t.code)}: ${line}${place >= 0 && place <= 2 ? `, and a ${["gold", "silver", "bronze"][place]} medal` : ""}${rec.mvp?.id === id ? ". Named the tournament’s MVP" : ""}.`, ...(place >= 0 && place <= 2 || rec.mvp?.id === id ? { tone: "good" as const } : {}) }];
      }
      useGm.getState().addFarmNotes(wjcNotes);
      // a big tournament helps a prospect along
      const pipe = { ...(useGm.getState().pipeline?.players ?? {}) };
      for (const t of rec.teams) for (const id of t.players) {
        const p = pipe[id]; const l = rec.stats[id];
        if (!p || !l?.[0]) continue;
        const place = rec.final.indexOf(t.code);
        const honours = [...(p.wjc ?? [])];
        if (place <= 2) honours.push(`${season.year + 1} WJC ${["gold", "silver", "bronze"][place]}`);
        if (rec.mvp?.id === id) honours.push(`${season.year + 1} WJC MVP`);
        const strong = p.pos === "G" ? (l[3] > 0 && l[4] / l[3] >= 0.915 && l[0] >= 3) : (l[1] + l[2]) / l[0] >= 1;
        const bump = (strong ? 1 : 0) + (rec.mvp?.id === id ? 1 : 0);
        pipe[id] = { ...p, ovr: Math.min(p.pot, p.ovr + bump), wjc: honours };
      }
      useGm.getState().setPipeline(pipe);
    }
  }

  // the monthly prospect report (November to April)
  gm = useGm.getState();
  if (season.phase === "regular") {
    const date = dateOf(season.year, day);
    const m = date.getUTCMonth();
    const id = `pros-report-${season.year}-${m}`;
    const yours = Object.values(gm.pipeline?.players ?? {}).filter((p) => p.team === you);
    if ([10, 11, 0, 1, 2, 3].includes(m) && yours.length && !gm.inbox.some((x) => x.id === id)) {
      const rows = yours.map((p) => ({ p, l: prospectLine(p, season, season.year) })).filter((x) => x.l.gp > 0)
        .sort((a, b) => (b.p.pos === "G" ? 0 : b.l.p / b.l.gp) - (a.p.pos === "G" ? 0 : a.l.p / a.l.gp)).slice(0, 5);
      if (rows.length) msgs.push({ id, kind: "player", year: season.year, when: `Day ${day}`, title: `Prospect report: ${MONTH[m]}`,
        body: `Your development staff on how the system is doing: ${list(rows.map(({ p, l }) => `${p.name} (${p.club}, ${leagueName(p.league)}) ${lineText(l, p.pos)}`))}.`,
        links: [{ label: "Prospects", view: "prospects" }] });
    }
    // spring: whose rights run out this summer
    const springId = `pros-deadline-${season.year}`;
    if ((m === 2 && date.getUTCDate() >= 20) || m === 3) {
      const cutoff = `${season.year + 1}-09-01`;
      const due = yours.filter((p) => p.status === "unsigned" && p.mustSignBy && p.mustSignBy < cutoff);
      if (due.length && !gm.inbox.some((x) => x.id === springId)) msgs.push({ id: springId, kind: "player", year: season.year, when: `Day ${day}`, tone: "warn",
        title: `Sign them or lose them: ${due.length} prospect${due.length > 1 ? "s" : ""}`,
        body: `Rights that run out this summer: ${list(due.map((p) => `${p.name} (${p.pos}, ${ageIn(p.born, season.year)}, ${p.ovr} OVR, by ${p.mustSignBy})`))}. College and European players can sign now that their seasons are ending.`,
        links: [{ label: "Prospects", view: "prospects" }] });
    }
  }

  if (news.length) useGm.getState().postNews(news);
  if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false })));
}

/** A player's World Junior honours (for his profile). */
export function wjcHonours(all: Record<number, WjcRecord> | undefined, id: number): string[] {
  const out: string[] = [];
  for (const rec of Object.values(all ?? {})) {
    if (!rec.done || !rec.final) continue;
    const t = rec.teams.find((x) => x.players.includes(id));
    if (!t) continue;
    const place = rec.final.indexOf(t.code);
    if (place <= 2) out.push(`${rec.year + 1} World Juniors ${["gold", "silver", "bronze"][place]} (${wjcNation(t.code)})`);
    if (rec.mvp?.id === id) out.push(`${rec.year + 1} World Juniors MVP`);
  }
  return out;
}

export { WJC_DAYS };
