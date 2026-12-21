/**
 * Keep the page behind an overlay still: html and body both, since html clips its overflow-x and the window's scroll
 * is then html's own (beta review B-67). Counted, so overlays inside overlays (a live game's full screen) can let go in
 * any order: the page is put back as it was only when the last one lets go. Restoring each one's saved value instead
 * left the page unscrollable when both closed together, as the browser's Back does (B-68).
 */
let held = 0;
let saved: { html: string; body: string } | null = null;

export function lockScroll(): () => void {
  if (held++ === 0) {
    const html = document.documentElement.style, body = document.body.style;
    saved = { html: html.overflow, body: body.overflow };
    html.overflow = "hidden"; body.overflow = "hidden";
  }
  let done = false;
  return () => {
    if (done) return; // each lock lets go once
    done = true;
    if (--held === 0 && saved) {
      document.documentElement.style.overflow = saved.html; document.body.style.overflow = saved.body;
      saved = null;
    }
  };
}
