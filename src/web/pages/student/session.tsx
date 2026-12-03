import { createContext, useContext } from "react";
import { ApiError } from "../../api";

/**
 * How a student page reports that the server state moved under it:
 * - conflict: a 409 (tries used up, step locked, step not ready) or a 400 for a changed or removed question. The shell refetches and says so.
 * - linkInvalid: a 404 mid-session. The shell switches to the neutral "link not working" page.
 * Without a provider (tests of single components) both do nothing.
 */
export interface StudentSession {
  conflict: () => void;
  linkInvalid: () => void;
}

const noop = () => {};
export const StudentSessionContext = createContext<StudentSession>({ conflict: noop, linkInvalid: noop });
export const useStudentSession = () => useContext(StudentSessionContext);

/**
 * Hands 409, 404 and changed-question 400 errors to the session. Returns true when the error was handled that way,
 * so the caller shows no error of its own.
 */
export function handleSessionError(e: unknown, session: StudentSession): boolean {
  if (!(e instanceof ApiError)) return false;
  if (e.status === 404 && e.code === "link_invalid") {
    session.linkInvalid();
    return true;
  }
  // 409: tries used up, step locked or not ready. 404 unknown_step: the step was removed from the template.
  // 400 unknown_question / invalid_answer: the question was changed or removed after the page was loaded.
  if (e.status === 409 || e.status === 404 || (e.status === 400 && (e.code === "unknown_question" || e.code === "invalid_answer"))) {
    session.conflict();
    return true;
  }
  return false;
}
