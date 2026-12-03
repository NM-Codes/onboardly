import type {
  AdminOnboardingDto, Answer, AnswerResult, ChecklistItem, EmailResult, OnboardingInfo, PlacementDto, PlacementInput,
  QuestionStat, StudentViewDto, TemplateDto,
} from "@shared/types";
import { announceSessionEnded } from "./lib/auth";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    /** The server's `error` code (e.g. "link_invalid", "tries_exhausted"), when it sent one. */
    public code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Thin fetch wrapper: JSON in/out, and any non-2xx response becomes an ApiError. */
export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      // The session cookie goes along on our own origin only.
      credentials: "same-origin",
      headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }

  // An admin call without a valid session: the session has expired or was ended elsewhere. The app sends the
  // handler to the login page. (A wrong password on /api/auth/login is also a 401, but it is not a session ending.)
  if (res.status === 401 && endsSession(path)) announceSessionEnded();

  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const body = (data ?? {}) as { message?: string; error?: string };
    const fallback =
      res.status === 401 ? "You are not signed in." : "Something went wrong. Please try again.";
    throw new ApiError(res.status, body.message ?? fallback, body.error);
  }
  return data as T;
}

const endsSession = (path: string) => path.startsWith("/api/admin/") || path === "/api/auth/me";

/** The workspace a session belongs to. A demo workspace (and its data) is deleted at `expiresAt`. */
export interface SessionWorkspace {
  kind: "owner" | "demo";
  name: string;
  expiresAt: string;
}

/** 401 `invalid_login` for a wrong username or password, 429 `too_many_attempts` when locked out for a while. */
export const login = (username: string, password: string) =>
  request<{ workspace: Pick<SessionWorkspace, "kind" | "expiresAt"> }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
/** A fresh demo workspace with its own session. 429 `demo_rate_limited`, 503 `demo_busy`. */
export const startDemo = () =>
  request<{ workspace: Pick<SessionWorkspace, "kind" | "expiresAt"> }>("/api/auth/demo", { method: "POST" });
export const logout = () => request<void>("/api/auth/logout", { method: "POST" });
export const getMe = () => request<{ workspace: SessionWorkspace }>("/api/auth/me");

export const getTemplate = () => request<TemplateDto>("/api/admin/template");
export const putTemplate = (t: TemplateDto) =>
  request<TemplateDto>("/api/admin/template", { method: "PUT", body: JSON.stringify(t) });

/** Fields a handler can change on an existing placement. */
export type PlacementPatch = Partial<PlacementInput & Pick<OnboardingInfo, "schedule" | "locationType" | "address" | "firstDayInfo">>;

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const base = (id: number) => `/api/admin/placements/${id}`;

export const listPlacements = () => request<PlacementDto[]>("/api/admin/placements");
export const getPlacement = (id: number) => request<PlacementDto>(base(id));
/**
 * The returned link contains the secret token and is only available in this response. `email` tells whether the
 * link was also emailed to the student; it is missing when the student has no email address.
 */
export const createPlacement = (input: PlacementInput) =>
  request<{ placement: PlacementDto; link: string; email?: EmailResult }>("/api/admin/placements", json(input));
export const updatePlacement = (id: number, patch: PlacementPatch) =>
  request<PlacementDto>(base(id), { method: "PATCH", body: JSON.stringify(patch) });
export const deletePlacement = (id: number) => request<void>(base(id), { method: "DELETE" });
export const regenerateLink = (id: number) =>
  request<{ link: string; email?: EmailResult }>(`${base(id)}/regenerate-link`, { method: "POST" });
/** Demo only: a fresh link to the student's view (the old one stops working). 403 `demo_only` for an owner workspace. */
export const previewLink = (id: number) => request<{ link: string }>(`${base(id)}/preview-link`, { method: "POST" });
export const revokeLink = (id: number) => request<void>(`${base(id)}/revoke-link`, { method: "POST" });
export const addChecklistItem = (id: number, item: { label: string; description: string }) =>
  request<ChecklistItem>(`${base(id)}/checklist`, json(item));
export const updateChecklistItem = (id: number, itemId: number, patch: { label?: string; description?: string; done?: boolean }) =>
  request<ChecklistItem>(`${base(id)}/checklist/${itemId}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deleteChecklistItem = (id: number, itemId: number) =>
  request<void>(`${base(id)}/checklist/${itemId}`, { method: "DELETE" });

/** The student's answers, completed steps and notes. Answers are listed only for questions still in the template. */
export const getOnboardingProgress = (id: number) => request<AdminOnboardingDto>(`${base(id)}/onboarding`);
/** "Let them continue": marks the step as completed by the handler (204). */
export const completeStepForStudent = (id: number, stepId: string) =>
  request<void>(`${base(id)}/steps/${encodeURIComponent(stepId)}/complete`, { method: "POST" });
/** Per question in the template: how many students answered and how many got it right on the first try. */
export const getQuestionStats = () => request<QuestionStat[]>("/api/admin/question-stats");

/** Public (no login): the token in the path is the credential. A 404 means "link does not work" for any reason. */
const studentBase = (token: string) => `/api/student/${encodeURIComponent(token)}`;
export const getStudentView = (token: string) => request<StudentViewDto>(studentBase(token));
/** Graded on the server; the result never contains the answer key unless the tries are used up. */
export const postAnswer = (token: string, questionId: string, answer: Answer) =>
  request<AnswerResult>(`${studentBase(token)}/answers`, json({ questionId, answer }));
/** 204 when done; 409 when the step is locked or not ready yet. */
export const completeStep = (token: string, stepId: string) =>
  request<void>(`${studentBase(token)}/steps/${encodeURIComponent(stepId)}/complete`, { method: "POST" });
export const saveNotes = (token: string, text: string) =>
  request<void>(`${studentBase(token)}/notes`, { method: "PUT", body: JSON.stringify({ text }) });
