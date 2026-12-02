import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import app from "../../src/worker/index";
import type { TemplateDto } from "../../src/shared/types";

const devEnv = { ...env, ENVIRONMENT: "development", DEV_ACCESS_EMAIL: "handler@example.com" };
// Explicitly production: must not depend on a local .dev.vars file.
const prodEnv = { ...env, ENVIRONMENT: "production", DEV_ACCESS_EMAIL: undefined };
const call = (method: string, body?: unknown, e: object = devEnv) =>
  app.request(
    "/api/admin/template",
    { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
    e,
  );

const full = (over: Partial<TemplateDto> = {}): TemplateDto => ({
  companyName: "Acme AB",
  companyInfo: "We build things.\nLine two <b>not html</b>",
  companyWebsite: "https://acme.example.com",
  resources: [
    { kind: "link", title: "Handbook", description: "Read first", url: "https://acme.example.com/handbook" },
    { kind: "document", title: "NDA", description: "", url: "http://acme.example.com/nda.pdf" },
  ],
  contactName: "Sam Supervisor",
  contactEmail: "sam@acme.example.com",
  contactPhone: "+46 70 000 00 00",
  locationType: "hybrid",
  address: "Main St 1",
  schedule: "Mon–Fri 9–17",
  supervisorInfo: "Sam",
  preboardingInfo: "Pre",
  firstDayInfo: "Day one",
  firstWeekInfo: "Week one",
  ongoingInfo: "Ongoing",
  glossary: "Internship – workplace learning",
  faq: [
    { question: "Dress code?", answer: "Casual" },
    { question: "Lunch?", answer: "12:00" },
  ],
  checklist: [
    { label: "Sign NDA", description: "" },
    { label: "Get laptop", description: "From IT" },
    { label: "Meet team", description: "" },
  ],
  ...over,
});

describe("GET/PUT /api/admin/template", () => {
  it("GET on a fresh database returns an empty template", async () => {
    const res = await call("GET");
    expect(res.status).toBe(200);
    const t = (await res.json()) as TemplateDto;
    expect(t.resources).toEqual([]);
    expect(t.faq).toEqual([]);
    expect(t.checklist).toEqual([]);
    expect(t.companyName).toBe("");
    expect(t.locationType).toBe("onsite");
  });

  it("PUT saves and GET returns the same, order preserved", async () => {
    const t = full();
    const put = await call("PUT", t);
    expect(put.status).toBe(200);
    expect(await put.json()).toEqual(t);
    expect(await (await call("GET")).json()).toEqual(t);
  });

  it("PUT replaces checklist items (shorter list, new order)", async () => {
    const t = full({ checklist: [{ label: "B", description: "" }, { label: "A", description: "" }] });
    await call("PUT", t);
    const got = (await (await call("GET")).json()) as TemplateDto;
    expect(got.checklist.map((c) => c.label)).toEqual(["B", "A"]);
    expect(await env.DB.prepare("SELECT COUNT(*) n FROM template_checklist_items").first()).toEqual({ n: 2 });
  });

  it("PUT with an empty checklist works", async () => {
    expect((await call("PUT", full({ checklist: [] }))).status).toBe(200);
    expect(((await (await call("GET")).json()) as TemplateDto).checklist).toEqual([]);
  });

  it("rejects javascript: in companyWebsite and resource URLs with 400", async () => {
    expect((await call("PUT", full({ companyWebsite: "javascript:alert(1)" }))).status).toBe(400);
    const bad = full({ resources: [{ kind: "link", title: "x", description: "", url: "javascript:alert(1)" }] });
    expect((await call("PUT", bad)).status).toBe(400);
    const data = full({ resources: [{ kind: "link", title: "x", description: "", url: "data:text/html,hi" }] });
    expect((await call("PUT", data)).status).toBe(400);
  });

  it("an empty companyWebsite is allowed", async () => {
    expect((await call("PUT", full({ companyWebsite: "" }))).status).toBe(200);
  });

  it("rejects invalid shapes with 400 (bad locationType, non-string, bad JSON, missing label)", async () => {
    expect((await call("PUT", { ...full(), locationType: "moon" })).status).toBe(400);
    expect((await call("PUT", { ...full(), companyName: 5 })).status).toBe(400);
    expect((await call("PUT", full({ checklist: [{ label: "", description: "" }] }))).status).toBe(400);
    expect((await call("PUT", full({ faq: [{ question: "q" } as never] }))).status).toBe(400);
    const res = await app.request("/api/admin/template", { method: "PUT", body: "{nope", headers: { "Content-Type": "application/json" } }, devEnv);
    expect(res.status).toBe(400);
  });

  it("a rejected PUT leaves the stored template unchanged", async () => {
    const t = full();
    await call("PUT", t);
    await call("PUT", full({ companyName: "Changed", companyWebsite: "javascript:alert(1)" }));
    expect(((await (await call("GET")).json()) as TemplateDto).companyName).toBe("Acme AB");
  });
});

describe("auth", () => {
  it("all /api/admin/* without JWT → 401 (production env)", async () => {
    for (const [m, p] of [["GET", "/api/admin/template"], ["PUT", "/api/admin/template"], ["GET", "/api/admin/nothing"]]) {
      const res = await app.request(p!, { method: m }, prodEnv);
      expect(res.status).toBe(401);
    }
  });
});
