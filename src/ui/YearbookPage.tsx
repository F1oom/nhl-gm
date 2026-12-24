/**
 * The yearbooks: a book for every season of yours that's over. The cover, the season game by game, the playoff run, the
 * best and worst of it, honours, trades (and how they look today), and everybody who played.
 */
import { useMemo } from "react";
import { signed } from "./format.ts";
import { useGm } from "./store.ts";
import { teamByTri } from "./league.ts";
import { useNav } from "./nav.ts";
import { useSeasonTick } from "./season/seasonSession.ts";
import { tradesNow, yearbooks } from "./yearbookOffice.ts";
import { atHome, extra, won, type BookGame, type BookMoment, type BookPlayer, type BookSeries, type Yearbook } from "../engine/yearbook.ts";
import { dateOf, fmtDay, MONTHS } from "../engine/season/calendar.ts";
import { ord } from "../engine/rankings.ts";
import { tvStyle } from "./Broadcast.tsx";
import { PageHead, seasonLabel } from "./kit.tsx";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";
import TeamLogo from "./TeamLogo.tsx";

const short = (tri: string) => teamByTri(tri)?.short ?? tri;
const how = (g: BookGame) => (extra(g) === "OT" ? " in overtime" : extra(g) === "SO" ? " in a shootout" : "");
const scoreText = (g: BookGame) => `${won(g) ? "Won" : "Lost"} ${g[2]}-${g[3]}${how(g)}, ${atHome(g) ? "home to" : "at"} the ${short(g[1])}`;

export default function YearbookPage() {
  useSeasonTick((t) => t.n);
  const gm = useGm(), asked = useNav((s) => s.bookYear), open = useNav((s) => s.openBook);
  const books = useMemo(() => yearbooks(gm), [gm.yearbooks, gm.history, gm.careers, gm.yourTrades]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!books.length) return <><PageHead title="Yearbooks" /><section className="sheet"><div className="empty">Your first yearbook is written when this season ends, after the Stanley Cup is handed out: your record, the best moments, the playoff run, awards and trades.</div></section></>;
  const at = Math.max(0, books.findIndex((b) => b.year === asked)), b = books[at];
  const step = (n: number, label: string) => <button type="button" className="btn" disabled={!books[at + n]} onClick={() => open(books[at + n].year)}>{label}</button>;
  return (
    <>
      <PageHead title={`${seasonLabel(b.year)} yearbook`} sub={`${teamByTri(b.team)?.name ?? b.team}, ${books.length === 1 ? "your first season" : `season ${books.length - at} of your ${books.length}`}.`} actions={books.length > 1 ? <>
        {step(1, "Earlier")}
        <select className="field" aria-label="Season" value={b.year} onChange={(e) => open(Number(e.target.value))}>{books.map((x) => <option key={x.year} value={x.year}>{seasonLabel(x.year)}, {short(x.team)}</option>)}</select>
        {step(-1, "Later")}
      </> : undefined} />
      <Book key={b.year} b={b} />
    </>
  );
}

