/** Small shared building blocks for the front-office design system (see index.css). */
import { useState, type ReactNode } from "react";
import TeamLogo from "./TeamLogo.tsx";
import { PageTip } from "./Onboarding.tsx";
import { useNav } from "./nav.ts";
import { clubAccent } from "./teamColors.ts";

/** `club`: the page is about that club, so its crest leads and its colour runs under the heading. */
export function PageHead({ title, sub, actions, club }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; club?: string }) {
  const c = club ? clubAccent(club) : null;
  const view = useNav((s) => s.view);
  return (<>
    <header className={`page-head${c ? " of-club" : ""}`} style={c ? { borderBottomColor: c.fill, background: `linear-gradient(${c.text}, ${c.text}) bottom / 100% 1px no-repeat` } : undefined}>
      {club && <TeamLogo tri={club} size={64} />}
      <div className="titles">
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
    <PageTip view={view} />
  </>);
}

export function Sheet({ title, note, tools, children, foot, pad = true, className = "", id }: {
  title?: ReactNode; note?: ReactNode; tools?: ReactNode; children?: ReactNode; foot?: ReactNode; pad?: boolean; className?: string; id?: string;
}) {
  return (
    <section className={`sheet ${className}`} id={id}>
      {(title || tools) && (
        <div className="sheet-head">
          {title && <h2>{title}</h2>}
          {note && <span className="note">{note}</span>}
          {tools && <div className="tools">{tools}</div>}
        </div>
      )}
      <div className={pad ? "sheet-body" : ""}>{children}</div>
      {foot && <div className="sheet-foot">{foot}</div>}
    </section>
  );
}

/** Segmented control: one choice from a few. */
export function Seg<T extends string>({ value, options, onChange, label, disabled }: {
  value: T; options: { v: T; label: ReactNode; disabled?: boolean; title?: string }[]; onChange: (v: T) => void; label: string; disabled?: boolean;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" role="radio" aria-checked={value === o.v} disabled={disabled || o.disabled} title={o.title} onClick={() => onChange(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Team color marker, optionally followed by the tri-code or a name. */
export function TeamTag({ tri, label }: { tri: string; label?: ReactNode }) {
  return (
    <span className="club-tag">
      <TeamLogo tri={tri} size={18} />
      {label ?? tri}
    </span>
  );
}

export function Meter({ pct, over }: { pct: number; over?: boolean }) {
  return (
    <div className={`meter ${over ? "over" : ""}`} role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <span style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

export const seasonLabel = (y: number) => `${y}–${String((y + 1) % 100).padStart(2, "0")}`;

/** Sort state for a table: the column and direction (key null: the table's own order). */
export interface Sort<K extends string = string> { key: K | null; desc: boolean }
/** Click a column: sorts by it (biggest first, or smallest first for `asc` columns), then flips, then (if `resettable`) back to the table's own order. */
export function useSort<K extends string>(initial: Sort<K> = { key: null, desc: true }, resettable = false) {
  const [sort, setSort] = useState<Sort<K>>(initial);
  const toggle = (key: K, firstDesc = true) => setSort((s) => {
    if (s.key !== key) return { key, desc: firstDesc };
    if (s.desc === firstDesc) return { key, desc: !firstDesc };
    return resettable ? { key: null, desc: true } : { key, desc: firstDesc };
  });
  return [sort, toggle] as const;
}
/** Sort rows by a getter for the active column (stable; nulls last). */
export function sortRows<T, K extends string>(rows: T[], sort: Sort<K>, get: (row: T, key: K) => number | string | null | undefined): T[] {
  if (!sort.key) return rows;
  const k = sort.key;
  return rows.map((r, i) => ({ r, i, v: get(r, k) })).sort((a, b) => {
    if (a.v == null || b.v == null) return a.v == null ? (b.v == null ? a.i - b.i : 1) : -1;
    const d = typeof a.v === "string" ? a.v.localeCompare(String(b.v)) : (a.v as number) - (b.v as number);
    return (sort.desc ? -d : d) || a.i - b.i;
  }).map((x) => x.r);
}
/** A sortable column heading: a real button (keyboard and screen-reader friendly) with aria-sort. */
export function SortTh({ label, active, desc, onSort, className = "", title }: { label: ReactNode; active: boolean; desc: boolean; onSort: () => void; className?: string; title?: string }) {
  return (
    <th className={`sortable ${className}`} aria-sort={active ? (desc ? "descending" : "ascending") : "none"}>
      <button type="button" className="th-sort" onClick={onSort} title={title}>{label}<span className="th-arrow" aria-hidden="true">{active ? (desc ? "↓" : "↑") : ""}</span></button>
    </th>
  );
}
