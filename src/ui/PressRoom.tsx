/**
 * The press room: press conferences waiting on you (answer each question and
 * see what it did), fan mood, any media-day promise, the beat writers'
 * headlines and past press conferences.
 */
import { useState } from "react";
import { useGm, type AnsweredPresser, type PressApplied } from "./store.ts";
import { fanLabel, promiseText, PRESS_TRUST_CAP, PRESS_EXPIRES } from "../engine/press.ts";
import { ownerLossScale } from "../engine/difficulty.ts";
import { PageHead, Seg, Meter, seasonLabel } from "./kit.tsx";
import { whenLabel } from "../engine/season/calendar.ts";

const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);

export default function PressRoom() {
  const tri = useGm((s) => s.teamTri);
  const press = useGm((s) => s.press);
  const fans = useGm((s) => s.fans);
  const headlines = useGm((s) => s.headlines ?? []);
  const seasonYear = useGm((s) => s.seasonYear);
  const [filter, setFilter] = useState<"all" | "press" | "game">("all");
  const [recent, setRecent] = useState<string[]>([]); // finished this visit: kept on screen so you see what it did
  if (!tri) return <PageHead title="Press room" sub="Pick a team on Roster & Lines first." />;

  const fv = Math.round(fans?.value ?? 55);
  const promise = press?.promise && press.promise.year === seasonYear ? press.promise : null;
  const trust = press?.year === seasonYear ? press.trust : 0;
  const shown = headlines.filter((h) => filter === "all" || h.source === filter).slice(0, 60);
  const done = press?.done ?? [];
  const pending = [...(press?.pending ?? []), ...done.filter((p) => recent.includes(p.id))];

  return (
    <>
      <PageHead title="Press room" sub="After the big moments the media want a word. What you say reaches the room, the owner and the fans." />

      <section className="sheet sheet-pad" style={{ marginBottom: "var(--sp-4)" }}>
        <div className="stats" style={{ marginBottom: "var(--sp-3)" }}>
          <div className="stat"><div className={`v ${fv >= 65 ? "good-t" : fv < 35 ? "bad-t" : ""}`}>{fv}</div><div className="k">fan mood: {fanLabel(fv).toLowerCase()}</div></div>
          <div className="stat"><div className={`v ${trust > 0 ? "good-t" : trust < 0 ? "bad-t" : ""}`}>{sign(trust)}</div><div className="k">owner’s trust from the press this season (limit {PRESS_TRUST_CAP} either way)</div></div>
          <div className="stat"><div className="v">{promise ? (promise.kind === "cup" ? "Cup or bust" : "Playoffs") : "None"}</div><div className="k">media-day promise</div></div>
        </div>
        <Meter pct={fv} over={fv < 35} />
        <p className="small muted" style={{ marginTop: "var(--sp-2)" }}>
          Fans follow results, and the big moments move them more. The owner counts their mood at your season review, along with any promise you made on media day.
        </p>
      </section>

      {pending.length > 0 ? (
        <div className="stack" style={{ marginBottom: "var(--sp-4)" }}>
          {pending.map((p) => <Conference key={p.id} p={p} onFinish={() => setRecent((r) => [...r, p.id])} onClose={() => setRecent((r) => r.filter((x) => x !== p.id))} />)}
        </div>
      ) : (
        <section className="sheet" style={{ marginBottom: "var(--sp-4)" }}><div className="empty">No reporters waiting. Press conferences come after streaks, injuries to stars, trade requests, goalie slumps, the deadline, media day and playoff series.</div></section>
      )}

      <div className="cols cols-wide">
        <section className="sheet">
          <div className="sheet-head">
            <h2>Headlines</h2>
            <div className="tools"><Seg label="Headlines" value={filter} onChange={setFilter} options={[{ v: "all", label: "All" }, { v: "press", label: "Press" }, { v: "game", label: "Games" }]} /></div>
          </div>
          {shown.length === 0 ? <div className="empty">The beat writers file a story after every game.</div> : (
            <div className="list" style={{ maxHeight: 560, overflowY: "auto" }}>
              {shown.map((h) => (
                <div key={h.id} className="row" style={{ gap: "var(--sp-3)", alignItems: "baseline", padding: "6px var(--edge)" }}>
                  <span className="xs faint" style={{ minWidth: 70 }}>{h.year !== seasonYear ? `${seasonLabel(h.year)} ` : ""}{whenLabel(h.when, h.year)}</span>
                  <span className={`small ${h.source === "press" ? "strong" : ""} ${h.tone === "bad" && h.source === "press" ? "bad-t" : ""}`}>{h.text}</span>
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="sheet">
          <div className="sheet-head"><h2>Past press conferences</h2><span className="note">{done.length}</span></div>
          {done.length === 0 ? <div className="empty">Nothing on the record yet.</div> : (
            <div className="list" style={{ maxHeight: 560, overflowY: "auto" }}>
              {done.map((p) => (
                <div key={p.id} className="small" style={{ padding: "6px var(--edge)" }}>
                  <div><span className="strong">{p.title}</span> <span className="faint">{seasonLabel(p.year)}, {whenLabel(p.when, p.year)}</span></div>
                  {p.answers.every((a) => a == null) ? <div className="bad-t">You didn’t show up.</div>
                    : p.questions.map((q, i) => p.answers[i] != null && <div key={i} className="muted">"{q.options[p.answers[i]!].label}" <Effects a={p.applied[i]} /></div>)}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function Effects({ a }: { a: PressApplied | null }) {
  if (!a) return null;
  const bits = [a.fans ? `fans ${sign(a.fans)}` : "", a.owner ? `owner ${sign(a.owner)}` : "", a.mood].filter(Boolean);
  return bits.length ? <span className="faint">({bits.join(", ")})</span> : null;
}

function Conference({ p, onFinish, onClose }: { p: AnsweredPresser; onFinish: () => void; onClose: () => void }) {
  const answerPress = useGm((s) => s.answerPress);
  const simPress = useGm((s) => s.simPress);
  const lossScale = ownerLossScale(useGm((s) => s.difficulty?.owner ?? "normal"));
  const next = p.answers.findIndex((a) => a == null);
  const answer = (id: string, i: number, j: number) => { if (p.answers.filter((a) => a == null).length === 1) onFinish(); answerPress(id, i, j); };
  return (
    <section className="sheet" style={{ borderColor: "var(--accent-line)" }}>
      <div className="sheet-head">
        <h2>{p.title}</h2>
        <span className="note">{next < 0 ? `${whenLabel(p.when, p.year)}. On the record.` : `${whenLabel(p.when, p.year)}. Answer within ${PRESS_EXPIRES} days or the papers will say you ducked them.`}</span>
        {next < 0 ? <div className="tools"><button className="btn btn-sm" onClick={onClose}>Done</button></div>
          : <div className="tools"><button className="btn btn-sm btn-quiet" onClick={() => { onFinish(); simPress(p.id); }} title="Stock answers: no promises, and nothing that moves the fans, the owner or the room much">Send your assistant</button></div>}
      </div>
      <div className="sheet-pad">
        <p className="small" style={{ marginBottom: "var(--sp-3)" }}>{p.setup}</p>
        {p.questions.map((q, i) => (
          <div key={i} style={{ marginBottom: "var(--sp-3)", opacity: i > next && next >= 0 ? 0.5 : 1 }}>
            <div className="strong" style={{ marginBottom: 6 }}>"{q.text}"</div>
            {p.answers[i] != null ? (
              <div className="small">
                <span className="muted">You: </span>"{q.options[p.answers[i]!].label}" <Effects a={p.applied[i]} />
                <div className="faint xs" style={{ marginTop: 2 }}>Headline: {q.options[p.answers[i]!].headline}</div>
              </div>
            ) : i === next ? (
              <div className="stack" style={{ gap: 6 }}>
                {q.options.map((o, j) => (
                  <button key={j} className="btn" style={{ justifyContent: "flex-start", textAlign: "left", whiteSpace: "normal", height: "auto", padding: "8px 12px" }} onClick={() => answer(p.id, i, j)}>
                    <span className="badge" style={{ marginRight: 8, flexShrink: 0 }}>{o.tone}</span>
                    <span>{o.label}{o.fx.promise && <span className="small warn-t" style={{ display: "block", marginTop: 2 }}>{promiseText(o.fx.promise, lossScale)}</span>}</span>
                  </button>
                ))}
              </div>
            ) : <div className="small faint">Next question.</div>}
          </div>
        ))}
      </div>
    </section>
  );
}
