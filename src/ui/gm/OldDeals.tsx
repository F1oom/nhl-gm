/** Who won the trade? Every trade you've made, with what each side has got out of it since (dealOffice.ts). */
import { useMemo, useState } from "react";
import { useGm } from "../store.ts";
import { peekSeason, useSeasonTick } from "../season/seasonSession.ts";
import { lookBack, verdictText, type LookBack, type LookLine } from "../dealOffice.ts";
import { teamByTri } from "../league.ts";
import PlayerLink from "../PlayerLink.tsx";
import TeamLogo from "../TeamLogo.tsx";
import { barColor } from "../teamColors.ts";

const FEW = 5;
const names = (x: LookLine[]) => x.map((l) => l.player?.name ?? l.label ?? "").filter(Boolean).join(", ") || "nothing";

function Side({ title, lines, total }: { title: string; lines: LookLine[]; total: number }) {
  return (
    <div className="look-side">
      <h4>{title}<span className="num">{total.toFixed(0)}</span></h4>
      {lines.length === 0 && <p className="muted small">Nothing.</p>}
      <ul>
        {lines.map((l) => (
          <li key={l.key}>
            <span className="look-worth num">{l.worth.toFixed(0)}</span>
            {l.player ? <><PlayerLink id={l.player.id} name={l.player.name} bold /> <span className="muted small">{l.picked ? `(${l.picked})` : l.label && `(${l.label})`}</span></> : <strong>{l.label}</strong>}
            <span className="look-did">{l.picked ? `${l.label}. ` : ""}{l.did.replace(/^./, (c) => c.toUpperCase())}{l.now ? `; ${l.now}` : ""}.</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Deal({ x, open, onOpen }: { x: LookBack; open: boolean; onOpen: () => void }) {
  const them = teamByTri(x.deal.partner)?.short ?? x.deal.partner, w = x.verdict.word, good = w === "won" || w === "ahead", bad = w === "lost" || w === "behind";
  const pct = Math.round(x.verdict.share * 100), day = x.then && Math.abs(x.then.yours - x.then.theirs) >= 4 ? `On the day it favoured ${x.then.yours > x.then.theirs ? "you" : `the ${them}`} by ${Math.abs(x.then.yours - x.then.theirs).toFixed(0)}.` : x.then ? "On the day it was about even." : "";
  return (
    <li className="look">
      <button type="button" className="look-head" aria-expanded={open} onClick={onOpen}>
        <TeamLogo tri={x.deal.partner} size={28} />
        <span className="look-what"><b>{names(x.got)}</b> <span className="muted">for {names(x.gave)}</span><span className="small muted look-when">{x.when}, with the {them}</span></span>
        <span className={`look-say ${good ? "good-t" : bad ? "bad-t" : ""}`}>{verdictText(x)}</span>
      </button>
      {open && (
        <div className="look-body">
          <div className="look-bar" role="img" aria-label={`You have ${pct}% of what the deal has been worth so far, the ${them} ${100 - pct}%`}><span style={{ width: `${pct}%`, background: barColor(x.you) }} /><span style={{ width: `${100 - pct}%`, background: barColor(x.deal.partner) }} /></div>
          <div className="look-sides"><Side title="What you got" lines={x.got} total={x.yours} /><Side title={`What the ${them} got`} lines={x.gave} total={x.theirs} /></div>
          <p className="small muted">{day}{x.partial ? " This trade is from before the game kept everything in them, so its picks and the season it was made in can’t be counted." : ""}</p>
        </div>
      )}
    </li>
  );
}

export default function OldDeals() {
  const gm = useGm(), tick = useSeasonTick((s) => s.n), all = useMemo(() => lookBack(gm, peekSeason()), [gm, tick]);
  const [open, setOpen] = useState<number | null>(null), [more, setMore] = useState(false);
  const shown = more ? all : all.slice(0, FEW), wins = all.filter((x) => !x.verdict.early && (x.verdict.word === "won" || x.verdict.word === "ahead")).length, losses = all.filter((x) => !x.verdict.early && (x.verdict.word === "lost" || x.verdict.word === "behind")).length;
  return (
    <section className="sheet" id="old-deals">
      <div className="sheet-head"><h3>Who won the trade?</h3>{all.length > 0 && <span className="note">{all.length} trade{all.length === 1 ? "" : "s"}{wins + losses ? `: ahead on ${wins}, behind on ${losses}` : ""}</span>}</div>
      {all.length === 0 ? <p className="empty">Once you’ve made a trade, come back here to see how it’s turned out for both clubs, and who the picks became.</p> : (
        <>
          <ul className="looks">{shown.map((x) => <Deal key={x.n} x={x} open={open === x.n} onOpen={() => setOpen(open === x.n ? null : x.n)} />)}</ul>
          {all.length > FEW && <div className="sheet-pad"><button className="btn btn-sm btn-quiet" onClick={() => setMore(!more)}>{more ? "Show fewer" : `Show all ${all.length}`}</button></div>}
          <p className="small muted sheet-pad look-note">Each player counts for what he’s done in regular-season games for the club that got him, plus what he’s worth now if he’s still there. A pick counts as whoever it was used on. An average first-rounder is about 34.</p>
        </>
      )}
    </section>
  );
}
