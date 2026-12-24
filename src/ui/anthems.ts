/**
 * The national anthems before a game, for an arena organ: "O Canada" (Calixa Lavallée, 1880) and "The Star-Spangled
 * Banner" (John Stafford Smith, about 1775). The tunes are in the public domain and written out here a note at a time;
 * the harmony under them is this game's own. anthemSound.ts plays them (made in the browser, like every other sound).
 *
 * One a game, the home club's: two Canadian clubs hear "O Canada", two American ones "The Star-Spangled Banner", and
 * when they meet it's whoever's at home. Played in full (just over a minute), or the last lines (about twenty seconds).
 */
import { create } from "zustand";
import { saveStorage } from "./saveStore.ts";

export type Nation = "CAN" | "USA";
export type AnthemLength = "short" | "full" | "off";
const KEY = "nhl-gm-anthems";
const saved = (): AnthemLength => { try { const v = saveStorage.getItem(KEY); return v === "full" || v === "off" ? v : "short"; } catch { return "short"; } };
/** How much of the anthem the pre-game show plays (remembered in this browser). */
export const useAnthems = create<{ how: AnthemLength; set: (how: AnthemLength) => void }>((set) => ({
  how: saved(),
  set: (how) => { set({ how }); try { saveStorage.setItem(KEY, how); } catch { /* not saved: fine */ } },
}));

const CANADIAN = new Set(["CGY", "EDM", "MTL", "OTT", "TOR", "VAN", "WPG"]);
export const nationOf = (tri: string): Nation => (CANADIAN.has(tri) ? "CAN" : "USA");

