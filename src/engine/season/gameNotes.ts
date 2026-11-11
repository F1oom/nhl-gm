/**
 * Notes on every game in the league, for the news. Full box scores are only
 * kept for your games (they'd bloat the save), so as each game is played the
 * season jots down what the news needs — the final, who scored and set up
 * goals, the goalies' lines, who dressed — and keeps running streak counters
 * for every player. The notes are read and cleared right after each sim; only
 * the small streak counters are saved.
 */
import type { SimResult } from "../sim/events.ts";
import type { Season } from "./season.ts";

export interface GameNote {
  day: number;
  po: boolean; // playoff game
  h: string; a: string; hg: number; ag: number; end: "REG" | "OT" | "SO";
  pts: [number, number, number][]; // [player, goals, assists] for everyone who scored a point
  gk: [number, number, number][]; // [goalie, shots against, saves] for goalies who played
  dressed: number[]; // skaters who played
}

/** Per player: [point streak, day it started, last ended streak, day it ended, games without a goal, shutouts in a row] */
export type Streak = [number, number, number, number, number, number];

export function noteGame(season: Season, res: SimResult, day: number, po: boolean) {
  const note: GameNote = {
    day, po, h: res.home.teamId, a: res.away.teamId, hg: res.final.home, ag: res.final.away, end: res.endedIn,
    pts: [], gk: [], dressed: [],
  };
  const streaks = (season.streaks ??= {});
  for (const box of [res.home, res.away]) {
    const against = box === res.home ? res.final.away : res.final.home;
    for (const s of box.skaters) {
      if (s.toiSeconds <= 0) continue;
      note.dressed.push(s.id);
      if (s.goals + s.assists > 0) note.pts.push([s.id, s.goals, s.assists]);
      if (po) continue; // streaks are a regular-season story
      const st = (streaks[s.id] ??= [0, day, 0, 0, 0, 0]);
      if (s.goals + s.assists > 0) { if (st[0] === 0) st[1] = day; st[0]++; }
      else if (st[0] > 0) { st[2] = st[0]; st[3] = day; st[0] = 0; }
      st[4] = s.goals > 0 ? 0 : st[4] + 1;
    }
    for (const g of box.goalies) {
      if (g.toiSeconds <= 0) continue;
      note.gk.push([g.id, g.shotsAgainst, g.saves]);
      if (po) continue;
      const st = (streaks[g.id] ??= [0, day, 0, 0, 0, 0]);
      // a full-game shutout extends the run; any goal against ends it
      st[5] = against === 0 && g.toiSeconds >= 3000 ? st[5] + 1 : 0;
    }
  }
  (season.notes ??= []).push(note);
}
