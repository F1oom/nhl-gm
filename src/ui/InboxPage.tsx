/**
 * Your inbox: the owner, trade offers, injuries, milestones and league news,
 * newest first. Each message links to the page where you deal with it.
 */
import { useState } from "react";
import { useGm } from "./store.ts";
import { useNav } from "./nav.ts";
import { usePlayerModal } from "./playerModal.ts";
import { PageHead, Seg, seasonLabel } from "./kit.tsx";
import { whenLabel } from "../engine/season/calendar.ts";
import type { InboxKind, InboxLink, InboxMessage } from "./inboxTypes.ts";
import { tasksFor, simTask, simAllTasks } from "./tasks.ts";

type Filter = "all" | "unread" | "owner" | "trade" | "team" | "league";
const GROUP: Record<InboxKind, Filter> = { owner: "owner", trade: "trade", injury: "team", player: "team", milestone: "team", season: "league", league: "league", media: "team" };
const KIND_LABEL: Record<InboxKind, string> = { owner: "Owner", trade: "Trade offer", injury: "Medical", player: "Player", milestone: "Milestone", season: "Season", league: "League news", media: "Media" };

export default function InboxPage() {
  const inbox = useGm((s) => s.inbox);
  const markRead = useGm((s) => s.markRead);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const shown = inbox.filter((m) => filter === "all" ? true : filter === "unread" ? !m.read : GROUP[m.kind] === filter);
  const unread = inbox.filter((m) => !m.read).length;
  const open = inbox.find((m) => m.id === openId) ?? null;
  const gm = useGm();
  const tasks = tasksFor(gm);
  const go = useNav((s) => s.go);
  const select = (m: InboxMessage) => { setOpenId(m.id); if (!m.read) markRead(m.id); };

  return (
    <>
      <PageHead
        title="Inbox"
        sub={inbox.length === 0 ? "Nothing yet. Messages arrive as the season goes on." : unread ? `${unread} unread of ${inbox.length}.` : `All ${inbox.length} messages read.`}
        actions={unread > 0 && <button className="btn" onClick={() => markRead("all")}>Mark all as read</button>}
      />
      {tasks.length > 0 && (
        <section className="sheet tasks" aria-label="Waiting on you" style={{ marginBottom: "var(--sp-4)" }}>
          <div className="sheet-head">
            <h2>Waiting on you</h2>
            <span className="note">the sim waits for these: do them yourself, or sim them</span>
            {tasks.length > 1 && <div className="tools"><button className="btn btn-sm" onClick={simAllTasks} title="Press conferences go to your assistant; offers are turned down">Sim all</button></div>}
          </div>
          <ul className="task-list">
            {tasks.map((t) => (
              <li key={t.id}>
                <span className="grow"><strong>{t.title}</strong><span className="small muted"> {t.sub}</span></span>
                <button className="btn btn-sm btn-primary" onClick={() => go(t.view)}>{t.kind === "press" ? "Face the media" : "Answer it"}</button>
                <button className="btn btn-sm btn-quiet" onClick={() => simTask(t)} title={t.simLabel}>Sim it</button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div style={{ marginBottom: "var(--sp-3)", overflowX: "auto" }}>
        <Seg label="Show" value={filter} onChange={(v) => { setFilter(v); setOpenId(null); }} options={[
          { v: "all", label: "All" }, { v: "unread", label: `Unread${unread ? ` (${unread})` : ""}` }, { v: "owner", label: "Owner" },
          { v: "trade", label: "Trades" }, { v: "team", label: "Your team" }, { v: "league", label: "League" },
        ]} />
      </div>

      <div className={`inbox ${open ? "reading" : ""}`}>
        <section className="sheet inbox-list" aria-label="Messages">
          {shown.length === 0 ? <div className="empty">{filter === "unread" ? "You’re all caught up." : "No messages here yet."}</div> : shown.map((m, i) => {
            const newYear = i === 0 || shown[i - 1].year !== m.year;
            return (
              <div key={m.id}>
                {newYear && <div className="inbox-year">{seasonLabel(m.year)}</div>}
                <button className={`inbox-item ${m.read ? "" : "unread"}`} aria-current={openId === m.id ? "true" : undefined} onClick={() => select(m)}>
                  <span className={`inbox-dot ${m.tone ?? ""}`} aria-hidden />
                  <span className="inbox-main">
                    <span className="inbox-title">{m.title}</span>
                    <span className="inbox-meta">{KIND_LABEL[m.kind]}, {whenLabel(m.when, m.year)}</span>
                  </span>
                </button>
              </div>
            );
          })}
        </section>

        <section className="sheet inbox-read" aria-live="polite">
          {!open ? <div className="empty">Pick a message to read it.</div> : (
            <div className="sheet-pad">
              <button className="btn btn-sm btn-quiet inbox-back" onClick={() => setOpenId(null)}>Back to messages</button>
              <div className="small muted">{KIND_LABEL[open.kind]}, {seasonLabel(open.year)}, {whenLabel(open.when, open.year)}</div>
              <h2 style={{ margin: "var(--sp-1) 0 var(--sp-3)" }} className={open.tone ? `${open.tone}-t` : undefined}>{open.title}</h2>
              <p style={{ lineHeight: 1.55, maxWidth: "62ch" }}>{open.body}</p>
              {open.links && open.links.length > 0 && (
                <div className="row-wrap" style={{ marginTop: "var(--sp-4)" }}>
                  {open.links.map((l, i) => <LinkButton key={l.label} link={l} primary={i === 0} />)}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function LinkButton({ link, primary }: { link: InboxLink; primary: boolean }) {
  const go = useNav((s) => s.go);
  const openClub = useNav((s) => s.openClub);
  const openPlayer = usePlayerModal((s) => s.open);
  const act = () => {
    if (link.playerId != null) openPlayer(link.playerId);
    else if (link.club) openClub(link.club);
    else if (link.view) go(link.view);
  };
  return <button className={`btn btn-sm ${primary ? "btn-primary" : ""}`} onClick={act}>{link.label}</button>;
}
