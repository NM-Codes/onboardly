import { ChevronDown, LogOut, Menu, Plus } from "lucide-react";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { useDismiss } from "@/lib/hooks/use-dismiss";
import { cn } from "@/lib/utils";
import { Logos } from "../../components/Logos";
import { Modal } from "../../components/Modal";
import { useStudents } from "./studentsContext";

const item = (active: boolean) =>
  cn(
    "inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted",
  );
const addButton =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-semibold text-white transition-colors hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Top bar of the handler pages: Students (dropdown), Onboarding, Company and Add student; a drawer on narrow screens. */
export function AdminNav({
  onLogOut,
  loggingOut,
}: {
  onLogOut: (opts?: { focusError?: boolean }) => void;
  loggingOut: boolean;
}) {
  const { openAddStudent } = useStudents();
  const [drawer, setDrawer] = useState(false);
  const inStudents = useLocation().pathname.startsWith("/admin/students");

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5">
        <Logos productHref="/admin/students" />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <StudentsMenu active={inStudents} />
          <NavLink to="/admin/onboarding" className={({ isActive }) => item(isActive)}>
            Onboarding
          </NavLink>
          <NavLink to="/admin/company" className={({ isActive }) => item(isActive)}>
            Company
          </NavLink>
          <button type="button" onClick={openAddStudent} className={cn(addButton, "ml-2")}>
            <Plus aria-hidden className="size-4" />
            Add student
          </button>
          <button
            type="button"
            onClick={() => onLogOut()}
            aria-disabled={loggingOut || undefined}
            className={cn(item(false), "aria-disabled:opacity-60")}
          >
            <LogOut aria-hidden className="size-4" />
            Log out
          </button>
        </nav>
        <button
          type="button"
          aria-expanded={drawer}
          onClick={() => setDrawer(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:hidden"
        >
          <Menu aria-hidden className="size-4" />
          Menu
        </button>
      </div>
      <Modal open={drawer} onClose={() => setDrawer(false)} title="Menu" hideTitle variant="drawer">
        <nav aria-label="Main menu" className="flex flex-col gap-1">
          {[
            ["/admin/students", "Students"],
            ["/admin/onboarding", "Onboarding"],
            ["/admin/company", "Company"],
          ].map(([to, label]) => (
            <NavLink
              key={to}
              to={to!}
              onClick={() => setDrawer(false)}
              className={({ isActive }) =>
                cn(
                  "flex min-h-11 items-center rounded-xl px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-foreground",
                  isActive ? "bg-brand font-semibold text-white" : "text-primary-foreground/85 hover:bg-white/10",
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <button
          type="button"
          onClick={() => {
            setDrawer(false);
            openAddStudent();
          }}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary-foreground px-4 text-sm font-semibold text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-foreground"
        >
          <Plus aria-hidden className="size-4" />
          Add student
        </button>
        <button
          type="button"
          aria-disabled={loggingOut || undefined}
          onClick={() => {
            setDrawer(false);
            // The drawer and this button are gone when the answer comes: a failure takes focus.
            onLogOut({ focusError: true });
          }}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-primary-foreground/40 px-4 text-sm font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-foreground aria-disabled:opacity-60"
        >
          <LogOut aria-hidden className="size-4" />
          Log out
        </button>
      </Modal>
    </header>
  );
}

/** "Students" button with a popover: a search field and every student with their progress. */
function StudentsMenu({ active }: { active: boolean }) {
  const { students, loadError, reload, refresh } = useStudents();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelId = useId();
  const searchId = useId();

  // Escape, a press outside and Tab out of it close the menu.
  useDismiss(
    open,
    (reason) => {
      setOpen(false);
      if (reason === "escape") buttonRef.current?.focus();
    },
    wrapRef,
    { focusOutside: true },
  );

  useEffect(() => {
    if (open) {
      setQuery("");
      searchRef.current?.focus();
      // The counts change while the handler works elsewhere.
      refresh();
    }
  }, [open, refresh]);

  const q = query.trim().toLowerCase();
  const shown = (students ?? [])
    .filter((s) => !q || s.studentName.toLowerCase().includes(q) || s.studentEmail.toLowerCase().includes(q))
    .sort((a, b) => a.studentName.localeCompare(b.studentName, "sv"));

  // Arrow keys move between the search field and the links.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const links = [searchRef.current, ...(listRef.current?.querySelectorAll<HTMLElement>("a") ?? [])].filter(Boolean) as HTMLElement[];
    const i = links.indexOf(document.activeElement as HTMLElement);
    const next = links[Math.min(links.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-current={active ? "page" : undefined}
        onClick={() => setOpen((o) => !o)}
        className={item(active)}
      >
        Students
        <ChevronDown aria-hidden className={cn("size-4 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div
          id={panelId}
          role="region"
          aria-label="Students"
          onKeyDown={onKeyDown}
          className="absolute left-0 top-full z-40 mt-2 flex w-80 flex-col gap-2 rounded-2xl border border-border bg-card p-3 shadow-xl"
        >
          <label htmlFor={searchId} className="sr-only">
            Find a student
          </label>
          <input
            ref={searchRef}
            id={searchId}
            type="search"
            placeholder="Find a student"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none placeholder:text-muted-foreground focus:border-foreground/40 focus:ring-2 focus:ring-ring/40"
          />
          {loadError ? (
            <div className="flex items-center justify-between gap-2 px-1 text-sm">
              <span className="text-destructive">{loadError}</span>
              <button type="button" onClick={reload} className="min-h-11 rounded-lg px-2 font-medium underline underline-offset-4">
                Try again
              </button>
            </div>
          ) : students === null ? (
            <p className="px-1 py-2 text-sm text-muted-foreground">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="px-1 py-2 text-sm text-muted-foreground">{students.length === 0 ? "No students yet." : "No match."}</p>
          ) : (
            <ul ref={listRef} className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
              {shown.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/admin/students/${s.id}/overview`}
                    onClick={() => setOpen(false)}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
                  >
                    <span className="min-w-0 truncate font-medium">{s.studentName}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {s.stepsDone} of {s.stepsTotal}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link
            to="/admin/students"
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center rounded-xl border-t border-border px-3 text-sm font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          >
            All students
          </Link>
        </div>
      ) : null}
    </div>
  );
}
