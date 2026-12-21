/**
 * Keep the page behind an overlay still: html and body both, since html clips its overflow-x and the window's scroll
 * is then html's own (beta review B-67). Counted, so overlays inside overlays (a live game's full screen) can let go in
 * any order: the page is put back as it was only when the last one lets go. Restoring each one's saved value instead
 * left the page unscrollable when both closed together, as the browser's Back does (B-68). The scrollbar's width is
 * kept as padding while it's gone, so the page behind doesn't shift sideways (B-72).
 */
let held = 0;
let saved: { html: string; body: string; pad: string } | null = null;

export function lockScroll(): () => void {
  if (held++ === 0) {
    const html = document.documentElement.style, body = document.body.style;
    const bar = window.innerWidth - document.documentElement.clientWidth;
    saved = { html: html.overflow, body: body.overflow, pad: body.paddingRight };
    if (bar > 0) body.paddingRight = `${bar}px`;
    html.overflow = "hidden"; body.overflow = "hidden";
  }
  let done = false;
  return () => {
    if (done) return; // each lock lets go once
    done = true;
    if (--held === 0 && saved) {
      document.documentElement.style.overflow = saved.html; document.body.style.overflow = saved.body; document.body.style.paddingRight = saved.pad;
      saved = null;
    }
  };
}
