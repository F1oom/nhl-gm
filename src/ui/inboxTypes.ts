/** A message in your inbox: something that happened that you may want to act on. */
import type { View } from "./nav.ts";

export type InboxKind = "owner" | "trade" | "injury" | "player" | "milestone" | "season" | "league" | "media";

export interface InboxLink {
  label: string; // button text, e.g. "Review the offer"
  view?: View;
  club?: string; // open a club page
  playerId?: number; // open a player profile
}

export interface InboxMessage {
  id: string; // stable per event, so the same event is never posted twice
  kind: InboxKind;
  year: number; // season the message belongs to
  when: string; // "Day 34", "Playoffs", "Offseason"
  title: string;
  body: string;
  club?: string; // a milestone: the club you were running
  tone?: "good" | "warn" | "bad";
  links?: InboxLink[];
  read: boolean;
}
