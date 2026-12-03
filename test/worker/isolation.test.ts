import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { OnboardingContent, PlacementInput, StudentViewDto, TemplateDto } from "../../src/shared/types";
import {
  addChecklistItem, createPlacement, deleteChecklistItem, deletePlacement, getPlacement, listPlacements,
  regenerateToken, revokeLink, updateChecklistItem, updatePlacement,
} from "../../src/worker/db/placements";
import {
  completeStep, getAdminProgress, getCompletedStepsByPlacement, getQuestionCounts, recordAnswer,
} from "../../src/worker/db/progress";
import { getTemplate, saveTemplate } from "../../src/worker/db/template";
import { app } from "../../src/worker/index";
import { resolvePlacementId } from "../../src/worker/routes/student";
import { loginAs } from "./auth-helper";

const db = env.DB;
const now = new Date("2026-02-01T10:00:00Z");
const BASE = "https://onboardly.example.com";
const assets = { fetch: async () => new Response("spa") };
const prodEnv = { ...env, ASSETS: assets };

const input = (name: string): PlacementInput => ({
  studentName: name, studentEmail: `${name}@example.com`, startDate: "2026-01-12", endDate: "2099-03-20",
  project: "P", learningGoals: "G", studentInfo: "I", school: "S", programme: "Prog",
});

const content = (prefix: string): OnboardingContent => ({
  categories: [{
    id: `${prefix}c`, title: `${prefix} cat`, steps: [{
      id: `${prefix}s`, title: `${prefix} step`, body: "b", questions: [
        { id: `${prefix}q`, type: "choice", prompt: `${prefix} prompt`, options: [{ id: `${prefix}a`, text: "A" }, { id: `${prefix}b`, text: "B" }], correctOptionId: `${prefix}a`, explanation: "e" },
      ],
    }],
  }],
});

const template = (company: string, prefix: string, checklist: string[]): TemplateDto => ({
  companyName: company, companyInfo: "", companyWebsite: "", resources: [],
  contactName: "", contactEmail: "", contactPhone: "", locationType: "onsite", address: "", schedule: "",
  firstDayInfo: "", glossary: "", faq: [],
  checklist: checklist.map((label) => ({ label, description: "" })),
  onboarding: content(prefix),
});

const n = async (sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).first<{ n: number }>())!.n;

let p1: number; let p2: number; let t1: string; let t2: string;

beforeEach(async () => {
  await db.prepare("DELETE FROM placements").run();
  await db.prepare("DELETE FROM workspaces WHERE id <> 1").run();
  await db.prepare("DELETE FROM template_checklist_items").run();
  await db.prepare("INSERT INTO workspaces (id, kind, name) VALUES (2, 'demo', 'Demo')").run();
  await db.prepare("INSERT INTO template (workspace_id) VALUES (2)").run();
  await saveTemplate(db, 1, template("Owner Co", "w1", ["owner item"]));
  await saveTemplate(db, 2, template("Demo Co", "w2", ["demo item"]));
  ({ placement: { id: p1 }, token: t1 } = await createPlacement(db, 1, input("anna")));
  ({ placement: { id: p2 }, token: t2 } = await createPlacement(db, 2, input("bertil")));
});

describe("template", () => {
  it("each workspace reads and saves only its own template and checklist", async () => {
    expect((await getTemplate(db, 1)).companyName).toBe("Owner Co");
    expect((await getTemplate(db, 2)).companyName).toBe("Demo Co");
    expect((await getTemplate(db, 2)).checklist.map((c) => c.label)).toEqual(["demo item"]);
    await saveTemplate(db, 1, template("Owner Co 2", "w1", ["a", "b"]));
    expect((await getTemplate(db, 2)).companyName).toBe("Demo Co");
    expect((await getTemplate(db, 2)).checklist.map((c) => c.label)).toEqual(["demo item"]);
    expect((await getTemplate(db, 1)).checklist).toHaveLength(2);
  });

  it("createPlacement prefills from its own workspace's template and checklist", async () => {
    expect((await getPlacement(db, 2, p2))!.companyName).toBe("Demo Co");
    expect((await getPlacement(db, 2, p2))!.checklist.map((c) => c.label)).toEqual(["demo item"]);
    expect((await getPlacement(db, 1, p1))!.checklist.map((c) => c.label)).toEqual(["owner item"]);
  });
});

