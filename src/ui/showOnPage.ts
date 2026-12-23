/** Bring something that has just opened into view, under the top bar. Stays put if its top is already easy to see. */
export function showOnPage(el: Element | null | undefined): void {
  if (!el) return;
  const bar = document.querySelector(".topbar")?.getBoundingClientRect().height ?? 0;
  const top = el.getBoundingClientRect().top;
  if (top >= bar && top < window.innerHeight * 0.6) return;
  window.scrollTo({ top: Math.max(0, top + window.scrollY - bar - 12) });
}
