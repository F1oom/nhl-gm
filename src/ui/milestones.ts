/**
 * Your milestones as a GM: firsts and feats across your career, from a first season in
 * the chair to a second Stanley Cup. Each one is worked out from the record book (your
 * seasons as the owner judged them, the league's awards, your trades), so a career that
 * started before milestones existed has already earned what it earned, in the season it
 * earned it. A new one is announced in your inbox.
 */
import { useGm } from "./store.ts";
import { careerSeasons } from "./careerOffice.ts";
import type { CareerSeason } from "../engine/career.ts";
import { teamByTri } from "./league.ts";
import type { InboxMessage } from "./inboxTypes.ts";

type Gm = ReturnType<typeof useGm.getState>;

export interface Earned { year: number; team: string; note: string }
export interface Milestone {
  id: string;
  title: string;
  how: string; // what it takes, said plainly
  earned: Earned | null;
  progress?: { have: number; need: number }; // for the counted ones, until they're earned
}

interface Ctx { gm: Gm; seasons: CareerSeason[] }

const club = (tri: string) => teamByTri(tri)?.name ?? tri;
const seasonLabel = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const awardsOf = (gm: Gm, year: number) => gm.history.find((h) => h.year === year)?.awards;

/** The first of your seasons that does it. */
const first = (c: Ctx, test: (s: CareerSeason, i: number) => boolean, note: (s: CareerSeason) => string): Earned | null => {
  const i = c.seasons.findIndex(test);
  return i < 0 ? null : { year: c.seasons[i].year, team: c.seasons[i].team, note: note(c.seasons[i]) };
};
/** The season the count reached `need`. */
const nth = (c: Ctx, test: (s: CareerSeason) => boolean, need: number, note: (s: CareerSeason) => string) => {
  let n = 0;
  for (const s of c.seasons) if (test(s) && ++n === need) return { earned: { year: s.year, team: s.team, note: note(s) }, have: need };
  return { earned: null, have: n };
};

type Def = { id: string; title: string; how: string; check: (c: Ctx) => { earned: Earned | null; progress?: { have: number; need: number } } };

