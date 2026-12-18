/**
 * Glue between the owner (engine/owner.ts) and the live game: sets this
 * season's goals when it opens, measures progress against them, and runs the
 * review when the season is over.
 */
import leagueData from "../data/generated/league.json";
import type { LeaguePlayer, LeagueTeam } from "../engine/roster.ts";
import type { Season } from "../engine/season/season.ts";
import { conferenceField } from "../engine/season/standings.ts";
import { teamStrength } from "../engine/aiCoach.ts";
import { capForYear, capFloorForYear } from "../engine/contracts.ts";
import { ownerGoals, review, checkIn, CHECK_INS, SEASON_GAMES, FIRED_BELOW, type OwnerReview, type GoalOutcome, type LiveState, type OwnerGoal, type SeasonResult } from "../engine/owner.ts";
import { fanVerdict, promiseVerdict } from "../engine/press.ts";
import { useGm, capUsedFor } from "./store.ts";
import { allPlayers } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { ownerLossScale } from "../engine/difficulty.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[] };

type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (gm: Gm) => allPlayers({ rosters: gm.rosters, playerMods: gm.playerMods, prospects: gm.prospects, contracts: gm.contracts, retired: gm.retired, ltir: gm.ltir });

/** Where a team's roster ranks in the league (0 = strongest). */
export function strengthRank(tri: string, players: LeaguePlayer[]): number {
  const scores = LEAGUE.teams.map((t) => ({ tri: t.tri, s: teamStrength(players.filter((p) => p.team === t.tri)) }));
  scores.sort((a, b) => b.s - a.s);
  return Math.max(0, scores.findIndex((x) => x.tri === tri));
}

/** Give the owner a set of goals for the season about to be (or being) played. */
export function ensureOwnerGoals() {
  const gm = useGm.getState();
  const tri = gm.teamTri;
  if (!tri || gm.draft || gm.fa || gm.owner.fired) return;
  const g = gm.owner.goals;
  if (g && g.year === gm.seasonYear && g.team === tri) return;
  const season = peekSeason();
  if (season && season.year === gm.seasonYear && season.phase !== "regular") return; // too late in the year to set goals
  const players = poolOf(gm);
  const young = players.filter((p) => p.team === tri && (p.age ?? 99) <= 23).length;
  gm.setOwnerGoals(ownerGoals(gm.seasonYear, tri, strengthRank(tri, players), LEAGUE.teams.length, capForYear(gm.seasonYear), payrollOf(gm, players), young, capFloorForYear(gm.seasonYear)));
}

export function playoffRun(season: Season, tri: string) {
  const po = season.playoffs;
  let made = false, won = 0, out = false;
  if (po) {
    for (const round of po.rounds) {
      const s = round.find((x) => x.high === tri || x.low === tri);
      if (!s) continue;
      made = true;
      if (s.winner === tri) won++;
      else if (s.winner) out = true;
    }
  }
  return { made, won, out, champion: po?.champion === tri };
}

function youthGames(season: Season, tri: string, players: LeaguePlayer[], g: OwnerGoal | undefined): number[] {
  const age = g && g.kind === "youth" ? g.age : 23;
  const byId = new Map(players.map((p) => [p.id, p]));
  return Object.values(season.playerStats)
    .filter((st) => st.team === tri && (byId.get(st.id)?.age ?? 99) <= age)
    .map((st) => st.gp);
}

/** What you're spending (a floor penalty is money paid, not payroll: it doesn't count toward the floor goal). */
export function payrollOf(gm: Gm, players: LeaguePlayer[]) {
  if (!gm.teamTri) return 0;
  const penalty = (gm.deadCap[gm.teamTri] ?? []).filter((c) => c.floor && c.years > 0).reduce((s, c) => s + c.annual, 0);
  return capUsedFor(gm.teamTri, players, gm.assignments, gm.teamTri, gm.deadCap) - penalty;
}

/** Opening night is close and payroll is under the floor: how far under (0 when it's fine, or the penalty is already paid). */
export function floorShortfall(gm: Gm = useGm.getState()): number {
  if (!gm.teamTri || gm.draft || gm.fa) return 0;
  if ((gm.deadCap[gm.teamTri] ?? []).some((c) => c.floor && c.years > 0)) return 0;
  return Math.max(0, capFloorForYear(gm.seasonYear) - payrollOf(gm, poolOf(gm)));
}

/**
 * The owner's in-season check-ins: a third and two-thirds of the way through
 * the regular season. Trust moves on the results so far and the fans' mood;
 * a GM whose trust runs out is fired on the spot.
 */
