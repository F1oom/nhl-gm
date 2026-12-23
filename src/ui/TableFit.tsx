/**
 * Looks after every table in the app, without touching each one: a table that's
 * wider than its box keeps its name column in place while the rest slides under
 * it, and its right edge fades while there's more to see. A table that fits
 * keeps its headings in view under the top bar instead: that only works in a
 * box that doesn't scroll, so its boxes are marked as fitting. The marks are
 * data attributes, so React never overwrites them.
 */
import { useEffect } from "react";

/** The column with the names (the first one that links to a player or a club, or else the first) and how wide it is. */
function nameColumn(t: HTMLTableElement): [number, number] {
  const rows = Array.from(t.tBodies[0]?.rows ?? []).slice(0, 8);
  for (const row of rows) {
    const i = Array.from(row.cells).findIndex((c) => c.querySelector(".plink"));
    if (i >= 0) return [i, row.cells[i].offsetWidth];
  }
  const row = rows.find((r) => r.cells.length > 1);
  return row ? [0, row.cells[0].offsetWidth] : [-1, 0];
}
const root = document.documentElement;
const set = (el: HTMLElement, key: string, v: string | null) => {
  if (v == null) { if (el.dataset[key] !== undefined) delete el.dataset[key]; } else if (el.dataset[key] !== v) el.dataset[key] = v;
};
const wider = (el: HTMLElement) => el.scrollWidth > el.clientWidth + 2;
const edge = (box: HTMLElement) => set(box, "more", box.scrollWidth - box.clientWidth - box.scrollLeft > 2 ? "" : null);
const BOXES = ".tbl-wrap, .sheet, .tile";
function check() {
  const bar = document.querySelector<HTMLElement>(".topbar")?.offsetHeight ?? 0;
  if (root.style.getPropertyValue("--bar-h") !== `${bar}px`) root.style.setProperty("--bar-h", `${bar}px`);
  for (const t of document.querySelectorAll<HTMLTableElement>("table.tbl")) {
    const wrap = t.parentElement?.closest<HTMLElement>(".tbl-wrap, .sheet, .tile, .dialog-body");
    if (!wrap?.clientWidth) continue;
    const own = !wrap.classList.contains("tbl-wrap"); // no scrolling box of its own: the table becomes one, so its heading doesn't slide away too
    const room = t.parentElement!.clientWidth;
    const st = own ? getComputedStyle(t) : null;
    const out = st ? Math.max(0, -parseFloat(st.marginLeft)) + Math.max(0, -parseFloat(st.marginRight)) : 0; // an inset table hangs out of its box by design
    const wide = own ? (t.dataset.scroll !== undefined ? wider(t) : t.offsetWidth > room + out + 2 && t.offsetWidth > wrap.clientWidth + out + 2) : wider(wrap);
    if (own) set(t, "scroll", wide ? "" : null);
    const [col, w] = wide ? nameColumn(t) : [-1, 0];
    // a name column that would fill the box can't stay: nothing else would be seen
    set(t, "keep", col >= 0 && col < 3 && w < wrap.clientWidth * 0.62 ? String(col + 1) : null);
    edge(own ? t : wrap);
  }
  for (const box of document.querySelectorAll<HTMLElement>(BOXES)) if (box.querySelector("thead")) set(box, "fits", wider(box) ? null : "");
}

export default function TableFit() {
  useEffect(() => {
    let timer = 0;
    const soon = () => { timer ||= window.setTimeout(() => { timer = 0; check(); }, 80); };
    const scrolled = (e: Event) => { if (e.target instanceof HTMLElement && (e.target.classList.contains("tbl-wrap") || e.target.dataset.scroll !== undefined)) edge(e.target); };
    const seen = new MutationObserver(soon);
    seen.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", soon);
    document.addEventListener("scroll", scrolled, { capture: true, passive: true });
    document.fonts?.ready.then(soon);
    soon();
    return () => { clearTimeout(timer); seen.disconnect(); window.removeEventListener("resize", soon); document.removeEventListener("scroll", scrolled, { capture: true }); };
  }, []);
  return null;
}