const DEFS: Def[] = [
  { id: "first-season", title: "In the chair", how: "Finish your first season as a GM.",
    check: (c) => ({ earned: first(c, () => true, (s) => `${s.w}-${s.l}-${s.otl} with the ${club(s.team)}`) }) },
  { id: "playoffs", title: "Playoff hockey", how: "Make the playoffs.",
    check: (c) => ({ earned: first(c, (s) => s.madePlayoffs, (s) => `${s.pts} points with the ${club(s.team)}`) }) },
  { id: "series", title: "Through a round", how: "Win a playoff series.",
    check: (c) => ({ earned: first(c, (s) => s.rounds >= 1, (s) => `${s.rounds} round${s.rounds === 1 ? "" : "s"} won`) }) },
  { id: "final", title: "The Final", how: "Reach the Stanley Cup Final.",
    check: (c) => ({ earned: first(c, (s) => s.rounds >= 3, (s) => (s.cup ? "and won it" : "beaten in the Final")) }) },
  { id: "cup", title: "Stanley Cup", how: "Win the Stanley Cup.",
    check: (c) => ({ earned: first(c, (s) => s.cup, (s) => `with the ${club(s.team)}`) }) },
  { id: "two-cups", title: "Dynasty talk", how: "Win two Stanley Cups.",
    check: (c) => { const r = nth(c, (s) => s.cup, 2, (s) => `the second with the ${club(s.team)}`); return { earned: r.earned, progress: { have: r.have, need: 2 } }; } },
  { id: "hundred", title: "A hundred points", how: "Finish a season with 100 points or more.",
    check: (c) => ({ earned: first(c, (s) => s.pts >= 100, (s) => `${s.pts} points`) }) },
  { id: "presidents", title: "Best in the league", how: "Win the Presidents’ Trophy (the most points in the regular season).",
    check: (c) => ({ earned: first(c, (s) => awardsOf(c.gm, s.year)?.presidentsTeam === s.team, (s) => `${s.pts} points`) }) },
  { id: "all-goals", title: "Every box ticked", how: "Meet every one of the owner’s goals in a season.",
    check: (c) => ({ earned: first(c, (s) => s.goals > 0 && s.goalsMet === s.goals, (s) => `${s.goals} of ${s.goals} goals met`) }) },
  { id: "trust", title: "The owner’s favourite", how: "Finish a season with the owner’s trust at 90 or more.",
    check: (c) => ({ earned: first(c, (s) => s.trustAfter >= 90, (s) => `trust at ${s.trustAfter}`) }) },
  { id: "turnaround", title: "Turnaround", how: "Make the playoffs the season after missing them, with the same club.",
    check: (c) => ({ earned: first(c, (s, i) => i > 0 && s.madePlayoffs && !c.seasons[i - 1].madePlayoffs && c.seasons[i - 1].team === s.team && c.seasons[i - 1].year === s.year - 1, (s) => `back in with the ${club(s.team)}`) }) },
  { id: "gm-of-year", title: "GM of the Year", how: "Be named the league’s GM of the Year.",
    check: (c) => ({ earned: first(c, (s) => awardsOf(c.gm, s.year)?.gmOfYear?.team === s.team, () => "voted the league’s best") }) },
  { id: "hart", title: "Your MVP", how: "Have one of your players win the Hart Trophy.",
    check: (c) => ({ earned: first(c, (s) => awardsOf(c.gm, s.year)?.hart?.team === s.team, (s) => awardsOf(c.gm, s.year)!.hart!.name) }) },
  { id: "calder", title: "Rookie of the Year", how: "Have one of your players win the Calder Trophy.",
    check: (c) => ({ earned: first(c, (s) => awardsOf(c.gm, s.year)?.calder?.team === s.team, (s) => awardsOf(c.gm, s.year)!.calder!.name) }) },
  { id: "deals", title: "Deal maker", how: "Make ten trades.",
    check: (c) => {
      const t = c.gm.yourTrades ?? [];
      if (t.length < 10) return { earned: null, progress: { have: t.length, need: 10 } };
      const tenth = t[9];
      return { earned: { year: tenth.year, team: c.gm.owner.jobs.filter((j) => j.year <= tenth.year).at(-1)?.team ?? c.gm.teamTri ?? "", note: `the tenth with the ${club(tenth.partner)}` } };
    } },
  { id: "five", title: "Five seasons", how: "Run clubs for five seasons.",
    check: (c) => { const r = nth(c, () => true, 5, (s) => `with the ${club(s.team)}`); return { earned: r.earned, progress: { have: r.have, need: 5 } }; } },
  { id: "ten", title: "A decade in the chair", how: "Run clubs for ten seasons.",
    check: (c) => { const r = nth(c, () => true, 10, (s) => `with the ${club(s.team)}`); return { earned: r.earned, progress: { have: r.have, need: 10 } }; } },
  { id: "new-club", title: "A fresh start", how: "Take over a second club.",
    check: (c) => {
      const jobs = c.gm.owner.jobs ?? [];
      const second = jobs.find((j) => j.team !== jobs[0]?.team);
      return { earned: second ? { year: second.year, team: second.team, note: `took the ${club(second.team)} job` } : null };
    } },
];

/** Every milestone, earned or not, in the order they're listed. */
export function milestones(gm: Gm): Milestone[] {
  const c: Ctx = { gm, seasons: careerSeasons(gm) };
  return DEFS.map((d) => {
    const r = d.check(c);
    return { id: d.id, title: d.title, how: d.how, earned: r.earned, progress: r.earned ? undefined : r.progress };
  });
}

/** Announce any milestone earned since you last looked (a career from before milestones gets one note for all it had). */
export function ensureMilestones(): void {
  const gm = useGm.getState();
  if (!gm.teamTri && !gm.owner.reviews.length) return;
  const earned = milestones(gm).filter((m) => m.earned);
  const seen = gm.milestonesSeen;
  const fresh = earned.filter((m) => !seen?.includes(m.id));
  if (!fresh.length) return;
  const msgs: InboxMessage[] = seen == null
    ? [{ id: "milestones-so-far", kind: "milestone", year: gm.seasonYear, when: "Season", read: false, title: `Your milestones: ${fresh.length} earned so far`,
        body: `Your career page now keeps your milestones as a GM. So far: ${fresh.map((m) => m.title).join(", ")}.`, links: [{ label: "Your career", view: "career" }] }]
    : fresh.map((m) => ({ id: `milestone-${m.id}`, kind: "milestone" as const, year: m.earned!.year, when: "Season", read: false, title: `Milestone: ${m.title}`,
        body: `${m.how.replace(/\.$/, "")}: done, ${seasonLabel(m.earned!.year)}, ${m.earned!.note}.`, tone: "good" as const, links: [{ label: "Your career", view: "career" as const }] }));
  useGm.setState({ milestonesSeen: [...(seen ?? []), ...fresh.map((m) => m.id)] });
  gm.postMessages(msgs);
}
