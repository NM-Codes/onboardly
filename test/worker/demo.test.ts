import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { MAX_TRIES, stepIsReady } from "../../src/shared/steps";
import { SESSION_COOKIE } from "../../src/worker/auth/session";
import { createDemoWorkspace } from "../../src/worker/demo/createDemo";
import { sampleStudents, sampleTemplate } from "../../src/worker/demo/sample";
import { getAdminProgress, getNotes, getStudentProgress } from "../../src/worker/db/progress";
import { listPlacements } from "../../src/worker/db/placements";
import { getTemplate } from "../../src/worker/db/template";
import { app } from "../../src/worker/index";
import { BASE } from "./auth-helper";

const db = env.DB;
const assets = { fetch: async () => new Response("<!doctype html><title>spa</title>", { headers: { "Content-Type": "text/html" } }) };
const testEnv = { ...env, ASSETS: assets };

let ipSeq = 0;
const freshIp = () => `203.0.113.${++ipSeq}`;

const startDemo = (ip: string, e: Record<string, unknown> = testEnv) =>
  app.request(`${BASE}/api/auth/demo`, { method: "POST", headers: { Origin: BASE, "CF-Connecting-IP": ip } }, e);

/**
 * Wraps a D1 database: counts every query round trip the way Workers counts them
 * (prepare().run/first/all/raw = 1, db.batch = 1 regardless of size) and can make chosen SQL fail.
 */
function countingDb(real: D1Database, failOn?: RegExp) {
  const counter = { queries: 0 };
  const unwrap = new WeakMap<object, D1PreparedStatement>();
  const sqlOf = new WeakMap<object, string>();
  const wrapStmt = (stmt: D1PreparedStatement, sql: string): D1PreparedStatement => {
    const proxy: D1PreparedStatement = new Proxy(stmt, {
      get(t, prop) {
        if (prop === "bind") return (...a: unknown[]) => wrapStmt(t.bind(...a), sql);
        if (prop === "run" || prop === "first" || prop === "all" || prop === "raw") {
          return (...a: unknown[]) => {
            counter.queries++;
            if (failOn?.test(sql)) return Promise.reject(new Error("injected failure"));
            return (t as any)[prop](...a);
          };
        }
        return (t as any)[prop];
      },
    });
    unwrap.set(proxy, stmt);
    sqlOf.set(proxy, sql);
    return proxy;
  };
  const db = new Proxy(real, {
    get(t, prop) {
      if (prop === "prepare") return (sql: string) => wrapStmt(t.prepare(sql), sql);
      if (prop === "batch") return (stmts: D1PreparedStatement[]) => { counter.queries++; if (failOn && stmts.some((x) => failOn.test(sqlOf.get(x) ?? ""))) return Promise.reject(new Error("injected failure")); return t.batch(stmts.map((x) => unwrap.get(x) ?? x)); };
      return (t as any)[prop];
    },
  });
  return { db: db as D1Database, counter };
}

