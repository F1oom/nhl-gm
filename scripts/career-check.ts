/**
 * Your GM career, headlessly: a season and its review (contract counting
 * down, reputation), a firing and the job market (openings, interviews,
 * offers, taking a job at another club), a contract that runs out (extended
 * or not), resigning, and other clubs coming after a GM with a big reputation.
 *
 * Run:  node --import tsx scripts/career-check.ts
 */
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(), key: () => null, length: 0,
};
const { useGm, gmFor } = await import("../src/ui/store.ts");
const { getSeason, simWith } = await import("../src/ui/season/seasonSession.ts");
const { simDay } = await import("../src/engine/season/season.ts");
const { simPlayoffs } = await import("../src/engine/season/playoffs.ts");
const { careerSeasons, myReputation, findOpenings, openMarket, afterReview, stayPut, describeOpening } = await import("../src/ui/careerOffice.ts");
const { interviewFor, interviewVerdict, interest, reputation, MANDATE_TEXT } = await import("../src/engine/career.ts");
const { teamByTri } = await import("../src/ui/league.ts");
const leagueData = (await import("../src/data/generated/league.json")).default as { teams: { tri: string }[] };

const G = () => useGm.getState();
let fails = 0;
const check = (ok: boolean, what: string) => { if (!ok) fails++; console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); };
const short = (t: string) => teamByTri(t)?.short ?? t;
const playSeason = () => {
  const season = getSeason(G().seasonEpoch, G().seasonYear);
  G().ensureCapCompliance();
  simWith((s) => { while (s.phase === "regular") simDay(s); });
  simWith((s) => simPlayoffs(s));
  return season;
};
const nextSeason = () => { G().enterOffseason(leagueData.teams.map((t) => t.tri)); G().draftSimRest(); G().openFreeAgency(); G().startNextSeason(); };

// ---- a first season ----
G().setTeam("BOS");
playSeason();
console.log(`after ${G().seasonYear}: trust ${G().owner.trust}, deal ${JSON.stringify(G().career.deal)}`);
check(G().career.deal?.years === 2, "the three-year GM contract has two seasons left after one");
const rep1 = myReputation(G());
console.log(`  reputation ${rep1.score} (${rep1.label}): ${rep1.why.join("; ")}`);
check(careerSeasons(G()).length === 1, "the season is on your record");
const cs = careerSeasons(G())[0];
check(cs.w + cs.l + cs.otl === 84, `with its full record (${cs.w}-${cs.l}-${cs.otl}, ${cs.pts} points)`);
simWith(() => {}); simWith(() => {});
check(G().career.deal?.years === 2, "the contract counts down once per season, however many times the sim runs");

// ---- fired: the job market ----
nextSeason();
useGm.setState((s) => ({ owner: { ...s.owner, trust: -100 } })); // beyond what any season can win back, however the games go
playSeason();
check(!!G().owner.fired, "trust run out: fired");
const market = G().career.market;
check(!!market && market.reason === "fired" && market.openings.length >= 3, `the job market opens (${market?.openings.length} openings)`);
const rep2 = myReputation(G()).score;
for (const o of market!.openings) console.log(`  ${short(o.tri)}: ${o.tier}, ${MANDATE_TEXT[o.mandate]}, roster ${o.rank}, coach ${o.coachRating}, interest ${interest(o, rep2)} — ${o.why}`);
check(!market!.openings.some((o) => o.tri === "BOS"), "your old club isn't hiring you back");
// interview everyone who'll talk, answering to fit
let taken: { tri: string } | null = null;
for (const o of market!.openings) {
  if (interest(o, rep2) === "cold") continue;
  const qs = interviewFor(o, short);
  const fit = o.mandate === "win" ? 0 : o.mandate === "retool" ? 1 : 2;
  const answers = qs.map((q) => (q.id === "coach" ? (o.coachRating >= 70 ? 0 : o.coachRating >= 58 ? 1 : 2) : fit));
  const v = interviewVerdict(o, qs, answers, rep2, 99);
  const bad = interviewVerdict(o, qs, answers.map((a) => (a === 1 ? 0 : 2 - a)), rep2, 99); // a different answer every time (the middle one mirrors onto itself)
  check(v.score > bad.score, `${short(o.tri)}: good answers score better than bad ones (${v.score.toFixed(0)} vs ${bad.score.toFixed(0)})`);
  G().recordInterview(o.tri, { answers, offer: v.offer, feedback: v.feedback });
  console.log(`    ${qs.map((q) => q.q).join(" | ")}`);
  console.log(`    -> ${v.offer ? `offer: ${v.offer.years} years, $${(v.offer.salary / 1e6).toFixed(2)}M, trust ${v.offer.trust}` : "no offer"} ${v.feedback.join(" ")}`);
  if (v.offer && !taken) taken = v.offer;
}
check(!!taken, "at least one club makes an offer");
if (taken) {
  const replaced = gmFor(G(), taken.tri).name;
  G().acceptJob(taken as never);
  check(G().teamTri === taken.tri && !G().owner.fired, `you're the new ${short(taken.tri)} GM (replacing ${replaced})`);
  check(!!G().gms.BOS && G().gms.BOS.name !== "You", `Boston hire a new GM (${G().gms.BOS?.name})`);
  check(G().career.departures.some((d) => d.team === "BOS" && d.how === "fired"), "the firing is on your record");
  check(G().owner.jobs.length === 2, "two jobs in your career");
  check(G().frontOffice.moves.some((m) => m.in === "You" && m.tri === taken!.tri), "the league news records the hire");
}

