/**
 * Your GM career: the record of every season you've run a club, your
 * reputation, your contract, and the job market. After each season's review:
 * if you're fired (or your contract isn't renewed) the market opens; if your
 * deal is up and the owner's happy, you're extended; and if you've built a
 * name, other clubs may ask permission to interview you.
 */
import { yearsSigned } from "../engine/contracts.ts";
import { teamStrength } from "../engine/aiCoach.ts";
import { reputation, interest, mandateFor, type CareerSeason, type Opening, type Tier, type Reputation } from "../engine/career.ts";
import { FIRED_BELOW } from "../engine/owner.ts";
import { Rng } from "../engine/sim/rng.ts";
import type { Season } from "../engine/season/season.ts";
import { playoffRun } from "./ownerOffice.ts";
import { useGm, staffFor, gmFor, capUsedFor, currentCap, FRESH_CAREER, type JobMarket } from "./store.ts";
import { allPlayers, LEAGUE, teamByTri } from "./league.ts";
import type { InboxMessage } from "./inboxTypes.ts";

type Gm = ReturnType<typeof useGm.getState>;
const poolOf = (s: Gm) => allPlayers({ rosters: s.rosters, playerMods: s.playerMods, prospects: s.prospects, contracts: s.contracts, retired: s.retired, ltir: s.ltir });
const full = (tri: string) => teamByTri(tri)?.name ?? tri;

/** Every season you've run a club, from the owners' reviews and the record book. */
export function careerSeasons(gm: Gm): CareerSeason[] {
  return gm.owner.reviews.map((r) => {
    const kept = gm.career?.lines?.[`${r.year}-${r.team}`];
    const line = kept ?? gm.history.find((h) => h.year === r.year)?.teams?.[r.team];
    const scored = r.outcomes.filter((o) => !/fans|promise/i.test(o.text));
    return {
      year: r.year, team: r.team, w: line?.w ?? 0, l: line?.l ?? 0, otl: line?.otl ?? 0, pts: line?.pts ?? 0,
      madePlayoffs: !!line?.po, rounds: line?.rounds ?? 0, cup: !!line?.cup,
      goalsMet: scored.filter((o) => o.met).length, goals: scored.length, trustAfter: r.trustAfter, fired: r.trustAfter < FIRED_BELOW,
    };
  });
}

export function myReputation(gm: Gm): Reputation { return reputation(careerSeasons(gm), gm.career?.quits ?? 0); }

const TIER_BY_RANK = (rank: number, n: number): Tier => { const pct = (rank - 1) / Math.max(1, n - 1); return pct <= 0.15 ? "contender" : pct <= 0.45 ? "playoff" : pct <= 0.7 ? "bubble" : "rebuild"; };

/** One club's job, described: where it stands, what the owner wants, the big questions. */
export function describeOpening(gm: Gm, tri: string, why: string, players = poolOf(gm)): Opening {
  const ranks = LEAGUE.teams.map((t) => ({ tri: t.tri, s: teamStrength(players.filter((p) => p.team === t.tri)) })).sort((a, b) => b.s - a.s);
  const rank = ranks.findIndex((x) => x.tri === tri) + 1;
  const tier = TIER_BY_RANK(rank, ranks.length);
  const roster = players.filter((p) => p.team === tri).sort((a, b) => b.overall - a.overall);
  const capRoom = currentCap(gm) - capUsedFor(tri, players, {}, null, gm.deadCap);
  const best = roster[0];
  const pipes = LEAGUE.teams.map((t) => ({ tri: t.tri, v: Object.values(gm.pipeline?.players ?? {}).filter((p) => p.team === t.tri).sort((a, b) => b.pot - a.pot).slice(0, 5).reduce((s, p) => s + p.pot, 0) })).sort((a, b) => b.v - a.v);
  const rng = new Rng((tri.charCodeAt(0) * 131 + tri.charCodeAt(2) * 7 + gm.seasonYear * 17) >>> 0);
  return {
    tri, tier, mandate: mandateFor(tier, rng), rank, capRoom, coachRating: staffFor(gm, tri).head?.rating ?? 60,
    star: best && best.overall >= 85 ? { id: best.id, name: best.name, expiring: !!best.contract && yearsSigned(best.contract) <= 1 } : undefined,
    capTight: capRoom < 3_000_000, pipelineRank: pipes.findIndex((x) => x.tri === tri) + 1, why,
  };
}

