import { usePlayerModal } from "./playerModal.ts";

/** A player's name that opens his profile. Stops the click so it doesn't also select a row. */
export default function PlayerLink({ id, name, bold }: { id: number; name: string; bold?: boolean }) {
  const open = usePlayerModal((s) => s.open);
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={(e) => { e.stopPropagation(); open(id); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); open(id); } }}
      title="View player profile"
      style={{ cursor: "pointer", fontWeight: bold ? 700 : undefined, textDecorationLine: "underline", textDecorationColor: "#2a3a4a", textUnderlineOffset: 3 }}
      onMouseEnter={(e) => { e.currentTarget.style.textDecorationColor = "var(--accent)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.textDecorationColor = "#2a3a4a"; }}
    >
      {name}
    </span>
  );
}