describe("createDemoWorkspace", () => {
  it("demo has the sample onboarding and 3 students with progress", async () => {
    const now = new Date();
    const ws = await createDemoWorkspace(db, now);

    const row = await db.prepare("SELECT kind, expires_at FROM workspaces WHERE id = ?").bind(ws).first<{ kind: string; expires_at: string }>();
    expect(row!.kind).toBe("demo");
    expect(row!.expires_at).toBe(new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString());

    const t = await getTemplate(db, ws);
    expect(t).toEqual(sampleTemplate);
    expect(t.onboarding.categories).toHaveLength(4);

    const placements = await listPlacements(db, ws);
    expect(placements).toHaveLength(3);
    expect(placements.every((p) => p.studentEmail.endsWith("@example.com"))).toBe(true);
    const byName = Object.fromEntries(placements.map((p) => [p.studentName, p]));
    expect(byName["Maja Berg"]!.stepsDone).toBe(8);
    expect(byName["Omar Haddad"]!.stepsDone).toBe(3);
    expect(byName["Elin Strand"]!.stepsDone).toBe(0);
    expect(byName["Elin Strand"]!.checklist).toHaveLength(6);

    const omar = byName["Omar Haddad"]!;
    expect(await getNotes(db, omar.id)).toBe(sampleStudents[1]!.note);
    const elin = byName["Elin Strand"]!;
    expect((await getAdminProgress(db, ws, elin.id)).answers).toHaveLength(0);

    // Link tokens are only stored hashed, never as the raw value.
    const hashes = await db.prepare("SELECT token_hash FROM placements WHERE workspace_id = ?").bind(ws).all<{ token_hash: string }>();
    expect(hashes.results.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash))).toBe(true);
  });

  it("demo students' answers pass the real grading (one shows triesUsedUp)", async () => {
    const ws = await createDemoWorkspace(db, new Date());
    const maja = (await listPlacements(db, ws)).find((p) => p.studentName === "Maja Berg")!;
    const { answers, completedStepIds } = await getAdminProgress(db, ws, maja.id);
    expect(completedStepIds).toHaveLength(8);

    const byQ = Object.fromEntries(answers.map((a) => [a.questionId, a]));
    // Free text answered.
    expect(byQ["q-role-2"]!.answer).toHaveProperty("text");
    // 3 wrong tries: used up, never correct.
    expect(byQ["q-conf-1"]).toMatchObject({ attempts: MAX_TRIES, correct: false });
    // Everything else is correct on the first try.
    for (const [id, a] of Object.entries(byQ)) {
      if (id === "q-conf-1") continue;
      expect([id, a.correct, a.attempts]).toEqual([id, true, 1]);
    }
    expect(answers).toHaveLength(8);
  });

  it("every step the demo marks complete is ready under stepIsReady", async () => {
    const ws = await createDemoWorkspace(db, new Date());
    const steps = sampleTemplate.onboarding.categories.flatMap((c) => c.steps);
    for (const p of await listPlacements(db, ws)) {
      const progress = await getStudentProgress(db, p.id);
      for (const id of progress.completedStepIds) {
        expect([p.studentName, id, stepIsReady(steps.find((s) => s.id === id)!.questions, progress.questions)]).toEqual([p.studentName, id, true]);
      }
    }
  });

  it("two demos do not see each other", async () => {
    const a = await createDemoWorkspace(db, new Date());
    const b = await createDemoWorkspace(db, new Date());
    const [pa, pb] = [await listPlacements(db, a), await listPlacements(db, b)];
    expect(pa).toHaveLength(3);
    expect(pb).toHaveLength(3);
    const ids = new Set([...pa, ...pb].map((p) => p.id));
    expect(ids.size).toBe(6);
    expect((await getAdminProgress(db, b, pa[0]!.id)).answers).toHaveLength(0);
  });
});

