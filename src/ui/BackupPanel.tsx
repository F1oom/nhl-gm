/** Backing up your career (Settings), and the reminder at the end of a season. */
import { useEffect, useRef, useState } from "react";
import { downloadBackup, lastBackupAt, readBackup, summarize, type BackupFile } from "./backup.ts";
import { shelfKept } from "./saveStore.ts";
import { replaceCareer, startNewCareer } from "./careers.ts";

const when = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

function useLastBackup(): string | null {
  const [at, setAt] = useState(lastBackupAt);
  useEffect(() => {
    const on = () => setAt(lastBackupAt());
    window.addEventListener("nhl-gm-backup", on);
    return () => window.removeEventListener("nhl-gm-backup", on);
  }, []);
  return at;
}

export function BackupPanel() {
  const at = useLastBackup();
  const file = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<BackupFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (f: File | undefined) => {
    setError(null); setPicked(null);
    if (!f) return;
    const r = readBackup(await f.text());
    if (r.ok) setPicked(r.backup); else setError(r.why);
    if (file.current) file.current.value = "";
  };
  const load = (asNew: boolean) => {
    if (!picked) return;
    void (asNew ? startNewCareer(picked) : replaceCareer(picked)).then(() => window.location.reload(), () => setError("That backup couldn’t be loaded just now. Try again."));
  };
  const sum = picked ? summarize(picked) : null;

  return (
    <section className="sheet sheet-pad">
      <h3 style={{ marginBottom: 4 }}>Your save</h3>
      <p className="small muted" style={{ margin: "0 0 var(--sp-3)", maxWidth: "75ch" }}>
        Your career is saved in this browser and nowhere else. Clearing the browser’s data, or playing in another browser, would lose it. Download a backup now and then; you can load it back here, in this browser or another.
      </p>
      <div className="row-wrap">
        <button className="btn btn-primary" onClick={downloadBackup}>Download a backup</button>
        <button className="btn" onClick={() => file.current?.click()}>Load a backup</button>
        <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => onFile(e.target.files?.[0])} aria-label="Backup file to load" />
        <span className="small muted">{when(at) ? `Last backup: ${when(at)}` : "No backup yet"}</span>
      </div>
      {error && <div className="callout bad" role="alert" style={{ marginTop: "var(--sp-3)" }}><span>{error}</span></div>}
      {picked && sum && (
        <div className="callout warn" role="alert" style={{ marginTop: "var(--sp-3)" }}>
          <span>
            Load {sum.club ? <strong>{sum.club}{sum.season ? `, ${sum.season}` : ""}</strong> : "this backup"}{when(sum.savedAt) ? `, saved ${when(sum.savedAt)}` : ""}? {shelfKept() ? "Keep both careers, or replace the one you’re playing (it’s gone unless you’ve backed it up)." : "It replaces the career in this browser, which is gone unless you’ve backed it up."}
          </span>
          <span className="actions">
            {shelfKept() && <button className="btn" onClick={() => load(true)}>Keep both</button>}
            <button className="btn btn-danger" onClick={() => load(false)}>Replace my career</button>
            <button className="btn btn-quiet" onClick={() => setPicked(null)}>Cancel</button>
          </span>
        </div>
      )}
    </section>
  );
}

/** One line: a season's end is a good moment to back up. */
export function BackupNudge() {
  const at = useLastBackup();
  return (
    <div className="sheet-foot row-wrap" style={{ fontStyle: "normal" }}>
      <span>A season’s end is a good time to back up your career{when(at) ? ` (last backup: ${when(at)})` : ""}.</span>
      <button className="btn btn-sm" onClick={downloadBackup}>Download a backup</button>
    </div>
  );
}
