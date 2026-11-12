/**
 * Keeps the preseason preview and weekly power rankings up to date: the
 * preview is made when a season opens (from each club's NHL roster), and the
 * rankings are recomputed every 7 days of the regular season.
 */
import leagueData from "../data/generated/league.json";
import type { LeagueTeam, LeaguePlayer } from "../engine/roster.ts";
import type { Season } from "../engine/season/season.ts";
import { currentDay, activeInjuries } from "../engine/season/season.ts";
import { splitRoster, aiAssignments } from "../engine/minors.ts";
import { projectPoints, powerScore, blurb, ord, SEASON_GAMES, type RankLine } from "../engine/rankings.ts";
import { useGm } from "./store.ts";
import { buildMagazine, MAG_VERSION, type Magazine } from "../engine/preview.ts";
import { isRookie } from "./awardsOffice.ts";
import { allPlayers } from "./league.ts";
import { peekSeason } from "./season/seasonSession.ts";

const LEAGUE = leagueData as unknown as { teams: LeagueTeam[] };
type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });

/** Each club's NHL roster, healthy players only (as of now). */
function nhlRosters(s: Gm, players: LeaguePlayer[], hurt: Set<number>) {
  const out: Record<string, LeaguePlayer[]> = {};
  for (const t of LEAGUE.teams) {
    const r = players.filter((p) => p.team === t.tri && !hurt.has(p.id) && !p.injury);
    out[t.tri] = splitRoster(r, t.tri === s.teamTri ? s.assignments : aiAssignments(r)).nhl;
  }
  return out;
}

export function projections(): Record<string, number> {
  const s = useGm.getState();
  const season = peekSeason();
  const hurt = new Set(season ? activeInjuries(season).filter((i) => i.returnDay - currentDay(season) > 20).map((i) => i.playerId) : []);
  const rosters = nhlRosters(s, poolOf(s), hurt);
  const proj: Record<string, number> = {};
  for (const t of LEAGUE.teams) proj[t.tri] = Math.round(projectPoints(rosters[t.tri]) * 10) / 10;
  return proj;
}

/** Make the preview for the season about to be (or being) played, if there isn't one. */
export function ensurePreview() {
  const s = useGm.getState();
  if (s.draft || s.fa) return;
  if (s.preview && s.preview.year === s.seasonYear && s.preview.mag?.v === MAG_VERSION) return;
  const season = peekSeason();
  const late = !!season && season.year === s.seasonYear && season.nextGame > 0;
  // keep the projections a season already has; the magazine is made with them
  const proj = s.preview?.year === s.seasonYear ? s.preview.proj : projections();
  const wasLate = s.preview?.year === s.seasonYear ? s.preview.late || late : late;
  s.setPreview({ year: s.seasonYear, proj, late: wasLate, mag: magazine(proj, wasLate) });
}

/** The season preview magazine, from the projections and each club's NHL roster. */
function magazine(proj: Record<string, number>, late: boolean): Magazine {
  const s = useGm.getState();
  const players = poolOf(s);
  const rosters = nhlRosters(s, players, new Set());
  const year = s.seasonYear;
  const lastSeason = (id: number) => {
    const rows = (s.careers[id] ?? []).filter((r) => r[0] === year - 1);
    if (rows.length) return { gp: rows.reduce((a, r) => a + r[2], 0), p: rows.reduce((a, r) => a + r[3] + r[4], 0), team: rows[rows.length - 1][1] };
    return null;
  };
  return buildMagazine({ year, late, teams: LEAGUE.teams, proj, nhl: rosters, lastSeason, rookie: (p) => isRookie(p, year, s.careers) });
}

function last10(season: Season, tri: string) {
  let w = 0, l = 0, otl = 0;
  for (let i = season.nextGame - 1; i >= 0 && w + l + otl < 10; i--) {
    const g = season.schedule[i];
    if (!g.result || (g.homeTri !== tri && g.awayTri !== tri)) continue;
    const mine = g.homeTri === tri ? g.result.homeGoals : g.result.awayGoals;
    const theirs = g.homeTri === tri ? g.result.awayGoals : g.result.homeGoals;
    if (mine > theirs) w++; else if (g.result.endedIn !== "REG") otl++; else l++;
  }
  return { w, l, otl, n: w + l + otl };
}