/**
 * Clubs with a GM job open: those that changed GMs in the last year (the new
 * man is only keeping the chair warm), the clubs whose GMs are under fire
 * after a season worse than their roster, and the league's weakest clubs.
 */
export const REHIRE_YEARS = 5;
export function findOpenings(gm: Gm, exclude: string | null, n = 5, standings?: Record<string, { pts: number }>): Opening[] {
  const players = poolOf(gm);
  const year = gm.seasonYear;
  const out: { tri: string; why: string }[] = [];
  // a club that fired you isn't calling again for a while
  const burned = new Set((gm.career?.departures ?? []).filter((d) => d.how === "fired" && year - d.year < REHIRE_YEARS).map((d) => d.team));
  const add = (tri: string, why: string) => { if (tri !== exclude && !burned.has(tri) && !out.some((x) => x.tri === tri)) out.push({ tri, why }); };
  for (const m of gm.frontOffice?.moves ?? []) if (m.kind === "gm" && m.year >= year - 1 && m.in !== "You" && m.out !== "You") add(m.tri, `${m.out} was let go (${m.reason}); ${m.in} has been running things on an interim basis`);
  const last = standings ?? (gm.history.find((h) => h.year === year) ?? gm.history[gm.history.length - 1])?.teams;
  if (last) {
    const strength = LEAGUE.teams.map((t) => ({ tri: t.tri, s: teamStrength(players.filter((p) => p.team === t.tri)) })).sort((a, b) => b.s - a.s).map((x) => x.tri);
    const byPts = Object.entries(last).sort((a, b) => b[1].pts - a[1].pts).map(([t]) => t);
    const under = LEAGUE.teams.map((t) => ({ tri: t.tri, gap: byPts.indexOf(t.tri) - strength.indexOf(t.tri) })).filter((x) => x.gap >= 6).sort((a, b) => b.gap - a.gap);
    for (const u of under.slice(0, 2)) add(u.tri, `GM ${gmFor(gm, u.tri).name} is on the hot seat after a season that fell well short of the roster, and the owner would make a change for the right candidate`);
  }
  const weakest = LEAGUE.teams.map((t) => ({ tri: t.tri, s: teamStrength(players.filter((p) => p.team === t.tri)) })).sort((a, b) => a.s - b.s);
  for (const w of weakest) { if (out.length >= n) break; add(w.tri, `the owner has decided to start over and is looking for a GM to lead a rebuild`); }
  return out.slice(0, n).map((x) => describeOpening(gm, x.tri, x.why, players));
}

/** Open the job market (fired, resigned, not renewed, or other clubs coming to you). */
export function openMarket(reason: JobMarket["reason"], openings?: Opening[], standings?: Record<string, { pts: number }>) {
  const gm = useGm.getState();
  gm.setCareer({ market: { year: gm.seasonYear, reason, openings: openings ?? findOpenings(gm, gm.teamTri, 5, standings), interviews: {} } });
}

/** A GM contract for a career that started before contracts were tracked. */
export function ensureDeal() {
  const gm = useGm.getState();
  const c = gm.career ?? FRESH_CAREER;
  if (c.deal || !gm.teamTri) return;
  const since = gm.owner.jobs.filter((j) => j.team === gm.teamTri).slice(-1)[0]?.year ?? gm.seasonYear;
  gm.setCareer({ deal: { years: 3, salary: 2_000_000, since, team: gm.teamTri } });
}

