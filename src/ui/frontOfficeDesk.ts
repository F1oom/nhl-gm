/**
 * In-season coaching changes around the league: once a week, every AI club
 * checks its coach's seat (pace against the preseason projection, losing
 * streaks), and the hottest seats can end in a firing. The replacement is an
 * interim from the bench or the best coach out of work; the fired coach joins
 * the pool you can hire from.
 */
import type { Season } from "../engine/season/season.ts";
import { currentDay } from "../engine/season/season.ts";
import { seatHeat, fireNow, pickCoach, MAX_FIRINGS } from "../engine/frontOffice.ts";
import { ROLES } from "../engine/coaches.ts";
import { useGm, staffFor } from "./store.ts";
import { TEAMS } from "./league.ts";

type Gm = ReturnType<typeof useGm.getState>;

/** Every AI club's seat heat right now (for the hot-seat column). */
export function seatHeats(gm: Gm, season: Season): { tri: string; heat: number; coach: string }[] {
  const proj = gm.preview?.year === season.year ? gm.preview.proj : null;
  // a coach hired during the season gets a honeymoon
  const fresh = new Set((gm.frontOffice?.moves ?? []).filter((m) => m.year === season.year && m.kind === "coach" && m.when !== "Offseason").map((m) => m.tri));
  return TEAMS.filter((t) => t.tri !== gm.teamTri && !fresh.has(t.tri)).map((t) => {
    const rec = season.records[t.tri];
    const head = staffFor(gm, t.tri).head;
    return { tri: t.tri, coach: head?.name ?? "", heat: rec ? seatHeat({ gp: rec.gp, pts: rec.pts, proj: proj?.[t.tri] ?? 92, streak: rec.streak, rating: head?.rating ?? 60 }) : 0 };
  }).sort((a, b) => b.heat - a.heat);
}

export function afterFrontOffice(season: Season) {
  const gm = useGm.getState();
  if (!gm.teamTri || season.year !== gm.seasonYear || season.phase !== "regular") return;
  const y = season.year;
  const day = currentDay(season);
  const week = Math.floor(day / 7);
  const fo = gm.frontOffice?.year === y ? gm.frontOffice : { year: y, week: 0, firings: 0, moves: [] };
  if (week <= fo.week) return;
  gm.setFrontOffice({ year: y, week, firings: fo.firings });
  let firings = fo.firings;
  const firedThisYear = new Set((gm.frontOffice?.moves ?? []).filter((m) => m.year === y && m.kind === "coach" && m.when !== "Offseason").map((m) => m.tri));
  for (const { tri, heat } of seatHeats(gm, season)) {
    if (firings >= MAX_FIRINGS) break;
    if (firedThisYear.has(tri)) continue;
    const rec = season.records[tri];
    if (!fireNow(heat, rec.gp, (y * 131 + week * 977 + TEAMS.findIndex((t) => t.tri === tri) * 31) >>> 0)) continue;
    const s = useGm.getState();
    const out = staffFor(s, tri).head;
    if (!out) continue;
    const employed = new Set([...TEAMS.map((t) => staffFor(s, t.tri).head?.id), ...ROLES.map((r) => staffFor(s, s.teamTri!)[r]?.id)].filter((x): x is string => !!x));
    const { coach, interim } = pickCoach(s.coachPool ?? [], y, employed, (y * 7 + week * 101 + tri.charCodeAt(0)) >>> 0, true);
    const team = TEAMS.find((t) => t.tri === tri)!;
    const record = `${rec.w}-${rec.l}-${rec.otl}`;
    const reason = rec.streak <= -5 ? `${-rec.streak} straight losses` : `${/^(8|11|18)\b|^8\d/.test(record) ? "an" : "a"} ${record} start`;
    s.changeCoach(tri, coach, { year: y, when: `Day ${day}`, tri, kind: "coach", out: out.name, in: coach.name, reason, interim });
    s.postMessages([{ id: `fo-${y}-${tri}-coach-mid`, kind: "league", year: y, when: `Day ${day}`, read: false, tone: undefined,
      title: `The ${team.name} fire coach ${out.name}`,
      body: `After ${reason}, the ${team.name} have fired head coach ${out.name}. ${interim ? `${coach.name} takes over on an interim basis.` : `${coach.name} (rated ${coach.rating}) takes over.`} ${out.name} (rated ${out.rating}) is now available, if you're looking for a coach.`,
      links: [{ label: "Club page", club: tri }, { label: "Coaching staff", view: "staff" }] }]);
    firings++;
    firedThisYear.add(tri);
    break; // at most one change a week around the league
  }
}
