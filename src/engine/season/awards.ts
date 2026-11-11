/**
 * End-of-season awards.
 *
 * The stat titles go to the leaders: the Art Ross (points, goals break ties)
 * and the Rocket Richard (goals). The voted trophies run a ballot
 * (engine/season/voting.ts) over a résumé built from the season:
 *  - Hart (MVP): production weighted by how much his team won; a dominant
 *    goalie can contend.
 *  - Norris (best defenceman), Vezina (best goalie, voted by the GMs).
 *  - Calder (best rookie): fewer than 26 NHL games in any earlier season and
 *    6+ in no more than one, and under 26.
 *  - Selke (best defensive forward): defensive play, plus-minus, a little
 *    two-way production.
 *  - Lady Byng (sportsmanship): points with very few penalty minutes.
 *  - Jack Adams (coach) and GM of the Year: the clubs that most beat their
 *    preseason projections (the GM vote counts the playoff run too).
 * Plus the All-Star first and second teams and the All-Rookie team. The
 * Presidents' Trophy (best record) and the Conn Smythe (playoff MVP) are
 * recorded alongside.
 */
import type { SeasonPlayerStat, TeamRecord } from "./types.ts";
import { runVote, leaders, WRITERS, GMS, BROADCASTERS, BYNG, type BallotLine, type Candidate } from "./voting.ts";

export interface AwardWinner {
  trophy: string;
  playerId: number;
  name: string;
  team: string;
  pos: string;
  detail: string;
}
/** A coach's or GM's award (no player attached). */
export interface StaffWinner { trophy: string; name: string; team: string; detail: string }
export interface AllStar { slot: "C" | "LW" | "RW" | "D" | "G" | "F"; playerId: number; name: string; team: string; detail: string }

export type BallotKey = "hart" | "artRoss" | "rocket" | "norris" | "vezina" | "calder" | "selke" | "ladyByng" | "jackAdams" | "gmOfYear";

export interface SeasonAwards {
  presidentsTeam: string;
  presidentsDetail: string;
  hart: AwardWinner | null;
  artRoss: AwardWinner | null;
  rocket: AwardWinner | null;
  norris: AwardWinner | null;
  vezina: AwardWinner | null;
  connSmythe?: AwardWinner | null; // playoff MVP
  // added with awards night (older seasons lack them)
  calder?: AwardWinner | null;
  selke?: AwardWinner | null;
  ladyByng?: AwardWinner | null;
  jackAdams?: StaffWinner | null;
  gmOfYear?: StaffWinner | null;
  ballots?: Partial<Record<BallotKey, BallotLine[]>>; // the top of each vote
  allStars?: { first: AllStar[]; second: AllStar[]; rookies: AllStar[] };
}

/** What the awards need beyond the stat lines. All optional: without them those awards are skipped. */
export interface AwardContext {
  year: number;
  rookie?: (id: number) => boolean;
  defense?: (id: number) => number; // a forward's defensive reputation (0 is typical; two-way specialists score 20-30)
  coachOf?: (tri: string) => string;
  gmOf?: (tri: string) => string;
  proj?: Record<string, number>; // preseason projected points
  rounds?: Record<string, number>; // playoff series won
  partial?: number; // share of the season played (mid-season award races scale the games-played minimums)
}

const VEZINA_MIN_GP = 25; // a goalie needs a real workload to qualify
const FWD = new Set(["C", "LW", "RW"]);

function pickMax<T>(items: T[], score: (x: T) => number): T | null {
  let best: T | null = null;
  let bestV = -Infinity;
  for (const x of items) {
    const v = score(x);
    if (v > bestV) { bestV = v; best = x; }
  }
  return best;
}

function winner(trophy: string, s: SeasonPlayerStat, detail: string): AwardWinner {
  return { trophy, playerId: s.id, name: s.name, team: s.team, pos: s.pos, detail };
}

const svp = (g: SeasonPlayerStat) => (g.shotsAgainst ? g.saves / g.shotsAgainst : 0);
const svText = (g: SeasonPlayerStat) => svp(g).toFixed(3).replace(/^0/, "");
const skDetail = (s: SeasonPlayerStat) => `${s.p} pts (${s.g}G, ${s.a}A), ${s.pm >= 0 ? "+" : ""}${s.pm}`;
const gDetail = (g: SeasonPlayerStat) => `${svText(g)} SV%, ${g.gWins} W, ${g.shutouts} SO`;

