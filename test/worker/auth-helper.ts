import { env } from "cloudflare:workers";
import { createSession, SESSION_COOKIE } from "../../src/worker/auth/session";

export const BASE = "https://onboardly.example.com";

let seq = 0;

/**
 * Creates a user in `workspaceId` plus a session for it and returns the headers an
 * authenticated, same-origin admin request needs (Cookie + Origin + JSON content type).
 * The password hash is a placeholder: the session is created directly, no login happens.
 */
export async function loginAs(
  workspaceId = 1,
  { username = `handler-${Date.now()}-${++seq}`, origin = BASE }: { username?: string; origin?: string } = {},
): Promise<Record<string, string>> {
  const user = await env.DB.prepare("INSERT INTO users (username, password_hash, workspace_id) VALUES (?, 'x', ?) RETURNING id")
    .bind(username, workspaceId)
    .first<{ id: number }>();
  const rawId = await createSession(env.DB, workspaceId, user!.id, new Date(Date.now() + 60 * 60 * 1000));
  return { Cookie: `${SESSION_COOKIE}=${rawId}`, Origin: origin, "Content-Type": "application/json" };
}
