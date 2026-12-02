import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { PlacementDto, PlacementInput, StudentViewDto } from "../../src/shared/types";
import app from "../../src/worker/index";
import { findPlacementByToken } from "../../src/worker/routes/student";

const assets = { fetch: async () => new Response("<!doctype html><title>spa</title>", { headers: { "Content-Type": "text/html" } }) };
const devEnv = { ...env, ENVIRONMENT: "development", DEV_ACCESS_EMAIL: "handler@example.com", ASSETS: assets };
// Explicitly production: must not depend on a local .dev.vars file.
const prodEnv = { ...env, ENVIRONMENT: "production", DEV_ACCESS_EMAIL: undefined, ASSETS: assets };

const admin = (method: string, path: string, body?: unknown) =>
  app.request(
    `https://onboardly.example.com/api/admin${path}`,
    { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
    devEnv,
  );
const student = (token: string) => app.request(`https://onboardly.example.com/api/student/${token}`, {}, prodEnv);

const input = (over: Partial<PlacementInput> = {}): PlacementInput => ({
  studentName: "Maja", studentEmail: "secret-maja@example.com",
  startDate: "2026-01-12", endDate: "2099-03-20",
  project: "Proj", learningGoals: "Goals", studentInfo: "Info",
  school: "Chas Academy", programme: "Fullstack JavaScript",
  ...over,
});

async function create(over: Partial<PlacementInput> = {}) {
  const res = await admin("POST", "/placements", input(over));
  const { placement, link } = (await res.json()) as { placement: PlacementDto; link: string };
  return { placement, token: link.split("/s/")[1]! };
}

const NEUTRAL = '{"error":"link_invalid"}';

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM placements").run();
  await admin("PUT", "/template", {
    companyName: "Acme", companyInfo: "", companyWebsite: "", resources: [], contactName: "", contactEmail: "",
    contactPhone: "", locationType: "onsite", address: "", schedule: "", supervisorInfo: "", preboardingInfo: "",
    firstDayInfo: "", firstWeekInfo: "", ongoingInfo: "", glossary: "", faq: [],
    checklist: [{ label: "One", description: "" }],
  });
});

describe("GET /api/student/:token", () => {
  it("valid token → 200 without studentEmail, linkRevokedAt, id and doneBy", async () => {
    const { placement, token } = await create();
    await admin("PATCH", `/placements/${placement.id}/checklist/${placement.checklist[0]!.id}`, { done: true });
    const res = await student(token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StudentViewDto;
    expect(body.studentName).toBe("Maja");
    expect(body.school).toBe("Chas Academy");
    expect(body.programme).toBe("Fullstack JavaScript");
    expect(body.companyName).toBe("Acme");
    expect(body.checklist[0]!.doneAt).not.toBeNull();
    const raw = JSON.stringify(body);
    for (const leaked of ["studentEmail", "secret-maja", "linkRevokedAt", "doneBy", "handler@example.com", "token_hash"]) {
      expect(raw).not.toContain(leaked);
    }
    expect(body).not.toHaveProperty("id");
  });

  it("sets no-store, no-referrer and noindex headers on success and on errors", async () => {
    const { token } = await create();
    for (const res of [await student(token), await student("unknown")]) {
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    }
  });

  it("unknown, revoked and expired tokens give byte-identical 404", async () => {
    const revoked = await create();
    await admin("POST", `/placements/${revoked.placement.id}/revoke-link`);
    const expired = await create({ startDate: "2020-01-01", endDate: "2020-02-01" });
    const old = await create();
    await admin("POST", `/placements/${old.placement.id}/regenerate-link`);

    const responses = await Promise.all(
      ["does-not-exist", revoked.token, expired.token, old.token, "x".repeat(5000)].map(student),
    );
    for (const res of responses) {
      expect(res.status).toBe(404);
      expect(await res.text()).toBe(NEUTRAL);
      expect(res.headers.get("Content-Type")).toContain("application/json");
    }
  });

  it("cannot reach admin data through /api/student", async () => {
    const { placement } = await create();
    for (const p of [`/api/student/${placement.id}`, "/api/student/placements", "/api/student/admin/placements", "/api/student/template"]) {
      const res = await app.request(`https://onboardly.example.com${p}`, {}, prodEnv);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain("Maja");
    }
  });
});

describe("findPlacementByToken expiry (UTC day, end date + 7 days)", () => {
  it("works through end date + 7 days, fails from + 8 days", async () => {
    const { token } = await create({ startDate: "2026-03-01", endDate: "2026-03-20" });
    const at = (iso: string) => findPlacementByToken(env.DB, token, new Date(iso));
    expect(await at("2026-03-20T12:00:00Z")).not.toBeNull();
    expect(await at("2026-03-27T23:59:59Z")).not.toBeNull(); // + 7 days: last working moment
    expect(await at("2026-03-28T00:00:00Z")).toBeNull(); // + 8 days
    expect(await at("2026-04-15T00:00:00Z")).toBeNull();
  });

  it("handles month and year boundaries", async () => {
    const { token } = await create({ startDate: "2026-12-01", endDate: "2026-12-28" });
    const at = (iso: string) => findPlacementByToken(env.DB, token, new Date(iso));
    expect(await at("2027-01-04T23:59:59Z")).not.toBeNull();
    expect(await at("2027-01-05T00:00:00Z")).toBeNull();
  });
});

describe("/s/:token routing", () => {
  it("serves the SPA with the privacy headers", async () => {
    const res = await app.request("https://onboardly.example.com/s/abc123", {}, prodEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("spa");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
  });
});

describe("/admin/* routing", () => {
  it("requires Access for the admin SPA pages (401 without JWT)", async () => {
    const res = await app.request("https://onboardly.example.com/admin/students", {}, prodEnv);
    expect(res.status).toBe(401);
  });

  it("serves the SPA for an authenticated handler", async () => {
    const res = await app.request("https://onboardly.example.com/admin/students", {}, devEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("spa");
  });
});