export function computeAwards(
  stats: Record<number, SeasonPlayerStat>,
  records: Record<string, TeamRecord>,
  ctx?: AwardContext,
): SeasonAwards {
  const all = Object.values(stats);
  const f = Math.max(0.1, Math.min(1, ctx?.partial ?? 1));
  const min = (gp: number) => Math.max(3, Math.round(gp * f));
  const skaters = all.filter((s) => s.pos !== "G" && s.gp > 0);
  const goalies = all.filter((s) => s.pos === "G" && s.gp > 0 && s.shotsAgainst > 0);
  const winPct = (team: string) => {
    const r = records[team];
    return r && r.gp > 0 ? r.pts / (r.gp * 2) : 0.5;
  };
  const seed = (k: number) => (ctx?.year ?? 0) * 1009 + k * 7919;
  const cand = (s: SeasonPlayerStat, score: number, detail: string): Candidate => ({ id: s.id, name: s.name, team: s.team, pos: s.pos, score, detail });
  const value = (s: SeasonPlayerStat) => s.p + 0.35 * s.g + 0.1 * s.pm;
  // (mid-season, save percentage counts for less: it doesn't grow with games the way points and wins do)
  const goalieValue = (g: SeasonPlayerStat) => (svp(g) - 0.9) * 1200 * f + g.gWins * 0.9;
  const vezinaScore = (g: SeasonPlayerStat) => (svp(g) - 0.9) * 1500 + g.gWins * 0.6 + g.gp * 0.15 + g.shutouts * 0.5;
  const norrisScore = (s: SeasonPlayerStat) => s.p + 0.2 * s.pm + 0.2 * s.g;
  const byId = new Map(all.map((s) => [s.id, s]));
  const toWinner = (trophy: string, b: BallotLine | undefined) => { const s = b && byId.get(b.id); return s ? winner(trophy, s, b!.detail) : null; };

  const ballots: Partial<Record<BallotKey, BallotLine[]>> = {};
  const top = (k: BallotKey, lines: BallotLine[]) => { ballots[k] = lines.slice(0, 5); return lines[0]; };

  // stat titles
  const artRoss = top("artRoss", leaders(skaters.map((s) => cand(s, s.p + s.g / 1000, `${s.p} pts (${s.g}G, ${s.a}A)`))));
  const rocket = top("rocket", leaders(skaters.map((s) => cand(s, s.g + s.p / 1000, `${s.g} goals`))));

  // voted trophies
  const hart = top("hart", runVote([
    ...skaters.filter((s) => s.gp >= min(40)).map((s) => cand(s, value(s) * (0.7 + 0.6 * winPct(s.team)), skDetail(s))),
    ...goalies.filter((g) => g.gp >= min(40)).map((g) => cand(g, goalieValue(g) * 1.4 * (0.7 + 0.6 * winPct(g.team)), gDetail(g))),
  ], WRITERS, seed(1)));
  const norris = top("norris", runVote(skaters.filter((s) => s.pos === "D" && s.gp >= min(40)).map((s) => cand(s, norrisScore(s), skDetail(s))), WRITERS, seed(2)));
  const vezina = top("vezina", runVote(goalies.filter((g) => g.gp >= min(VEZINA_MIN_GP)).map((g) => cand(g, vezinaScore(g), gDetail(g))), GMS, seed(3)));

  let calder: BallotLine | undefined, selke: BallotLine | undefined;
  const rookieScore = (s: SeasonPlayerStat) => (s.pos === "G" ? goalieValue(s) * 1.1 : value(s) * (s.pos === "D" ? 1.2 : 1));
  const rookies = ctx?.rookie ? all.filter((s) => s.gp >= min(20) && ctx.rookie!(s.id) && (s.pos !== "G" || s.shotsAgainst > 0)) : [];
  if (ctx?.rookie) calder = top("calder", runVote(rookies.map((s) => cand(s, rookieScore(s), s.pos === "G" ? gDetail(s) : skDetail(s))), WRITERS, seed(4)));
  if (ctx?.defense) {
    const def = ctx.defense;
    selke = top("selke", runVote(skaters.filter((s) => FWD.has(s.pos) && s.gp >= min(50))
      .map((s) => cand(s, def(s.id) + Math.max(-20, Math.min(30, s.pm)) * 0.35 + s.p * 0.03 + (s.pos === "C" ? 4 : 0), skDetail(s))), WRITERS, seed(5)));
  }
  const byng = top("ladyByng", runVote(skaters.filter((s) => s.gp >= min(60) && s.p >= Math.round(30 * f))
    .map((s) => cand(s, s.p * (1 - Math.min(s.pim, 40) / 50) + (s.pim <= 12 ? 10 : 0), `${s.p} pts, ${s.pim} PIM`)), BYNG, seed(6)));

  // the clubs that beat expectations
  const teams = Object.values(records).filter((r) => r.gp > 0);
  const over = (r: TeamRecord) => r.pts - (ctx?.proj?.[r.tri] ?? r.pts);
  let jackAdams: StaffWinner | null = null, gmOfYear: StaffWinner | null = null;
  if (ctx?.proj && ctx.coachOf) {
    const b = top("jackAdams", runVote(teams.map((r) => ({ id: -1, name: ctx.coachOf!(r.tri), team: r.tri, pos: "Coach", score: over(r) + (winPct(r.tri) - 0.5) * 20, detail: `${r.w}-${r.l}-${r.otl}, ${r.pts} pts (${Math.round(over(r)) >= 0 ? "+" : ""}${Math.round(over(r))} on the projection)` })), BROADCASTERS, seed(7)));
    if (b) jackAdams = { trophy: "Jack Adams", name: b.name, team: b.team, detail: b.detail };
  }
  if (ctx?.proj && ctx.gmOf) {
    const b = top("gmOfYear", runVote(teams.map((r) => { const rd = ctx.rounds?.[r.tri] ?? 0; return { id: -1, name: ctx.gmOf!(r.tri), team: r.tri, pos: "GM", score: over(r) + rd * 8, detail: `${r.pts} pts (${Math.round(over(r)) >= 0 ? "+" : ""}${Math.round(over(r))} on the projection)${rd ? `, won ${rd} playoff round${rd === 1 ? "" : "s"}` : ""}` }; }), GMS, seed(8)));
    if (b) gmOfYear = { trophy: "GM of the Year", name: b.name, team: b.team, detail: b.detail };
  }

  // All-Star teams: a vote at each position; first team the winner(s), second the next
  const star = (slot: AllStar["slot"], b: BallotLine): AllStar => ({ slot, playerId: b.id, name: b.name, team: b.team, detail: b.detail });
  const first: AllStar[] = [], second: AllStar[] = [];
  const posVote = (slot: AllStar["slot"], pool: Candidate[], n: number, k: number) => {
    const v = runVote(pool, { voters: 190, scale: [3, 1], noise: 0.07 }, seed(20 + k));
    v.slice(0, n).forEach((b) => first.push(star(slot, b)));
    v.slice(n, n * 2).forEach((b) => second.push(star(slot, b)));
  };
  const fwdPool = (pos: string) => skaters.filter((s) => s.pos === pos && s.gp >= min(40)).map((s) => cand(s, value(s), skDetail(s)));
  posVote("C", fwdPool("C"), 1, 1);
  posVote("LW", fwdPool("LW"), 1, 2);
  posVote("RW", fwdPool("RW"), 1, 3);
  // defencemen: rank the vote and take two per team
  const dVote = runVote(skaters.filter((s) => s.pos === "D" && s.gp >= min(40)).map((s) => cand(s, norrisScore(s), skDetail(s))), { voters: 190, scale: [3, 3, 1, 1], noise: 0.07 }, seed(24));
  dVote.slice(0, 2).forEach((b) => first.push(star("D", b)));
  dVote.slice(2, 4).forEach((b) => second.push(star("D", b)));
  posVote("G", goalies.filter((g) => g.gp >= min(VEZINA_MIN_GP)).map((g) => cand(g, vezinaScore(g), gDetail(g))), 1, 5);
  // All-Rookie: the best three forwards, two defencemen and a goalie among the rookies
  const rookieTeam: AllStar[] = [];
  if (rookies.length) {
    const rank = (pos: (s: SeasonPlayerStat) => boolean, n: number, slot: AllStar["slot"]) =>
      rookies.filter(pos).sort((a, b) => rookieScore(b) - rookieScore(a)).slice(0, n)
        .forEach((s) => rookieTeam.push({ slot, playerId: s.id, name: s.name, team: s.team, detail: s.pos === "G" ? gDetail(s) : skDetail(s) }));
    rank((s) => FWD.has(s.pos), 3, "F");
    rank((s) => s.pos === "D", 2, "D");
    rank((s) => s.pos === "G", 1, "G");
  }

  const pres = pickMax(Object.values(records), (r) => r.pts);
  const ar = artRoss && byId.get(artRoss.id), rr = rocket && byId.get(rocket.id);

  return {
    presidentsTeam: pres?.tri ?? "",
    presidentsDetail: pres ? `${pres.pts} pts` : "",
    artRoss: ar ? winner("Art Ross", ar, `${ar.p} pts (${ar.g}G–${ar.a}A)`) : null,
    rocket: rr ? winner("Rocket Richard", rr, `${rr.g} goals`) : null,
    hart: toWinner("Hart (MVP)", hart),
    norris: toWinner("Norris", norris),
    vezina: toWinner("Vezina", vezina),
    calder: ctx?.rookie ? toWinner("Calder", calder) : undefined,
    selke: ctx?.defense ? toWinner("Selke", selke) : undefined,
    ladyByng: toWinner("Lady Byng", byng),
    jackAdams, gmOfYear,
    ballots,
    allStars: { first, second, rookies: rookieTeam },
  };
}

