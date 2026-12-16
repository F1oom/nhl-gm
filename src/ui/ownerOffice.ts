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
import { capForYear } from "../engine/contracts.ts";
import { ownerGoals, review, type GoalOutcome, type LiveState, type OwnerGoal, type SeasonResult } from "../engine/owner.ts";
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
  gm.setOwnerGoals(ownerGoals(gm.seasonYear, tri, strengthRank(tri, players), LEAGUE.teams.length, capForYear(gm.seasonYear), payrollOf(gm, players), young));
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

function payrollOf(gm: Gm, players: LeaguePlayer[]) {
  return gm.teamTri ? capUsedFor(gm.teamTri, players, gm.assignments, gm.teamTri, gm.deadCap) : 0;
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
    extras.push({ text: v.text, met: v.met, detail: v.met ? "Promise kept" : "Promise broken", delta: v.trust });
    if (fans != null) gm.setFans(fans + v.fans, gm.fans.day, season.year);
  }
  gm.applyOwnerReview(review(goals, result, gm.owner.trust, extras, ownerLossScale(gm.difficulty?.owner ?? "normal")));
}

