/**
 * "Are you sure?" before something that can't be undone (a trade, leaving your club): what will
 * happen in plain words, the way out first, and the button that does it. Escape and a click outside
 * are the way out too.
 */
import type { ReactNode } from "react";
import Modal from "./Modal.tsx";

export default function Confirm({ title, children, yes, no = "Cancel", danger = false, busy = false, onYes, onNo }: {
  title: string;
  children?: ReactNode;
  yes: string;
  no?: string;
  danger?: boolean;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <Modal open onClose={() => { if (!busy) onNo(); }} title={title} className="dialog confirm" focusFirst>
      <div className="dialog-head"><h2 aria-hidden>{title}</h2></div>
      <div className="dialog-body">
        {children}
        <div className="confirm-actions">
          <button className="btn" disabled={busy} onClick={onNo}>{no}</button>
          <button className={`btn ${danger ? "btn-danger" : "btn-primary"}`} disabled={busy} onClick={onYes}>{yes}</button>
        </div>
      </div>
    </Modal>
  );
}
