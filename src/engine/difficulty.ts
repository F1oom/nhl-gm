/**
 * How hard the job is, in three parts you set separately (Settings). "normal" is the game
 * as it always played; the checks run at normal.
 *
 *  - Trades: how much the other GMs want to win a deal you propose. Fair dealers take a
 *    deal that costs them a little; hard bargainers want to come out ahead every time.
 *  - The owner: how much a missed goal costs you in his trust. Goals met count the same.
 *  - Scouting: how wide your scouts' ranges are on a player they haven't fully seen. A
 *    full report is the truth at every level.
 */
export type Level = "easier" | "normal" | "harder";

export interface Difficulty { trades: Level; owner: Level; scouting: Level }

export const NORMAL_DIFFICULTY: Difficulty = { trades: "normal", owner: "normal", scouting: "normal" };

export const DIFFICULTY_TEXT: Record<keyof Difficulty, { title: string; about: string; levels: Record<Level, { label: string; note: string }> }> = {
  trades: {
    title: "Trade talks",
    about: "How hard the other GMs bargain when you propose a deal.",
    levels: {
      easier: { label: "Fair dealers", note: "They’ll take a deal that costs them a little, if it’s close." },
      normal: { label: "Normal", note: "They want a deal that’s about even for them." },
      harder: { label: "Hard bargainers", note: "They want to come out ahead on every deal." },
    },
  },
  owner: {
    title: "The owner",
    about: "How much a missed goal costs you in the owner’s trust. Goals met count the same.",
    levels: {
      easier: { label: "Patient", note: "A missed goal costs about half as much trust." },
      normal: { label: "Normal", note: "Missed goals cost what the owner page says." },
      harder: { label: "Demanding", note: "A missed goal costs about half again as much trust." },
    },
  },
  scouting: {
    title: "Scouting",
    about: "How wide your scouts’ ranges are on players they haven’t fully seen.",
    levels: {
      easier: { label: "Clear reads", note: "Half the guesswork: ranges are tighter at every stage." },
      normal: { label: "Normal", note: "Ranges narrow as your scouts see more of a player." },
      harder: { label: "Thick fog", note: "Half again as wide: you’ll need more trips to be sure." },
    },
  },
};

/**
 * How far below even a deal can be for the other club and still be accepted (on the
 * trade-value scale). `theyGive` is what they give up, so the margin grows with the deal.
 * `forNothing`: you give nothing at all, so there's no margin. `onlyPicks`: they give only draft picks, and the
 * margin is at most a quarter of what those are worth (late rounds aren't free for the asking).
 */
export function tradeTolerance(level: Level, theyGive: number, deal: { forNothing?: boolean; onlyPicks?: boolean } = {}): number {
  const margin = level === "easier" ? 3 + theyGive * 0.1 : level === "harder" ? -Math.max(2, theyGive * 0.06) : 3;
  return deal.forNothing ? Math.min(0, margin) : deal.onlyPicks ? Math.min(theyGive * 0.25, margin) : margin;
}

/** What a missed owner goal costs, as a multiple of its normal cost. */
export function ownerLossScale(level: Level): number {
  return level === "easier" ? 0.5 : level === "harder" ? 1.5 : 1;
}

/** How wide your scouting ranges are, as a multiple of their normal width. */
export function scoutFog(level: Level): number {
  return level === "easier" ? 0.5 : level === "harder" ? 1.5 : 1;
}
