/**
 * The end of a season: recording it (awards, the record book, career lines),
 * a review of your club's year told from what actually happened, and the
 * steps from here through the offseason.
 */
import { an, anWord, count } from "../engine/words.ts";
import { signed } from "./format.ts";
import { useGm, type TeamSeasonLine } from "./store.ts";
type Gm = ReturnType<typeof useGm.getState>;
import { LEAGUE, allPlayers, teamByTri } from "./league.ts";
import type { Season } from "../engine/season/season.ts";
import { rank } from "../engine/season/standings.ts";
import { computeAwards, computeConnSmythe, type SeasonAwards } from "../engine/season/awards.ts";
import { awardContext, isRookie } from "./awardsOffice.ts";
import { baseDraftOrder } from "../engine/offseason/draft.ts";
import { fmtDay, whenLabel } from "../engine/season/calendar.ts";
import { deskFor } from "./deskOffice.ts";
import { affiliateOf, ahlClub, rankAhl, divisionClubs } from "../engine/ahl.ts";
import { KIND_LABEL, GOOD_KINDS } from "../engine/arcs.ts";

/** How far a club went. */
export function resultOf(season: Season, tri: string): string {
  const po = season.playoffs;
  if (po?.champion === tri) return "Won the Stanley Cup";
  if (po) {
    for (let r = po.rounds.length - 1; r >= 0; r--) {
      const s = po.rounds[r].find((x) => x.high === tri || x.low === tri);
      if (s) return s.winner && s.winner !== tri ? `Lost in the ${po.roundNames[r]}` : `Reached the ${po.roundNames[r]}`;
    }
  }
  return season.phase === "regular" ? "Season in progress" : "Missed the playoffs";
}

/** The season's awards: voted once when it ends (the record book keeps them after). */
export function seasonAwards(season: Season, gm: Gm = useGm.getState()): SeasonAwards | null {
  if (season.phase !== "complete") return null;
  const kept = gm.history.find((h) => h.year === season.year)?.awards;
  return kept ?? { ...computeAwards(season.playerStats, season.records, awardContext(season, gm)), connSmythe: computeConnSmythe(season.playoffStats ?? {}, season.playoffs?.champion ?? null) };
}

/** Put a finished season in the books: every club's line, the awards, and every player's career line. Once. */
export function closeSeason(season: Season) {
  const gm = useGm.getState();
  if (season.phase !== "complete" || !season.playoffs?.champion || gm.history.some((h) => h.year === season.year)) return;
  const awards = seasonAwards(season, gm)!;
  const teams: Record<string, TeamSeasonLine> = {};
  for (const t of LEAGUE.teams) {
    const r = season.records[t.tri];
    teams[t.tri] = { w: r.w, l: r.l, otl: r.otl, pts: r.pts, gf: r.gf, ga: r.ga };
  }
  const po = season.playoffs;
  po.rounds.forEach((round, i) => round.forEach((s) => {
    if (!s.winner) return;
    const loser = s.winner === s.high ? s.low : s.high;
    teams[s.winner].rounds = (teams[s.winner].rounds ?? 0) + 1;
    if (i === po.rounds.length - 1) { teams[s.winner].cup = true; teams[s.winner].po = "Won the Stanley Cup"; }
    teams[loser].po = `Lost in the ${po.roundNames[i]}`;
  }));
  gm.recordSeason({ year: season.year, champion: po.champion!, userTeam: gm.teamTri, userResult: gm.teamTri ? resultOf(season, gm.teamTri) : "", awards, teams });
  gm.recordCareers(season.year, season.playerStats);
}

/** Into the offseason: the draft order (non-playoff clubs for the lottery, then by playoff exit). */
export function startOffseason(season: Season) {
  closeSeason(season);
  const worstFirst = rank(LEAGUE.teams.map((t) => t.tri), season.records).reverse();
  const base = baseDraftOrder(worstFirst, season.playoffs);
  useGm.getState().enterOffseason(base.order, base.lotteryTeams);
}

// --- the review -----------------------------------------------------------

