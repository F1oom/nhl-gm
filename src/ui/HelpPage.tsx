/**
 * Help: how a season flows, what every page is for (in the top bar's order),
 * a glossary of the hockey business terms, shortcuts, and the tips settings.
 */
import { useGm, FRESH_ONBOARDING } from "./store.ts";
import { useNav, type View } from "./nav.ts";
import { SECTIONS } from "./TopBar.tsx";
import { PAGE_HELP, GLOSSARY } from "./helpContent.ts";
import { PageHead } from "./kit.tsx";
import { firstWeekOver } from "./Onboarding.tsx";

export default function HelpPage() {
  const go = useNav((s) => s.go);
  const o = useGm((s) => s.onboarding) ?? FRESH_ONBOARDING;
  const onboard = useGm((s) => s.onboard);
  return (
    <>
      <PageHead title="Help" sub="How the game works, what every page is for, and what the hockey business terms mean." />
      <section className="sheet sheet-pad help-loop">
        <h2>How a season goes</h2>
        <ol>
          <li><strong>Before the puck drops.</strong> Your owner sets goals; the preview picks the contenders; your roster has to be under the cap by opening night.</li>
          <li><strong>The season.</strong> The button at the top right plays it forward: a day, to your next game, or further (long sims stop at the trade deadline and the midseason break). Between games you set lines and tactics, make trades, handle injuries and keep the room happy. On the day of one of your games, “Play next game” beside it puts you behind the bench (or coach it live from the schedule).</li>
          <li><strong>The playoffs.</strong> Sixteen clubs, four rounds of best-of-seven.</li>
          <li><strong>The offseason.</strong> The season review, the owner’s verdict, the draft lottery and the draft, re-signing your players, free agency, then the next season.</li>
        </ol>
        <p className="small muted">Your job depends on the owner’s trust. Meet his goals and it grows; miss them and you could be looking for work.</p>
      </section>

      <section className="sheet" style={{ marginTop: "var(--sp-4)" }}>
        <div className="sheet-head"><h2>Every page</h2><span className="note">in the top bar’s order</span></div>
        <div className="help-pages">{SECTIONS.map((sec) => (
          <div key={sec.id}>
            <h3>{sec.label}</h3>
            <dl>{sec.items.map((it) => { const h = PAGE_HELP[it.v as View]; return h ? (
              <div key={it.v}><dt><button className="linkish" onClick={() => go(it.v as View)}>{it.label}</button></dt><dd>{h.what}</dd></div>
            ) : null; })}</dl>
          </div>
        ))}</div>
      </section>

      <div className="cols cols-main" style={{ marginTop: "var(--sp-4)" }}>
        <section className="sheet">
          <div className="sheet-head"><h2>Glossary</h2></div>
          <dl className="help-glossary">{GLOSSARY.map(([term, def]) => <div key={term}><dt>{term}</dt><dd>{def}</dd></div>)}</dl>
        </section>
        <div className="stack">
          <section className="sheet sheet-pad">
            <h2 style={{ marginBottom: "var(--sp-2)" }}>Shortcuts</h2>
            <p className="small"><kbd>Ctrl</kbd> + <kbd>K</kbd> (or <kbd>⌘</kbd> + <kbd>K</kbd>) searches every player, club and page.</p>
            <p className="small" style={{ marginTop: 4 }}><kbd>Esc</kbd> closes a player card, a live game or the search.</p>
            <p className="small" style={{ marginTop: 4 }}>Click any player’s name to open his card; any club’s name for its page.</p>
          </section>
          <section className="sheet sheet-pad">
            <h2 style={{ marginBottom: "var(--sp-2)" }}>Tips</h2>
            <p className="small muted">Each page shows a short tip the first time you open it{o.tipsOff ? " (they’re turned off)" : ""}.</p>
            <div className="row-wrap" style={{ gap: 6, marginTop: "var(--sp-2)" }}>
              <button className="btn btn-sm" onClick={() => onboard({ tipsOff: false, tipsSeen: [] })}>Show every tip again</button>
              {!o.tipsOff && <button className="btn btn-sm btn-quiet" onClick={() => onboard({ tipsOff: true })}>Turn tips off</button>}
              {o.hidden && !firstWeekOver(useGm.getState()) && <button className="btn btn-sm btn-quiet" onClick={() => { onboard({ hidden: false }); go("assistant"); }}>Show the first-week suggestions</button>}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
