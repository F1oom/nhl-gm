/**
 * The game tapes: the play by play of each of your games this season, kept so its highlights can be watched later
 * (HighlightReel.tsx), however it was played: simmed, coached or part of a long sim. A box score says who scored; only
 * the tape says how. Squeezed, a game is about 8 KB, so a season with a long playoff run is under a megabyte.
 *
 * They're part of the career (keys that start "nhl-gm-"), and last season's go when the new one's first game is played.
 * Where the save isn't in the database there isn't room: the tapes last until the page is closed.
 */
import type { GameEvent, SimResult } from "../engine/sim/events.ts";
import type { Jerseys } from "./kitRoom.ts";
import { saveHome, saveStorage } from "./saveStore.ts";

const PREFIX = "nhl-gm-tape-";
const seasonKey = (epoch: number, year: number) => `${PREFIX}${year}.${epoch}-`;
export interface Tape { home: string; away: string; events: GameEvent[]; otLength?: number; jerseys?: Jerseys /* picked for a coached game */ }

const loose = new Map<string, string>(); // (no database)
const put = (k: string, v: string) => { if (saveHome() === "database") saveStorage.setItem(k, v); else loose.set(k, v); };
const get = (k: string) => loose.get(k) ?? saveStorage.getItem(k);
function oldOnes(now: string): string[] {
  const out: string[] = []; for (let i = 0; i < saveStorage.length; i++) { const k = saveStorage.key(i); if (k?.startsWith(PREFIX) && !k.startsWith(now)) out.push(k); }
  return out;
}

async function squeeze(s: string): Promise<string> {
  const buf = new Uint8Array(await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
  let raw = ""; for (let i = 0; i < buf.length; i += 0x8000) raw += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(raw);
}
async function unsqueeze(s: string): Promise<string> {
  const raw = atob(s), buf = new Uint8Array(raw.length); for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
}

const busy = new Map<string, Tape>(); // being squeezed: they can be watched already
let queue: Promise<unknown> = Promise.resolve(); let cleared = "";
/** Keep a game of yours. `key` is its box score's ("R12", "P0-1-3"). */
export function keepTape(epoch: number, year: number, key: string, res: SimResult, jerseys?: Jerseys): Promise<unknown> {
  const now = seasonKey(epoch, year), k = now + key;
  if (cleared !== now) { cleared = now; for (const o of oldOnes(now)) saveStorage.removeItem(o); for (const o of [...loose.keys()]) if (!o.startsWith(now)) loose.delete(o); }
  if (typeof CompressionStream === "undefined") return queue;
  const tape: Tape = { home: res.home.teamId, away: res.away.teamId, events: res.events, otLength: res.otLength, jerseys };
  busy.set(k, tape);
  // (one at a time: a long sim plays them faster than they're squeezed)
  return (queue = queue.then(async () => {
    try { put(k, await squeeze(JSON.stringify(tape))); } catch { /* not kept: the box score is */ }
    if (busy.get(k) === tape) busy.delete(k);
  }));
}
/** Whether a game's highlights can be watched. */
export const hasTape = (epoch: number, year: number, key: string) => { const k = seasonKey(epoch, year) + key; return busy.has(k) || get(k) != null; };
export async function readTape(epoch: number, year: number, key: string): Promise<Tape | null> {
  const k = seasonKey(epoch, year) + key, r = busy.get(k);
  if (r) return r;
  const s = get(k); if (s == null) return null;
  try { return JSON.parse(await unsqueeze(s)) as Tape; } catch { return null; }
}