export interface StoryItem { when: string; title: string; text: string; tone?: "good" | "bad"; order: number; kind: "moment" | "trade" | "playoffs" | "owner" }
export interface Review {
  year: number;
  tri: string;
  result: string;
  record: { w: number; l: number; otl: number; pts: number; gf: number; ga: number };
  leagueRank: number;
  divRank: number;
  projected: number | null; // preseason projection, points
  cupOdds: number | null;
  story: StoryItem[];
  leaders: { points: { id: number; name: string; line: string }[]; goalie: { id: number; name: string; line: string } | null; rookie: { id: number; name: string; line: string } | null; plusMinus: { id: number; name: string; line: string } | null };
  honours: string[]; // your players' awards and nominations
}

const ord = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
const full = (tri: string) => teamByTri(tri)?.name ?? tri;

/** A club's awards, finalists and All-Stars. */
export function honoursOf(awards: SeasonAwards | null, tri: string): string[] {
  const honours: string[] = [];
  if (awards) {
    for (const [key, v] of Object.entries(awards)) {
      if (!v || typeof v !== "object" || !("trophy" in v)) continue;
      const a = v as { trophy: string; name: string; team: string };
      if (a.team === tri) honours.push(`${a.name} won ${/of the Year$/.test(a.trophy) ? "" : "the "}${a.trophy}`);
      // the other two finalists, from the ballot
      const ballot = awards.ballots?.[key as keyof NonNullable<SeasonAwards["ballots"]>] ?? [];
      for (const f of ballot.slice(0, 3)) if (f.team === tri && f.name !== a.name) honours.push(`${f.name}, ${a.trophy} finalist`);
    }
    for (const [team, label] of [["first", "first-team All-Star"], ["second", "second-team All-Star"], ["rookies", "All-Rookie team"]] as const) {
      for (const x of awards.allStars?.[team] ?? []) if (x.team === tri) honours.push(`${x.name}, ${label}`);
    }
  }
  return honours;
}

