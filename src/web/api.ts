import type {
  AdminOnboardingDto, Answer, AnswerResult, ChecklistItem, OnboardingInfo, PlacementDto, PlacementInput, QuestionStat,
  StudentViewDto, TemplateDto,
} from "@shared/types";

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
      headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }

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

export const getTemplate = () => request<TemplateDto>("/api/admin/template");
export const putTemplate = (t: TemplateDto) =>
  request<TemplateDto>("/api/admin/template", { method: "PUT", body: JSON.stringify(t) });

/** Fields a handler can change on an existing placement. */
export type PlacementPatch = Partial<PlacementInput & Pick<OnboardingInfo, "schedule" | "locationType" | "address" | "firstDayInfo">>;

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const base = (id: number) => `/api/admin/placements/${id}`;

export const listPlacements = () => request<PlacementDto[]>("/api/admin/placements");
export const getPlacement = (id: number) => request<PlacementDto>(base(id));
/** The returned link contains the secret token and is only available in this response. */
export const createPlacement = (input: PlacementInput) =>
  request<{ placement: PlacementDto; link: string }>("/api/admin/placements", json(input));
export const updatePlacement = (id: number, patch: PlacementPatch) =>
  request<PlacementDto>(base(id), { method: "PATCH", body: JSON.stringify(patch) });
export const deletePlacement = (id: number) => request<void>(base(id), { method: "DELETE" });
export const regenerateLink = (id: number) => request<{ link: string }>(`${base(id)}/regenerate-link`, { method: "POST" });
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
