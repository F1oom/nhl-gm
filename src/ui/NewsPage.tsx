/**
 * Around the League: the league's news, newest first. A lead story up top,
 * then every story with its headline and a short write-up, filterable by kind
 * (or just your club's).
 */
import { keepScores } from "../engine/words.ts";
import { Fragment, useEffect, useMemo, useState } from "react";
import { useGm, type NewsCat, type NewsItem } from "./store.ts";
import { playerById, teamByTri } from "./league.ts";
import { PageHead, Seg, seasonLabel } from "./kit.tsx";
import { whenLabel } from "../engine/season/calendar.ts";
import PlayerLink from "./PlayerLink.tsx";
import TeamLink from "./TeamLink.tsx";

type Filter = "all" | "mine" | NewsCat;
const CAT_LABEL: Record<NewsCat, string> = {
  streak: "Streaks", night: "Big night", column: "Column", injury: "Injury", move: "Trade", honour: "Honours", rivalry: "Rivalry", milestone: "Milestone", office: "Front office", safety: "Player Safety", event: "Marquee event",
};
const FILTERS: { v: Filter; label: string }[] = [
  { v: "all", label: "All" }, { v: "mine", label: "Your club" }, { v: "night", label: "Big nights" }, { v: "streak", label: "Streaks" },
  { v: "column", label: "Columns" }, { v: "injury", label: "Injuries" }, { v: "move", label: "Trades" }, { v: "office", label: "Front office" }, { v: "milestone", label: "Milestones" },
  { v: "honour", label: "Honours" }, { v: "rivalry", label: "Rivalries" }, { v: "safety", label: "Player Safety" }, { v: "event", label: "Outdoor & Global" },
];

export default function NewsPage() {
  const news = useGm((s) => s.news ?? []);
  const you = useGm((s) => s.teamTri);
  const seasonYear = useGm((s) => s.seasonYear);
  const seen = useGm((s) => s.newsSeen);
  const markSeen = useGm((s) => s.markNewsSeen);
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(40);
  // where you'd read up to when you opened the page stays marked while you read
  const [newSince] = useState(seen);
  useEffect(() => { markSeen(); }, [news.length, markSeen]);

  const newIds = useMemo(() => { const i = news.findIndex((n) => n.id === newSince); return new Set((i < 0 ? news : news.slice(0, i)).map((n) => n.id)); }, [news, newSince]);
  const shown = news.filter((n) => filter === "all" || (filter === "mine" ? !!you && n.teams.includes(you) : n.cat === filter));
  // the lead: the biggest of the latest stories
  const lead = filter === "all" ? [...shown.slice(0, 12)].sort((a, b) => b.weight - a.weight)[0] : undefined;
  const rest = shown.filter((n) => n !== lead).slice(0, limit);

  return (
    <>
      <PageHead title="Around the league" sub="Stories from across the NHL: big nights, streaks and slumps, injuries, trades, milestones, award races and the playoff chase." />
      <div className="news-filters" style={{ marginBottom: "var(--sp-3)" }}>
        <Seg label="Stories" value={filter} onChange={(f) => { setFilter(f); setLimit(40); }} options={FILTERS} />
      </div>
      {shown.length === 0 ? (
        <section className="sheet"><div className="empty">{news.length ? "No stories of this kind yet." : "The news starts once the puck drops. Sim a few days and stories from around the league will appear here."}</div></section>
      ) : (
        <div className="stack">
          {lead && <Story n={lead} lead you={you} seasonYear={seasonYear} />}
          <div className="news-list">
            {rest.map((n, i) => <Fragment key={n.id}>
              {i > 0 && !newIds.has(n.id) && newIds.has(rest[i - 1].id) && <p className="news-seen small muted">You’ve seen the stories below</p>}
              <Story n={n} you={you} seasonYear={seasonYear} />
            </Fragment>)}
          </div>
          {shown.length - (lead ? 1 : 0) > limit && <button className="btn" style={{ justifySelf: "center" }} onClick={() => setLimit((l) => l + 40)}>Show more stories</button>}
        </div>
      )}
    </>
  );
}

function Story({ n, lead, you, seasonYear }: { n: NewsItem; lead?: boolean; you: string | null; seasonYear: number }) {
  const mine = !!you && n.teams.includes(you);
  return (
    <article className={`sheet sheet-pad news-story${lead ? " lead" : ""}`} style={mine ? { borderColor: "var(--accent-line)" } : undefined}>
      <h3 className="news-title">{keepScores(n.title)}</h3>
      <div className="news-kicker">
        <span className={`badge ${n.cat === "injury" || n.cat === "safety" ? "warn" : n.cat === "honour" || n.cat === "milestone" ? "good" : ""}`}>{CAT_LABEL[n.cat]}</span>
        <span className="faint">{n.year !== seasonYear ? `${seasonLabel(n.year)}, ` : ""}{whenLabel(n.when, n.year)}</span>
      </div>
      <p className="news-body">{keepScores(n.body)}</p>
      {(n.players?.length || n.teams.length) ? (
        <div className="news-tags small">
          {n.teams.slice(0, 3).map((t) => teamByTri(t) && <TeamLink key={t} tri={t} label={teamByTri(t)?.short} />)}
          {[...new Set(n.players ?? [])].slice(0, 4).map((id) => { const p = playerById(id); return p ? <PlayerLink key={id} id={id} name={p.name} /> : null; })}
        </div>
      ) : null}
    </article>
  );
}