/** Your club's year, told from what happened. */
export function buildReview(season: Season, gm: Gm = useGm.getState()): Review | null {
  const tri = gm.teamTri;
  if (!tri) return null;
  const r = season.records[tri];
  const all = rank(LEAGUE.teams.map((t) => t.tri), season.records);
  const div = teamByTri(tri)!.division;
  const divOrder = rank(LEAGUE.teams.filter((t) => t.division === div).map((t) => t.tri), season.records);
  const mag = gm.preview?.year === season.year ? gm.preview.mag : undefined;
  const projected = gm.preview?.year === season.year ? gm.preview.proj[tri] ?? null : null;
  const story: StoryItem[] = [];
  let kind: StoryItem["kind"] = "moment"; // what's being told (the yearbook has its own places for the trades, the playoffs and the owner)
  const add = (order: number, when: string, title: string, text: string, tone?: "good" | "bad") => story.push({ order, when, title, text, tone, kind });
  const day = (d: number) => fmtDay(season.year, d);

  // the preseason
  if (mag?.teams[tri]) {
    const t = mag.teams[tri];
    add(-1, "Preseason", `Picked as ${t.verdict.toLowerCase()}`, `The preview had you ${ord(t.divRank)} in the ${div} with about ${Math.round(t.proj)} points.`);
  }

  // streaks and big nights, from your games in order
  const games = season.schedule.filter((g) => g.result && (g.homeTri === tri || g.awayTri === tri));
  let run = 0, best = { n: 0, end: -1 }, worst = { n: 0, end: -1 };
  let bigWin: { m: number; g: (typeof games)[number] } | null = null, bigLoss: { m: number; g: (typeof games)[number] } | null = null;
  games.forEach((g, i) => {
    const won = g.result!.winner === tri;
    run = won ? (run > 0 ? run + 1 : 1) : (run < 0 ? run - 1 : -1);
    if (run > best.n) best = { n: run, end: i };
    if (-run > worst.n) worst = { n: -run, end: i };
    const m = (g.homeTri === tri ? 1 : -1) * (g.result!.homeGoals - g.result!.awayGoals);
    if (m > 0 && (!bigWin || m > bigWin.m)) bigWin = { m, g };
    if (m < 0 && (!bigLoss || m < bigLoss.m)) bigLoss = { m, g };
  });
  const score = (g: (typeof games)[number]) => { const mine = g.homeTri === tri ? g.result!.homeGoals : g.result!.awayGoals, theirs = g.homeTri === tri ? g.result!.awayGoals : g.result!.homeGoals; return `${mine}-${theirs} ${g.homeTri === tri ? "over" : "at"} the ${teamByTri(g.homeTri === tri ? g.awayTri : g.homeTri)?.short}`; };
  if (best.n >= 4) add(games[best.end].day, day(games[best.end].day), `${an(best.n) === "an" ? "An" : "A"} ${best.n}-game winning streak`, `The longest run of the season ended ${day(games[best.end].day)}.`, "good");
  if (worst.n >= 4) add(games[worst.end].day, day(games[worst.end].day), `${an(worst.n) === "an" ? "An" : "A"} ${worst.n}-game skid`, `The worst stretch of the season.`, "bad");
  const bw = bigWin as { m: number; g: (typeof games)[number] } | null, bl = bigLoss as { m: number; g: (typeof games)[number] } | null;
  if (bw && bw.m >= 4) add(bw.g.day, day(bw.g.day), "The biggest win", `${score(bw.g).replace("-", " to ")}.`, "good");
  if (bl && bl.m <= -4) add(bl.g.day, day(bl.g.day), "The worst night", `Beaten by ${-bl.m}: ${score(bl.g).replace(/^(\d+)-(\d+) over/, "$1-$2 against").replace(" at the", " at the")}.`, "bad");

  // your trades
  kind = "trade";
  // (only this club's: a GM who changed jobs mid-year made the others for somebody else; trades logged before clubs were noted count as this one's)
  for (const t of (gm.yourTrades ?? []).filter((x) => x.year === season.year && (x.team ?? tri) === tri && x.partner !== tri)) {
    const got = [...t.received, ...(t.picksReceived ? [`${t.picksReceived} pick${t.picksReceived > 1 ? "s" : ""}`] : [])].join(", ") || "nothing";
    const gave = [...t.sent, ...(t.picksSent ? [`${t.picksSent} pick${t.picksSent > 1 ? "s" : ""}`] : [])].join(", ") || "nothing";
    add(t.offseason ? -0.5 : t.day ?? season.totalDays * 0.5, t.offseason ? "Summer" : t.day != null ? day(t.day) : "In season", `Trade with the ${teamByTri(t.partner)?.short}`, `Got ${got} for ${gave}.`);
  }
  // deadline deals the desk logged for you
  kind = "moment";
  for (const d of deskFor(gm, season.year).deals.filter((x) => x.buyer === tri || x.seller === tri)) {
    add(d.day, day(d.day), d.buyer === tri ? `Deadline: ${d.player.name} arrives` : `Deadline: ${d.player.name} is moved`, d.buyer === tri ? `Acquired from the ${teamByTri(d.seller)?.short}.` : `Sent to the ${teamByTri(d.buyer)?.short}.`);
  }
  // injuries: the worst one, and the total
  const hurt = (season.injuryLog ?? []).filter((i) => i.team === tri);
  const players = new Map(allPlayers(gm).map((p) => [p.id, p]));
  const worstInj = [...hurt].sort((a, b) => (b.returnDay - b.day) * (players.get(b.playerId)?.overall ?? 60) - (a.returnDay - a.day) * (players.get(a.playerId)?.overall ?? 60))[0];
  if (worstInj && worstInj.returnDay - worstInj.day >= 14) {
    const ended = worstInj.returnDay > season.totalDays;
    add(worstInj.day, day(worstInj.day), `${worstInj.name} goes down`, `${anWord(worstInj.type) === "an" ? "An" : "A"} ${worstInj.type} ${ended ? "ended his season" : `cost him about ${count(Math.max(1, Math.round((worstInj.returnDay - worstInj.day) / 7)), "week")}`}.${hurt.length > 1 ? ` ${hurt.length} injuries in all this season.` : ""}`, "bad");
  }
  // development turns during the season
  for (const e of (gm.arcs?.log ?? []).filter((x) => x.team === tri && x.year === season.year && x.when !== "Offseason")) {
    add(Number(e.when.replace(/\D/g, "")) || 100, whenLabel(e.when, season.year), `${KIND_LABEL[e.kind]}: ${e.name}`, e.d > 0 ? `His rating climbed to ${e.ovr}${e.ahl ? ` while tearing up the AHL` : ""}.` : `His rating slipped to ${e.ovr}.`, GOOD_KINDS.includes(e.kind) ? "good" : "bad");
  }
  // milestones from the inbox: each player's biggest, the four biggest names
  // (each says which club it was for; ones from before that was noted go by where he plays now if you came mid-year)
  const newHere = gm.owner.jobs.length > 1 && gm.owner.jobs[gm.owner.jobs.length - 1].team === tri && gm.owner.jobs[gm.owner.jobs.length - 1].year >= season.year;
  const ms = new Map<string, { m: (typeof gm.inbox)[number]; size: number }>();
  for (const m of gm.inbox.filter((x) => x.kind === "milestone" && x.year === season.year && x.id.startsWith(`ms-${season.year}-`))) {
    const pid = m.id.split("-")[2];
    if (m.club ? m.club !== tri : newHere && players.get(Number(pid))?.team !== tri) continue;
    const size = Number(m.id.split("-")[3]?.replace(/\D/g, "")) * (m.id.endsWith("g" + m.id.split("-")[3]?.replace(/\D/g, "")) ? 2 : 1) || 0;
    if (!ms.has(pid) || ms.get(pid)!.size < size) ms.set(pid, { m, size });
  }
  for (const { m } of [...ms.values()].sort((a, b) => b.size - a.size).slice(0, 4)) {
    const d = Number(m.when.replace(/\D/g, ""));
    add(d || season.totalDays * 0.9, d ? day(d) : m.when, m.title, m.body, "good");
  }
  // the playoffs, series by series
  kind = "playoffs";
  season.playoffs?.rounds.forEach((round, ri) => round.forEach((s) => {
    if (s.high !== tri && s.low !== tri) return;
    const opp = s.high === tri ? s.low : s.high;
    const w = s.high === tri ? s.highWins : s.lowWins, l = s.high === tri ? s.lowWins : s.highWins;
    if (!s.winner) return;
    const won = s.winner === tri;
    add(season.totalDays + ri, season.playoffs!.roundNames[ri], won ? `Beat the ${teamByTri(opp)?.short} ${w}-${l}` : `Out against the ${teamByTri(opp)?.short}, ${w}-${l}`,
      won ? (ri === season.playoffs!.rounds.length - 1 ? "Stanley Cup champions." : `Through to the ${season.playoffs!.roundNames[ri + 1] ?? "next round"}.`) : `The ${full(opp)} ended it in the ${season.playoffs!.roundNames[ri]}.`, won ? "good" : "bad");
  }));
  if (season.phase === "complete" && !season.playoffs?.rounds[0].some((s) => s.high === tri || s.low === tri)) {
    add(season.totalDays, "April", "No playoffs", `Finished ${ord(divOrder.indexOf(tri) + 1)} in the ${div} with ${count(r.pts, "point")}.`, "bad");
  }
  // the affiliate
  kind = "moment";
  const aff = affiliateOf(tri);
  const ahlCup = (gm.ahlCups ?? []).find((c) => c.year === season.year);
  if (aff && ahlCup?.yours) add(season.totalDays + 10, "AHL", `The ${aff.name}: ${ahlCup.yours.charAt(0).toLowerCase() + ahlCup.yours.slice(1)}`, ahlCup.champion === aff.id ? "Your prospects won a championship." : `The ${ahlClub(ahlCup.champion)?.name ?? ahlCup.champion} won the Calder Cup.`, ahlCup.champion === aff.id ? "good" : undefined);
  void rankAhl; void divisionClubs;
  // the owner
  kind = "owner";
  const review = gm.owner.reviews.find((x) => x.year === season.year && x.team === tri);
  if (review) add(season.totalDays + 20, "The owner", `${review.outcomes.filter((o) => o.met).length} of ${review.outcomes.length} goals met`, `${review.verdict} Trust ${review.trustBefore} to ${review.trustAfter}.`, review.trustAfter >= review.trustBefore ? "good" : "bad");
  story.sort((a, b) => a.order - b.order);

  // leaders
  const mine = Object.values(season.playerStats).filter((s) => s.team === tri);
  const sk = mine.filter((s) => s.pos !== "G");
  const points = [...sk].sort((a, b) => b.p - a.p || b.g - a.g).slice(0, 5).map((s) => ({ id: s.id, name: s.name, line: `${s.g}-${s.a}-${s.p} in ${s.gp}` }));
  const g = [...mine].filter((s) => s.pos === "G").sort((a, b) => b.gp - a.gp)[0];
  const goalie = g ? { id: g.id, name: g.name, line: `${g.gWins}-${g.gLosses}-${g.gOtl}, ${g.shotsAgainst ? (g.saves / g.shotsAgainst).toFixed(3).replace(/^0/, "") : "-"} save percentage, ${g.shutouts} shutout${g.shutouts === 1 ? "" : "s"}` } : null;
  const rk = sk.filter((s) => players.get(s.id) && isRookie(players.get(s.id)!, season.year, gm.careers)).sort((a, b) => b.p - a.p)[0];
  const pm = [...sk].filter((s) => s.gp >= 20).sort((a, b) => b.pm - a.pm)[0];

  const honours = honoursOf(seasonAwards(season, gm), tri);

  return {
    year: season.year, tri, result: resultOf(season, tri),
    record: { w: r.w, l: r.l, otl: r.otl, pts: r.pts, gf: r.gf, ga: r.ga },
    leagueRank: all.indexOf(tri) + 1, divRank: divOrder.indexOf(tri) + 1,
    projected, cupOdds: mag?.teams[tri]?.cup ?? null, story,
    leaders: { points, goalie, rookie: rk ? { id: rk.id, name: rk.name, line: `${rk.g}-${rk.a}-${rk.p} in ${rk.gp}` } : null, plusMinus: pm ? { id: pm.id, name: pm.name, line: `${signed(pm.pm)}` } : null },
    honours,
  };
}