describe("POST /api/auth/demo", () => {
  it("creates a demo session that reaches only its own workspace", async () => {
    const res = await startDemo(freshIp());
    expect(res.status).toBe(200);
    const body = (await res.json()) as { workspace: { kind: string; expiresAt: string } };
    expect(body.workspace.kind).toBe("demo");
    expect(Math.abs(new Date(body.workspace.expiresAt).getTime() - (Date.now() + 24 * 3600 * 1000))).toBeLessThan(5000);
    const cookie = res.headers.get("Set-Cookie")!.split(";")[0]!;
    expect(cookie.startsWith(`${SESSION_COOKIE}=`)).toBe(true);
    expect(res.headers.get("Cache-Control")).toBe("no-store");

    const list = await app.request(`${BASE}/api/admin/placements`, { headers: { Cookie: cookie } }, testEnv);
    expect(list.status).toBe(200);
    const students = (await list.json()) as { studentName: string }[];
    expect(students.map((s) => s.studentName).sort()).toEqual(sampleStudents.map((s) => s.studentName).sort());
  });

  it("stays within the Workers Free query limit (<= 25 D1 queries for the whole request)", async () => {
    const { db: counted, counter } = countingDb(db);
    const res = await startDemo(freshIp(), { ...testEnv, DB: counted });
    expect(res.status).toBe(200);
    console.log(`demo start used ${counter.queries} D1 queries`);
    expect(counter.queries).toBeLessThanOrEqual(25);
  });

  it("a session failure removes the half-built workspace and returns JSON 500", async () => {
    const before = (await db.prepare("SELECT COUNT(*) AS n FROM workspaces WHERE kind = 'demo'").first<{ n: number }>())!.n;
    const { db: failing } = countingDb(db, /INSERT INTO sessions/);
    const res = await startDemo(freshIp(), { ...testEnv, DB: failing });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "server_error" });
    expect(res.headers.get("Set-Cookie")).toBeNull();
    const after = (await db.prepare("SELECT COUNT(*) AS n FROM workspaces WHERE kind = 'demo'").first<{ n: number }>())!.n;
    expect(after).toBe(before);
  });

  it("a failure while building the demo leaves no workspace behind and rethrows the original error", async () => {
    const count = async () => (await db.prepare("SELECT COUNT(*) AS n FROM workspaces WHERE kind = 'demo'").first<{ n: number }>())!.n;
    const before = await count();
    const { db: failing } = countingDb(db, /INSERT INTO step_answers/);
    await expect(createDemoWorkspace(failing, new Date())).rejects.toThrow("injected failure");
    expect(await count()).toBe(before);

    // If the cleanup fails too, the ORIGINAL error still surfaces (expires_at + cron are the backstop).
    const { db: both } = countingDb(db, /INSERT INTO step_answers|DELETE FROM workspaces/);
    await expect(createDemoWorkspace(both, new Date())).rejects.toThrow("injected failure");
    expect(await count()).toBe(before + 1);
    await db.prepare("DELETE FROM workspaces WHERE kind = 'demo' AND id > (SELECT MAX(id) - 1 FROM workspaces)").run();
  });

  it("needs a matching Origin", async () => {
    const res = await app.request(`${BASE}/api/auth/demo`, { method: "POST", headers: { "CF-Connecting-IP": freshIp() } }, testEnv);
    expect(res.status).toBe(403);
  });

  it("6th demo from same IP within an hour → 429", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await startDemo(ip)).status).toBe(200);
    const res = await startDemo(ip);
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "demo_rate_limited" });
    expect(res.headers.get("Set-Cookie")).toBeNull();
    // Another IP is unaffected.
    expect((await startDemo(freshIp())).status).toBe(200);
  });

  it("a refused start is not counted, so retrying does not push the wait further out", async () => {
    const ip = freshIp();
    for (let i = 0; i < 5; i++) expect((await startDemo(ip)).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await startDemo(ip)).status).toBe(429);
    const rows = await db.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ?").bind(`demo:${ip}`).first<{ n: number }>();
    expect(rows!.n).toBe(5);
  });

  it("an old start (over an hour ago) does not count", async () => {
    const ip = freshIp();
    const old = new Date(Date.now() - 61 * 60 * 1000).toISOString();
    for (let i = 0; i < 5; i++) await db.prepare("INSERT INTO login_attempts (key, at) VALUES (?, ?)").bind(`demo:${ip}`, old).run();
    expect((await startDemo(ip)).status).toBe(200);
  });

  it("301st active demo → 503", async () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    const have = (await db.prepare("SELECT COUNT(*) AS n FROM workspaces WHERE kind = 'demo' AND expires_at > ?").bind(new Date().toISOString()).first<{ n: number }>())!.n;
    const stmts = Array.from({ length: 300 - have }, (_, i) =>
      db.prepare("INSERT INTO workspaces (kind, name, expires_at) VALUES ('demo', ?, ?)").bind(`filler-${i}`, future),
    );
    for (let i = 0; i < stmts.length; i += 50) await db.batch(stmts.slice(i, i + 50));
    const res = await startDemo(freshIp());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "demo_busy" });
    await db.prepare("DELETE FROM workspaces WHERE name LIKE 'filler-%'").run();
    // Expired demos do not count towards the cap.
    expect((await startDemo(freshIp())).status).toBe(200);
  });
});
