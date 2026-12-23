/** The date moving while a long sim runs (the page behind waits until it's done). */
import Modal from "./Modal.tsx";
import { Meter } from "./kit.tsx";
import { useSimProgress } from "./season/seasonSession.ts";

export default function SimProgress() {
  const now = useSimProgress((s) => s.now);
  return (
    <Modal open={!!now?.shown} onClose={() => {}} title="Simming ahead" className="dialog sim-progress">
      <p className="small muted">Simming ahead</p>
      <p className="sim-date">{now?.label}</p>
      {now?.pct != null && <Meter pct={now.pct} />}
    </Modal>
  );
}
