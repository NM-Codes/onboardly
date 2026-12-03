import { useEffect, useRef } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { SESSION_ENDED_PATH, onSessionEnded } from "./lib/auth";
import { AdminCompany } from "./pages/AdminCompany";
import { AdminOnboarding } from "./pages/AdminOnboarding";
import { AdminStudentDetail } from "./pages/AdminStudentDetail";
import { AdminStudents } from "./pages/AdminStudents";
import { Login } from "./pages/Login";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { StudentAgreement, StudentAnswers, StudentLink, StudentNotes, StudentOverview } from "./pages/admin/studentTabs";
import { StudentView } from "./pages/StudentView";

/** A 401 from an admin call means the session is gone: back to the login page, which says so. */
function SessionEndedRedirect() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const path = useRef(pathname);
  path.current = pathname;
  useEffect(
    () =>
      onSessionEnded(() => {
        // Requests still answering after the handler logged out must not show "Your session has ended".
        if (path.current.startsWith("/admin")) navigate(SESSION_ENDED_PATH, { replace: true });
      }),
    [navigate],
  );
  return null;
}

/**
 * Unknown paths are served the SPA shell straight from assets (the Worker never sees them). A full page load of
 * /admin/students lets the Worker decide: logged-in users land on the student list, everyone else on plain /login.
 * A client-side redirect would instead make visitors without a session hit a 401 and see "session ended".
 */
function NotFoundRedirect() {
  useEffect(() => {
    window.location.replace("/admin/students");
  }, []);
  return null;
}

export function App() {
  return (
    <>
      <SessionEndedRedirect />
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/students" replace />} />
          <Route path="students" element={<AdminStudents />} />
          <Route path="students/:id" element={<AdminStudentDetail />}>
            <Route index element={<Navigate to="overview" replace />} />
            <Route path="overview" element={<StudentOverview />} />
            <Route path="agreement" element={<StudentAgreement />} />
            <Route path="answers" element={<StudentAnswers />} />
            <Route path="notes" element={<StudentNotes />} />
            <Route path="link" element={<StudentLink />} />
            <Route path="*" element={<Navigate to="overview" replace />} />
          </Route>
          {/* One route each, so moving between steps or tabs keeps the unsaved draft. */}
          <Route path="onboarding/:stepId?" element={<AdminOnboarding />} />
          <Route path="company/:section?" element={<AdminCompany />} />
          <Route path="template" element={<Navigate to="/admin/company/company" replace />} />
          <Route path="*" element={<Navigate to="/admin/students" replace />} />
        </Route>
        <Route path="/login" element={<Login />} />
        <Route path="/s/:token/:stepId?" element={<StudentView />} />
        <Route path="*" element={<NotFoundRedirect />} />
      </Routes>
    </>
  );
}
