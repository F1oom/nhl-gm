/** Above every page, only when it matters: your career couldn't be saved, or a new version of the game is ready. */
import { useSyncExternalStore } from "react";
import { saveProblem, onSaveProblem, flushSave } from "./saveStore.ts";
import { downloadBackup } from "./backup.ts";
import { usePwa, applyUpdate } from "./pwa.ts";

export default function SaveNotice() {
  const problem = useSyncExternalStore(onSaveProblem, saveProblem);
  const { update } = usePwa();
  if (problem) {
    return (
      <div className="callout bad" role="alert">
        <span><strong>{problem}</strong> Download a backup now so nothing is lost, then free up space in this browser (or clear other sites’ data) and try again.</span>
        <span className="actions">
          <button className="btn btn-primary" onClick={downloadBackup}>Download a backup</button>
          <button className="btn btn-quiet" onClick={() => void flushSave()}>Try saving again</button>
        </span>
      </div>
    );
  }
  if (update) {
    return (
      <div className="callout" role="status">
        <span>A new version of the game is ready. Switching reloads the page; your career is saved first.</span>
        <span className="actions"><button className="btn btn-sm" onClick={() => void applyUpdate()}>Switch now</button></span>
      </div>
    );
  }
  return null;
}
