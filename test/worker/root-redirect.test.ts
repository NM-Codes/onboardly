import { describe, expect, it } from "vitest";
import { app } from "../../src/worker/index";
import { BASE, loginAs } from "./auth-helper";

const testEnv = { ...(await import("cloudflare:workers")).env, ASSETS: { fetch: async () => new Response("spa") } };

describe("GET /", () => {
  it("redirects to /admin/students", async () => {
    const res = await app.request(`${BASE}/`, { redirect: "manual" }, testEnv);
    expect(res.status).toBe(302);
    expect(new URL(res.headers.get("Location")!, BASE).pathname).toBe("/admin/students");
  });

  it("without a session that continues to /login, with a session it reaches the students page", async () => {
    const anon = await app.request(`${BASE}/admin/students`, { redirect: "manual" }, testEnv);
    expect(anon.status).toBe(302);
    expect(new URL(anon.headers.get("Location")!, BASE).pathname).toBe("/login");

    const headers = await loginAs();
    const res = await app.request(`${BASE}/admin/students`, { headers, redirect: "manual" }, testEnv);
    expect(res.status).toBe(200);
  });
});