interface Score {
  title: string; of: string;
  perBar: number; bpm: number;
  tune: string; // note:beats, bars marked; "-" is a rest. A tune with a pickup starts with it (`pickup` beats of it)
  chords: string; // one to a beat, from the first full bar: root and kind, over its bass
  pickup: number;
  last: number; // the beat the last lines start on (counted from the top, pickup and all)
  holds: [beat: number, seconds: number][]; // where the players linger
}
export const SCORES: Record<Nation, Score> = {
  CAN: {
    title: "O Canada", of: "National anthem of Canada", perBar: 4, bpm: 92, pickup: 0, last: 80, holds: [[95, 0.25], [106, 0.15], [107, 0.3], [108, 0.5], [109, 0.5], [110, 0.4]],
    tune: `A4:2 C5:1.5 C5:.5 | F4:3 G4:1 | A4 Bb4 C5 D5 | G4:3 -:1 | A4:2 B4:1.5 B4:.5 | C5:3 D5:1 | E5 E5 D5 D5 | C5:3 G4:.75 A4:.25
      | Bb4:1.5 A4:.5 G4 A4:.75 Bb4:.25 | C5:1.5 Bb4:.5 A4 Bb4:.75 C5:.25 | D5 C5 Bb4 A4 | G4:3 G4:.75 A4:.25
      | Bb4:1.5 A4:.5 G4 A4:.75 Bb4:.25 | C5:1.5 Bb4:.5 A4 A4 | G4 C5 C5:.5 B4:.5 A4:.5 B4:.5 | C5:2 -:2
      | A4:2 C5:1.5 C5:.5 | F4:2 -:2 | Bb4:2 D5:1.5 D5:.5 | G4:2 -:2
      | C5:2 C#5:1.5 C#5:.5 | D5 Bb4 A4 G4 | F4:2 G4:2 | A4:3 -:1 | C5:2 F5:1.5 F5:.5 | D5 Bb4 A4 G4 | C5:2 E4:2 | F4:4`,
    chords: `F F F/A F/A | Dm Dm Dm C | F Gm F/A Bb | C C C C7/Bb | Dm/A Dm/A G7 G7 | C C C/E Dm/F | C/G C/G G7 G7 | C C C C7
      | Gm Gm C7 C7 | F F F/A F/A | Bb F/A Gm Dm | C C C C7 | Gm Gm C7/E C7 | F F Dm Dm | G7/B C/E C/G G7 | C C C7 C7/Bb
      | F/A F/A F F | Dm Dm D7/F# D7/F# | Gm Gm Bb Bb | C C C7/E C7/E | F F A7/C# A7/C# | Dm Gm/Bb F/C C7 | Bb Bb C7 C7 | F F F F7/Eb
      | F/A F/A Bb/D Bb/D | Bb Gm F/C C7 | F/C F/C C7 C7 | F F F F`,
  },
  USA: {
    title: "The Star-Spangled Banner", of: "National anthem of the United States", perBar: 3, bpm: 88, pickup: 1, last: 72, holds: [[84, 1.0], [90, 0.5], [91, 1.0], [93, 0.15], [94, 0.2], [95, 0.35], [96, 0.6], [97, 0.5]],
    tune: `F4:.75 D4:.25 | Bb3 D4 F4 | Bb4:2 D5:.75 C5:.25 | Bb4 D4 E4 | F4:2 F4:.5 F4:.5 | D5:1.5 C5:.5 Bb4 | A4:2 G4:.5 A4:.5 | Bb4 Bb4 F4 | D4 Bb3 F4:.75 D4:.25
      | Bb3 D4 F4 | Bb4:2 D5:.75 C5:.25 | Bb4 D4 E4 | F4:2 F4:.5 F4:.5 | D5:1.5 C5:.5 Bb4 | A4:2 G4:.5 A4:.5 | Bb4 Bb4 F4 | D4 Bb3 D5:.5 D5:.5
      | D5 Eb5 F5 | F5:2 Eb5:.5 D5:.5 | C5 D5 Eb5 | Eb5:2 Eb5 | D5:1.5 C5:.5 Bb4 | A4:2 G4:.5 A4:.5 | Bb4 D4 E4 | F4:2 F4
      | Bb4 Bb4 Bb4:.5 A4:.5 | G4 G4 G4 | C5 Eb5:.5 D5:.5 C5:.5 Bb4:.5 | Bb4 A4 F4:.5 F4:.5 | Bb4:1.5 C5:.5 D5:.5 Eb5:.5 | F5:2 Bb4:.5 C5:.5 | D5:1.5 Eb5:.5 C5 | Bb4:3`,
    chords: `Bb Bb Bb/D | Gm Gm D7/F# | Gm Gm C7 | F F F7/Eb | Bb/D Bb/D Bb | F F F7 | Bb Eb F7 | Bb Bb F7
      | Bb Bb Bb/D | Gm Gm D7/F# | Gm Gm C7 | F F F7/Eb | Bb/D Bb/D Bb | F F F7 | Bb Eb F7 | Bb Bb Bb
      | Bb F7/C Bb/D | Bb Bb Bb/D | F Bb/D F7/C | F7 F7 F7/Eb | Bb/D Bb/D Gm | F F F7 | Gm Gm C7 | F F F7
      | Bb Bb Bb/D | Eb Eb Eb | Cm Cm C7/E | Bb/F F F7/Eb | Bb/D Bb/D Bb | Bb/F Bb/F Bb/D | Bb/F Bb/F F7 | Bb Bb Bb`,
  },
};

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitch = (name: string) => STEP[name[0]] + (name[1] === "#" ? 1 : name[1] === "b" ? -1 : 0);
/** A note's number (A4, 440 Hz, is 69). */
export const midi = (note: string) => { const m = /^([A-G][#b]?)(\d)$/.exec(note)!; return pitch(m[1]) + 12 * (+m[2] + 1); };

export interface Note { at: number; long: number; midi: number; part: "tune" | "chord" | "bass" } // in seconds, from where it starts
export interface Played { nation: Nation; notes: Note[]; seconds: number }

/** The tune in beats from the top: when each note comes, how long it's written, and what it is. */
export function tuneOf(nation: Nation): { beat: number; beats: number; midi: number }[] {
  let beat = 0; const out: { beat: number; beats: number; midi: number }[] = [];
  for (const w of SCORES[nation].tune.split(/[\s|]+/).filter(Boolean)) { const [name, n] = w.split(":"), beats = n ? +n : 1; if (name !== "-") out.push({ beat, beats, midi: midi(name) }); beat += beats; }
  return out;
}
/** The chords, a beat at a time: the notes in each, and its bass. */
export function chordsOf(nation: Nation): { tones: number[]; bass: number }[] {
  return SCORES[nation].chords.split(/[\s|]+/).filter(Boolean).map((w) => {
    const [, root, kind, under] = /^([A-G][#b]?)(m?7?)(?:\/([A-G][#b]?))?$/.exec(w)!, r = pitch(root);
    return { tones: [r, r + (kind[0] === "m" ? 3 : 4), r + 7, ...(kind.endsWith("7") ? [r + 10] : [])].map((x) => ((x % 12) + 12) % 12), bass: ((under ? pitch(under) : r) + 12) % 12 };
  });
}

/** The anthem as it's played: every note's time, the harmony laid out under the tune. */
export function anthem(nation: Nation, how: "short" | "full"): Played {
  const s = SCORES[nation], tune = tuneOf(nation), chords = chordsOf(nation), total = s.pickup + chords.length, start = how === "short" ? s.last : 0;
  // beats to seconds: steady, but for where they linger
  const clock = [0]; for (let b = 0; b < total; b++) clock.push(clock[b] + 60 / s.bpm + (s.holds.find(([h]) => h === b)?.[1] ?? 0));
  const sec = (beat: number) => { const b = Math.min(total - 1, Math.floor(beat)); return clock[b] + (clock[b + 1] - clock[b]) * (beat - b); }, zero = sec(start);
  const notes: Note[] = [], add = (from: number, to: number, m: number, part: Note["part"], gap: number) => notes.push({ at: sec(from) - zero, long: Math.max(0.08, sec(to) - sec(from) - gap), midi: m, part });
  const mine = tune.filter((n) => n.beat >= start);
  // (a repeated note is struck again; the rest run together)
  mine.forEach((n, i) => add(n.beat, n.beat + n.beats, n.midi, "tune", mine[i + 1]?.midi === n.midi ? 0.075 : 0.012));
  // three notes of the chord just under the tune, and the bass: held for as long as they stay the same
  const held = new Map<string, { m: number; from: number; part: "chord" | "bass" }>();
  const letGo = (keep: Set<string>, beat: number) => { for (const [k, h] of held) if (!keep.has(k)) { add(h.from, beat, h.m, h.part, 0.02); held.delete(k); } };
  for (let b = Math.max(start, s.pickup); b < total; b++) {
    const c = chords[b - s.pickup], on = tune.filter((n) => n.beat < b + 1 && n.beat + n.beats > b), top = Math.min(69, ...on.map((n) => n.midi)), want = new Map<string, { m: number; part: "chord" | "bass" }>();
    for (let m = top - 2, k = 0; m >= 48 && k < 3; m--) if (c.tones.includes(m % 12)) { want.set(`c${m}`, { m, part: "chord" }); k++; }
    const low = 36 + c.bass; want.set(`b${low}`, { m: low < 41 ? low + 12 : low, part: "bass" });
    letGo(new Set(want.keys()), b);
    for (const [k, w] of want) if (!held.has(k)) held.set(k, { ...w, from: b });
  }
  letGo(new Set(), total);
  return { nation, notes: notes.sort((a, b) => a.at - b.at), seconds: sec(total) - zero };
}

/** Tonight's: whose, when it starts and ends (in seconds from the moment it may begin), and how long to leave for it. */
export interface Tonight { nation: Nation; from: number; to: number; seconds: number }
export function anthemFor(home: string, how: AnthemLength): Tonight | null {
  if (how === "off") return null;
  const nation = nationOf(home), from = 1.4, to = from + anthem(nation, how).seconds;
  return { nation, from, to, seconds: to + 2 };
}
