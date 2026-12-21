/**
 * Help for new GMs: a short tip the first time you open each page, and the
 * first-week checklist on Home.
 */
import { useGm, FRESH_ONBOARDING } from "./store.ts";
import { useNav, type View } from "./nav.ts";
import { getSeason } from "./season/seasonSession.ts";
import { PAGE_HELP, FIRST_WEEK } from "./helpContent.ts";

/** The first time you open a page: what it's for, in a few lines. */
export function PageTip({ view }: { view: View }) {
  const o = useGm((s) => s.onboarding) ?? FRESH_ONBOARDING;
  const onboard = useGm((s) => s.onboard);
  const help = PAGE_HELP[view];
  if (!help || o.tipsOff || o.tipsSeen.includes(view)) return null;
  return (
    <aside className="page-tip" aria-label={`How the ${help.title} page works`}>
      <div className="grow">
        <strong>{help.title}</strong>
        <p>{help.what}</p>
        {help.tips.length > 0 && <ul>{help.tips.map((t) => <li key={t}>{t}</li>)}</ul>}
      </div>
      <div className="page-tip-actions">
        <button className="btn btn-sm btn-primary" onClick={() => onboard({ tip: view })}>Got it</button>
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

const SETTLED_GAMES = 10; // games into your first season: you've found your way around by now
/** Past your first week: some games in, or a season behind you (the list used to stay all season). */
export function firstWeekOver(gm: ReturnType<typeof useGm.getState>): boolean {
  if (gm.history.length > 0) return true;
  return !!gm.teamTri && (getSeason(gm.seasonEpoch, gm.seasonYear).records[gm.teamTri]?.gp ?? 0) >= SETTLED_GAMES;
}

/** The first week, on Home: a few things to do, ticked off as you do them. */
export function FirstWeek() {
  const gm = useGm();
  const go = useNav((s) => s.go);
  const o = gm.onboarding ?? FRESH_ONBOARDING;
  if (o.hidden || !gm.teamTri || firstWeekOver(gm)) return null;
  const done = firstWeekDone(gm);
  const left = FIRST_WEEK.filter((s) => !done.has(s.key)).length;
  return (
    <section className="sheet first-week">
      <div className="sheet-head">
        <h2>{left ? "Your first week" : "You’re settled in"}</h2>
        <span className="note">{left ? `${FIRST_WEEK.length - left} of ${FIRST_WEEK.length} done` : "everything a new GM needs to know"}</span>
        <div className="tools"><button className="btn btn-sm btn-quiet" onClick={() => gm.onboard({ hidden: true })}>{left ? "Hide" : "Done"}</button></div>
      </div>
      <ol className="first-week-list">{FIRST_WEEK.map((s) => {
        const ok = done.has(s.key);
        return (
          <li key={s.key} className={ok ? "done" : ""}>
            <span className="dotmark" aria-hidden>{ok ? "✓" : ""}</span>
            <div className="grow"><strong>{s.label}</strong><p className="small muted">{s.detail}</p></div>
            {!ok && s.view && <button className="btn btn-sm" onClick={() => go(s.view!)}>Go</button>}
          </li>
        );
      })}</ol>
      <div className="sheet-foot small muted">Stuck? The <button className="linkish" onClick={() => go("help")}>Help page</button> explains every page and every term.</div>
    </section>
  );
}
