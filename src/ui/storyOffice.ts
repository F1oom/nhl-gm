/**
 * Glue between rivalries (engine/rivalry.ts) and the live season: after every
 * sim it heats up rivalries from the games and series played, keeps the
 * head-to-head records, sets how chippy each pair's games run, and flags a
 * rivalry renewed in your playoffs. (League storylines are the news desk's
 * job: ui/newsOffice.ts.)
 */
import type { Season } from "../engine/season/season.ts";
import {
  FRESH_RIVALRY, pairKey, heatOf, gameHeat, seriesHeat, intensityOf, rivalryName, baseHeat, RIVALRIES, type RivalryState,
} from "../engine/rivalry.ts";
import { useGm } from "./store.ts";
import { teamByTri } from "./league.ts";
import type { SimSnapshot } from "./inbox.ts";
import type { InboxMessage } from "./inboxTypes.ts";

const full = (tri: string) => teamByTri(tri)?.name ?? tri;

/** Every pair whose games run chippier than normal, for the sim. */
export function intensityMap(state: RivalryState | undefined): Record<string, number> {
  const st = state ?? FRESH_RIVALRY;
  const out: Record<string, number> = {};
  const keys = new Set([...RIVALRIES.map(([a, b]) => pairKey(a, b)), ...Object.keys(st.heat)]);
  for (const k of keys) {
    const [a, b] = k.split("-");
    const i = intensityOf(heatOf(st, a, b));
    if (i > 1) out[k] = i;
  }
  return out;
}

export function afterStory(_before: SimSnapshot | null, season: Season) {
  const gm = useGm.getState();
  const you = gm.teamTri;
  if (!you || season.year !== gm.seasonYear) return;
  const y = season.year;
  const flags = new Set(gm.storyFlags ?? []);
  const fresh: string[] = [];
  const flag = (f: string) => { if (flags.has(f)) return false; flags.add(f); fresh.push(f); return true; };
  const msgs: Omit<InboxMessage, "read">[] = [];

  let st: RivalryState = gm.rivalry ?? FRESH_RIVALRY;
  if (st.year !== y) st = { ...st, year: y, regIdx: 0, series: [] };
  const heat = { ...st.heat };
  const h2h = { ...st.h2h };
  const win = (k: string, key: string) => { h2h[k] = { ...(h2h[k] ?? {}), [key]: (h2h[k]?.[key] ?? 0) + 1 }; };
  let regIdx = st.regIdx;
  for (; regIdx < season.nextGame; regIdx++) {
    const g = season.schedule[regIdx];
    if (!g?.result) continue;
    const k = pairKey(g.homeTri, g.awayTri);
    heat[k] = gameHeat(heat[k] ?? baseHeat(g.homeTri, g.awayTri), Math.abs(g.result.homeGoals - g.result.awayGoals), g.result.endedIn !== "REG");
    win(k, g.result.winner);
  }
  const series = [...st.series];
  (season.playoffs?.rounds ?? []).forEach((round, r) => round.forEach((s) => {
    const id = `${y}-${r}-${s.high}-${s.low}`;
    const k = pairKey(s.high, s.low);
    if (!s.winner && (s.high === you || s.low === you) && heatOf({ ...st, heat }, s.high, s.low) >= 50 && flag(`po-rival-${id}`)) {
      const opp = s.high === you ? s.low : s.high;
      const name = rivalryName(s.high, s.low);
      msgs.push({ id: `po-rival-${id}`, kind: "season", year: y, when: "Playoffs", tone: "warn", title: `${name ?? "A rivalry"} in the playoffs`,
        body: `It's the ${full(you)} and the ${full(opp)} in the ${season.playoffs!.roundNames[r]}. ${name ? `The ${name} adds another chapter.` : "There's no love lost between these two."} The fans will feel every game.`,
        links: [{ label: "See the bracket", view: "season" }, { label: full(opp), club: opp }] });
    }
    if (!s.winner || series.includes(id)) return;
    series.push(id);
    heat[k] = seriesHeat(heat[k] ?? baseHeat(s.high, s.low), s.games.length, s.winner === s.low);
    win(k, `po:${s.winner}`);
  }));
  const next: RivalryState = { ...st, heat, h2h, regIdx, series };
  gm.setRivalry(next);
  season.intensity = intensityMap(next);

  if (fresh.length) useGm.getState().addStoryFlags(fresh);
  if (msgs.length) useGm.getState().postMessages(msgs.map((m) => ({ ...m, read: false })));
}

/** Rivalry billing for a game story: the rivalry's name when it's running hot. */
export function rivalryTag(a: string, b: string): string | null {
  const h = heatOf(useGm.getState().rivalry ?? FRESH_RIVALRY, a, b);
  if (h < 70) return null; // billed only when it's heated
  return rivalryName(a, b) ?? "Rivalry night";
}
