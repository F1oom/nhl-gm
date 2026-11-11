/**
 * Tooltips for every `title` in the app, without touching each one: the native
 * hover text only works with a mouse, after a long delay, and never on touch or
 * keyboard. This layer takes over any element with a `title` (or `data-tip`):
 *
 *  - mouse: shows after a short pause; keyboard: shows on focus; touch: shows
 *    on a long press;
 *  - it's announced to screen readers (role="tooltip" + aria-describedby), and
 *    an element whose only label was its title keeps it as an aria-label;
 *  - Escape, scrolling, a click or moving away hides it.
 *
 * The `title` moves to `data-tip` the first time the element is hovered or
 * focused, so the browser's own tooltip doesn't double up.
 */
import { useEffect } from "react";

const ID = "app-tooltip";
const HOVER_DELAY = 350;
const PRESS_DELAY = 450;

function tipTarget(el: EventTarget | null): HTMLElement | null {
  if (!(el instanceof Element)) return null;
  const t = el.closest<HTMLElement>("[title], [data-tip]");
  if (!t) return null;
  const title = t.getAttribute("title");
  if (title != null) {
    // take over the native title (keep it as the label if it was the only one)
    if (title.trim()) {
      t.setAttribute("data-tip", title);
      if (!t.getAttribute("aria-label") && !(t.textContent ?? "").trim()) t.setAttribute("aria-label", title);
    }
    t.removeAttribute("title");
  }
  return t.getAttribute("data-tip") ? t : null;
}

export default function TooltipLayer() {
  useEffect(() => {
    const tip = document.createElement("div");
    tip.id = ID;
    tip.className = "tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    document.body.appendChild(tip);

    let current: HTMLElement | null = null;
    let timer: number | undefined;

    const place = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      tip.style.left = "0px"; tip.style.top = "0px";
      const w = tip.offsetWidth, h = tip.offsetHeight;
      let top = r.top - h - 8;
      if (top < 6) top = r.bottom + 8; // no room above: show below
      const left = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2));
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
    };
    const show = (el: HTMLElement) => {
      const text = el.getAttribute("data-tip");
      if (!text) return;
      current = el;
      tip.textContent = text;
      tip.hidden = false;
      place(el);
      const ids = (el.getAttribute("aria-describedby") ?? "").split(" ").filter(Boolean);
      if (!ids.includes(ID)) el.setAttribute("aria-describedby", [...ids, ID].join(" "));
    };
    const hide = () => {
      window.clearTimeout(timer);
      if (current) {
        const ids = (current.getAttribute("aria-describedby") ?? "").split(" ").filter((x) => x && x !== ID);
        if (ids.length) current.setAttribute("aria-describedby", ids.join(" ")); else current.removeAttribute("aria-describedby");
      }
      current = null;
      tip.hidden = true;
    };
    const later = (el: HTMLElement, ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(() => show(el), ms); };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const el = tipTarget(e.target);
      if (el === current) return;
      if (!el) { if (current && !current.contains(e.target as Node)) hide(); return; }
      if (current) { hide(); show(el); } else later(el, HOVER_DELAY); // moving between tips: no second wait
    };
    const onOut = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const to = e.relatedTarget as Node | null;
      const el = tipTarget(e.target);
      if (el && (!to || !el.contains(to))) { if (el === current) hide(); else window.clearTimeout(timer); }
    };
    const onFocus = (e: FocusEvent) => { const el = tipTarget(e.target); if (el && (e.target as HTMLElement).matches?.(":focus-visible")) show(el); };
    const onBlur = () => hide();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && current) hide(); };
    let pressAt: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      hide();
      if (e.pointerType !== "touch") return;
      const el = tipTarget(e.target);
      if (!el) return;
      pressAt = { x: e.clientX, y: e.clientY };
      later(el, PRESS_DELAY);
    };
    const onMove = (e: PointerEvent) => { if (pressAt && Math.hypot(e.clientX - pressAt.x, e.clientY - pressAt.y) > 10) { pressAt = null; window.clearTimeout(timer); } };
    const onUp = () => { pressAt = null; if (!current) window.clearTimeout(timer); };

    document.addEventListener("pointerover", onOver);
    document.addEventListener("pointerout", onOut);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("focusout", onBlur);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onUp);
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      hide();
      tip.remove();
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("focusout", onBlur);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onUp);
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, []);
  return null;
}
