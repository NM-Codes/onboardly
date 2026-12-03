import type { PlacementDto } from "@shared/types";
import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { type SessionWorkspace, getMe, logout } from "../../api";
import { Footer } from "../../components/Footer";
import { useOpenStudentView } from "../../components/OpenStudentView";
import { SkipLink } from "../../components/SkipLink";
import { hoursLeft } from "../../lib/auth";
import { AddStudentDialog } from "./AddStudentDialog";
import { AdminNav } from "./AdminNav";
import { StudentsProvider, useStudents } from "./studentsContext";

/** What the admin layout tells the pages below it. */
export interface AdminOutletContext {
  /** True in a demo workspace (loaded from /api/auth/me, so false until it answers). */
  demo: boolean;
}

/**
 * The page a path belongs to: tabs inside a student, the company tabs and the steps of the onboarding editor
 * are parts of one page, so moving between them keeps focus where it is.
 */
function pageOf(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  return parts.slice(0, parts[1] === "students" ? 3 : 2).join("/");
}

/** Layout for the handler (admin) pages: sticky navbar, content, footer, and the "Add student" dialog. */
export function AdminLayout() {
  const [adding, setAdding] = useState(false);
  const openAddStudent = useCallback(() => setAdding(true), []);
  const mainRef = useRef<HTMLElement>(null);
  const page = pageOf(useLocation().pathname);
  const firstPage = useRef(true);
  const navigate = useNavigate();
  const [workspace, setWorkspace] = useState<SessionWorkspace | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const loggingOutRef = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  const focusError = useRef(false);

  // Which workspace this is (for the demo banner). Loaded once; a 401 here sends the handler to the login page.
  useEffect(() => {
    let live = true;
    getMe().then(
      ({ workspace }) => live && setWorkspace(workspace),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  /**
   * `focusError`: the control that started it is gone (the mobile drawer closed), so a failure must take focus,
   * otherwise keyboard and screen reader users would not know where they are.
   */
  const logOut = useCallback(
    async ({ focusError: moveFocus = false }: { focusError?: boolean } = {}) => {
      // The buttons stay focusable while busy (aria-disabled), so a second press is ignored here.
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      setLoggingOut(true);
      setLogoutError(null);
      try {
        await logout();
        navigate("/login", { replace: true });
      } catch {
        // The session may still be valid: say so instead of pretending the handler is logged out.
        focusError.current = moveFocus;
        setLogoutError("Could not log out. Check your connection and try again.");
      } finally {
        loggingOutRef.current = false;
        setLoggingOut(false);
      }
    },
    [navigate],
  );

  useEffect(() => {
    if (logoutError && focusError.current) {
      focusError.current = false;
      errorRef.current?.focus();
    }
  }, [logoutError]);

  // A new page: start at the top of the new content, like a page load would (the first load needs nothing).
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    mainRef.current?.focus();
  }, [page]);

  return (
    <StudentsProvider openAddStudent={openAddStudent}>
      <div className="flex min-h-screen flex-col">
        <SkipLink />
        {workspace?.kind === "demo" ? <DemoBanner expiresAt={workspace.expiresAt} onLogOut={logOut} loggingOut={loggingOut} /> : null}
        <AdminNav onLogOut={logOut} loggingOut={loggingOut} />
        <main ref={mainRef} id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none sm:py-8">
          <Outlet context={{ demo: workspace?.kind === "demo" } satisfies AdminOutletContext} />
        </main>
        <Footer />
      </div>
      {/* Floats over the page instead of pushing it down, so nothing moves under the pointer. */}
      {logoutError ? (
        <div
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-destructive bg-card px-4 py-2 text-sm text-destructive shadow-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{logoutError}</span>
          <button
            type="button"
            onClick={() => setLogoutError(null)}
            className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3 font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            Dismiss
          </button>
        </div>
      ) : null}
      <AddStudentDialog open={adding} onClose={() => setAdding(false)} />
    </StudentsProvider>
  );
}

/**
 * The student the demo banner shows: one halfway through (done and locked steps side by side), otherwise one who has
 * started, otherwise anyone. null when the visitor has deleted every student.
 */
export function pickPreviewStudent(students: PlacementDto[]): PlacementDto | null {
  return (
    students.find((s) => s.stepsDone > 0 && s.stepsDone < s.stepsTotal) ??
    students.find((s) => s.stepsDone > 0) ??
    students[0] ??
    null
  );
}

const bannerButton =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-foreground aria-disabled:opacity-60";

/** Tells a demo visitor that the workspace is temporary and gives a one-click glimpse of the student view. */
function DemoBanner({ expiresAt, onLogOut, loggingOut }: { expiresAt: string; onLogOut: () => void; loggingOut: boolean }) {
  // Re-render now and then so the hours count down while the page stays open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const { students, refresh } = useStudents();
  const student = students ? pickPreviewStudent(students) : null;
  // The student's link changed on the server, so the lists fetch it again.
  const { open, busy, error, blockedLink } = useOpenStudentView(refresh);

  return (
    <aside aria-label="Demo workspace" className="bg-primary text-primary-foreground">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-sm">
        <p className="font-semibold">Demo workspace · deleted in {hoursLeft(expiresAt, now)} h</p>
        <div className="flex flex-wrap items-center gap-x-1">
          {student ? (
            <button type="button" onClick={() => void open(student.id)} aria-disabled={busy || undefined} className={bannerButton}>
              <ExternalLink aria-hidden="true" className="size-4" />
              See the student view
              <span className="sr-only"> ({student.studentName}, opens in a new tab)</span>
            </button>
          ) : null}
          <button type="button" onClick={() => onLogOut()} aria-disabled={loggingOut || undefined} className={bannerButton}>
            Log out
          </button>
        </div>
        {error ? (
          <p role="alert" className="w-full">
            {error}
          </p>
        ) : null}
        {blockedLink ? (
          <p role="status" className="w-full">
            Your browser blocked the new tab –{" "}
            <a href={blockedLink} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-4">
              open the student view<span className="sr-only"> (opens in a new tab)</span>
            </a>
            .
          </p>
        ) : null}
      </div>
    </aside>
  );
}
