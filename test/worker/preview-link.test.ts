import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createSession, SESSION_COOKIE } from "../../src/worker/auth/session";
import { createDemoWorkspace } from "../../src/worker/demo/createDemo";
import { listPlacements } from "../../src/worker/db/placements";
import { app } from "../../src/worker/index";
import { BASE, loginAs } from "./auth-helper";

const db = env.DB;
const assets = { fetch: async () => new Response("spa") };
const testEnv = { ...env, ASSETS: assets };

async function demo() {
  const ws = await createDemoWorkspace(db, new Date());
  const raw = await createSession(db, ws, null, new Date(Date.now() + 60 * 60 * 1000));
  const headers = { Cookie: `${SESSION_COOKIE}=${raw}`, Origin: BASE, "Content-Type": "application/json" };
  const [first] = await listPlacements(db, ws);
  return { ws, headers, id: first!.id };
}
const preview = (id: number | string, headers: Record<string, string>) =>
  app.request(`${BASE}/api/admin/placements/${id}/preview-link`, { method: "POST", headers }, testEnv);
const student = (link: string) => app.request(`${BASE}/api/student/${link.split("/s/")[1]}`, {}, testEnv);

describe("POST /api/admin/placements/:id/preview-link", () => {
  it("demo gets a working link that opens the student view", async () => {
    const { headers, id } = await demo();
    const res = await preview(id, headers);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { link: string; email?: unknown };
    expect(body.link).toMatch(new RegExp(`^${BASE}/s/[A-Za-z0-9_-]+$`));
    expect(body.email).toBeUndefined();
    expect((await student(body.link)).status).toBe(200);
  });

  it("old link stops working", async () => {
    const { headers, id } = await demo();
    const a = ((await (await preview(id, headers)).json()) as { link: string }).link;
    const b = ((await (await preview(id, headers)).json()) as { link: string }).link;
    expect(a).not.toBe(b);
    expect((await student(a)).status).toBe(404);
    expect((await student(b)).status).toBe(200);
  });

  it("owner → 403 demo_only", async () => {
    const owner = await loginAs(1);
    const res = await preview(1, owner);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "demo_only" });
  });

  it("foreign id → 404", async () => {
    const a = await demo();
    const b = await demo();
    expect((await preview(b.id, a.headers)).status).toBe(404);
    expect((await preview(99999999, a.headers)).status).toBe(404);
    expect((await preview("abc", a.headers)).status).toBe(404);
  });

  it("no session → 401", async () => {
    expect((await preview(1, { Origin: BASE })).status).toBe(401);
  });

  it("bad Origin → 403", async () => {
    const { headers, id } = await demo();
    expect((await preview(id, { ...headers, Origin: "https://evil.example.com" })).status).toBe(403);
  });
});
