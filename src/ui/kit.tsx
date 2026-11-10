/** Small shared building blocks for the front-office design system (see index.css). */
import type { ReactNode } from "react";
import { teamColor } from "./teamColors.ts";

export function PageHead({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="titles">
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </header>
  );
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
    <span className="row" style={{ display: "inline-flex", gap: 0 }}>
      <span className="chip-team" style={{ background: teamColor(tri).primary }} />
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
