/**
 * Training. Two levers on your club's development:
 *
 * Focus (per player): where his summer's growth goes. A growing player's
 * focused attributes grow twice as fast while the rest grow a little less, so
 * focus reshapes a player rather than adding free rating. For a veteran in
 * decline, focus holds the focused attributes steady while the rest fade
 * faster. Overall rating isn't changed by focus; how he plays is.
 *
 * Intensity (team): hard training gives young players a better chance of an
 * extra point of growth but wears veterans down, raises the injury rate by 30%
 * and annoys the older players. Light training is the reverse.
 */
import type { Rng } from "./sim/rng.ts";

export type Focus = "balanced" | "skating" | "shooting" | "playmaking" | "defense" | "physical" | "reflexes" | "positioning";
export type Intensity = "light" | "normal" | "hard";

export const SKATER_FOCUS: Focus[] = ["balanced", "skating", "shooting", "playmaking", "defense", "physical"];
export const GOALIE_FOCUS: Focus[] = ["balanced", "reflexes", "positioning"];

export const FOCUS_ATTRS: Record<Focus, string[]> = {
  balanced: [],
  skating: ["speed", "acceleration", "agility"],
  shooting: ["shooting", "finishing"],
  playmaking: ["passing", "puckHandling", "offensiveIQ"],
  defense: ["defensiveIQ", "shotBlocking", "checking"],
  physical: ["strength", "stamina", "discipline"],
  reflexes: ["reflexes", "glove", "blocker", "lowShots"],
  positioning: ["positioning", "reboundControl", "composure"],
};

export const FOCUS_LABEL: Record<Focus, string> = {
  balanced: "Balanced", skating: "Skating", shooting: "Shooting", playmaking: "Playmaking", defense: "Defence", physical: "Physical",
  reflexes: "Reflexes", positioning: "Positioning",
};

export const INTENSITY_LABEL: Record<Intensity, string> = { light: "Light", normal: "Normal", hard: "Hard" };

export const INTENSITY_EFFECT: Record<Intensity, string> = {
  light: "Young players grow a little slower; veterans age more gracefully. 20% fewer injuries, and veterans enjoy the lighter load.",
  normal: "The standard program.",
  hard: "Young players have a better chance of an extra point of growth; veterans wear down faster. 30% more injuries, and veterans grumble.",
};

/** Injury-rate multiplier for a team's training load. */
export const INJURY_RISK: Record<Intensity, number> = { light: 0.8, normal: 1, hard: 1.3 };

/** Morale effect of the training load on a player. */
export function trainingMorale(intensity: Intensity, age: number): { label: string; delta: number } | null {
  if (age < 30) return null;
  if (intensity === "hard") return { label: "Grueling practices", delta: -3 };
  if (intensity === "light") return { label: "Enjoys the lighter practice load", delta: 2 };
  return null;
}

/**
 * Intensity's effect on one summer's overall change `d`. Returns the adjusted
 * change: young players with room to grow can gain (hard) or miss (light) a
 * point; veterans 31+ can lose an extra point (hard) or hold one (light).
 */
export function intensityGrowth(intensity: Intensity, d: number, age: number, room: number, rng: Rng): number {
  if (intensity === "normal") return d;
  if (age <= 25 && room > d) {
    if (intensity === "hard" && rng.chance(0.18)) return d + 1;
    if (intensity === "light" && d > 0 && rng.chance(0.18)) return d - 1;
  }
  if (age >= 31) {
    if (intensity === "hard" && rng.chance(0.2)) return d - 1;
    if (intensity === "light" && d < 0 && rng.chance(0.25)) return d + 1;
  }
  return d;
}

/**
 * Per-attribute changes from a focus, on top of the overall change `d` that's
 * applied to every attribute.
 */
export function focusDeltas(focus: Focus, d: number, attrs: string[], age: number, rng: Rng): Record<string, number> {
  const focused = FOCUS_ATTRS[focus].filter((k) => attrs.includes(k));
  if (!focused.length) return {};
  const out: Record<string, number> = {};
  const others = attrs.filter((k) => !focused.includes(k));
  if (d > 0) {
    for (const k of focused) out[k] = d; // twice the growth where he's working
    const less = Math.floor(d / 2);
    if (less) for (const k of others) out[k] = -less;
  } else if (d === 0) {
    if (age <= 27 && rng.chance(0.5)) for (const k of focused) out[k] = 1; // a prime player can still sharpen one area
  } else {
    for (const k of focused) out[k] = -d; // hold steady where he's working
    const more = Math.ceil(-d / 2);
    for (const k of others) out[k] = -more;
  }
  return out;
}

/** The focus that shores up a player's weakest area (a suggestion for the UI). */
export function weakestFocus(attrs: Record<string, number>, isGoalie: boolean): Focus {
  const options = (isGoalie ? GOALIE_FOCUS : SKATER_FOCUS).filter((f) => f !== "balanced");
  let best: Focus = options[0], low = Infinity;
  for (const f of options) {
    const ks = FOCUS_ATTRS[f].filter((k) => k in attrs);
    if (!ks.length) continue;
    const avg = ks.reduce((s, k) => s + attrs[k], 0) / ks.length;
    if (avg < low) { low = avg; best = f; }
  }
  return best;
}

export function focusAverage(attrs: Record<string, number>, focus: Focus): number | null {
  const ks = FOCUS_ATTRS[focus].filter((k) => k in attrs);
  return ks.length ? Math.round(ks.reduce((s, k) => s + attrs[k], 0) / ks.length) : null;
}
