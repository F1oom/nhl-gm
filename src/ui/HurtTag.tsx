/** Beside a name in a trade: how long he's out ("out 8 to 9 weeks"). Nothing if he's healthy. */
import { outFor } from "./medicalOffice.ts";
import { peekSeason } from "./season/seasonSession.ts";

export default function HurtTag({ id }: { id: number }) {
  const out = outFor(peekSeason(), id);
  return out ? <> <span className="badge bad">{out}</span></> : null;
}
