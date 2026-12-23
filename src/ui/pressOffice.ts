/**
 * Glue between the media (engine/press.ts) and the live season: after every
 * sim it calls press conferences when something worth asking about happened,
 * lets unanswered ones lapse, moves fan mood with results, and has the beat
 * writers file a headline for each of your games.
 */
import type { Season } from "../engine/season/season.ts";
import { activeInjuries, currentDay } from "../engine/season/season.ts";
import { conferenceField } from "../engine/season/standings.ts";
import { wantsTrade } from "../engine/morale.ts";
import { buildPresser, fanTarget, driftFans, PRESS_EXPIRES, type PressContext, type PressKind } from "../engine/press.ts";
import { splitRoster } from "../engine/minors.ts";
import { useGm, staffFor, FRESH_PRESS, type Headline } from "./store.ts";
import { allPlayers, teamByTri } from "./league.ts";
import { myTeamMorale, peekSeason } from "./season/seasonSession.ts";
import type { SimSnapshot } from "./inbox.ts";
import type { LeaguePlayer } from "../engine/roster.ts";
import { heatOf, FRESH_RIVALRY } from "../engine/rivalry.ts";
import { rivalryTag } from "./storyOffice.ts";

type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const last = (name: string) => name.split(" ").slice(-1)[0];
const who = (p: LeaguePlayer) => ({ id: p.id, name: p.name, last: last(p.name) });
/** Regular-season days between press conferences (playoff ones are never held back). */
const PRESS_GAP = 6;

