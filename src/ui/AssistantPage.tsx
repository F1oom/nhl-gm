/**
 * The assistant GM's advice: all of it on its own page (Office) and the top three on Home.
 * The advice itself is in assistant.ts.
 */
import { useGm, usePlayerPool } from "./store.ts";
import { useNav } from "./nav.ts";
import { getSeason, useSeasonTick } from "./season/seasonSession.ts";
import { assistantAdvice, dismissAdvice, restoreAdvice, isQuiet, adviceFor, stretchOf, ADVICE_HOME, type Advice } from "./assistant.ts";
import { PageHead } from "./kit.tsx";

function useAdvice() {
  useSeasonTick((t) => t.n);
  usePlayerPool();
  const gm = useGm();
  const season = getSeason(gm.seasonEpoch, gm.seasonYear);
  return { gm, season };
}

function AdviceList({ items, onDismiss }: { items: Advice[]; onDismiss: (id: string) => void }) {
  const go = useNav((s) => s.go), openTeam = useNav((s) => s.openTeam);
  return (
    <ol className="advice-list">{items.map((a) => (
      <li key={a.id}>
        <div className="grow"><strong>{a.title}</strong><p className="small muted">{a.why}</p></div>
        <div className="advice-actions">
          <button className="btn btn-sm" onClick={() => (a.tab ? openTeam(a.tab) : go(a.view))}>{a.action}</button>
          <button className="btn btn-sm btn-quiet" aria-label={`Not now: ${a.title}`} onClick={() => onDismiss(a.id)}>Not now</button>
        </div>
      </li>
    ))}</ol>
  );
}

/** On Home, under the club's name: the top three. */
export function AssistantTop() {
  const { gm, season } = useAdvice();
  const go = useNav((s) => s.go);
  const all = assistantAdvice(gm, season);
  if (!all.length) return null;
  const more = all.length - ADVICE_HOME;
  return (
    <section className="sheet advice-home">
      <div className="sheet-head">
        <h2>From your assistant GM</h2>
        <div className="tools"><button className="btn btn-sm btn-quiet" onClick={() => go("assistant")}>{more > 0 ? `See ${more} more` : "Open"}</button></div>
      </div>
      <AdviceList items={all.slice(0, ADVICE_HOME)} onDismiss={(id) => dismissAdvice(season, id)} />
    </section>
  );
}

export default function AssistantPage() {
  const { gm, season } = useAdvice();
  if (!gm.teamTri) return <PageHead title="Assistant GM" sub="Pick a team on Roster & Lines first." />;
  const items = assistantAdvice(gm, season);
  const quiet = adviceFor(gm, season).filter((a) => isQuiet(gm, season, a.id));
  return (
    <>
      <PageHead title="Assistant GM" sub="What to look at next, from your club as it stands and the time of year. Most pressing first." />
      <section className="sheet">
        {items.length ? <AdviceList items={items} onDismiss={(id) => dismissAdvice(season, id)} />
          : <div className="empty">Nothing needs you right now. There’ll be more as the season goes on.</div>}
        <div className="sheet-foot small muted">It’s advice: nothing here holds up a sim, and each one goes away once it’s dealt with. “Not now” drops it {stretchOf(gm, season) === "regular" ? "for three weeks, or until the season ends" : "until the next part of the year"}.</div>
      </section>
      {quiet.length > 0 && (
        <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
          <div className="sheet-head"><h2>Set aside</h2><span className="note">still true, but you said not now</span></div>
          <ol className="advice-list">{quiet.map((a) => (
            <li key={a.id}><div className="grow"><strong>{a.title}</strong></div><div className="advice-actions"><button className="btn btn-sm btn-quiet" aria-label={`Bring back: ${a.title}`} onClick={() => restoreAdvice(season, a.id)}>Bring back</button></div></li>
          ))}</ol>
        </section>
      )}
    </>
  );
}
