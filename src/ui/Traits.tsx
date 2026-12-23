/** A player's personality traits as small badges, with what each one does on hover. */
import { traitsOf, TRAIT_LABEL, TRAIT_TIP } from "../engine/personality.ts";

export default function Traits({ p, size = "sm" }: { p: { id: number; age?: number; overall: number }; size?: "sm" | "md" }) {
  const traits = traitsOf(p);
  if (!traits.length) return null;
  return (
    <span className="row traits">
      {traits.map((t) => (
        <span key={t} className={"badge"} title={TRAIT_TIP[t]} style={size === "md" ? { fontSize: "var(--fs-sm)" } : undefined}>{TRAIT_LABEL[t]}</span>
      ))}
    </span>
  );
}
