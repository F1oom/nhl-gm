import type { ReactNode } from "react";
import { useNav } from "./nav.ts";
import { useGm } from "./store.ts";
import TeamLogo from "./TeamLogo.tsx";

/**
 * A team name that opens its club page (your own team goes to Roster & Lines).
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
      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
    >
      {!bare && <TeamLogo tri={tri} size={18} />}
      {label ?? tri}
    </span>
  );
}