/** Where you are in the offseason: each step, done or not, and the one to do now. */
export interface OffseasonStep { key: string; label: string; detail: string; state: "done" | "now" | "later"; view?: string }
export function offseasonSteps(season: Season, gm: Gm = useGm.getState()): OffseasonStep[] {
  const complete = season.phase === "complete";
  const review = gm.owner.reviews.find((x) => x.year === season.year && x.team === gm.teamTri);
  // the offseason opens the draft and free agency's state together: tell the stages apart by progress
  const started = (!!gm.draft && gm.draft.year === season.year + 1) || (!!gm.fa && gm.fa.year === season.year + 1);
  const draftOn = started && !!gm.draft;
  const draftDone = started && (!gm.draft || gm.draft.onClock >= gm.draft.order.length);
  const faOpen = draftDone && !!gm.fa?.trimmed; // free agency proper opens once the draft is in
  const fa = draftDone ? gm.fa : null;
  const steps: OffseasonStep[] = [
    { key: "awards", label: "Awards night", detail: "The trophies, the finalists and the All-Star teams.", state: complete ? "done" : "later" },
    { key: "owner", label: "The owner’s review", detail: review ? `${review.outcomes.filter((o) => o.met).length} of ${review.outcomes.length} goals met. Trust ${review.trustBefore} to ${review.trustAfter}.` : "Your owner judges the year against the goals he set.", state: review ? "done" : complete ? "now" : "later", view: "owner" },
    { key: "draft", label: "Lottery and the draft", detail: draftDone ? "Your picks are in." : draftOn ? `Pick ${gm.draft!.onClock + 1} of ${gm.draft!.order.length} is on the clock.` : "Starting the offseason sets the order: the lottery for the 16 non-playoff clubs, then the draft.", state: draftDone ? "done" : complete ? "now" : "later", view: "draft" },
    { key: "resign", label: "Re-sign your players", detail: fa ? `${fa.yourExpiring.length} of your contracts expired${Object.keys(fa.rfa ?? {}).length ? `, ${Object.keys(fa.rfa ?? {}).length} of them restricted (qualify them or lose them)` : ""}.` : "Expiring deals: re-sign who you want before free agency opens.", state: faOpen ? "done" : fa ? "now" : "later", view: "freeagency" },
    { key: "fa", label: "Free agency", detail: fa ? `${fa.signed.length} signed so far.` : "Every club bids for the players nobody re-signed.", state: faOpen ? "now" : "later", view: "freeagency" },
    { key: "next", label: "The next season", detail: "Opening night needs a roster under the cap.", state: "later", view: "freeagency" },
  ];
  // only one step is "now": the first open one
  let seen = false;
  for (const s of steps) { if (s.state === "now") { if (seen) s.state = "later"; seen = true; } }
  return steps;
}
