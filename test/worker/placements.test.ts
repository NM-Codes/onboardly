import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { PlacementDto, PlacementInput, TemplateDto } from "../../src/shared/types";
import { app } from "../../src/worker/index";
import { hashToken } from "../../src/worker/token";
import { BASE, loginAs } from "./auth-helper";

let auth: Record<string, string>;
beforeEach(async () => {
  auth = await loginAs(1, { username: `handler-${crypto.randomUUID()}` });
});
const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = auth) =>
  app.request(
    `${BASE}/api/admin${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    env,
  );
const json = async <T>(res: Response) => (await res.json()) as T;

const input = (over: Partial<PlacementInput> = {}): PlacementInput => ({
  studentName: "Maja Lindqvist",
  studentEmail: "maja@example.com",
  startDate: "2026-01-12",
  endDate: "2026-03-20",
  project: "Build a thing",
  learningGoals: "Learn things",
  studentInfo: "Likes cats",
  school: "Chas Academy",
  programme: "Fullstack JavaScript",
  ...over,
});

const template = (over: Partial<TemplateDto> = {}): TemplateDto => ({
  companyName: "Acme AB", companyInfo: "Info", companyWebsite: "https://acme.example.com",
  resources: [{ kind: "link", title: "Handbook", description: "", url: "https://acme.example.com/h" }],
  contactName: "Sam", contactEmail: "sam@acme.example.com", contactPhone: "123",
  locationType: "remote", address: "", schedule: "9-17",
  firstDayInfo: "d", 
  glossary: "g", faq: [{ question: "Q?", answer: "A" }],
  checklist: [{ label: "One", description: "d1" }, { label: "Two", description: "" }],
  onboarding: { categories: [] },
  ...over,
});

const create = async (i: PlacementInput = input()) => {
  const res = await call("POST", "/placements", i);
  expect(res.status).toBe(201);
  return json<{ placement: PlacementDto; link: string }>(res);
};

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM placements").run();
  await call("PUT", "/template", template());
});

describe("create", () => {
  it("copies template fields and checklist, returns a link", async () => {
    const { placement, link } = await create();
    expect(placement.companyName).toBe("Acme AB");
    expect(placement.locationType).toBe("remote");
    expect(placement.faq).toEqual([{ question: "Q?", answer: "A" }]);
    expect(placement.studentName).toBe("Maja Lindqvist");
    expect(placement.school).toBe("Chas Academy");
    expect(placement.programme).toBe("Fullstack JavaScript");
    expect(placement.checklist.map((c) => [c.label, c.position, c.doneAt, c.doneBy])).toEqual([
      ["One", 0, null, null],
      ["Two", 1, null, null],
    ]);
    expect(link).toMatch(/^https:\/\/onboardly\.example\.com\/s\/[A-Za-z0-9_-]{22}$/);
    const token = link.split("/s/")[1]!;
    const row = await env.DB.prepare("SELECT token_hash FROM placements WHERE id = ?").bind(placement.id).first<{ token_hash: string }>();
    expect(row?.token_hash).toBe(await hashToken(token));
    expect(JSON.stringify(placement)).not.toContain(token);
  });

  it("createPlacement prefills contact, place, address, schedule and first day from the template", async () => {
    await call("PUT", "/template", template({
      contactName: "Sam", contactEmail: "sam@acme.example.com", contactPhone: "123",
      locationType: "hybrid", address: "Main St 1", schedule: "Mon 9-17", firstDayInfo: "Come at 9",
    }));
    const { placement } = await create();
    expect(placement).toMatchObject({
      contactName: "Sam", contactEmail: "sam@acme.example.com", contactPhone: "123",
      locationType: "hybrid", address: "Main St 1", schedule: "Mon 9-17", firstDayInfo: "Come at 9",
    });
    expect("supervisorInfo" in placement).toBe(false);
  });

  it("later template changes do not affect an existing placement", async () => {
    const { placement } = await create();
    await call("PUT", "/template", template({ companyName: "Changed", checklist: [] }));
    const got = await json<PlacementDto>(await call("GET", `/placements/${placement.id}`));
    expect(got.companyName).toBe("Acme AB");
    expect(got.checklist).toHaveLength(2);
  });

  it("works with an empty template (no checklist items)", async () => {
    await call("PUT", "/template", template({ checklist: [] }));
    const { placement } = await create();
    expect(placement.checklist).toEqual([]);
  });

  it("rejects endDate < startDate, bad dates and missing name with 400; same day is OK", async () => {
    expect((await call("POST", "/placements", input({ startDate: "2026-03-20", endDate: "2026-01-12" }))).status).toBe(400);
    expect((await call("POST", "/placements", input({ startDate: "2026-02-30" }))).status).toBe(400);
    expect((await call("POST", "/placements", input({ startDate: "12/01/2026" }))).status).toBe(400);
    expect((await call("POST", "/placements", input({ studentName: " " }))).status).toBe(400);
    const { school: _s, ...noSchool } = input();
    expect((await call("POST", "/placements", noSchool)).status).toBe(400);
    expect((await call("POST", "/placements", input({ programme: "x".repeat(5000) }))).status).toBe(400);
    expect((await call("POST", "/placements", input({ startDate: "2026-01-12", endDate: "2026-01-12" }))).status).toBe(201);
    expect((await env.DB.prepare("SELECT COUNT(*) n FROM placements").first<{ n: number }>())?.n).toBe(1);
  });
});

describe("list/get/update/delete", () => {
  it("lists placements with checklists; get returns 404 for unknown or invalid id", async () => {
    await create(input({ studentName: "A" }));
    await create(input({ studentName: "B" }));
    const list = await json<PlacementDto[]>(await call("GET", "/placements"));
    expect(list.map((p) => p.studentName).sort()).toEqual(["A", "B"]);
    expect(list.every((p) => p.checklist.length === 2)).toBe(true);
    expect((await call("GET", "/placements/99999")).status).toBe(404);
    expect((await call("GET", "/placements/abc")).status).toBe(404);
  });

  it("PATCH updates given fields only and validates the merged result", async () => {
    const { placement } = await create();
    const res = await call("PATCH", `/placements/${placement.id}`, { project: "New project", endDate: "2026-04-01" });
    expect(res.status).toBe(200);
    const got = await json<PlacementDto>(res);
    expect(got.project).toBe("New project");
    expect(got.endDate).toBe("2026-04-01");
    expect(got.studentName).toBe("Maja Lindqvist");
    expect((await call("PATCH", `/placements/${placement.id}`, { endDate: "2025-01-01" })).status).toBe(400);
    expect((await call("PATCH", `/placements/${placement.id}`, { companyWebsite: "javascript:alert(1)" })).status).toBe(400);
    expect((await call("PATCH", "/placements/99999", { project: "x" })).status).toBe(404);
  });

  it("DELETE removes the placement and its checklist items", async () => {
    const { placement } = await create();
    expect((await call("DELETE", `/placements/${placement.id}`)).status).toBe(204);
    expect((await call("GET", `/placements/${placement.id}`)).status).toBe(404);
    expect((await env.DB.prepare("SELECT COUNT(*) n FROM checklist_items").first<{ n: number }>())?.n).toBe(0);
    expect((await call("DELETE", `/placements/${placement.id}`)).status).toBe(404);
  });
});

describe("links", () => {
  const hashExists = async (token: string) =>
    !!(await env.DB.prepare("SELECT 1 FROM placements WHERE token_hash = ?").bind(await hashToken(token)).first());

  it("regenerate-link gives a new link and the old token no longer matches", async () => {
    const { placement, link } = await create();
    const old = link.split("/s/")[1]!;
    const res = await call("POST", `/placements/${placement.id}/regenerate-link`);
    expect(res.status).toBe(200);
    const next = (await json<{ link: string }>(res)).link.split("/s/")[1]!;
    expect(next).not.toBe(old);
    expect(await hashExists(old)).toBe(false);
    expect(await hashExists(next)).toBe(true);
    expect((await call("POST", "/placements/99999/regenerate-link")).status).toBe(404);
  });

  it("revoke-link sets linkRevokedAt; regenerating re-enables the link", async () => {
    const { placement } = await create();
    expect((await call("POST", `/placements/${placement.id}/revoke-link`)).status).toBe(204);
    expect((await json<PlacementDto>(await call("GET", `/placements/${placement.id}`))).linkRevokedAt).not.toBeNull();
    await call("POST", `/placements/${placement.id}/regenerate-link`);
    expect((await json<PlacementDto>(await call("GET", `/placements/${placement.id}`))).linkRevokedAt).toBeNull();
    expect((await call("POST", "/placements/99999/revoke-link")).status).toBe(404);
  });
});

describe("checklist", () => {
  it("ticking stores doneBy from the logged-in username and doneAt; unticking clears both", async () => {
    const username = `Handler-${crypto.randomUUID().slice(0, 8)}`;
    auth = await loginAs(1, { username });
    const { placement } = await create();
    const item = placement.checklist[0]!;
    const url = `/placements/${placement.id}/checklist/${item.id}`;
    const done = await json<{ doneAt: string | null; doneBy: string | null }>(await call("PATCH", url, { done: true }));
    expect(done.doneBy).toBe(username);
    expect(done.doneAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const undone = await json<{ doneAt: string | null; doneBy: string | null }>(await call("PATCH", url, { done: false }));
    expect(undone.doneAt).toBeNull();
    expect(undone.doneBy).toBeNull();
  });

  it("edits label/description, adds and deletes items; items are scoped to their placement", async () => {
    const a = (await create()).placement;
    const b = (await create(input({ studentName: "B" }))).placement;
    const item = a.checklist[0]!;
    const patched = await json<{ label: string; description: string }>(
      await call("PATCH", `/placements/${a.id}/checklist/${item.id}`, { label: "Renamed", description: "New" }),
    );
    expect(patched).toMatchObject({ label: "Renamed", description: "New" });

    const added = await call("POST", `/placements/${a.id}/checklist`, { label: "Three", description: "" });
    expect(added.status).toBe(201);
    expect((await json<{ position: number }>(added)).position).toBe(2);
    expect((await call("POST", `/placements/${a.id}/checklist`, { label: "", description: "" })).status).toBe(400);

    // item of A through B's path -> 404, and A's item is untouched
    expect((await call("PATCH", `/placements/${b.id}/checklist/${item.id}`, { done: true })).status).toBe(404);
    expect((await call("DELETE", `/placements/${b.id}/checklist/${item.id}`)).status).toBe(404);
    expect((await call("DELETE", `/placements/${a.id}/checklist/${item.id}`)).status).toBe(204);
    expect((await json<PlacementDto>(await call("GET", `/placements/${a.id}`))).checklist).toHaveLength(2);
  });

  it("rejects an invalid done value with 400", async () => {
    const { placement } = await create();
    expect((await call("PATCH", `/placements/${placement.id}/checklist/${placement.checklist[0]!.id}`, { done: "yes" })).status).toBe(400);
  });
});

describe("auth", () => {
  it("placement routes without a session → 401", async () => {
    for (const [m, p] of [["GET", "/placements"], ["POST", "/placements"], ["DELETE", "/placements/1"], ["POST", "/placements/1/regenerate-link"]]) {
      expect((await call(m!, p!, undefined, { Origin: BASE })).status).toBe(401);
    }
  });
});
