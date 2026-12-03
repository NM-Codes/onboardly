import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { PlacementInput } from "../../src/shared/types";
import { cleanup } from "../../src/worker/cleanup";
import { createDemoWorkspace } from "../../src/worker/demo/createDemo";
import { createPlacement } from "../../src/worker/db/placements";
import worker, { app } from "../../src/worker/index";
import { BASE } from "./auth-helper";

const db = env.DB;
const assets = { fetch: async () => new Response("spa") };
const count = async (sql: string, ...b: unknown[]) =>
  (await db.prepare(sql).bind(...b).first<{ n: number }>())!.n;
const expire = (id: number, at: string) => db.prepare("UPDATE workspaces SET expires_at = ? WHERE id = ?").bind(at, id).run();
const hours = (now: Date, h: number) => new Date(now.getTime() + h * 3600_000);
const input: PlacementInput = {
  studentName: "Gone Soon", studentEmail: "gone@example.com", startDate: "2020-01-01", endDate: "2099-01-01",
  project: "", learningGoals: "", studentInfo: "", school: "", programme: "",
};

describe("cleanup", () => {
  it("deletes expired demo with all content", async () => {
    const now = new Date();
    const id = await createDemoWorkspace(db, hours(now, -25));
    expect(await count("SELECT COUNT(*) n FROM placements WHERE workspace_id = ?", id)).toBeGreaterThan(0);
    const r = await cleanup(db, now);
    expect(r.workspaces).toBeGreaterThanOrEqual(1);
    for (const t of ["workspaces WHERE id", "placements WHERE workspace_id", "template WHERE workspace_id", "template_checklist_items WHERE workspace_id"]) {
      expect(await count(`SELECT COUNT(*) n FROM ${t} = ?`, id)).toBe(0);
    }
    expect(await count("SELECT COUNT(*) n FROM step_answers WHERE placement_id NOT IN (SELECT id FROM placements)")).toBe(0);
  });

  it("keeps unexpired demo and the owner workspace", async () => {
    const now = new Date();
    const id = await createDemoWorkspace(db, now);
    await cleanup(db, now);
    expect(await count("SELECT COUNT(*) n FROM workspaces WHERE id = ?", id)).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM workspaces WHERE kind = 'owner'")).toBeGreaterThanOrEqual(1);
  });

  it("cleanup never deletes the owner workspace", async () => {
    const now = new Date();
    const owner = await db.prepare("INSERT INTO workspaces (kind, name, created_at, expires_at) VALUES ('owner', 'o', ?, ?) RETURNING id")
      .bind(now.toISOString(), hours(now, -48).toISOString()).first<{ id: number }>();
    await db.prepare("UPDATE workspaces SET expires_at = ? WHERE kind = 'owner'").bind(hours(now, -48).toISOString()).run();
    await cleanup(db, now);
    expect(await count("SELECT COUNT(*) n FROM workspaces WHERE id = ?", owner!.id)).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM workspaces WHERE kind = 'owner'")).toBeGreaterThanOrEqual(2);
  });

  it("removes old sessions, login attempts and email log, keeps recent ones", async () => {
    const now = new Date();
    const ws = await createDemoWorkspace(db, now);
    const ins = (h: string, e: number) =>
      db.prepare("INSERT INTO sessions (id_hash, workspace_id, expires_at) VALUES (?, ?, ?)").bind(h, ws, hours(now, e).toISOString()).run();
    await ins("old-sess", -1);
    await ins("new-sess", 1);
    const at = (h: number) => hours(now, h).toISOString();
    await db.batch([
      db.prepare("INSERT INTO login_attempts (key, at) VALUES ('ip:x', ?), ('ip:x', ?), ('demo:x', ?)").bind(at(-25), at(-1), at(-30)),
      db.prepare("INSERT INTO email_log (workspace_id, at, ok) VALUES (?, ?, 1), (?, ?, 1)").bind(ws, at(-49), ws, at(-47)),
    ]);
    await cleanup(db, now);
    expect(await count("SELECT COUNT(*) n FROM sessions WHERE id_hash IN ('old-sess','new-sess')")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM sessions WHERE id_hash = 'new-sess'")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM login_attempts WHERE key IN ('ip:x','demo:x')")).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM email_log WHERE workspace_id = ?", ws)).toBe(1);
  });

  it("student link of a deleted demo → 404 link_invalid", async () => {
    const now = new Date();
    const ws = await createDemoWorkspace(db, now);
    const { token } = await createPlacement(db, ws, input);
    const url = `${BASE}/api/student/${token}`;
    expect((await app.request(url, {}, { ...env, ASSETS: assets })).status).toBe(200);
    await expire(ws, hours(now, -1).toISOString());
    await cleanup(db, now);
    const res = await app.request(url, {}, { ...env, ASSETS: assets });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "link_invalid" });
  });

  it("scheduled handler calls cleanup", async () => {
    const now = new Date();
    const id = await createDemoWorkspace(db, hours(now, -25));
    const pending: Promise<unknown>[] = [];
    await worker.scheduled!(
      { scheduledTime: now.getTime(), cron: "0 * * * *", noRetry() {} } as ScheduledController,
      env,
      { waitUntil: (p: Promise<unknown>) => void pending.push(p), passThroughOnException() {} } as unknown as ExecutionContext,
    );
    expect(pending).toHaveLength(1);
    await Promise.all(pending);
    expect(await count("SELECT COUNT(*) n FROM workspaces WHERE id = ?", id)).toBe(0);
  });
});
