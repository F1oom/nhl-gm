import type { ReactNode } from "react";
import { useNav } from "./nav.ts";
import { useGm } from "./store.ts";
import { teamColor } from "./teamColors.ts";

/**
 * A team name that opens its club page (your own team goes to Roster & lines).
 * Shows the team color marker unless `bare`. Stops the click so it doesn't also
 * select a table row.
 */
export default function TeamLink({ tri, label, bare }: { tri: string; label?: ReactNode; bare?: boolean }) {
  const openClub = useNav((s) => s.openClub);
  const go = useNav((s) => s.go);
  const mine = useGm((s) => s.teamTri) === tri;
  const open = () => (mine ? go("team") : openClub(tri));
  return (
    <span
      role="link"
      tabIndex={0}
      className="plink"
      onClick={(e) => { e.stopPropagation(); open(); }}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); open(); } }}
      title={mine ? "Your roster" : "Open club page"}
      style={{ display: "inline-flex", alignItems: "center" }}
    >
      {!bare && <span className="chip-team" style={{ background: teamColor(tri).primary }} />}
      {label ?? tri}
    </span>
  );
}
