import type {
  ChecklistItem, OnboardingInfo, PlacementDto, PlacementInput, StudentViewDto, TemplateDto,
} from "@shared/types";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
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
    throw new ApiError(res.status, body.message ?? fallback);
  }
  return data as T;
}

export const getTemplate = () => request<TemplateDto>("/api/admin/template");
export const putTemplate = (t: TemplateDto) =>
  request<TemplateDto>("/api/admin/template", { method: "PUT", body: JSON.stringify(t) });

/** Fields a handler can change on an existing placement. */
export type PlacementPatch = Partial<PlacementInput & Pick<OnboardingInfo, "schedule" | "locationType" | "address">>;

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

/** Public (no login): the token in the path is the credential. A 404 means "link does not work" for any reason. */
export const getStudentView = (token: string) => request<StudentViewDto>(`/api/student/${encodeURIComponent(token)}`);