describe("placements", () => {
  it("list shows only own placements, with own step totals", async () => {
    expect((await listPlacements(db, 1)).map((p) => p.id)).toEqual([p1]);
    expect((await listPlacements(db, 2)).map((p) => p.id)).toEqual([p2]);
  });

  it("an id from another workspace behaves like an unknown id", async () => {
    expect(await getPlacement(db, 1, p2)).toBeNull();
    expect(await getPlacement(db, 2, p1)).toBeNull();
    const merged = { ...(await getPlacement(db, 2, p2))!, studentName: "HACK" };
    expect(await updatePlacement(db, 1, p2, merged)).toBeNull();
    expect(await regenerateToken(db, 1, p2)).toBeNull();
    expect(await revokeLink(db, 1, p2)).toBe(false);
    expect(await deletePlacement(db, 1, p2)).toBe(false);
    const after = (await getPlacement(db, 2, p2))!;
    expect(after.studentName).toBe("bertil");
    expect(after.linkRevokedAt).toBeNull();
    expect(await resolvePlacementId(db, t2, now)).toBe(p2); // token still valid
  });

  it("the owner of a placement can still change it", async () => {
    expect(await revokeLink(db, 2, p2)).toBe(true);
    expect(await resolvePlacementId(db, t2, now)).toBeNull();
    expect(await resolvePlacementId(db, t1, now)).toBe(p1);
    expect(await deletePlacement(db, 2, p2)).toBe(true);
  });
});

describe("placement checklist", () => {
  it("add/update/delete across workspaces behave like unknown ids", async () => {
    const own = (await getPlacement(db, 2, p2))!.checklist[0]!;
    expect(await addChecklistItem(db, 1, p2, { label: "x", description: "" })).toBeNull();
    expect(await updateChecklistItem(db, 1, p2, own.id, { label: "HACK", done: true }, "a@b.c")).toBeNull();
    expect(await deleteChecklistItem(db, 1, p2, own.id)).toBe(false);
    const after = (await getPlacement(db, 2, p2))!.checklist;
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ label: "demo item", doneAt: null });
    // wrong workspace with the right ids from the other side too
    expect(await updateChecklistItem(db, 2, p1, (await getPlacement(db, 1, p1))!.checklist[0]!.id, { done: true }, "a@b.c")).toBeNull();
    expect((await updateChecklistItem(db, 2, p2, own.id, { done: true }, "a@b.c"))!.doneAt).not.toBeNull();
  });
});

describe("progress", () => {
  beforeEach(async () => {
    await recordAnswer(db, p1, "w1q", { optionId: "w1a" }, true, now);
    await completeStep(db, p1, "w1s", false, now);
    await recordAnswer(db, p2, "w2q", { optionId: "w2b" }, false, now);
    await recordAnswer(db, p2, "w1q", { optionId: "w1a" }, true, now); // same question id in both workspaces
    await completeStep(db, p2, "w2s", true, now);
  });

  it("getAdminProgress hides another workspace's placement", async () => {
    expect(await getAdminProgress(db, 1, p2)).toEqual({ answers: [], completedStepIds: [], byHandlerStepIds: [] });
    const own = await getAdminProgress(db, 2, p2);
    expect(own.answers.map((a) => a.questionId)).toEqual(["w1q", "w2q"]);
    expect(own.completedStepIds).toEqual(["w2s"]);
  });

  it("getQuestionCounts counts only own workspace", async () => {
    expect(await getQuestionCounts(db, 1)).toEqual(new Map([["w1q", { students: 1, firstTryCorrect: 1 }]]));
    const c2 = await getQuestionCounts(db, 2);
    expect([...c2.keys()].sort()).toEqual(["w1q", "w2q"]);
    expect(c2.get("w1q")).toEqual({ students: 1, firstTryCorrect: 1 });
    expect(c2.get("w2q")).toEqual({ students: 1, firstTryCorrect: 0 });
  });

  it("getCompletedStepsByPlacement counts only own workspace", async () => {
    expect(await getCompletedStepsByPlacement(db, 1)).toEqual(new Map([[p1, ["w1s"]]]));
    expect(await getCompletedStepsByPlacement(db, 2)).toEqual(new Map([[p2, ["w2s"]]]));
  });

  it("list step counts use own template and own completions", async () => {
    expect((await listPlacements(db, 2))[0]).toMatchObject({ stepsDone: 1, stepsTotal: 1 });
    expect((await getPlacement(db, 1, p1))).toMatchObject({ stepsDone: 1, stepsTotal: 1 });
  });
});

