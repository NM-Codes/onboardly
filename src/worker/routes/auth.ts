import { Hono } from "hono";
import { clientIp, forgetAttempt, isLockedOut, MAX_FAILURES, recordFailure } from "../auth/limits";
import { currentSession, sessionId, type AppEnv } from "../auth/middleware";
import { verifyPassword } from "../auth/password";
import { createDemoWorkspace, DEMO_TTL_MS, deleteDemoWorkspace } from "../demo/createDemo";
import { DEMO_MAX_ACTIVE, DEMO_MAX_PER_IP, activeDemoCount, recordDemoStart, demoStartsFromIp } from "../demo/limits";
import { clearSessionCookie, createSession, deleteSession, sessionCookie } from "../auth/session";

export const auth = new Hono<AppEnv>();

const MAX_USERNAME = 64;
const MAX_PASSWORD = 256;
const OWNER_SESSION_MS = 7 * 24 * 60 * 60 * 1000;

// Unknown usernames are verified against this precomputed hash (same cost parameters as real ones),
// so they cost the same time as a wrong password. The password it was made from is irrelevant.
const DUMMY_HASH = "pbkdf2-sha256$100000$mx1EnRXgWQXpBYbef_K4Mg$OBjfon5Eg7lBIN-QZpZK9lSEq45yb7MPljshkVpaAPE";

const invalidLogin = { error: "invalid_login" } as const;

// Auth responses are per-user and must never be cached.
auth.use("*", async (c, next) => {
  await next();
  c.res.headers.set("Cache-Control", "no-store");
});

auth.post("/login", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const { username, password } = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (
    typeof username !== "string" || typeof password !== "string" ||
    username.length === 0 || username.length > MAX_USERNAME || password.length > MAX_PASSWORD
  ) {
    return c.json(invalidLogin, 401);
  }

  const db = c.env.DB;
  const now = new Date();
  const ip = clientIp(c.req.raw);
  const keys = [`ip:${ip}`, `user:${ip}:${username.toLowerCase()}`];

  // Count this attempt BEFORE verifying: parallel requests each see their own row, so at most
  // MAX_FAILURES attempts per window ever reach verifyPassword. Undone below if the login succeeds.
  await recordFailure(db, keys, now);
  if (await isLockedOut(db, keys, now, MAX_FAILURES + 1)) return c.json({ error: "too_many_attempts" }, 429);

  const user = await db
    .prepare(
      `SELECT u.id AS id, u.password_hash AS hash, u.workspace_id AS workspaceId, w.kind AS kind, w.expires_at AS wsExpiresAt
       FROM users u JOIN workspaces w ON w.id = u.workspace_id WHERE u.username = ?`,
    )
    .bind(username)
    .first<{ id: number; hash: string; workspaceId: number; kind: "owner" | "demo"; wsExpiresAt: string | null }>();

  const ok = await verifyPassword(password, user?.hash ?? DUMMY_HASH);
  const wsExpires = user?.wsExpiresAt ? new Date(user.wsExpiresAt) : null;
  if (!user || !ok || (wsExpires && wsExpires <= now)) return c.json(invalidLogin, 401);

  await forgetAttempt(db, keys, now);

  // A fresh id on every login (no session fixation); drop any session the browser already had.
  const old = sessionId(c);
  if (old) await deleteSession(db, old);

  const ownerExpiry = new Date(now.getTime() + OWNER_SESSION_MS);
  const expiresAt = wsExpires && wsExpires < ownerExpiry ? wsExpires : ownerExpiry;
  const rawId = await createSession(db, user.workspaceId, user.id, expiresAt);
  c.header("Set-Cookie", sessionCookie(rawId, expiresAt));
  return c.json({ workspace: { kind: user.kind, expiresAt: expiresAt.toISOString() } });
});

// "Try the demo": one fresh sandbox workspace per click, deleted after DEMO_TTL_MS.
auth.post("/demo", async (c) => {
  const db = c.env.DB;
  const now = new Date();
  const ip = clientIp(c.req.raw);

  // Count this start BEFORE checking, so parallel requests each see their own row. A refused start removes its row
  // again: no demo was made, and retrying must not push the end of the wait further out.
  await recordDemoStart(db, ip, now);
  const refuse = async (error: "demo_rate_limited" | "demo_busy", status: 429 | 503) => {
    await forgetAttempt(db, [`demo:${ip}`], now);
    return c.json({ error }, status);
  };
  if ((await demoStartsFromIp(db, ip, now)) > DEMO_MAX_PER_IP) return refuse("demo_rate_limited", 429);
  if ((await activeDemoCount(db, now)) >= DEMO_MAX_ACTIVE) return refuse("demo_busy", 503);

  const expiresAt = new Date(now.getTime() + DEMO_TTL_MS);
  let workspaceId: number | undefined;
  let rawId: string;
  try {
    workspaceId = await createDemoWorkspace(db, now);
    rawId = await createSession(db, workspaceId, null, expiresAt);
  } catch (e) {
    console.error("demo creation failed", e);
    // createDemoWorkspace cleans up after itself; a workspace built before a session failure is removed here.
    if (workspaceId !== undefined) await deleteDemoWorkspace(db, workspaceId);
    return c.json({ error: "server_error" }, 500);
  }
  c.header("Set-Cookie", sessionCookie(rawId, expiresAt));
  return c.json({ workspace: { kind: "demo", expiresAt: expiresAt.toISOString() } });
});

auth.post("/logout", async (c) => {
  const raw = sessionId(c);
  if (raw) await deleteSession(c.env.DB, raw);
  c.header("Set-Cookie", clearSessionCookie());
  return c.body(null, 204);
});

auth.get("/me", async (c) => {
  const s = await currentSession(c);
  if (!s) return c.json({ error: "unauthorized" }, 401);
  const w = await c.env.DB.prepare("SELECT name FROM workspaces WHERE id = ?").bind(s.workspaceId).first<{ name: string }>();
  if (!w) return c.json({ error: "unauthorized" }, 401);
  return c.json({ workspace: { kind: s.kind, name: w.name, expiresAt: s.expiresAt } });
});
