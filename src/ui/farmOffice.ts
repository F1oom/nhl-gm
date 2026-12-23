/**
 * Your farm system and the development staff's notes on it: who's in it (the
 * draft picks you hold the rights to, wherever they play, and your young pros
 * in the minors), each one's line this season, and the dated updates on his
 * card: when he joined, a read on him every month of the season, his summer
 * development, the World Juniors, signing and promotions.
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { dateOf } from "../engine/season/calendar.ts";
import { minorsSet } from "../engine/minors.ts";
import { leagueName, leagueOf, prospectToPlayer, ageIn, lineOn, type Prospect } from "../engine/pipeline.ts";
import { monthRead, type Stretch } from "../engine/farmReport.ts";
import type { Position } from "../engine/types.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { useGm, FRESH_FARM, type FarmNote, type FarmMark } from "./store.ts";
import { allPlayers } from "./league.ts";
import { peekAhl } from "./ahlSession.ts";
import { prospectLine } from "./prospectOffice.ts";
import { peekSeason } from "./season/seasonSession.ts";

type Gm = ReturnType<typeof useGm.getState>;
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;

/** A player in your system and where he is this season. */
export interface FarmPlayer {
  id: number; name: string; pos: Position; age: number; ovr: number; pot: number;
  kind: "pipeline" | "minors"; league: string; club: string;
  line: Stretch; // his season so far
  prospect?: Prospect;
}
export const FARM_MAX_AGE = 24; // the minor-leaguers counted as prospects

function offseasonNow(gm: Gm, season: Season | null) { return !!gm.draft || !!gm.fa || (!!season && season.year === gm.seasonYear && season.phase !== "regular"); }

/** Everyone in your system, with his line this season. */
export function farmPlayers(gm: Gm = useGm.getState(), season: Season | null = null): FarmPlayer[] {
  const you = gm.teamTri;
  if (!you) return [];
  const out: FarmPlayer[] = [];
  const year = gm.seasonYear, off = offseasonNow(gm, season);
  for (const p of Object.values(gm.pipeline?.players ?? {})) {
    if (p.team !== you) continue;
    const l = prospectLine(p, season, year, off);
    const shots = p.pos === "G" ? l.gp * 28 : 0;
    out.push({ id: p.id, name: p.name, pos: p.pos, age: ageIn(p.born, year), ovr: p.ovr, pot: p.pot, kind: "pipeline", league: p.league, club: p.club, prospect: p,
      line: { gp: l.gp, g: l.g, a: l.a, ...(p.pos === "G" ? { sa: shots, sv: Math.round(shots * (l.svp ?? 0.9)) } : {}) } });
  }
  const players = allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });
  const minors = minorsSet(players, gm.assignments, you);
  const ahl = peekAhl();
  for (const p of players) {
    if (p.team !== you || !minors.has(p.id) || (p.age ?? 30) > FARM_MAX_AGE || out.some((x) => x.id === p.id)) continue;
    const st = ahl && ahl.year === year ? ahl.stats[p.id] : undefined;
    out.push({ id: p.id, name: p.name, pos: p.pos, age: p.age ?? 22, ovr: p.overall, pot: p.potential ?? p.overall, kind: "minors", league: "AHL", club: st?.club ?? "your AHL club",
      line: st ? { gp: st.gp, g: st.g, a: st.a, sa: st.sa, sv: st.sv } : { gp: 0, g: 0, a: 0 } });
  }
  return out;
}

/** One of your prospects as a player, so his card can open (he isn't on a roster yet). */
export function pipelinePlayer(gm: Gm, id: number): LeaguePlayer | undefined {
  const p = gm.pipeline?.players?.[id];
  return p ? { ...prospectToPlayer(p, gm.seasonYear), contract: p.contract ?? undefined } : undefined;
}

/** A note on one player, now. */
export function noteFarm(id: number, text: string, tone?: "good" | "bad") {
  const gm = useGm.getState();
  const season = peekSeason();
  gm.addFarmNotes({ [id]: [{ year: gm.seasonYear, when: whenLabel(gm, season), text, ...(tone ? { tone } : {}) }] });
}
function whenLabel(gm: Gm, season: Season | null): string {
  if (gm.draft) return "Draft";
  if (gm.fa) return "Free agency";
  if (season && season.year === gm.seasonYear && season.phase === "regular") { const d = dateOf(season.year, currentDay(season)); return `${MONTH[d.getUTCMonth()].slice(0, 3)} ${d.getUTCDate()}, ${d.getUTCFullYear()}`; }
  return season?.phase === "playoffs" ? "Playoffs" : "Offseason";
}
const whereOf = (f: FarmPlayer) => `${f.club} (${leagueName(f.league)})`;
const markOf = (f: FarmPlayer, year: number, month: number): FarmMark => ({ year, month, gp: f.line.gp, g: f.line.g, a: f.line.a, sa: f.line.sa ?? 0, sv: f.line.sv ?? 0, ovr: f.ovr, where: whereOf(f) });

