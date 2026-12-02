import type { TemplateDto } from "@shared/types";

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
