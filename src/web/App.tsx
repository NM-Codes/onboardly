import { Navigate, NavLink, Outlet, Route, Routes } from "react-router";
import { AdminStudentDetail } from "./pages/AdminStudentDetail";
import { AdminStudents } from "./pages/AdminStudents";
import { AdminTemplate } from "./pages/AdminTemplate";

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
          <span className="text-lg font-semibold">Onboardly</span>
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

/** Stand-in until the real page is built (planned task 10). */
function ComingSoon({ title }: { title: string }) {
  return (
    <div>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-muted-foreground">This page is not built yet.</p>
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
      <Route path="/s/:token" element={<ComingSoon title="Your onboarding" />} />
      <Route path="*" element={<Navigate to="/admin/template" replace />} />
    </Routes>
  );
}
