/**
 * Help for new GMs: a short tip the first time you open each page, and the
 * first-week suggestions your assistant GM starts with (assistant.ts).
 */
import { useState } from "react";
import { useGm, FRESH_ONBOARDING } from "./store.ts";
import type { View } from "./nav.ts";
import { getSeason } from "./season/seasonSession.ts";
import { PAGE_HELP } from "./helpContent.ts";

/** The first time you open a page: what it's for, in two lines under its title, with the rest behind "More". */
export function PageTip({ view }: { view: View }) {
  const o = useGm((s) => s.onboarding) ?? FRESH_ONBOARDING;
  const onboard = useGm((s) => s.onboard);
  const on = useGm((s) => !!s.teamTri);
  const [open, setOpen] = useState(false);
  const help = PAGE_HELP[view];
  if (!on || !help || o.tipsOff || o.tipsSeen.includes(view)) return null;
  return (
    <aside className="page-tip" aria-label={`How the ${help.title} page works`}>
      <div className="grow">
        <p className={open ? undefined : "short"}>{help.what}</p>
        {open && help.tips.length > 0 && <ul>{help.tips.map((t) => <li key={t}>{t}</li>)}</ul>}
      </div>
      <div className="page-tip-actions">
        <button className="btn btn-sm btn-primary" onClick={() => onboard({ tip: view })}>Got it</button>
        {help.tips.length > 0 && <button className="btn btn-sm btn-quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Less" : "More"}</button>}
        <button className="btn btn-sm btn-quiet" onClick={() => onboard({ tipsOff: true })}>Turn off tips</button>
      </div>
    </aside>
  );
}

/** Which first-week steps are done (some are seen as you go, some read from the game). */
export function firstWeekDone(gm: ReturnType<typeof useGm.getState>): Set<string> {
  const done = new Set((gm.onboarding ?? FRESH_ONBOARDING).done);
  if (gm.teamTri) {
    const season = getSeason(gm.seasonEpoch, gm.seasonYear);
    if ((season.records[gm.teamTri]?.gp ?? 0) > 0 || gm.history.length > 0) done.add("played");
  }
  return done;
}

export const SETTLED_GAMES = 7; // about two weeks into your first season: you've found your way around by now
/** Past your first week: some games in, or a season behind you (the list used to stay all season). */
export function firstWeekOver(gm: ReturnType<typeof useGm.getState>): boolean {
  if (gm.history.length > 0) return true;
  return !!gm.teamTri && (getSeason(gm.seasonEpoch, gm.seasonYear).records[gm.teamTri]?.gp ?? 0) >= SETTLED_GAMES;
}