/** After a sim: newcomers get a first note, a new season brings each one's summer, and every month of the season a read on each. */
export function afterFarm(season: Season) {
  const gm = useGm.getState();
  if (!gm.teamTri || season.year !== gm.seasonYear) return;
  const farm = gm.farm ?? FRESH_FARM;
  const regular = season.phase === "regular";
  const date = regular ? dateOf(season.year, currentDay(season)) : null;
  const month = date ? date.getUTCMonth() : -1;
  const when = whenLabel(gm, season);
  const notes: Record<number, FarmNote[]> = {}, marks: Record<number, FarmMark> = {};
  const add = (id: number, text: string, tone?: "good" | "bad") => (notes[id] ??= []).push({ year: season.year, when, text, ...(tone ? { tone } : {}) });
  for (const f of farmPlayers(gm, season)) {
    const m = farm.marks[f.id];
    if (!m) {
      // joined the system
      const pr = f.prospect;
      add(f.id, pr?.draft && pr.draft.by === gm.teamTri
        ? `Joined your system: your ${ordinal(pr.draft.round)}-round pick in ${pr.draft.year} (${ordinal(pr.draft.overall)} overall), playing for ${whereOf(f)}. The staff sees ${f.pos === "G" ? "a goalie" : f.pos === "D" ? "a defenceman" : "a forward"} rated ${f.ovr} with a potential of ${f.pot}.`
        : f.kind === "minors" ? `In your system: ${f.age} years old, rated ${f.ovr} with a potential of ${f.pot}, developing with ${f.club}.`
          : `In your system: you hold his rights${pr?.draft ? ` (drafted ${pr.draft.year}, ${ordinal(pr.draft.overall)} overall${pr.draft.by !== gm.teamTri ? ` by ${pr.draft.by}` : ""})` : ""}. He plays for ${whereOf(f)}; rated ${f.ovr}, potential ${f.pot}.`);
      marks[f.id] = markOf(f, season.year, month);
      continue;
    }
    if (m.year < season.year) {
      // a new season: what the summer did for him, and where he's playing now
      const d = f.ovr - m.ovr;
      const moved = whereOf(f) !== m.where;
      add(f.id, `${d > 0 ? `A good summer: up ${d} to ${f.ovr}` : d < 0 ? `He slipped over the summer, down ${-d} to ${f.ovr}` : `No change over the summer: still ${f.ovr}`} (potential ${f.pot}). ${moved ? `He’s moved on to ${whereOf(f)} this season.` : `He’s back with ${whereOf(f)}.`}`, d > 1 ? "good" : d < 0 ? "bad" : undefined);
      marks[f.id] = markOf(f, season.year, month);
      continue;
    }
    // the monthly read, October to April: one for each month since the last (a long sim catches up month by month)
    if (!regular || m.month === month || ![8, 9, 10, 11, 0, 1, 2, 3].includes(month)) continue;
    const done: number[] = [];
    for (let k = m.month < 0 ? 8 : m.month; k !== month && done.length < 12; k = (k + 1) % 12) done.push(k);
    const reads = done.filter((k) => [9, 10, 11, 0, 1, 2, 3].includes(k));
    const pr = f.prospect;
    if (pr && reads.length) {
      // a junior, college or European season can be read at any date: a note for each month
      let prev: Stretch = { gp: m.gp, g: m.g, a: m.a, sa: m.sa, sv: m.sv };
      for (const k of done) {
        const end = new Date(Date.UTC(k >= 8 ? season.year : season.year + 1, k + 1, 1, 12));
        const l = lineOn(pr, season.year, end);
        const sa = pr.pos === "G" ? l.gp * 28 : 0;
        const at: Stretch = { gp: l.gp, g: l.g, a: l.a, sa, sv: pr.pos === "G" ? Math.round(sa * (l.svp ?? 0.9)) : 0 };
        const stretch: Stretch = { gp: at.gp - prev.gp, g: at.g - prev.g, a: at.a - prev.a, sa: (at.sa ?? 0) - (prev.sa ?? 0), sv: (at.sv ?? 0) - (prev.sv ?? 0) };
        const r = reads.includes(k) ? monthRead(f.name, f.pos, f.ovr, f.league, f.club, stretch) : null;
        if (r) add(f.id, `${MONTH[k]}: ${r.text}`, r.tone);
        prev = at;
      }
    } else if (reads.length) {
      // a pro's line is only known as a season total: one note for the stretch
      const stretch: Stretch = { gp: f.line.gp - m.gp, g: f.line.g - m.g, a: f.line.a - m.a, sa: (f.line.sa ?? 0) - m.sa, sv: (f.line.sv ?? 0) - m.sv };
      const label = reads.length > 1 ? `${MONTH[reads[0]]} to ${MONTH[reads[reads.length - 1]]}` : MONTH[reads[0]];
      const r = monthRead(f.name, f.pos, f.ovr, f.league, f.club, stretch);
      if (r) add(f.id, `${label}: ${r.text.replace(/ month/g, reads.length > 1 ? " stretch" : " month")}`, r.tone);
    }
    marks[f.id] = markOf(f, season.year, month);
  }
  if (Object.keys(notes).length || Object.keys(marks).length) gm.addFarmNotes(notes, marks);
}

/** What his line comes to over a full season, and in NHL terms (from the league's equivalency). */
export function paceOf(f: FarmPlayer): { season: number; nhl: number } | null {
  if (f.pos === "G" || f.line.gp < 5) return null;
  const ppg = (f.line.g + f.line.a) / f.line.gp, L = leagueOf(f.league);
  return { season: Math.round(ppg * L.games), nhl: Math.round(ppg * L.factor * 82) };
}
