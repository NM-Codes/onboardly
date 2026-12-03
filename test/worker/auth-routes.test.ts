import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { hashPassword } from "../../src/worker/auth/password";
import { createSession, SESSION_COOKIE } from "../../src/worker/auth/session";
import { app } from "../../src/worker/index";
import { admin } from "../../src/worker/routes/admin";
import { BASE, loginAs } from "./auth-helper";

const assets = { fetch: async () => new Response("<!doctype html><title>spa</title>", { headers: { "Content-Type": "text/html" } }) };
const testEnv = { ...env, ASSETS: assets };
const db = env.DB;

const PASSWORD = "correct horse battery staple";
let passwordHash: string;
beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

let ipSeq = 0;
/** Every test gets its own client IP so lockout counters never leak between tests. */
const freshIp = () => `198.51.100.${++ipSeq}`;

async function createUser(workspaceId = 1): Promise<string> {
  const username = `user-${crypto.randomUUID().slice(0, 8)}`;
  await db.prepare("INSERT INTO users (username, password_hash, workspace_id) VALUES (?, ?, ?)").bind(username, passwordHash, workspaceId).run();
  return username;
}

const login = (body: unknown, ip: string, extra: Record<string, string> = {}) =>
  app.request(
    `${BASE}/api/auth/login`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: BASE, "CF-Connecting-IP": ip, ...extra },
      body: typeof body === "string" ? body : JSON.stringify(body),
    },
    testEnv,
  );

const cookieFrom = (res: Response) => {
  const raw = res.headers.get("Set-Cookie") ?? "";
  return raw.split(";")[0]!; // "name=value"
};

const me = (cookie?: string) => app.request(`${BASE}/api/auth/me`, { headers: cookie ? { Cookie: cookie } : {} }, testEnv);

describe("login", () => {
  it("login ok sets cookie and /me returns workspace", async () => {
    const username = await createUser();
    const before = Date.now();
    const res = await login({ username: username.toUpperCase(), password: PASSWORD }, freshIp());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { workspace: { kind: string; expiresAt: string } };
    expect(body.workspace.kind).toBe("owner");
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    const exp = new Date(body.workspace.expiresAt).getTime();
    expect(exp).toBeGreaterThanOrEqual(before + sevenDays - 1000);
    expect(exp).toBeLessThanOrEqual(Date.now() + sevenDays + 1000);

    const setCookie = res.headers.get("Set-Cookie")!;
    expect(setCookie).toMatch(new RegExp(`^${SESSION_COOKIE}=[A-Za-z0-9_-]{43};`));
    for (const attr of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/"]) expect(setCookie).toContain(attr);
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    const m = await me(cookieFrom(res));
    expect(m.status).toBe(200);
    expect(await m.json()).toEqual({ workspace: { kind: "owner", name: "My workspace", expiresAt: body.workspace.expiresAt } });
  });

  it("wrong password and unknown user give identical 401", async () => {
    const username = await createUser();
    const wrong = await login({ username, password: "nope" }, freshIp());
    const unknown = await login({ username: "nobody-here", password: "nope" }, freshIp());
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    const a = await wrong.json();
    expect(a).toEqual({ error: "invalid_login" });
    expect(await unknown.json()).toEqual(a);
    expect(wrong.headers.get("Set-Cookie")).toBeNull();
    expect(unknown.headers.get("Set-Cookie")).toBeNull();
  });

  it("rejects oversized, missing or non-string credentials with 401 and malformed JSON with 400", async () => {
    const username = await createUser();
    const ip = freshIp();
    for (const body of [
      { username: "a".repeat(65), password: PASSWORD },
      { username, password: "a".repeat(257) },
      { username, password: 123 },
      { username: ["x"], password: PASSWORD },
      { password: PASSWORD },
      { username },
      { username: "", password: PASSWORD },
      null,
      [],
    ]) {
      const res = await login(body, ip);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "invalid_login" });
    }
    // Rejected-before-hashing input is not counted as a failed guess.
    expect((await db.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ?").bind(`ip:${ip}`).first<{ n: number }>())!.n).toBe(0);
    const bad = await login("{nope", ip);
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "invalid_json" });
    expect((await login({ username, password: PASSWORD }, ip)).status).toBe(200);
  });

  it("lockout after 5 failures returns 429, even with the right password", async () => {
    const username = await createUser();
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await login({ username, password: "wrong" }, ip)).status).toBe(401);
    const sixth = await login({ username, password: PASSWORD }, ip);
    expect(sixth.status).toBe(429);
    expect(await sixth.json()).toEqual({ error: "too_many_attempts" });
    expect(sixth.headers.get("Set-Cookie")).toBeNull();
    // Another IP is not affected by this IP's lockout.
    expect((await login({ username, password: PASSWORD }, freshIp())).status).toBe(200);
  });

  it("the per-IP key locks out across usernames", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await login({ username: `ghost-${i}`, password: "x" }, ip)).status).toBe(401);
    expect((await login({ username: await createUser(), password: PASSWORD }, ip)).status).toBe(429);
  });

  it("the username key is lowercased", async () => {
    const username = await createUser();
    const ip = freshIp();
    await login({ username: username.toUpperCase(), password: "wrong" }, ip);
    const keys = (await db.prepare("SELECT key FROM login_attempts WHERE key LIKE ? ORDER BY key").bind(`%${ip}%`).all<{ key: string }>()).results.map((r) => r.key);
    expect(keys).toEqual([`ip:${ip}`, `user:${ip}:${username.toLowerCase()}`]);
  });

  it("successful logins are not counted as failures", async () => {
    const username = await createUser();
    const ip = freshIp();
    for (let i = 0; i < 4; i++) expect((await login({ username, password: "wrong" }, ip)).status).toBe(401);
    for (let i = 0; i < 3; i++) expect((await login({ username, password: PASSWORD }, ip)).status).toBe(200);
    expect((await db.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ?").bind(`ip:${ip}`).first<{ n: number }>())!.n).toBe(4);
  });

  it("parallel bad logins: at most 5 reach password verification", async () => {
    const username = await createUser();
    const ip = freshIp();
    const results = await Promise.all(Array.from({ length: 20 }, () => login({ username, password: "wrong" }, ip)));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(5);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThanOrEqual(15);
    expect(statuses.every((s) => s === 401 || s === 429)).toBe(true);
  });

  it("a demo-workspace user's session ends with the workspace; an expired workspace cannot log in", async () => {
    await db.prepare("DELETE FROM workspaces WHERE id = 50").run();
    const wsExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    await db.prepare("INSERT INTO workspaces (id, kind, name, expires_at) VALUES (50, 'demo', 'Demo', ?)").bind(wsExpiry).run();
    const username = await createUser(50);
    const res = await login({ username, password: PASSWORD }, freshIp());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ workspace: { kind: "demo", expiresAt: wsExpiry } });

    await db.prepare("UPDATE workspaces SET expires_at = ? WHERE id = 50").bind(new Date(Date.now() - 1000).toISOString()).run();
    expect((await login({ username, password: PASSWORD }, freshIp())).status).toBe(401);
    await db.prepare("DELETE FROM workspaces WHERE id = 50").run();
  });
});