/** Recompute the power rankings if a week has passed (or none exist yet this season). */
export function updateRankings(season: Season, force = false) {
  const s = useGm.getState();
  if (season.year !== s.seasonYear) return;
  ensurePreview();
  const day = currentDay(season);
  const weeks = useGm.getState().rankings?.year === season.year ? useGm.getState().rankings!.weeks : [];
  const lastDay = weeks.length ? weeks[weeks.length - 1].day : -999;
  const anyGames = season.records[LEAGUE.teams[0].tri].gp > 0 || Object.values(season.records).some((r) => r.gp > 0);
  if (!anyGames || (!force && day - lastDay < 7)) return;

  const proj = useGm.getState().preview?.proj ?? projections();
  const players = poolOf(useGm.getState());
  const byId = new Map(players.map((p) => [p.id, p]));
  const injured = activeInjuries(season);
  const prev = weeks.length ? new Map(weeks[weeks.length - 1].lines.map((l) => [l.tri, l.rank])) : null;
  const projRank = new Map([...LEAGUE.teams].sort((a, b) => (proj[b.tri] ?? 0) - (proj[a.tri] ?? 0)).map((t, i) => [t.tri, i + 1]));

  const lines = LEAGUE.teams.map((t) => {
    const r = season.records[t.tri];
    const l10 = last10(season, t.tri);
    return { t, r, l10, score: powerScore({ proj: proj[t.tri] ?? 90, gp: r.gp, pts: r.pts, gf: r.gf, ga: r.ga, last10Pct: l10.n ? (2 * l10.w + l10.otl) / (2 * l10.n) : null }) };
  }).sort((a, b) => b.score - a.score);

  const out: RankLine[] = lines.map((x, i) => {
    const stats = Object.values(season.playerStats).filter((p) => p.team === x.t.tri);
    const top = stats.filter((p) => p.pos !== "G").sort((a, b) => b.p - a.p)[0];
    const g = stats.filter((p) => p.pos === "G").sort((a, b) => b.gp - a.gp)[0];
    const hurt = injured.filter((j) => j.team === x.t.tri && (byId.get(j.playerId)?.overall ?? 0) >= 85).map((j) => j.name);
    const pace = x.r.gp ? Math.round((x.r.pts / x.r.gp) * SEASON_GAMES) : Math.round(proj[x.t.tri] ?? 90);
    return {
      tri: x.t.tri, rank: i + 1, score: Math.round(x.score * 10) / 10,
      gp: x.r.gp, w: x.r.w, l: x.r.l, otl: x.r.otl, pts: x.r.pts, gf: x.r.gf, ga: x.r.ga,
      last10: `${x.l10.w}-${x.l10.l}-${x.l10.otl}`, proj: proj[x.t.tri] ?? 0,
      blurb: blurb({
        team: x.t.short, rank: i + 1, prev: prev?.get(x.t.tri) ?? null, projRank: projRank.get(x.t.tri) ?? 16, gp: x.r.gp, streak: x.r.streak,
        topScorer: top ? { name: top.name, pts: top.p, g: top.g } : undefined,
        goalie: g && g.shotsAgainst ? { name: g.name, sv: g.saves / g.shotsAgainst, gp: g.gp } : undefined,
        hurt, pace, proj: proj[x.t.tri] ?? 90,
      }),
    };
  });
  const opening = season.schedule[0]?.day ?? 0;
  const week = Math.max(1, Math.ceil((day - opening) / 7)); // weeks of the season played
  useGm.getState().pushRankings(season.year, { week, day, lines: out });

  // your club's big moves make the inbox
  const you = s.teamTri;
  if (!you) return;
  const mine = out.find((l) => l.tri === you)!;
  const was = prev?.get(you);
  if (was == null || Math.abs(was - mine.rank) >= 3 || (mine.rank <= 3 && was > 3)) {
    useGm.getState().postMessages([{
      id: `rank-${season.year}-${week}`, kind: "season", year: season.year, when: `Day ${day}`, read: false,
      tone: was != null && mine.rank < was ? "good" : was != null && mine.rank > was ? "warn" : undefined,
      title: `Power rankings: ${ord(mine.rank)}${was != null ? ` (${mine.rank < was ? "up" : "down"} ${Math.abs(was - mine.rank)})` : ""}`,
      body: `Week ${week}: the ${LEAGUE.teams.find((t) => t.tri === you)?.short} are ${ord(mine.rank)} in the power rankings. ${mine.blurb}`,
      links: [{ label: "See the rankings", view: "rankings" }],
    }]);
  }
}