function Book({ b }: { b: Yearbook }) {
  const gm = useGm(), now = useMemo(() => tradesNow(gm, b), [gm, b]);
  const good = b.moments.filter((m) => m.tone === "good"), also = b.moments.filter((m) => !m.tone), bad = b.moments.filter((m) => m.tone === "bad");
  const r = b.record, diff = b.projected != null ? r.pts - Math.round(b.projected) : null, cup = b.result === "Won the Stanley Cup";
  const missed = /^Missed/.test(b.result);
  return (
    <div className="stack">
      <section className={`yb-cover${cup ? " cup" : ""}`} style={tvStyle(b.team)}>
        <TeamLogo tri={b.team} size={132} />
        <div className="yb-title">
          <span className="yb-year num">{seasonLabel(b.year)}</span>
          <h2>{b.result}</h2>
          <p>{r.w}-{r.l}-{r.otl}, {r.pts} points. {b.divRank ? `${ord(b.divRank)} in the ${teamByTri(b.team)?.division}, ` : ""}{ord(b.leagueRank)} in the league.{b.captain ? ` Captain: ${b.captain}.` : ""}</p>
        </div>
      </section>
      {b.early && <p className="small muted">This season was finished before the game kept yearbooks, so its games, moments and playoff series weren’t written down.</p>}

      {b.games.length > 0 && <GameByGame b={b} diff={diff} />}
      {(b.series.length > 0 || (missed && !b.early)) && (
        <section className="sheet">
          <div className="sheet-head"><h2>The playoffs</h2>{b.series.length > 0 && <span className="note">{sum(b.series, "w")} wins, {sum(b.series, "l")} losses</span>}</div>
          {b.series.length ? <ol className="yb-run">{b.series.map((s) => <SeriesRow key={s.round} s={s} />)}</ol> : <div className="empty">No playoffs this year: {ord(b.divRank ?? 0)} in the {teamByTri(b.team)?.division}.</div>}
        </section>
      )}

      <div className="cols cols-main">
        {b.early ? <Team b={b} /> : (
          <div className="stack">
            <Moments title="Best moments" list={good} none="No streak, big night or milestone stood out." />
            {bad.length > 0 && <Moments title="The hard parts" list={bad} none="" />}
            {also.length > 0 && <Moments title="Also that year" list={also} none="" />}
          </div>
        )}
        <div className="stack">
          <section className="sheet">
            <div className="sheet-head"><h2>Awards</h2></div>
            {b.honours.length ? <ul className="review-list">{b.honours.map((h) => <li key={h}>{h}</li>)}</ul> : <div className="empty">None of your players won or was a finalist for an award.</div>}
          </section>
          <section className="sheet">
            <div className="sheet-head"><h2>Trades</h2>{b.trades.length > 0 && <span className="note">{b.trades.length} made</span>}</div>
            {b.trades.length ? (
              <ul className="yb-trades">{b.trades.map((t, i) => { const v = now.get(t.key); return (
                <li key={i}>
                  <TeamLogo tri={t.partner} size={28} />
                  <div><strong>{t.got}</strong> <span className="muted">for {t.gave}</span>
                    <p className="small muted">{t.when}, with the <TeamLink tri={t.partner} label={short(t.partner)} bare />{v && <>. <span className={v.word === "won" || v.word === "ahead" ? "good-t" : v.word === "lost" || v.word === "behind" ? "bad-t" : ""}>{v.text}</span></>}</p>
                  </div>
                </li>); })}</ul>
            ) : <div className="empty">You didn’t make a trade.</div>}
          </section>
          {b.owner && <section className="sheet"><div className="sheet-head"><h2>The owner’s verdict</h2></div><p className="sheet-body">{b.owner}</p></section>}
        </div>
      </div>
      {!b.early && <Team b={b} />}
    </div>
  );
}

const sum = (s: BookSeries[], k: "w" | "l") => s.reduce((n, x) => n + x[k], 0);

/** The season as a strip: a bar a game, up for a win and down for a loss, as long as it was won or lost by; the months under it. */
function GameByGame({ b, diff }: { b: Yearbook; diff: number | null }) {
  const months: { m: number; games: BookGame[] }[] = [];
  for (const g of b.games) { const m = dateOf(b.year, g[0]).getUTCMonth(), last = months.at(-1); if (last?.m === m) last.games.push(g); else months.push({ m, games: [g] }); }
  const line = (gs: BookGame[]) => { const w = gs.filter(won).length, otl = gs.filter((g) => !won(g) && extra(g)).length; return { w, l: gs.length - w - otl, otl }; };
  const tall = Math.max(4, ...b.games.map((g) => Math.abs(g[2] - g[3])));
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>Game by game</h2><span className="note">{b.record.gf} goals for, {b.record.ga} against{diff != null ? `; ${diff === 0 ? "right on" : `${Math.abs(diff)} points ${diff > 0 ? "above" : "below"}`} the preseason projection` : ""}</span></div>
      <div className="yb-strip" aria-hidden="true">
        {months.map((x) => (
          <div key={x.m} className="yb-month" style={{ flexGrow: x.games.length }}>
            <div className="yb-bars">{x.games.map((g) => { const m = Math.abs(g[2] - g[3]), up = won(g); return <i key={`${g[0]}`} title={`${fmtDay(b.year, g[0])}: ${scoreText(g)}`}><b className={up ? "up" : "down"} style={{ height: `${(m / tall) * 50}%` }} /></i>; })}</div>
            <span className="yb-mon">{MONTHS[x.m]}</span>
          </div>
        ))}
      </div>
      <p className="small muted yb-key">Each bar is a game: up for a win, down for a loss, and as tall as the goals between you.</p>
      <details className="yb-all">
        <summary>Every result</summary>
        {months.map((x) => { const l = line(x.games); return (
          <div key={x.m} className="yb-list"><h3>{MONTHS[x.m]} <span className="muted num">{l.w}-{l.l}-{l.otl}</span></h3>
            <ul>{x.games.map((g) => <li key={g[0]}><span className="muted">{fmtDay(b.year, g[0])}</span> <span className={won(g) ? "strong" : ""}>{won(g) ? "W" : "L"} {g[2]}-{g[3]}{extra(g) && ` ${extra(g)}`}</span> {atHome(g) ? "v" : "at"} {g[1]}</li>)}</ul></div>); })}
      </details>
    </section>
  );
}

