/**
 * Collapses the detailed attribute sets into the handful of aggregate ratings
 * the match engine and lineup logic actually consume. Keeping this in one place
 * means lineups and the sim always agree on how good a player is.
 */
import type { SkaterAttributes, GoalieAttributes } from "./types.ts";

/** Overall offensive threat of a skater (0–100). */
export function skaterOffense(a: SkaterAttributes): number {
  return (
    0.26 * a.finishing +
    0.17 * a.shooting +
    0.2 * a.offensiveIQ +
    0.13 * a.puckHandling +
    0.14 * a.passing +
    0.1 * a.speed
  );
}

/** Overall defensive value of a skater (0–100). */
export function skaterDefense(a: SkaterAttributes): number {
  return (
    0.32 * a.defensiveIQ +
    0.22 * a.checking +
    0.13 * a.shotBlocking +
    0.16 * a.speed +
    0.17 * a.strength
  );
}

/** Goaltending quality (0–100) → drives save probability. */
export function goalieQuality(g: GoalieAttributes): number {
  return (
    0.2 * g.reflexes +
    0.2 * g.positioning +
    0.14 * g.glove +
    0.14 * g.blocker +
    0.12 * g.lowShots +
    0.1 * g.reboundControl +
    0.1 * g.composure
  );
}
