import type { PublicCategory } from "@shared/types";
import { BookOpen, Briefcase, CheckCircle2, Circle, CircleDot, Home, Lock, Menu, NotebookPen, X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { cn } from "@/lib/utils";
import { PAGE, pagePath, pageTitle } from "./pages";

export interface StepNavProps {
  /** "/s/:token": every link is relative to it. */
  basePath: string;
  categories: PublicCategory[];
  /** Step id or page id ("_notes", ...) being shown; null for Home. */
  activeId: string | null;
  /** First step that is not completed (null when all are done). */
  currentStepId: string | null;
  unlocked: ReadonlySet<string>;
  completed: ReadonlySet<string>;
  /** Called when a link is followed (the compact menu closes itself too). */
  onNavigate: () => void;
  /** "sidebar" from lg up; "compact" is a one-line button that opens the same list in a drawer. */
  variant: "sidebar" | "compact";
  /** Extra content under the list (e.g. "Need help?"); shown in the drawer for the compact variant. */
  footer?: ReactNode;
}

type StepState = "completed" | "current" | "open" | "locked";
const STATE_TEXT: Record<StepState, string> = {
  completed: "Completed",
  current: "Current",
  open: "Not started",
  locked: "Locked",
};
const STATE_ICON: Record<StepState, typeof Circle> = {
  completed: CheckCircle2,
  current: CircleDot,
  open: Circle,
  locked: Lock,
};

// The sidebar is dark: focus rings use the light text colour so they keep 3:1 against it.
const itemBase =
  "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-foreground";
// Active: green pill plus a cream bar on its left edge. The bar is 14.6:1 against the dark sidebar and
// 5.4:1 against the green, so the active item is clear even though green vs. dark is only 2.7:1.
const itemActive =
  "relative bg-brand font-semibold text-white before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-primary-foreground";
const itemIdle = "text-primary-foreground/85 hover:bg-white/10 hover:text-primary-foreground";

function stepState(id: string, p: Pick<StepNavProps, "completed" | "unlocked" | "currentStepId">): StepState {
  if (p.completed.has(id)) return "completed";
  if (!p.unlocked.has(id)) return "locked";
  return id === p.currentStepId ? "current" : "open";
}

function NavList(props: StepNavProps & { onFollow: () => void }) {
  const { basePath, categories, activeId, onFollow } = props;
  const groupId = useId();
  const page = (id: string | null, label: string, Icon: typeof Home) => {
    const active = activeId === id;
    return (
      <li>
        <Link
          to={pagePath(basePath, id)}
          onClick={onFollow}
          aria-current={active ? "page" : undefined}
          className={cn(itemBase, active ? itemActive : itemIdle)}
        >
          <Icon aria-hidden className="size-4.5 shrink-0" />
          {label}
        </Link>
      </li>
    );
  };

  return (
    <nav aria-label="Onboarding steps" className="flex flex-col gap-5">
      <ul className="flex flex-col gap-1">{page(null, "Home", Home)}</ul>
      {categories.map((c, ci) => (
        <div key={c.id}>
          <p id={`${groupId}-${c.id}`} className="px-3 pb-1.5 text-xs font-semibold uppercase tracking-wide text-primary-foreground/70">
            <span>{ci + 1}. </span>
            <span>{c.title}</span>
          </p>
          <ul aria-labelledby={`${groupId}-${c.id}`} className="flex flex-col gap-1">
            {c.steps.map((s, si) => {
              const state = stepState(s.id, props);
              const Icon = STATE_ICON[state];
              const active = activeId === s.id;
              const content = (
                <>
                  <Icon aria-hidden className={cn("size-4.5 shrink-0", state === "completed" && !active && "text-brand-light")} />
                  <span className="min-w-0 flex-1 break-words">
                    <span className="sr-only">{`${ci + 1}.${si + 1}`}</span>{" "}
                    {s.title}
                    <span className="sr-only">{`, ${STATE_TEXT[state]}`}</span>
                  </span>
                </>
              );
              return (
                <li key={s.id}>
                  {state === "locked" ? (
                    <span className={cn(itemBase, "cursor-not-allowed text-primary-foreground/60")}>
                      {content}
                    </span>
                  ) : (
                    <Link
                      to={pagePath(basePath, s.id)}
                      onClick={onFollow}
                      aria-current={active ? "step" : undefined}
                      className={cn(itemBase, active ? itemActive : itemIdle)}
                    >
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <ul className="flex flex-col gap-1 border-t border-white/15 pt-4">
        {page(PAGE.internship, "Your internship", Briefcase)}
        {page(PAGE.notes, "My notes", NotebookPen)}
        {page(PAGE.reference, "Reference", BookOpen)}
      </ul>
    </nav>
  );
}

/** Label for the compact button: "Step 3 of 9 · Title" for a step, otherwise the page name. */
function compactLabel(categories: PublicCategory[], activeId: string | null): string {
  const steps = categories.flatMap((c) => c.steps);
  const i = steps.findIndex((s) => s.id === activeId);
  if (i >= 0) return `Step ${i + 1} of ${steps.length} · ${steps[i]!.title}`;
  return activeId ? (pageTitle(activeId) ?? "Home") : "Home";
}

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Spalt: the onboarding steps grouped by category, plus the pages that are always open. */
export function StepNav(props: StepNavProps) {
  const { variant, onNavigate, footer } = props;
  const [open, setOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const dialogId = useId();

  const layerRef = useRef<HTMLDivElement>(null);
  // Where focus goes once the drawer has closed: back to the button, or to the main content after a link.
  const focusAfter = useRef<"toggle" | "main" | null>(null);

  const close = (to: "toggle" | "main" | null = "toggle") => {
    focusAfter.current = to;
    setOpen(false);
  };

  useEffect(() => {
    if (open) return;
    const to = focusAfter.current;
    focusAfter.current = null;
    if (to === "toggle") toggleRef.current?.focus();
    // The link may lead to the page already shown, where no route change moves focus; do it here.
    else if (to === "main") document.getElementById("main")?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    // The page behind the drawer must not scroll, and must be inert (no focus, no screen reader browsing).
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const made: Element[] = [];
    for (const el of document.body.children) {
      if (el !== layerRef.current && !el.hasAttribute("inert")) {
        el.setAttribute("inert", "");
        made.push(el);
      }
    }
    // The drawer is only for narrow screens: widening to the sidebar breakpoint closes it.
    const wide = window.matchMedia("(min-width: 1024px)");
    const onWide = (e: { matches: boolean }) => {
      if (e.matches) close(null);
    };
    wide.addEventListener("change", onWide);
    return () => {
      document.body.style.overflow = prev;
      for (const el of made) el.removeAttribute("inert");
      wide.removeEventListener("change", onWide);
    };
  }, [open]);

  if (variant === "sidebar") return <NavList {...props} onFollow={onNavigate} />;

  // Focus stays inside the open drawer (it is modal); Escape closes it and returns focus to the button.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close("toggle");
      return;
    }
    if (e.key !== "Tab" || !dialogRef.current) return;
    const items = [...dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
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

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <span className="min-w-0 flex-1 truncate">{compactLabel(props.categories, props.activeId)}</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
          <Menu aria-hidden className="size-4" />
          Menu
        </span>
      </button>
      {open
        ? createPortal(
        <div ref={layerRef} className="fixed inset-0 z-40 lg:hidden">
          <div aria-hidden className="absolute inset-0 bg-black/40" onClick={() => close()} />
          <div
            ref={dialogRef}
            id={dialogId}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            onKeyDown={onKeyDown}
            className="absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col gap-5 overflow-y-auto bg-primary p-4 text-primary-foreground shadow-2xl motion-safe:animate-[drawer-in_200ms_ease-out]"
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => close()}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-primary-foreground"
              >
                <X aria-hidden className="size-4.5" />
                Close menu
              </button>
            </div>
            <NavList
              {...props}
              onFollow={() => {
                close("main");
                onNavigate();
              }}
            />
            {footer}
          </div>
        </div>,
            document.body,
          )
        : null}
    </>
  );
}
