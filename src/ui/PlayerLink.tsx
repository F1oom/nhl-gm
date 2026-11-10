import { usePlayerModal } from "./playerModal.ts";

/** A player's name that opens his profile. Stops the click so it doesn't also select a row. */
export default function PlayerLink({ id, name, bold }: { id: number; name: string; bold?: boolean }) {
  const open = usePlayerModal((s) => s.open);
  return (
    <span
      role="button"
      tabIndex={0}
      className="plink"
      onClick={(e) => { e.stopPropagation(); open(id); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); open(id); } }}
      title="View player profile"
      style={bold ? { fontWeight: 600 } : undefined}
    >
      {name}
    </span>
  );
}