function SeriesRow({ s }: { s: BookSeries }) {
  return (
    <li>
      <TeamLogo tri={s.opp} size={36} />
      <div className="yb-round"><strong>{s.won ? "Beat" : "Lost to"} the <TeamLink tri={s.opp} label={short(s.opp)} bare /> {Math.max(s.w, s.l)}-{Math.min(s.w, s.l)}</strong><span className="small muted">{s.round}</span></div>
      <ul className="yb-games">{s.games.map((g, i) => (
        <li key={i} className={won(g) ? "w" : ""}><span className="num">{won(g) ? "W" : "L"} {g[2]}-{g[3]}{extra(g) && ` ${extra(g)}`}</span>{s.heroes[i] && <span className="small muted">{s.heroes[i]} won it{won(g) ? "" : " for them"}</span>}</li>
      ))}</ul>
    </li>
  );
}

function Moments({ title, list, none }: { title: string; list: BookMoment[]; none: string }) {
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>{title}</h2></div>
      {list.length ? <ol className="review-story">{list.map((s, i) => <li key={i} className={s.tone ?? ""}><span className="when">{s.when}</span><div><strong>{s.title}</strong><p className="small muted">{s.text}</p></div></li>)}</ol> : <div className="empty">{none}</div>}
    </section>
  );
}

/** Everybody who played, the skaters by points and then the goalies. */
function Team({ b }: { b: Yearbook }) {
  const sk = b.players.filter((p) => p.pos !== "G").sort((x, y) => y.s[1] + y.s[2] - x.s[1] - x.s[2] || y.s[1] - x.s[1] || x.s[0] - y.s[0]);
  const gk = b.players.filter((p) => p.pos === "G").sort((x, y) => y.s[0] - x.s[0]);
  const po = b.players.some((p) => p.po), who = (p: BookPlayer) => <td className="l"><PlayerLink id={p.id} name={p.name} /> <span className="faint small">{p.pos}</span></td>;
  const sv = (s: number[]) => (s[5] ? (s[4] / s[5]).toFixed(3).replace(/^0/, "") : "-");
  if (!b.players.length) return <section className="sheet"><div className="sheet-head"><h2>The team</h2></div><div className="empty">Nobody who played for you that year is still in the league.</div></section>;
  return (
    <section className="sheet">
      <div className="sheet-head"><h2>The team</h2><span className="note">{b.players.length} played{b.early ? "; anyone who’s since left the league isn’t listed" : ""}</span></div>
      <div className="tbl-wrap"><table className="tbl compact">
        <thead><tr><th className="l">Skater</th><th>GP</th><th>G</th><th>A</th><th>P</th><th>+/-</th><th>PIM</th>{po && <><th title="Playoff games">PO GP</th><th title="Playoff goals, assists and points">PO points</th></>}</tr></thead>
        <tbody>{sk.map((p) => <tr key={p.id}>{who(p)}<td>{p.s[0]}</td><td>{p.s[1]}</td><td>{p.s[2]}</td><td className="strong">{p.s[1] + p.s[2]}</td><td>{signed(p.s[3])}</td><td>{p.s[4]}</td>{po && <><td className="dim">{p.po?.[0] ?? "-"}</td><td className="dim">{p.po ? `${p.po[1]}-${p.po[2]}-${p.po[1] + p.po[2]}` : "-"}</td></>}</tr>)}</tbody>
      </table></div>
      <div className="tbl-wrap"><table className="tbl compact">
        <thead><tr><th className="l">Goalie</th><th>GP</th><th>Record</th><th>SV%</th><th title="Shutouts">SO</th>{po && <><th>PO record</th><th>PO SV%</th></>}</tr></thead>
        <tbody>{gk.map((p) => <tr key={p.id}>{who(p)}<td>{p.s[0]}</td><td>{p.s[1]}-{p.s[2]}-{p.s[3]}</td><td className="strong">{sv(p.s)}</td><td>{p.s[6]}</td>{po && <><td className="dim">{p.po ? `${p.po[1]}-${p.po[2] + p.po[3]}` : "-"}</td><td className="dim">{p.po ? sv(p.po) : "-"}</td></>}</tr>)}</tbody>
      </table></div>
    </section>
  );
}
