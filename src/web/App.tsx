import { Link, Navigate, NavLink, Outlet, Route, Routes } from "react-router";
import { Brand } from "./components/Brand";
import { AdminStudentDetail } from "./pages/AdminStudentDetail";
import { AdminStudents } from "./pages/AdminStudents";
import { AdminTemplate } from "./pages/AdminTemplate";
import { StudentView } from "./pages/StudentView";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-full px-4 py-2 text-sm font-medium transition-colors ${
    isActive ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-muted"
  }`;

/** Layout for the handler (admin) pages: header with navigation, content below. */
function AdminLayout() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link to="/admin/students" aria-label="Onboardly home" className="flex items-center gap-3">
            <Brand />
            <span className="hidden border-l border-border pl-3 text-sm font-medium text-muted-foreground sm:inline">
              Onboardly
            </span>
          </Link>
          <nav aria-label="Main" className="flex gap-1">
            <NavLink to="/admin/students" className={navClass}>
              Students
            </NavLink>
            <NavLink to="/admin/template" className={navClass}>
              Template
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route path="/admin/template" element={<AdminTemplate />} />
        <Route path="/admin/students" element={<AdminStudents />} />
        <Route path="/admin/students/:id" element={<AdminStudentDetail />} />
      </Route>
      <Route path="/s/:token" element={<StudentView />} />
      <Route path="*" element={<Navigate to="/admin/template" replace />} />
    </Routes>
  );
}
