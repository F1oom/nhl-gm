/** The last look before a deal is done: who goes, who comes, and what it does to your payroll. */
import type { LeaguePlayer } from "../../engine/roster.ts";
import type { TradeOffer } from "../../engine/season/offers.ts";
import { formatCap } from "../../engine/contracts.ts";
import { teamByTri } from "../league.ts";
import Confirm from "../Confirm.tsx";
import HurtTag from "../HurtTag.tsx";
import { pickLabel } from "./Deal.tsx";

type ById = Map<number, LeaguePlayer>;
const shortOf = (tri: string) => teamByTri(tri)?.short ?? tri;
const names = (ids: number[], picks: string[], byId: ById) => [...ids.map((id) => byId.get(id)?.name ?? "a player"), ...picks.map((id) => `the ${pickLabel(id)}`)];
const listed = (xs: string[]) => (xs.length <= 1 ? xs[0] ?? "nothing" : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** What to say once it's done (or if it couldn't be). Work it out before the trade: afterwards the players have moved. */
export function tradeResult(o: TradeOffer, byId: ById) {
  return {
    done: `Trade made with the ${shortOf(o.from)}: ${listed(names(o.youSend, o.sendPicks, byId))} for ${listed(names(o.youReceive, o.recvPicks, byId))}.`,
    off: `The trade with the ${shortOf(o.from)} didn’t go through: someone in it has moved, or his clause stops it. Nothing has changed.`,
  };
}

export default function TradeConfirm({ offer: o, byId, onYes, onNo }: { offer: TradeOffer; byId: ById; onYes: () => void; onNo: () => void }) {
  const hit = (ids: number[]) => ids.reduce((s, id) => s + (byId.get(id)?.contract?.capHit ?? 0) * (o.retained?.id === id ? 1 - o.retained.pct : 1), 0);
  const delta = hit(o.youReceive) - hit(o.youSend);
  const side = (label: string, ids: number[], picks: string[]) => (
    <div>
      <div className="small muted">{label}</div>
      {ids.map((id) => <div key={id}><strong>{names([id], [], byId)[0]}</strong><HurtTag id={id} /></div>)}
      {names([], picks, byId).map((n) => <div key={n}><strong>{n}</strong></div>)}
      {!ids.length && !picks.length && <div className="muted">Nothing</div>}
    </div>
  );
  return (
    <Confirm title={`Trade with the ${shortOf(o.from)}?`} yes="Make the trade" onYes={onYes} onNo={onNo}>
      <div className="cols cols-2" style={{ gap: "var(--sp-4)" }}>
        {side("You give", o.youSend, o.sendPicks)}
        {side("You get", o.youReceive, o.recvPicks)}
      </div>
      <p className="small muted" style={{ marginTop: "var(--sp-3)" }}>
        Payroll {Math.abs(delta) < 1 ? "doesn’t change" : `goes ${delta > 0 ? "up" : "down"} ${formatCap(Math.abs(delta))}`}. A trade can’t be undone.
      </p>
    </Confirm>
  );
}
