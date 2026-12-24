/** Before a shootout in a game you're coaching: who shoots for you, and in what order. */
import { useState } from "react";
import type { CoachSide, GameSim } from "../../engine/sim/engine.ts";
import { peekSeason } from "./seasonSession.ts";

/** "2 of 5" this season, or nothing yet. */
export const shootoutLine = (so: [number, number] | undefined) => (so?.[0] ? `${so[1]} of ${so[0]}` : "-");

export default function ShootoutCard({ sim, side, onStart }: { sim: GameSim; side: CoachSide; onStart: () => void }) {
  const b = sim.shootoutBench(side), stats = peekSeason()?.playerStats;
  const usual = () => b.shooters.slice(0, Math.max(b.named, b.rounds)).map((s) => s.id);
  const [order, setOrder] = useState<number[]>(usual);
  const [first] = useState(usual); // as your lineup has it
  const byId = new Map(b.shooters.map((s) => [s.id, s]));
  const rest = b.shooters.filter((s) => !order.includes(s.id)).sort((x, y) => y.finishing - x.finishing);
  const best = [...b.shooters].sort((x, y) => y.finishing - x.finishing).slice(0, 5).map((s) => s.id);
  const same = (x: number[]) => x.join() === order.join();
  const up = (i: number) => setOrder((o) => { const n = [...o]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; });
  const faced = stats?.[b.goalie.id]?.so;
  const facts = (id: number) => { const s = byId.get(id)!; return <>
    <span className="so-name">{s.name} <span className="muted">{s.pos}</span></span>
    <span className="num">{s.finishing}</span>
    <span className="num">{shootoutLine(stats?.[id]?.so)}</span>
    <span className="num">{Math.round(s.chance * 100)}%</span>
  </>; };
  const heads = <><span className="so-name">Shooter</span><span title="Finishing: the rating a shootout turns on">Finish</span><span title="Goals and attempts in this season’s shootouts">Season</span><span title="His chance of scoring on this goalie">Chance</span></>;
  return (
    <section className="sheet live-break" aria-live="polite">
      <div className="sheet-head"><h2>Shootout: pick your shooters</h2><span className="note">{b.first ? "you shoot first" : "they shoot first"}</span></div>
      <div className="sheet-body">
        <p>Best of {b.rounds === 3 ? "three" : b.rounds === 5 ? "five" : b.rounds} rounds, then one at a time until somebody wins it. You’re shooting on {b.goalie.name}{faced?.[0] ? `, who has stopped ${faced[0] - faced[1]} of ${faced[0]} in shootouts this season` : ""}.</p>
        {b.out.map((x) => <p key={x.name} className="small muted">{x.name} can’t shoot: {x.box ? "still in the penalty box when overtime ended" : "thrown out of the game"}.</p>)}
        <div className="so-row so-heads" aria-hidden><span />{heads}<span /></div>
        <ol className="so-list">
          {order.map((id, i) => (
            <li key={id} className={`so-row${i === b.rounds ? " so-sudden" : ""}`}>
              <span className="so-no num">{i + 1}</span>{facts(id)}
              <span className="so-tools">
                <button type="button" className="btn btn-sm btn-quiet" disabled={i === 0} aria-label={`Move ${byId.get(id)!.name} up to number ${i}`} title="Move up" onClick={() => up(i)}>Up</button>
                <button type="button" className="btn btn-sm btn-quiet" disabled={order.length === 1} aria-label={`Take ${byId.get(id)!.name} out of the order`} onClick={() => setOrder((o) => o.filter((x) => x !== id))}>Out</button>
              </span>
            </li>
          ))}
        </ol>
        <div className="row-wrap so-go">
          <button type="button" className="btn btn-primary" onClick={() => { sim.setShooters(side, order); onStart(); }}>Start the shootout</button>
          <button type="button" className="btn" disabled={same(best)} onClick={() => setOrder(best)}>Best finishers</button>
          {!same(first) && <button type="button" className="btn" onClick={() => setOrder(first)}>Your usual order</button>}
        </div>
        <h3 className="gp-h">On the bench</h3>
        <p className="small muted">Add anyone to the end of the order. After your order runs out, the best finishers left go next. A new goalie can go in from the bench panel.</p>
        <ul className="so-list">
          {rest.map((s) => <li key={s.id} className="so-row"><span />{facts(s.id)}<span className="so-tools"><button type="button" className="btn btn-sm" aria-label={`Add ${s.name} to the order`} onClick={() => setOrder((o) => [...o, s.id])}>Add</button></span></li>)}
        </ul>
      </div>
    </section>
  );
}
