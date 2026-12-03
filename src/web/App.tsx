import { Navigate, Route, Routes } from "react-router";
import { AdminCompany } from "./pages/AdminCompany";
import { AdminOnboarding } from "./pages/AdminOnboarding";
import { AdminStudentDetail } from "./pages/AdminStudentDetail";
import { AdminStudents } from "./pages/AdminStudents";
import { AdminLayout } from "./pages/admin/AdminLayout";
import { StudentAgreement, StudentAnswers, StudentLink, StudentNotes, StudentOverview } from "./pages/admin/studentTabs";
import { StudentView } from "./pages/StudentView";

export function App() {
  return (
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
      <Route path="/s/:token/:stepId?" element={<StudentView />} />
      <Route path="*" element={<Navigate to="/admin/students" replace />} />
    </Routes>
  );
}
