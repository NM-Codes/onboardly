import type { Context, MiddlewareHandler } from "hono";
import type { Env } from "../env";
import { readSession, readSessionCookie, type SessionInfo } from "./session";

export type AuthVariables = {
  workspaceId: number;
  workspaceKind: "owner" | "demo";
  /** null for demo sessions (no user row). */
  userId: number | null;
};

export type AppEnv = { Bindings: Env; Variables: AuthVariables };

/** Raw session ids are 32 random bytes as base64url (43 chars); anything else is rejected without a DB lookup. */
const RAW_ID = /^[A-Za-z0-9_-]{43}$/;

export function sessionId(c: Context): string | null {
  const raw = readSessionCookie(c.req.header("Cookie"));
  return raw && RAW_ID.test(raw) ? raw : null;
}

/** The valid session for this request, or null (missing, tampered, expired or its workspace is gone/expired). */
export async function currentSession(c: Context<AppEnv>): Promise<SessionInfo | null> {
  const raw = sessionId(c);
  return raw ? readSession(c.env.DB, raw, new Date()) : null;
}

function setSession(c: Context<AppEnv>, s: SessionInfo) {
  c.set("workspaceId", s.workspaceId);
  c.set("workspaceKind", s.kind);
  c.set("userId", s.userId);
}

/** API: no valid session → 401 JSON. */
export const requireApiSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const s = await currentSession(c);
  if (!s) return c.json({ error: "unauthorized" }, 401);
  setSession(c, s);
  await next();
};

/** Pages: no valid session → redirect to the login page. */
export const requirePageSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  const s = await currentSession(c);
  if (!s) return c.redirect("/login", 302);
  setSession(c, s);
  await next();
};

/** /login: already logged in → straight to the student list. */
export const redirectIfSession: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (await currentSession(c)) return c.redirect("/admin/students", 302);
  await next();
};

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** CSRF defence on top of SameSite=Strict: mutating requests must come from our own origin. */
export const requireSameOrigin: MiddlewareHandler = async (c, next) => {
  if (MUTATING.has(c.req.method) && c.req.header("Origin") !== new URL(c.req.url).origin) {
    return c.json({ error: "bad_origin" }, 403);
  }
  await next();
};
