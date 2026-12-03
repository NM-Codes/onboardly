import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import app from "../../src/worker/index";
import { validateOnboarding } from "../../src/worker/onboardingValidation";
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
  firstDayInfo: "Day one",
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
  onboarding: { categories: [] },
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

  it("PUT no longer accepts or returns the four phase fields", async () => {
    const t = full();
    const withOld = { ...t, supervisorInfo: "x", preboardingInfo: "x", firstWeekInfo: "x", ongoingInfo: "x" };
    const put = await call("PUT", withOld);
    expect(put.status).toBe(200);
    const body = (await put.json()) as Record<string, unknown>;
    for (const k of ["supervisorInfo", "preboardingInfo", "firstWeekInfo", "ongoingInfo"]) expect(k in body).toBe(false);
    const { supervisorInfo: _a, preboardingInfo: _b, firstWeekInfo: _c, ongoingInfo: _d, ...without } = withOld;
    expect((await call("PUT", without)).status).toBe(200);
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

describe("onboarding content", () => {
  const rich = {
    categories: [
      {
        id: "c1",
        title: "Start",
        steps: [
          {
            id: "s1",
            title: "Step",
            body: "Body",
            questions: [
              {
                id: "q1", type: "choice", prompt: "Pick", correctOptionId: "q1-a", explanation: "Because",
                options: [{ id: "q1-a", text: "A" }, { id: "q1-b", text: "B" }],
              },
              { id: "q2", type: "text", prompt: "Reflect" },
              {
                id: "q3", type: "match", prompt: "Match", explanation: "",
                pairs: [{ id: "q3-1", left: "L1", right: "R1", rightId: "k9x2" }, { id: "q3-2", left: "L2", right: "R2", rightId: "m3q7" }],
              },
              {
                id: "q4", type: "order", prompt: "Order", explanation: "",
                items: [{ id: "q4-1", text: "First" }, { id: "q4-2", text: "Second" }, { id: "q4-3", text: "Third" }],
              },
            ],
          },
        ],
      },
    ],
  } as TemplateDto["onboarding"];

  it("GET returns an empty onboarding by default", async () => {
    const t = (await (await call("GET")).json()) as TemplateDto;
    expect(t.onboarding).toEqual({ categories: [] });
  });

  it("PUT then GET round-trips an onboarding with all four question types", async () => {
    const t = full({ onboarding: rich });
    const put = await call("PUT", t);
    expect(put.status).toBe(200);
    expect(((await put.json()) as TemplateDto).onboarding).toEqual(rich);
    expect(((await (await call("GET")).json()) as TemplateDto).onboarding).toEqual(rich);
  });

  it("PUT with an invalid onboarding returns 400 validation_failed and saves nothing", async () => {
    await call("PUT", full());
    const bad = { ...full({ companyName: "Changed" }), onboarding: { categories: "nope" } };
    const res = await call("PUT", bad);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.error).toBe("validation_failed");
    expect(body.message).toBe(validateOnboarding(bad.onboarding));
    const got = (await (await call("GET")).json()) as TemplateDto;
    expect(got.companyName).toBe("Acme AB");
    expect(got.onboarding).toEqual({ categories: [] });
  });

  it("PUT with onboarding content over 1,000,000 characters returns 400 and saves nothing", async () => {
    await call("PUT", full());
    const big = {
      categories: Array.from({ length: 5 }, (_, c) => ({
        id: `c${c}`,
        title: `Cat ${c}`,
        steps: Array.from({ length: 22 }, (_, i) => ({ id: `s${c}-${i}`, title: `Step ${i}`, body: "x".repeat(10_000), questions: [] })),
      })),
    } as TemplateDto["onboarding"];
    const res = await call("PUT", full({ companyName: "Changed", onboarding: big }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string; message: string };
    expect(body.message).toBe("Onboarding content is too large");
    const got = (await (await call("GET")).json()) as TemplateDto;
    expect(got.companyName).toBe("Acme AB");
  });

  it("PUT without onboarding returns 400", async () => {
    const { onboarding: _o, ...rest } = full();
    expect((await call("PUT", rest)).status).toBe(400);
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