describe("admin routes are scoped to the session's workspace", () => {
  let auth: Record<string, string>;
  beforeEach(async () => {
    auth = await loginAs(1);
  });
  const admin = (method: string, path: string, body?: unknown, headers = auth) =>
    app.request(`${BASE}/api/admin${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }, prodEnv);

  it("workspace 2 placements are 404 and absent from the list and stats", async () => {
    expect((await admin("GET", `/placements/${p2}`)).status).toBe(404);
    expect((await admin("DELETE", `/placements/${p2}`)).status).toBe(404);
    expect((await admin("GET", `/placements/${p2}/onboarding`)).status).toBe(404);
    expect((await admin("POST", `/placements/${p2}/steps/w2s/complete`)).status).toBe(404);
    expect((await (await admin("GET", "/placements")).json() as { id: number }[]).map((p) => p.id)).toEqual([p1]);
    expect((await (await admin("GET", "/question-stats")).json() as { questionId: string }[]).map((q) => q.questionId)).toEqual(["w1q"]);
  });

  it("a workspace 2 id gives the same 404 as an unknown id on every placement route", async () => {
    const ws2Item = (await getPlacement(db, 2, p2))!.checklist[0]!.id;
    const unknown = 999999;
    const cases: [string, (id: number) => string, unknown?][] = [
      ["GET", (id) => `/placements/${id}`],
      ["PATCH", (id) => `/placements/${id}`, { school: "Hacked" }],
      ["POST", (id) => `/placements/${id}/regenerate-link`],
      ["POST", (id) => `/placements/${id}/revoke-link`],
      ["POST", (id) => `/placements/${id}/checklist`, { label: "Injected", description: "" }],
      ["PATCH", (id) => `/placements/${id}/checklist/${ws2Item}`, { done: true }],
      ["DELETE", (id) => `/placements/${id}/checklist/${ws2Item}`],
    ];
    for (const [method, path, body] of cases) {
      const foreign = await admin(method, path(p2), body);
      const missing = await admin(method, path(unknown), body);
      expect([method, path(p2), foreign.status]).toEqual([method, path(p2), 404]);
      expect(await foreign.json()).toEqual(await missing.json());
      expect(missing.status).toBe(404);
    }
    // Workspace 2's data is untouched and its link still works.
    const after = (await getPlacement(db, 2, p2))!;
    expect(after.school).toBe("S");
    expect(after.linkRevokedAt).toBeNull();
    expect(after.checklist.map((c) => [c.label, c.doneAt])).toEqual([["demo item", null]]);
    expect(await resolvePlacementId(db, t2, now)).toBe(p2);
  });

  it("a workspace 2 session sees only workspace 2", async () => {
    const auth2 = await loginAs(2);
    expect((await (await admin("GET", "/placements", undefined, auth2)).json() as { id: number }[]).map((p) => p.id)).toEqual([p2]);
    expect((await admin("GET", `/placements/${p1}`, undefined, auth2)).status).toBe(404);
    expect(((await (await admin("GET", "/template", undefined, auth2)).json()) as TemplateDto).companyName).toBe("Demo Co");
  });
});

describe("student side reads the placement's own workspace", () => {
  const student = (token: string, path = "", method = "GET", body?: unknown) =>
    app.request(`${BASE}/api/student/${token}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }, prodEnv);

  it("view shows the workspace's company and onboarding", async () => {
    const v2 = (await (await student(t2)).json()) as StudentViewDto;
    expect(v2.company.name).toBe("Demo Co");
    expect(v2.onboarding.categories[0]!.title).toBe("w2 cat");
    expect(v2.internship.checklist.map((c) => c.label)).toEqual(["demo item"]);
    const v1 = (await (await student(t1)).json()) as StudentViewDto;
    expect(v1.company.name).toBe("Owner Co");
    expect(v1.onboarding.categories[0]!.title).toBe("w1 cat");
  });

  it("answers and completion are graded against the workspace's own template", async () => {
    expect((await student(t2, "/answers", "POST", { questionId: "w1q", answer: { optionId: "w1a" } })).status).toBe(400);
    const ok = await student(t2, "/answers", "POST", { questionId: "w2q", answer: { optionId: "w2a" } });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { correct: boolean }).correct).toBe(true);
    expect((await student(t2, "/steps/w1s/complete", "POST")).status).toBe(404);
    expect((await student(t2, "/steps/w2s/complete", "POST")).status).toBe(204);
    expect((await student(t1, "/steps/w2s/complete", "POST")).status).toBe(404);
  });
});

describe("workspace_id is always set", () => {
  it("no NULL workspace_id after the main flows", async () => {
    await saveTemplate(db, 1, template("Owner Co", "w1", ["x", "y"]));
    const own = (await getPlacement(db, 1, p1))!;
    await addChecklistItem(db, 1, p1, { label: "extra", description: "" });
    await updatePlacement(db, 1, p1, { ...own, school: "New" });
    await recordAnswer(db, p1, "w1q", { optionId: "w1a" }, true, now);
    await completeStep(db, p1, "w1s", false, now);
    await createPlacement(db, 1, input("carl"));
    expect(await n("SELECT COUNT(*) AS n FROM placements WHERE workspace_id IS NULL")).toBe(0);
    expect(await n("SELECT COUNT(*) AS n FROM template_checklist_items WHERE workspace_id IS NULL")).toBe(0);
  });
});
