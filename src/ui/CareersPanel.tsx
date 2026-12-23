/** Settings: your careers in this browser, and the copies kept as each season starts. */
import { useEffect, useState } from "react";
import TeamLogo from "./TeamLogo.tsx";
import { downloadBackup } from "./backup.ts";
import { shelfKept } from "./saveStore.ts";
import { readCareers, switchCareer, startNewCareer, deleteCareer, restoreSeasonCopy, seasonLabel, SEASON_COPIES, type Careers } from "./careers.ts";

const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

/** With the time, to tell two copies of a career apart. */
export const dayTime = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
};

type Ask = { kind: "delete"; id: string; name: string } | { kind: "restore"; year: number };

export default function CareersPanel() {
  const [c, setC] = useState<Careers | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { readCareers().then(setC, () => setError("Your careers couldn’t be read just now.")); }, []);

  const run = async (fn: () => Promise<void>, reload: boolean) => {
    setBusy(true); setError(null);
    try {
      await fn();
      if (reload) { window.location.reload(); return; }
      setC(await readCareers()); setAsk(null);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That didn’t work. Try again.");
    }
    setBusy(false);
  };

  if (!shelfKept()) {
    return (
      <section className="sheet sheet-pad">
        <h3 style={{ marginBottom: 4 }}>Your careers</h3>
        <p className="small muted" style={{ margin: 0, maxWidth: "75ch" }}>This browser doesn’t let the game use its database, so it can only keep one career and no season copies. Download backups to keep others.</p>
      </section>
    );
  }
  if (!c) return null;
  const active = c.list.find((e) => e.id === c.active);
  const others = c.list.filter((e) => e.id !== c.active).sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const rows = active ? [active, ...others] : others;
  const copies = active?.copies ?? [];

  return (
    <>
      <section className="sheet">
        <div className="sheet-head"><h2>Your careers</h2><span className="note">{c.list.length === 1 ? "one career in this browser" : `${c.list.length} careers in this browser`}</span></div>
        <table className="tbl">
          <thead><tr><th className="l">Club</th><th className="l">Season</th><th>Record</th><th className="l">Last played</th><th className="l"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {rows.map((e) => {
              const now = e.id === c.active;
              const name = e.club ?? "No club picked yet";
              return (
                <tr key={e.id} className={now ? "marked" : undefined}>
                  <td className="l"><span className="row-wrap" style={{ gap: "var(--sp-2)" }}>{e.tri && <TeamLogo tri={e.tri} size={20} />}<strong>{name}</strong></span></td>
                  <td className="l">{e.season ?? "Not started"}</td>
                  <td className={e.record ? undefined : "dim"}>{e.record ?? "-"}</td>
                  <td className="l">{now ? "Playing now" : dayTime(e.savedAt)}</td>
                  <td className="l">
                    {!now && (
                      <span className="row-wrap" style={{ gap: "var(--sp-2)" }}>
                        <button className="btn btn-sm" disabled={busy} onClick={() => void run(() => switchCareer(e.id), true)}>Play this career</button>
                        <button className="btn btn-sm btn-quiet" disabled={busy} onClick={() => setAsk({ kind: "delete", id: e.id, name })}>Delete</button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {ask?.kind === "delete" && (
          <div className="callout warn" role="alert" style={{ margin: "var(--sp-3) var(--sp-4)" }}>
            <span>Delete the <strong>{ask.name}</strong> career and its season copies? This can’t be undone.</span>
            <span className="actions">
              <button className="btn btn-danger" disabled={busy} onClick={() => void run(() => deleteCareer(ask.id), false)}>Delete it</button>
              <button className="btn btn-quiet" onClick={() => setAsk(null)}>Cancel</button>
            </span>
          </div>
        )}
        <div className="sheet-pad row-wrap">
          <button className="btn" disabled={busy} onClick={() => void run(() => startNewCareer(), true)}>Start a new career</button>
          <span className="small muted">The career you’re playing stays here; switch back to it whenever you like.</span>
        </div>
      </section>

      <section className="sheet">
        <div className="sheet-head"><h2>Season copies</h2><span className="note">kept as each season starts, the last {SEASON_COPIES}</span></div>
        {copies.length ? (
          <table className="tbl">
            <thead><tr><th className="l">Season</th><th className="l">Kept</th><th className="l"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {copies.map((cp) => (
                <tr key={cp.year}>
                  <td className="l"><strong>{seasonLabel(cp.year)}</strong></td>
                  <td className="l">{day(cp.savedAt)}</td>
                  <td className="l"><button className="btn btn-sm" disabled={busy} onClick={() => setAsk({ kind: "restore", year: cp.year })}>Go back to this</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="sheet-pad small muted" style={{ margin: 0 }}>The first copy is kept once you’ve picked a club.</p>
        )}
        {ask?.kind === "restore" && (
          <div className="callout warn" role="alert" style={{ margin: "var(--sp-3) var(--sp-4)" }}>
            <span>Go back to the start of <strong>{seasonLabel(ask.year)}</strong>? Everything since then is lost, unless you download a backup first.</span>
            <span className="actions">
              <button className="btn btn-danger" disabled={busy} onClick={() => void run(() => restoreSeasonCopy(ask.year), true)}>Go back</button>
              <button className="btn" onClick={downloadBackup}>Download a backup first</button>
              <button className="btn btn-quiet" onClick={() => setAsk(null)}>Cancel</button>
            </span>
          </div>
        )}
        {error && <div className="callout bad" role="alert" style={{ margin: "var(--sp-3) var(--sp-4)" }}><span>{error}</span></div>}
      </section>
    </>
  );
}