export function afterPress(before: SimSnapshot | null, season: Season) {
  const gm0 = useGm.getState();
  const you = gm0.teamTri;
  if (!before || !you || gm0.owner.fired) return;
  const y = season.year;
  gm0.rollPress(y);
  const day = currentDay(season);
  gm0.duckPress(day, y);

  const gm = useGm.getState();
  const rec = season.records[you];
  const players = poolOf(gm);
  const byId = new Map(players.map((p) => [p.id, p]));
  const roster = players.filter((p) => p.team === you);
  const nhl = splitRoster(roster, gm.assignments).nhl;
  const series = (season.playoffs?.rounds ?? []).map((r) => r.find((x) => x.high === you || x.low === you)).filter((x): x is NonNullable<typeof x> => !!x);
  const team = teamByTri(you);
  const inSpot = !!team && rec.gp > 0 && conferenceField(season.teams, season.records, team.conference).some((m) => m.high === you || m.low === you);
  const tier = gm.owner.goals?.year === y ? gm.owner.goals.tier : undefined;
  const ctx: PressContext = {
    team: short(you), coach: staffFor(gm, you).head?.name, contender: tier === "contender" || tier === "playoff",
    inSpot, record: `${rec.w}-${rec.l}-${rec.otl}`,
  };

  // fan mood follows results, a little each day
  const f = useGm.getState().fans;
  const ptsPct = rec.gp >= 5 ? rec.pts / (2 * rec.gp) : null;
  let fans = driftFans(f.value, fanTarget(ptsPct, f.value), Math.max(0, day - (f.year === y ? f.day : 0)));

  // the candidates, most newsworthy first: [kind, key, extra context, fan bump]
  const cands: [PressKind, string, Partial<PressContext>, number][] = [];
  series.forEach((sr, r) => {
    if (!sr.winner || before.seriesWinners[r]) return;
    const opp = short(sr.high === you ? sr.low : sr.high);
    const round = season.playoffs!.roundNames[r];
    if (sr.winner !== you) { cands.push(["eliminated", `elim`, { opp, round }, -3]); return; }
    if (season.playoffs!.champion === you) { cands.push(["cup", "cup", { opp, round }, 14]); return; }
    const top = Object.values(season.playerStats).filter((st) => st.team === you).sort((a, b) => b.p - a.p)[0];
    const star = top ? byId.get(top.id) : undefined;
    cands.push(["serieswin", `series-${r}`, { opp, round, player: star ? who(star) : undefined }, 5]);
  });
  if (before.phase === "regular" && season.phase !== "regular" && !series.length) cands.push(["missed", "missed", {}, -4]);

  if (season.phase === "regular" || before.phase === "regular") {
    if (rec.gp >= 1 && rec.gp <= 12) cands.push(["mediaday", "mediaday", {}, 0]);
    // a star hurt: one of the three best on the roster, out 20+ days
    const stars = new Set([...nhl].sort((a, b) => b.overall - a.overall).slice(0, 3).map((p) => p.id));
    for (const i of activeInjuries(season)) {
      if (i.team !== you || before.injured.has(i.playerId) || !stars.has(i.playerId) || i.returnDay - i.day < 20) continue;
      const p = byId.get(i.playerId);
      if (p) cands.push(["injury", `inj-${i.playerId}-${i.day}`, { player: who(p), n: i.returnDay - i.day }, -1]);
    }
    const morale = myTeamMorale(season);
    if (morale) for (const [id, m] of morale) {
      const p = byId.get(id);
      if (p && wantsTrade(m.score) && p.overall >= 72) cands.push(["wantsout", `wantsout-${id}`, { player: who(p) }, -1]);
    }
    if (rec.streak >= 6 && before.streak < 6) cands.push(["winstreak", `wstreak-${rec.gp}`, { n: rec.streak }, 0]);
    if (rec.streak <= -5 && before.streak > -5) cands.push(["losestreak", `lstreak-${rec.gp}`, { n: -rec.streak }, 0]);
    // the starter slumping
    const gs = Object.values(season.playerStats).filter((st) => st.team === you && st.shotsAgainst > 0).sort((a, b) => b.gp - a.gp);
    const g = gs[0];
    if (g && g.gp >= 12 && g.saves / g.shotsAgainst < 0.893) {
      const p = byId.get(g.id);
      const backup = roster.filter((x) => x.pos === "G" && x.id !== g.id).sort((a, b) => b.overall - a.overall)[0];
      if (p) cands.push(["goalieslump", "gslump", { player: who(p), other: backup ? who(backup) : undefined }, 0]);
    }
    if (gm.tradeDeadline.passed && gm.tradeDeadline.year === y) cands.push(["deadline", "deadline", {}, 0]);
  }

  // fan bumps for the big moments happen whether or not you face the media
  for (const c of cands) fans += c[3];
  // rivalry games count double with the fans
  for (const key of Object.keys(season.boxes)) {
    if (before.boxes.has(key)) continue;
    const b = season.boxes[key];
    const opp = b.h.t === you ? b.a.t : b.h.t;
    if (heatOf(gm.rivalry ?? FRESH_RIVALRY, you, opp) < 70) continue;
    const mine = b.h.t === you ? b.h.g : b.a.g, theirs = b.h.t === you ? b.a.g : b.h.g;
    fans += mine > theirs ? 1.5 : b.end !== "REG" ? -0.75 : -1.5;
  }
  gm.setFans(fans, day, y);

  const pr = useGm.getState().press ?? FRESH_PRESS;
  const playoffs = season.phase !== "regular";
  for (const [kind, key, extra] of cands) {
    if (pr.used.includes(key)) continue;
    if (pr.pending.length >= 3) break;
    const big = kind === "serieswin" || kind === "eliminated" || kind === "cup" || kind === "missed";
    if (!big && !playoffs && day - pr.lastDay < PRESS_GAP && kind !== "mediaday") continue;
    if (!big && playoffs) continue; // in the playoffs only the series get a press conference
    const when = playoffs ? "Playoffs" : season.nextGame === 0 ? "Preseason" : `Day ${day}`;
    // the same kind of story again: not within six weeks (unless it's the playoffs), and with different questions
    const before = [...pr.done, ...pr.pending].filter((x) => x.kind === kind);
    if (!big && before.some((x) => x.year === y && day - x.day < 42)) continue;
    const p = buildPresser(kind, { ...ctx, ...extra, again: before.length }, { id: `${y}-${key}`, year: y, day, when });
    if (p) { useGm.getState().callPresser(p, key); break; } // one at a time
  }

  useGm.getState().pushHeadlines(gameStories(before, season, you, byId));
}