/**
 * Conn Smythe: playoff MVP. Production over the run, with a strong lean to the
 * champion (it almost always goes to someone on the Cup winner); goalies are
 * judged on save percentage and wins with a real workload.
 */
export function computeConnSmythe(playoffStats: Record<number, SeasonPlayerStat>, champion: string | null): AwardWinner | null {
  const all = Object.values(playoffStats).filter((s) => s.gp > 0);
  const lean = (s: SeasonPlayerStat) => (s.team === champion ? 1.5 : 1);
  const skater = pickMax(all.filter((s) => s.pos !== "G"), (s) => (s.p + s.g * 0.5 + s.pm * 0.1) * lean(s));
  const goalie = pickMax(all.filter((s) => s.pos === "G" && s.gp >= 8 && s.shotsAgainst > 0), (s) => ((s.saves / s.shotsAgainst - 0.9) * 350 + s.gWins * 1.4) * lean(s));
  const skScore = skater ? (skater.p + skater.g * 0.5 + skater.pm * 0.1) * lean(skater) : -1;
  const gScore = goalie ? ((goalie.saves / goalie.shotsAgainst - 0.9) * 350 + goalie.gWins * 1.4) * lean(goalie) : -1;
  if (goalie && gScore > skScore) {
    return winner("Conn Smythe", goalie, `${(goalie.saves / goalie.shotsAgainst).toFixed(3).replace(/^0/, "")} SV%, ${goalie.gWins} W in the playoffs`);
  }
  return skater ? winner("Conn Smythe", skater, `${skater.g}G ${skater.a}A in ${skater.gp} playoff GP`) : null;
}

