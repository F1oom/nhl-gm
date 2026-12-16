/**
 * Holding the draft combine (engine/offseason/combine.ts) once the regular season is over,
 * once per draft class: every invitee becomes at least "Scouted" on your board, and an
 * inbox note gives you the standouts and the interviews' red flags.
 */
import { useGm, draftClassYear } from "./store.ts";
import { peekSeason } from "./season/seasonSession.ts";
import { combineClass, combineResults, showResult, TESTS, type TestKey } from "../engine/offseason/combine.ts";
import { consensusValue } from "../engine/offseason/scouting.ts";
import { traitsOf, TRAIT_LABEL } from "../engine/personality.ts";
import { POSITION_WORD } from "./combineWords.ts";

type Gm = ReturnType<typeof useGm.getState>;

/** The draft class whose combine has been held, if the season has got that far. */
export function combineDue(gm: Gm): number | null {
  const year = draftClassYear(gm);
  if (gm.draft?.year === year) return year;
  const s = peekSeason();
  if (year === gm.seasonYear + 1 && s && s.year === gm.seasonYear && s.phase !== "regular") return year;
  return null;
}

/** Has your board got this class's combine results? */
export const combineHeld = (gm: Pick<Gm, "combine">, year: number) => gm.combine?.year === year;

const fmt = (k: TestKey, v: number) => `${showResult(k, v)} ${TESTS[k].unit}`;

/** Hold the combine if it's due and hasn't been held for this class. */
export function ensureCombine(): void {
  const gm = useGm.getState();
  if (!gm.teamTri) return;
  const year = combineDue(gm);
  if (year == null || combineHeld(gm, year)) return;
  const { invited } = combineClass(year);

  // every club saw them: each invitee is at least "Scouted" on your board
  const have = gm.scouting.year === year ? gm.scouting.levels : {};
  const gains: Record<number, number> = {};
  for (const p of invited) { const cur = have[p.id] ?? 0; if (cur < 1) gains[p.id] = 1 - cur; }
  gm.addScouting(year, gains, {});

  // the standouts, and what the interviews turned up among the first round's names
  const best = (k: TestKey) => {
    let top: { name: string; v: number } | null = null;
    for (const p of invited) {
      const v = combineResults(p)[k];
      if (v == null) continue;
      if (!top || (TESTS[k].lowerIsBetter ? v < top.v : v > top.v)) top = { name: p.name, v };
    }
    return top;
  };
  const standouts = (["sprint", "shot", "endurance", "strength"] as TestKey[])
    .map((k) => { const b = best(k); return b ? `${TESTS[k].label}: ${b.name} (${fmt(k, b.v)})` : null; })
    .filter(Boolean).join(". ");
  const firstRound = [...invited].sort((a, b) => consensusValue(b) - consensusValue(a)).slice(0, 32);
  const flags = firstRound.flatMap((p) => { const t = traitsOf(p).filter((x) => x === "volatile" || x === "mercenary"); return t.length ? [`${p.name} (${t.map((x) => TRAIT_LABEL[x].toLowerCase()).join(" and ")})`] : []; });
  const leaders = firstRound.filter((p) => traitsOf(p).includes("leader")).map((p) => `${p.name}, a ${POSITION_WORD[p.pos] ?? "player"}`);
  const body = [
    `The ${year} draft combine is done: the top ${invited.length} prospects on the public board were tested and interviewed. Every one of them is now at least Scouted on your board, and you know their personalities.`,
    standouts ? `${standouts}.` : "",
    flags.length ? `The interviews raised flags on ${flags.slice(0, 4).join(", ")}.` : "The interviews raised no real flags among the first-round names.",
    leaders.length ? `Teams came away impressed with ${leaders.slice(0, 2).join(" and ")}: leaders.` : "",
  ].filter(Boolean).join(" ");

  useGm.setState({ combine: { year } });
  gm.postMessages([{ id: `combine-${year}`, kind: "league", year: gm.seasonYear, when: gm.draft ? "Offseason" : "Playoffs", title: `The ${year} draft combine`, body, read: false, links: [{ label: "Combine results", view: "draft" }] }]);
}
