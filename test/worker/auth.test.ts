import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../../src/worker/auth/password";
import {
  clearSessionCookie, createSession, deleteSession, readSession, readSessionCookie, sessionCookie,
} from "../../src/worker/auth/session";
import { clientIp, isLockedOut, recordFailure } from "../../src/worker/auth/limits";

const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60000);

it("hash then verify succeeds, wrong password fails", async () => {
  const h = await hashPassword("hemligt");
  expect(await verifyPassword("hemligt", h)).toBe(true);
  expect(await verifyPassword("fel", h)).toBe(false);
});

it("stored hash uses pbkdf2-sha256$100000$", async () => {
  const h = await hashPassword("x");
  expect(h.startsWith("pbkdf2-sha256$100000$")).toBe(true);
  expect(h.split("$")).toHaveLength(4);
});

it("malformed stored hash returns false", async () => {
  for (const s of ["", "garbage", "pbkdf2-sha256$100000$abc", "md5$1$a$b", "pbkdf2-sha256$abc$AAAA$AAAA",
    "pbkdf2-sha256$100000$%%%$%%%", "pbkdf2-sha256$0$AAAA$AAAA", "pbkdf2-sha256$100000$AAAA$AAAA"]) {
    expect(await verifyPassword("x", s)).toBe(false);
  }
});

it("session round-trip, expired session is null, session of expired demo workspace is null", async () => {
  const now = new Date("2026-12-03T10:00:00.000Z");
  const raw = await createSession(env.DB, 1, null, addMin(now, 60));
  expect(raw).not.toContain("=");
  const stored = await env.DB.prepare("SELECT id_hash FROM sessions").first<{ id_hash: string }>();
  expect(stored?.id_hash).not.toBe(raw);
  expect(await readSession(env.DB, raw, now)).toEqual({
    workspaceId: 1, userId: null, kind: "owner", expiresAt: addMin(now, 60).toISOString(),
  });
  expect(await readSession(env.DB, "unknown", now)).toBeNull();
  expect(await readSession(env.DB, raw, addMin(now, 60))).toBeNull();

  const ws = await env.DB.prepare(
    "INSERT INTO workspaces (kind, name, expires_at) VALUES ('demo', 'Demo', ?)",
  ).bind(addMin(now, 30).toISOString()).run();
  const demo = await createSession(env.DB, ws.meta.last_row_id, null, addMin(now, 120));
  expect((await readSession(env.DB, demo, now))?.kind).toBe("demo");
  expect(await readSession(env.DB, demo, addMin(now, 30))).toBeNull();

  await deleteSession(env.DB, raw);
  expect(await readSession(env.DB, raw, now)).toBeNull();
});

it("cookie has HttpOnly, Secure, SameSite=Strict, Path=/", () => {
  const c = sessionCookie("abc", new Date(Date.now() + 3600_000));
  for (const a of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/", "Expires=", "Max-Age="]) expect(c).toContain(a);
  expect(clearSessionCookie()).toContain("Max-Age=0");
  expect(readSessionCookie("a=1; onboardly_session=abc; b=2")).toBe("abc");
  expect(readSessionCookie("a=1")).toBeNull();
  expect(readSessionCookie(undefined)).toBeNull();
});

it("5 failures lock the key for 15 minutes, older failures do not count", async () => {
  const t0 = new Date("2026-12-03T10:00:00.000Z");
  for (let i = 0; i < 4; i++) await recordFailure(env.DB, ["ip:1", "user:a"], t0);
  expect(await isLockedOut(env.DB, ["ip:1"], t0)).toBe(false);
  await recordFailure(env.DB, ["ip:1"], t0);
  expect(await isLockedOut(env.DB, ["ip:1"], t0)).toBe(true);
  expect(await isLockedOut(env.DB, ["user:a", "ip:1"], t0)).toBe(true);
  expect(await isLockedOut(env.DB, ["user:a"], t0)).toBe(false);
  expect(await isLockedOut(env.DB, ["ip:1"], addMin(t0, 16))).toBe(false);

  expect(clientIp(new Request("http://x", { headers: { "CF-Connecting-IP": "1.2.3.4" } }))).toBe("1.2.3.4");
  expect(clientIp(new Request("http://x"))).toBe("local");
});