describe("logout", () => {
  it("logout invalidates the session", async () => {
    const username = await createUser();
    const cookie = cookieFrom(await login({ username, password: PASSWORD }, freshIp()));
    expect((await me(cookie)).status).toBe(200);

    const out = await app.request(`${BASE}/api/auth/logout`, { method: "POST", headers: { Cookie: cookie, Origin: BASE } }, testEnv);
    expect(out.status).toBe(204);
    const cleared = out.headers.get("Set-Cookie")!;
    expect(cleared).toContain(`${SESSION_COOKIE}=;`);
    expect(cleared).toContain("Max-Age=0");

    expect((await me(cookie)).status).toBe(401);
    expect((await app.request(`${BASE}/api/admin/placements`, { headers: { Cookie: cookie } }, testEnv)).status).toBe(401);
  });

  it("logout without a session still answers 204 and clears the cookie", async () => {
    const out = await app.request(`${BASE}/api/auth/logout`, { method: "POST", headers: { Origin: BASE } }, testEnv);
    expect(out.status).toBe(204);
    expect(out.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });
});

describe("session middleware", () => {
  it("every /api/admin route returns 401 without session", async () => {
    const routes = admin.routes.filter((r) => r.method !== "ALL");
    expect(routes.length).toBeGreaterThanOrEqual(14);
    for (const { method, path } of routes) {
      const url = `${BASE}/api/admin${path.replace(":itemId", "1").replace(":id", "1").replace(":stepId", "s1")}`;
      for (const headers of [{}, { Origin: BASE }, { Origin: BASE, Cookie: `${SESSION_COOKIE}=garbage` }] as Record<string, string>[]) {
        const res = await app.request(url, { method, headers: { "Content-Type": "application/json", ...headers }, body: method === "GET" ? undefined : "{}" }, testEnv);
        expect([method, path, res.status]).toEqual([method, path, 401]);
        expect(await res.json()).toEqual({ error: "unauthorized" });
      }
    }
  });

  it("tampered or expired cookie → 401", async () => {
    const good = await loginAs();
    const rawId = good.Cookie!.split("=")[1]!;
    const flipped = rawId.slice(0, -1) + (rawId.endsWith("A") ? "B" : "A");

    const expiredId = await createSession(db, 1, null, new Date(Date.now() - 1000));

    await db.prepare("DELETE FROM workspaces WHERE id IN (60, 61)").run();
    await db.prepare("INSERT INTO workspaces (id, kind, name, expires_at) VALUES (60, 'demo', 'Old demo', ?)").bind(new Date(Date.now() - 1000).toISOString()).run();
    const expiredWsId = await createSession(db, 60, null, new Date(Date.now() + 60_000));
    await db.prepare("INSERT INTO workspaces (id, kind, name, expires_at) VALUES (61, 'demo', 'Gone demo', ?)").bind(new Date(Date.now() + 60_000).toISOString()).run();
    const deletedWsId = await createSession(db, 61, null, new Date(Date.now() + 60_000));
    await db.prepare("DELETE FROM workspaces WHERE id = 61").run();

    for (const value of [flipped, `${rawId}x`, "", "garbage", "a".repeat(5000), expiredId, expiredWsId, deletedWsId]) {
      const cookie = `${SESSION_COOKIE}=${value}`;
      expect((await app.request(`${BASE}/api/admin/placements`, { headers: { Cookie: cookie } }, testEnv)).status).toBe(401);
      expect((await me(cookie)).status).toBe(401);
      const page = await app.request(`${BASE}/admin/students`, { headers: { Cookie: cookie } }, testEnv);
      expect(page.status).toBe(302);
      expect(page.headers.get("Location")).toBe("/login");
    }
    // The untampered cookie still works.
    expect((await app.request(`${BASE}/api/admin/placements`, { headers: { Cookie: good.Cookie! } }, testEnv)).status).toBe(200);
    await db.prepare("DELETE FROM workspaces WHERE id = 60").run();
  });

  it("POST without matching Origin → 403", async () => {
    const auth = await loginAs();
    const { Origin: _o, ...noOrigin } = auth;
    for (const headers of [noOrigin, { ...auth, Origin: "https://evil.example.com" }, { ...auth, Origin: "http://onboardly.example.com" }, { ...auth, Origin: "null" }]) {
      for (const [method, path] of [["POST", "/api/admin/placements"], ["PUT", "/api/admin/template"], ["PATCH", "/api/admin/placements/1"], ["DELETE", "/api/admin/placements/1"]] as const) {
        const res = await app.request(`${BASE}${path}`, { method, headers, body: method === "DELETE" ? undefined : "{}" }, testEnv);
        expect([method, path, res.status]).toEqual([method, path, 403]);
        expect(await res.json()).toEqual({ error: "bad_origin" });
      }
    }
    // Reads need no Origin.
    expect((await app.request(`${BASE}/api/admin/placements`, { headers: noOrigin }, testEnv)).status).toBe(200);

    const username = await createUser();
    const badLogin = await login({ username, password: PASSWORD }, freshIp(), { Origin: "https://evil.example.com" });
    expect(badLogin.status).toBe(403);
    expect(badLogin.headers.get("Set-Cookie")).toBeNull();
    const badLogout = await app.request(`${BASE}/api/auth/logout`, { method: "POST", headers: { Cookie: auth.Cookie! } }, testEnv);
    expect(badLogout.status).toBe(403);
    // The cross-origin logout did not end the session.
    expect((await app.request(`${BASE}/api/admin/placements`, { headers: noOrigin }, testEnv)).status).toBe(200);
  });

  it("POST /api/auth/login without an Origin header → 403 bad_origin", async () => {
    const username = await createUser();
    const res = await app.request(
      `${BASE}/api/auth/login`,
      { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": freshIp() }, body: JSON.stringify({ username, password: PASSWORD }) },
      testEnv,
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "bad_origin" });
    expect(res.headers.get("Set-Cookie")).toBeNull();
  });

  it("/admin/students without session redirects to /login", async () => {
    const res = await app.request(`${BASE}/admin/students`, {}, testEnv);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/login");
  });

  it("bare /admin without session redirects to /login", async () => {
    const res = await app.request(`${BASE}/admin`, {}, testEnv);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/login");
  });

  it("bare /admin with session redirects to /admin/students", async () => {
    const auth = await loginAs();
    const res = await app.request(`${BASE}/admin`, { headers: { Cookie: auth.Cookie! } }, testEnv);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/admin/students");
  });

  it("/login with session redirects to /admin/students", async () => {
    const auth = await loginAs();
    const res = await app.request(`${BASE}/login`, { headers: { Cookie: auth.Cookie! } }, testEnv);
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/admin/students");
  });

  it("/login without a session serves the SPA", async () => {
    const res = await app.request(`${BASE}/login`, {}, testEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("spa");
  });

  it("/api/auth/me without a session → 401", async () => {
    const res = await me();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthorized" });
  });
});
