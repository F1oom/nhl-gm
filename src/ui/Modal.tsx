/**
 * An accessible pop-up on Radix's Dialog: focus moves into it and stays there,
 * Escape and a click outside close it, focus returns to whatever opened it,
 * the page behind stops scrolling (Radix locks body; lockScroll holds html too, where the page really scrolls), and screen readers get a title. Styled with
 * the app's own scrim / dialog classes (the dialog scrolls inside the scrim).
 */
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { lockScroll } from "./scrollLock.ts";

/** What's on the browser's full screen (the 3D rink): only what's inside it is drawn, so a pop-up has to go in there. */
const onFullscreen = (f: () => void) => { document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); };
const fullscreenNow = () => document.fullscreenElement as HTMLElement | null;

export default function Modal({ open, onClose, title, description, className = "dialog", focusFirst = false, children }: {
  open: boolean;
  onClose: () => void;
  title: string; // read out by screen readers (visually hidden: the dialog shows its own heading)
  description?: string;
  className?: string;
  focusFirst?: boolean; // focus the first control (a search box); otherwise the dialog itself, so no link lights up
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const full = useSyncExternalStore(onFullscreen, fullscreenNow, () => null);
  useEffect(() => (open ? lockScroll() : undefined), [open]); // or the page's scrollbar shows beside the pop-up's (beta review B-72)
  return (
    <Dialog.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog.Portal container={full ?? undefined}>
        <Dialog.Overlay className="scrim">
          <Dialog.Content className={className} {...(description ? {} : { "aria-describedby": undefined })}
            ref={content} onOpenAutoFocus={focusFirst ? undefined : (e) => { e.preventDefault(); content.current?.focus({ preventScroll: true }); }}>
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            {description && <Dialog.Description className="sr-only">{description}</Dialog.Description>}
            {children}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** The dialog's close button (any element works; this keeps the app's button look). */
export const ModalClose = ({ children, label }: { children: ReactNode; label?: string }) => (
  <Dialog.Close className="btn btn-quiet dialog-x" aria-label={label}>{children}</Dialog.Close>
);