export function runOwnerCheckIn(season: Season | null = peekSeason()) {
  const gm = useGm.getState();
  const tri = gm.teamTri;
  const goals = gm.owner.goals;
  if (!season || season.phase !== "regular" || !tri || !goals || gm.owner.fired) return;
  if (goals.year !== season.year || goals.team !== tri || season.year !== gm.seasonYear) return;
  const gp = season.records[tri]?.gp ?? 0;
  CHECK_INS.forEach((frac, i) => {
    const mark = i + 1;
    const now = useGm.getState();
    if (now.owner.fired || gp < Math.round(SEASON_GAMES * frac)) return;
    if ((now.owner.checkIns ?? []).some((c) => c.year === season.year && c.team === tri && c.mark === mark)) return;
    const st = liveState(season);
    if (!st) return;
    const fans = now.fans?.year === season.year ? now.fans.value : null;
    const raw = checkIn(goals, st, fans);
    const delta = raw.delta < 0 ? Math.round(raw.delta * ownerLossScale(now.difficulty?.owner ?? "normal")) : raw.delta;
    const trustBefore = now.owner.trust;
    const trustAfter = Math.max(0, Math.min(100, trustBefore + delta));
    const rec = season.records[tri];
    const record = `${rec.w}-${rec.l}-${rec.otl}`;
    const fired: OwnerReview | null = trustAfter < FIRED_BELOW ? {
      year: season.year, team: tri, cupBonus: 0, trustBefore, trustAfter, midSeason: true,
      outcomes: [{ text: `The owner's ${mark === 1 ? "first" : "second"} check-in`, met: false, detail: `${record}. ${raw.note}`, delta }],
      verdict: "The owner has seen enough and isn't waiting for the season to end.",
    } : null;
    now.ownerCheckIn({ year: season.year, team: tri, mark, delta, trustAfter, note: raw.note }, fired);
    const tone = delta > 0 ? "good" : delta <= -6 ? "bad" : delta < 0 ? "warn" : undefined;
    now.postMessages([{
      id: `owner-checkin-${season.year}-${tri}-${mark}`, kind: "owner", year: season.year, when: `${rec.gp} games in`, tone, read: false,
      title: fired ? "You’ve been fired" : delta < 0 ? "The owner isn’t happy" : delta > 0 ? "The owner likes what they see" : "The owner checks in",
      body: `${record} after ${rec.gp} games. ${raw.note} Trust ${delta >= 0 ? "went" : "fell"} from ${trustBefore} to ${trustAfter}${fired ? ", and they’ve made a change." : trustAfter < 40 ? ": you’re on the hot seat." : "."}`,
      links: [{ label: "Owner", view: "owner" }],
    }]);
  });
}

/** Progress so far this season, for the owner's office. */
export function liveState(season: Season | null): LiveState | null {
  const gm = useGm.getState();
  const tri = gm.teamTri;
  if (!tri) return null;
  const players = poolOf(gm);
  const youthGoal = gm.owner.goals?.goals.find((x) => x.kind === "youth");
  const base = { payroll: payrollOf(gm, players) };
  if (!season || season.year !== gm.seasonYear) {
    return { ...base, phase: "regular", points: 0, gamesPlayed: 0, inPlayoffSpot: false, madePlayoffs: false, roundsWon: 0, eliminated: false, youthGames: [] };
  }
  const rec = season.records[tri];
  const team = LEAGUE.teams.find((t) => t.tri === tri);
  let inSpot = false;
  if (team && rec.gp > 0) {
    const f = conferenceField(LEAGUE.teams, season.records, team.conference);
    inSpot = f.some((m) => m.high === tri || m.low === tri);
  }
  const run = playoffRun(season, tri);
  return {
    ...base,
    phase: season.phase,
    points: rec.pts,
    gamesPlayed: rec.gp,
    inPlayoffSpot: inSpot,
    madePlayoffs: run.made,
    roundsWon: run.won,
    eliminated: run.out || (season.phase !== "regular" && !run.made),
    youthGames: youthGames(season, tri, players, youthGoal),
  };
}

/** When the season is over, the owner sits you down. Runs once per season. */
export function runOwnerReview(season: Season | null = peekSeason()) {
  const gm = useGm.getState();
  const tri = gm.teamTri;
  const goals = gm.owner.goals;
  if (!season || season.phase !== "complete" || !tri || !goals) return;
  if (goals.year !== season.year || goals.team !== tri) return;
  if (gm.owner.reviews.some((r) => r.year === season.year && r.team === tri)) return;
  const players = poolOf(gm);
  const run = playoffRun(season, tri);
  const youthGoal = goals.goals.find((x) => x.kind === "youth");
  const threshold = youthGoal && youthGoal.kind === "youth" ? youthGoal.games : 40;
  const result: SeasonResult = {
    points: season.records[tri].pts,
    gamesPlayed: season.records[tri].gp,
    madePlayoffs: run.made,
    roundsWon: run.won,
    champion: run.champion,
    payroll: payrollOf(gm, players),
    youthWithGames: youthGames(season, tri, players, youthGoal).filter((n) => n >= threshold).length,
  };
  // the fans count too, and so does anything you promised the media on media day
  const extras: GoalOutcome[] = [];
  const fans = gm.fans?.year === season.year ? gm.fans.value : null;
  if (fans != null) { const v = fanVerdict(fans); extras.push({ text: "Keep the fans on side", met: v.met, detail: v.detail, delta: v.delta }); }
  const promise = gm.press?.promise?.year === season.year ? gm.press.promise : null;
  if (promise) {
    const v = promiseVerdict(promise.kind, { madePlayoffs: run.made, champion: run.champion });
    const scaled = v.trust < 0 ? Math.round(v.trust * ownerLossScale(gm.difficulty?.owner ?? "normal")) : v.trust;
    extras.push({ text: v.text, met: v.met, detail: v.met ? "Promise kept" : "Promise broken", delta: scaled });
    if (fans != null) gm.setFans(fans + v.fans, gm.fans.day, season.year);
  }
  gm.applyOwnerReview(review(goals, result, gm.owner.trust, extras, ownerLossScale(gm.difficulty?.owner ?? "normal")));
}

