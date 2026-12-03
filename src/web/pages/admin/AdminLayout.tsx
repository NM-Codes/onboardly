import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet, useLocation } from "react-router";
import { Footer } from "../../components/Footer";
import { SkipLink } from "../../components/SkipLink";
import { AddStudentDialog } from "./AddStudentDialog";
import { AdminNav } from "./AdminNav";
import { StudentsProvider } from "./studentsContext";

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
      <div className="min-h-screen">
        <SkipLink />
        <AdminNav />
        <main ref={mainRef} id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none sm:py-8">
          <Outlet />
        </main>
        <Footer />
      </div>
      <AddStudentDialog open={adding} onClose={() => setAdding(false)} />
    </StudentsProvider>
  );
}
