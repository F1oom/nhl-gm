import { useGm, usePlayerPool } from "../store.ts";
import { allPlayers, teamByTri } from "../league.ts";
import { formatCap } from "../../engine/contracts.ts";
import { valueOfPlayer, pickValue } from "../../engine/trades.ts";
import type { LeaguePlayer } from "../../engine/roster.ts";
import PlayerLink from "../PlayerLink.tsx";
import TeamLink from "../TeamLink.tsx";
import { hourLabel } from "../../engine/season/deadlineDesk.ts";
import { clauseBlock, contractBurden } from "../../engine/tradeMarket.ts";
import { marketNow } from "../tradeOffice.ts";
import { peekSeason } from "../season/seasonSession.ts";
import { capYear } from "../store.ts";
import { LEAGUE } from "../league.ts";

const pickLabel = (id: string) => {
  const [team, year, r] = id.split("-");
  return `${year} ${r.replace("R", "")}${["", "st", "nd", "rd"][Number(r.slice(1))] ?? "th"}-round pick (${team})`;
};
const pickRound = (id: string) => Number(id.split("-R")[1]);

/** Incoming trade proposals from AI GMs: accept or decline. */
export default function OffersPanel() {
  const offers = useGm((s) => s.tradeOffers);
  const acceptOffer = useGm((s) => s.acceptOffer);
  const declineOffer = useGm((s) => s.declineOffer);
  const locked = useGm((s) => s.tradeDeadline.passed && !s.draft && !s.fa);
  const pool = usePlayerPool();
  if (locked || !offers.length) return null;

  const byId = new Map(allPlayers(pool).map((p) => [p.id, p]));
  const gm = useGm.getState();
  const you = gm.teamTri ?? "";
  const contenders = [...marketNow(gm, peekSeason()).plans].filter(([, pl]) => pl === "contender").map(([t]) => t);
  const allTris = LEAGUE.teams.map((t) => t.tri);
  const termYear = capYear(gm);
  const worth = (p: LeaguePlayer | undefined) => (p ? valueOfPlayer(p) + contractBurden(p, termYear) : 0);
  const line = (p: LeaguePlayer | undefined) => p && (
    <div key={p.id} style={{ padding: "2px 0" }}>
      <PlayerLink id={p.id} name={p.name} bold />{" "}
      <span className="muted small">
        {p.pos}, {p.overall} overall{(p.potential ?? 0) > p.overall ? ` (ceiling ${p.potential})` : ""}, age {p.age}, {p.contract ? `${formatCap(p.contract.capHit)} for ${p.contract.yearsRemaining} yr` : "unsigned"}
      </span>
    </div>
  );

  return (
    <section className="sheet" style={{ marginBottom: "var(--sp-4)", borderColor: "var(--accent-line)" }}>
      <div className="sheet-head">
        <h2>Offers from other teams</h2>
        <span className="note">{offers.length} waiting. {offers.some((o) => o.expires != null) ? "Deadline-day calls come off the table at the hour shown." : "Each expires after about 10 days, or when a player in it moves."}</span>
      </div>
      <div className="list" style={{ padding: "0 var(--sp-4)" }}>
        {offers.map((o) => {
          const send = o.youSend.map((id) => byId.get(id));
          const recv = o.youReceive.map((id) => byId.get(id));
          const sendV = send.reduce((s, p) => s + worth(p), 0) + o.sendPicks.reduce((s, id) => s + pickValue(pickRound(id)), 0);
          const recvV = recv.reduce((s, p) => s + worth(p), 0) + o.recvPicks.reduce((s, id) => s + pickValue(pickRound(id)), 0);
          // salary retained on a player in the deal: whoever keeps it carries that share
          const kept = (p: LeaguePlayer | undefined) => (p && o.retained?.id === p.id ? (p.contract?.capHit ?? 0) * o.retained.pct : 0);
          // a player with a clause has to agree to where he goes
          const blocked = [...send.map((p) => p && clauseBlock(p, o.from, contenders, allTris, gm.holdouts?.[p.id]?.approved)), ...recv.map((p) => p && clauseBlock(p, you, contenders, allTris))].find(Boolean) ?? null;
          const capDelta = recv.reduce((s, p) => s + (p?.contract?.capHit ?? 0) - kept(p), 0) - send.reduce((s, p) => s + (p?.contract?.capHit ?? 0) - kept(p), 0);
          return (
            <div key={o.id} style={{ padding: "var(--sp-3) 0" }}>
              <div className="row" style={{ marginBottom: 6 }}>
                <TeamLink tri={o.from} label={<strong>{teamByTri(o.from)?.name ?? o.from}</strong>} />
                {o.expires != null && <span className="badge warn">until {hourLabel(o.expires)}</span>}
                {o.kind && <span className="badge">{o.kind === "sell" ? "They’re selling" : o.kind === "cap" ? "Cap dump" : "Need a goalie"}</span>}
                {o.retained && <span className="badge accent">{o.retained.by === o.from ? `${teamByTri(o.from)?.short} retain` : "you retain"} {Math.round(o.retained.pct * 100)}%</span>}
                <span className="muted small">{o.reason}</span>
              </div>
              <div className="cols cols-2" style={{ gap: "var(--sp-4)" }}>
                <div>
                  <div className="small warn-t" style={{ fontWeight: 600, marginBottom: 2 }}>You give</div>
                  {send.map(line)}
                  {o.sendPicks.map((id) => <div key={id}>{pickLabel(id)}</div>)}
                  {!send.length && !o.sendPicks.length && <div className="muted">Nothing: just the cap room</div>}
                </div>
                <div>
                  <div className="small good-t" style={{ fontWeight: 600, marginBottom: 2 }}>You get</div>
                  {recv.map(line)}
                  {o.recvPicks.map((id) => <div key={id}>{pickLabel(id)}</div>)}
                </div>
              </div>
              <div className="row-wrap" style={{ marginTop: "var(--sp-2)" }}>
                <span className="small muted">
                  Value {sendV.toFixed(0)} out, <span className={recvV >= sendV ? "good-t" : "warn-t"}>{recvV.toFixed(0)} in</span>.
                  {" "}Payroll {capDelta > 0 ? "up" : capDelta < 0 ? "down" : "unchanged"}{capDelta !== 0 ? ` ${formatCap(Math.abs(capDelta))}` : ""}.
                </span>
                <span className="spacer" />
                {blocked && <span className="small warn-t">{blocked}</span>}
                <button className="btn btn-primary btn-sm" onClick={() => acceptOffer(o.id)} disabled={!!blocked} title={blocked ?? undefined}>Accept</button>
                <button className="btn btn-sm" onClick={() => declineOffer(o.id)}>Decline</button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