// ---- a contract that runs out ----
nextSeason();
useGm.setState((s) => ({ career: { ...s.career, deal: { ...s.career.deal!, years: 1 } }, owner: { ...s.owner, trust: 80 } }));
playSeason();
console.log(`  deal now ${JSON.stringify(G().career.deal)}; trust ${G().owner.trust}`);
check(!G().owner.fired ? (G().career.deal?.years ?? 0) >= 3 : true, "a happy owner extends an expiring GM");
nextSeason();
useGm.setState((s) => ({ career: { ...s.career, deal: { ...s.career.deal!, years: 1 } }, owner: { ...s.owner, trust: 40 } }));
playSeason();
const t = G().owner.trust;
console.log(`  trust after review ${t}; fired ${!!G().owner.fired}; market ${G().career.market?.reason}`);
check(t >= 55 || (!!G().owner.fired && ["not renewed", "fired"].includes(G().career.market?.reason ?? "")), "an unhappy owner lets the deal lapse and you're on the market");

// ---- resigning ----
const any = G().career.market?.openings[0];
if (any) G().acceptJob({ tri: any.tri, years: 3, salary: 2e6, trust: 60, mandate: "retool", note: "" });
nextSeason();
playSeason();
G().resign(); openMarket("resigned");
check(!!G().owner.fired && G().owner.fired!.verdict === "You resigned." && G().career.quits === 1, "resigning puts you on the market (and counts against you)");
check(G().career.market?.reason === "resigned", "the market opens");

// ---- a big reputation: clubs come calling ----
const big = reputation([...Array(4)].map((_, i) => ({ year: 2026 + i, team: "COL", w: 55, l: 20, otl: 7, pts: 117, madePlayoffs: true, rounds: 3, cup: i % 2 === 0, goalsMet: 4, goals: 4, trustAfter: 90, fired: false })));
const small = reputation([{ year: 2026, team: "SJS", w: 20, l: 55, otl: 7, pts: 47, madePlayoffs: false, rounds: 0, cup: false, goalsMet: 0, goals: 4, trustAfter: 10, fired: true }]);
console.log(`  a two-Cup GM: ${big.score} (${big.label}); a fired rookie: ${small.score} (${small.label})`);
check(big.score >= 80 && small.score <= 35, "reputation tracks the record");
const o = findOpenings(G(), null, 6);
const contender = leagueData.teams.map((t) => describeOpening(G(), t.tri, "test")).find((x) => x.tier === "contender")!;
check(interest(contender, big.score) === "keen" && interest(contender, small.score) === "cold", `a contender (${short(contender.tri)}) wants the winner and won't talk to the fired rookie`);
openMarket("approach", o.slice(0, 1));
const before = G().owner.trust;
stayPut();
check(G().owner.trust === Math.min(100, before + 3) && !G().career.market, "turning down an approach earns the owner's trust");
void afterReview;
console.log(fails ? `\n${fails} check(s) failed` : "\nall checks passed");