/** Media day: before the first game of each season, the beat wants your expectations. */
export function ensureMediaDay() {
  const gm = useGm.getState();
  const you = gm.teamTri;
  if (!you || gm.draft || gm.fa || gm.owner.fired) return;
  const season = peekSeason();
  if (season && season.year === gm.seasonYear && season.nextGame > 0) return; // underway: the first sim calls it instead
  gm.rollPress(gm.seasonYear);
  if ((useGm.getState().press ?? FRESH_PRESS).used.includes("mediaday")) return;
  const tier = gm.owner.goals?.year === gm.seasonYear ? gm.owner.goals.tier : undefined;
  const p = buildPresser("mediaday", { team: short(you), coach: staffFor(gm, you).head?.name, contender: tier === "contender" || tier === "playoff" },
    { id: `${gm.seasonYear}-mediaday`, year: gm.seasonYear, day: 0, when: "Preseason" });
  if (p) useGm.getState().callPresser(p, "mediaday");
}

/** A line from the beat writer for each of your games since the last sim. */
function gameStories(before: SimSnapshot, season: Season, you: string, byId: Map<number, LeaguePlayer>): Headline[] {
  const out: Headline[] = [];
  const dayOf = new Map(season.schedule.map((g) => [`R${g.id}`, g.day]));
  const name = (id: number) => { const p = byId.get(id); return p ? last(p.name) : "A depth player"; };
  const keys = Object.keys(season.boxes).filter((k) => !before.boxes.has(k));
  for (const key of keys.slice(-40)) { // a long sim keeps the latest stories
    const b = season.boxes[key];
    const home = b.h.t === you;
    const me = home ? b.h : b.a, them = home ? b.a : b.h;
    const opp = short(them.t), T = short(you);
    const won = me.g > them.g;
    const score = `${Math.max(me.g, them.g)}-${Math.min(me.g, them.g)}`;
    const sk = [...me.sk].sort((a, x) => (x[1] * 1.2 + x[2]) - (a[1] * 1.2 + a[2]));
    const star = sk[0];
    const goalie = me.gk.find((g) => g[5] === 0) ?? me.gk[0];
    const lastGoal = b.goals[b.goals.length - 1];
    let text: string;
    if (won) {
      if (b.end === "OT" && lastGoal) text = `${name(lastGoal[3])} wins it in overtime as the ${T} edge the ${opp}, ${score}`;
      else if (b.end === "SO") text = `${T} outlast the ${opp} in a shootout`;
      else if (them.g === 0 && goalie) text = `${name(goalie[0])} blanks the ${opp} as the ${T} win ${score}`;
      else if (star && star[1] >= 3) text = `${name(star[0])} hat trick powers the ${T} past the ${opp}, ${score}`;
      else if (star && star[1] + star[2] >= 3) text = `${name(star[0])} has ${star[1] + star[2]} points in a ${score} win over the ${opp}`;
      else if (me.g - them.g >= 4) text = `${T} rout the ${opp}, ${score}`;
      else if (goalie && goalie[2] >= 38) text = `${name(goalie[0])} makes ${goalie[2]} saves as the ${T} beat the ${opp}, ${score}`;
      else text = star && star[1] >= 2 ? `${name(star[0])} scores twice as the ${T} beat the ${opp}, ${score}` : `${T} beat the ${opp}, ${score}`;
    } else {
      if (b.end === "OT") text = `${T} fall in overtime to the ${opp}, ${score}`;
      else if (b.end === "SO") text = `${opp} take it in a shootout`;
      else if (me.g === 0) text = `${T} shut out by the ${opp}, ${score}`;
      else if (them.g - me.g >= 4) text = `${opp} hammer the ${T}, ${score}`;
      else text = `${T} drop a ${score} decision to the ${opp}`;
    }
    const isPo = key.startsWith("P");
    const tag = rivalryTag(b.h.t, b.a.t);
    out.push({ id: `g-${season.year}-${key}`, year: season.year, when: isPo ? "Playoffs" : `Day ${Math.max(1, dayOf.get(key) ?? 1)}`, text: tag ? `${tag}: ${text}` : text, tone: won ? "good" : "bad", source: "game" });
  }
  return out;
}

export { PRESS_EXPIRES };