/** After the owner's season review: the market opens if you're out, your deal is extended or ends, and other clubs may come calling. */
export function afterReview(season?: Season) {
  const standings = season?.records;
  ensureDeal();
  const gm = useGm.getState();
  const tri = gm.teamTri;
  const c = gm.career ?? FRESH_CAREER;
  const review = gm.owner.reviews[gm.owner.reviews.length - 1];
  if (!tri || !review || review.team !== tri || review.year !== gm.seasonYear) return;
  const key = `career-${review.year}`;
  if (c.lastReview === review.year) return; // once per review
  // the season goes on your record (the record book may not have it yet)
  const rec = season?.records[tri];
  const run = season ? playoffRun(season, tri) : null;
  gm.setCareer({ lastReview: review.year, lines: { ...(c.lines ?? {}), ...(rec ? { [`${review.year}-${tri}`]: { w: rec.w, l: rec.l, otl: rec.otl, pts: rec.pts, po: !!run?.made, rounds: run?.won ?? 0, cup: !!run?.champion } } : {}) } });
  const msgs: Omit<InboxMessage, "read">[] = [];
  if (gm.owner.fired) {
    if (!c.market) openMarket(c.deal?.years === 0 ? "not renewed" : "fired", undefined, standings);
    msgs.push({ id: `${key}-market`, kind: "owner", year: review.year, when: "Season over", tone: "bad", title: "You’re on the job market", body: `Your reputation stands at ${myReputation(gm).score} (${myReputation(gm).label.toLowerCase()}). Clubs looking for a GM will interview you.`, links: [{ label: "Your career", view: "career" }] });
  } else if (c.deal) {
    const left = c.deal.years - 1;
    if (left > 0) gm.setCareer({ deal: { ...c.deal, years: left } });
    else if (gm.owner.trust >= 55) {
      const years = gm.owner.trust >= 75 ? 4 : 3, salary = Math.round((c.deal.salary * 1.15) / 50_000) * 50_000;
      gm.setCareer({ deal: { ...c.deal, years, salary } });
      msgs.push({ id: `${key}-extend`, kind: "owner", year: review.year, when: "Season over", tone: "good", title: "The owner extends your contract",
        body: `Your deal was up, and the owner wants you to stay: ${years} more seasons at $${(salary / 1e6).toFixed(2)}M a year.`, links: [{ label: "Your career", view: "career" }] });
    } else {
      gm.setCareer({ deal: { ...c.deal, years: 0 } });
      useGm.setState((s) => ({ owner: { ...s.owner, fired: { ...review, verdict: "Your contract is up, and the owner has decided not to renew it." } } }));
      openMarket("not renewed", undefined, standings);
      msgs.push({ id: `${key}-lapse`, kind: "owner", year: review.year, when: "Season over", tone: "bad", title: "Your contract won’t be renewed",
        body: `Your deal ran out and the owner, with trust at ${gm.owner.trust}, has decided to go another way. You’re on the job market.`, links: [{ label: "Your career", view: "career" }] });
    }
    // a name around the league: other clubs ask permission to talk to you
    const rep = myReputation(useGm.getState());
    const g2 = useGm.getState();
    const rng = new Rng(review.year * 7919 + rep.score);
    if (!g2.owner.fired && rep.score >= 62 && rng.chance(0.35 + (rep.score - 62) / 60)) {
      const offers = findOpenings(g2, tri, 6, standings).filter((o) => interest(o, rep.score) !== "cold" && o.tier !== "rebuild").slice(0, 2);
      if (offers.length) {
        openMarket("approach", offers);
        msgs.push({ id: `${key}-approach`, kind: "owner", year: review.year, when: "Season over", tone: "good",
          title: `${offers.map((o) => teamByTri(o.tri)?.short ?? o.tri).join(" and ")} ask permission to interview you`,
          body: `Word of your work has got around: the ${offers.map((o) => full(o.tri)).join(" and the ")} would like to talk to you about their GM job. You can interview, and leave if you get an offer you like, or stay put (your owner will appreciate the loyalty). The offer stands until next season starts.`,
          links: [{ label: "Your career", view: "career" }] });
      }
    }
  }
  if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false })));
}

/** Turn down the clubs that came calling: the owner notices. */
export function stayPut() {
  const gm = useGm.getState();
  if (gm.career?.market?.reason !== "approach") return;
  useGm.setState((s) => ({ owner: { ...s.owner, trust: Math.min(100, s.owner.trust + 3) }, career: { ...s.career, market: null } }));
}
