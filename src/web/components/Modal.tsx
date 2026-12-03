import { X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal layer: a centred dialog, or a drawer from the left (the admin menu on narrow screens).
 * While open, everything else on the page is inert and does not scroll, Tab stays inside, Escape closes,
 * and focus goes back to the element that had it before (or to `returnFocusRef`) when it closes.
 */
export function Modal({
  open,
  onClose,
  title,
  hideTitle = false,
  variant = "dialog",
  initialFocusRef,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Keeps the title for screen readers only (the drawer shows its own content). */
  hideTitle?: boolean;
  variant?: "dialog" | "drawer";
  /** Element to focus on open; default: the first focusable element. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  useLayoutEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = initialFocusRef?.current ?? panelRef.current?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const made: Element[] = [];
    for (const el of document.body.children) {
      if (el !== layerRef.current && !el.hasAttribute("inert")) {
        el.setAttribute("inert", "");
        made.push(el);
      }
    }
    // On the document, so Escape works and Tab comes back in even when focus has fallen out of the panel
    // (e.g. to <body> after the focused element was removed).
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      } else if (e.key === "Tab" && panelRef.current && !panelRef.current.contains(document.activeElement)) {
        e.preventDefault();
        panelRef.current.querySelector<HTMLElement>(FOCUSABLE)?.focus();
      }
    };
    document.addEventListener("keydown", onDocKey);
    return () => {
      document.removeEventListener("keydown", onDocKey);
      document.body.style.overflow = prev;
      for (const el of made) el.removeAttribute("inert");
      // Back to where the user was, if it is still on the page (a link may have navigated away).
      const back = returnTo.current;
      returnTo.current = null;
      if (back?.isConnected) back.focus();
    };
  }, [open]);

  if (!open) return null;

  // Tab stays inside the panel; Escape is handled on the document (above).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !panelRef.current) return;
    const items = [...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const drawer = variant === "drawer";
  return createPortal(
    <div ref={layerRef} className={cn("fixed inset-0 z-40", !drawer && "flex items-start justify-center overflow-y-auto p-3 sm:items-center sm:p-6")}>
      <div aria-hidden className="fixed inset-0 bg-black/40" onClick={drawer ? onClose : undefined} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
        className={
          drawer
            ? "absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col gap-5 overflow-y-auto bg-primary p-4 pt-16 text-primary-foreground shadow-2xl motion-safe:animate-[drawer-in_200ms_ease-out]"
            : "relative w-full max-w-2xl rounded-2xl border border-border bg-card p-5 shadow-2xl sm:p-6"
        }
      >
        <h2 id={titleId} className={cn("pr-24 text-lg font-semibold", hideTitle && "sr-only")}>
          {title}
        </h2>
        {children}
        {/* Last in the tab order, so focus starts in the content; shown top right. */}
        <button
          type="button"
          onClick={onClose}
          className={cn(
            "absolute right-3 top-3 inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2",
            drawer ? "hover:bg-white/10 focus-visible:outline-primary-foreground" : "hover:bg-muted focus-visible:outline-ring",
          )}
        >
          <X aria-hidden className="size-4.5" />
          Close
        </button>
      </div>
    </div>,
    document.body,
  );
}