/** The trophies on awards night, in order, with what each is for. */
export const TROPHIES: { key: BallotKey; name: string; what: string; panel: string }[] = [
  { key: "hart", name: "Hart Trophy", what: "most valuable player", panel: "Writers' vote" },
  { key: "vezina", name: "Vezina Trophy", what: "best goaltender", panel: "GMs' vote" },
  { key: "norris", name: "Norris Trophy", what: "best defenceman", panel: "Writers' vote" },
  { key: "calder", name: "Calder Trophy", what: "rookie of the year", panel: "Writers' vote" },
  { key: "selke", name: "Selke Trophy", what: "best defensive forward", panel: "Writers' vote" },
  { key: "ladyByng", name: "Lady Byng Trophy", what: "sportsmanship and skill", panel: "Writers' vote" },
  { key: "jackAdams", name: "Jack Adams Award", what: "coach of the year", panel: "Broadcasters' vote" },
  { key: "gmOfYear", name: "GM of the Year", what: "general manager of the year", panel: "GMs' vote" },
  { key: "artRoss", name: "Art Ross Trophy", what: "scoring champion", panel: "Points" },
  { key: "rocket", name: "Rocket Richard Trophy", what: "goal-scoring champion", panel: "Goals" },
];

/** Trophies that matter at the negotiating table, recent ones only (the last two seasons). */
const BIG = ["hart", "vezina", "norris"] as const;
const SMALL = ["calder", "selke", "artRoss", "rocket", "connSmythe"] as const;

/** How much more an award winner asks for: a few percent per recent honour, up to 12%. */
export function awardPremium(history: { year: number; awards: SeasonAwards }[], playerId: number, year: number): { mult: number; why: string[] } {
  let pct = 0;
  const why: string[] = [];
  for (const h of history) {
    if (h.year < year - 2) continue;
    for (const k of BIG) { const w = h.awards[k]; if (w?.playerId === playerId) { pct += 6; why.push(`${w.trophy} ${h.year}`); } }
    for (const k of SMALL) { const w = h.awards[k]; if (w?.playerId === playerId) { pct += 3; why.push(`${w.trophy} ${h.year}`); } }
    if (h.awards.allStars?.first.some((x) => x.playerId === playerId)) { pct += 3; why.push(`First-team All-Star ${h.year}`); }
  }
  return { mult: 1 + Math.min(12, pct) / 100, why };
}
