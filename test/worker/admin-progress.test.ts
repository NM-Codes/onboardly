import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type {
  AdminOnboardingDto, OnboardingContent, PlacementDto, PlacementInput, QuestionStat, StudentViewDto, TemplateDto,
} from "../../src/shared/types";
import app from "../../src/worker/index";

const assets = { fetch: async () => new Response("<!doctype html><title>spa</title>") };
const devEnv = { ...env, ENVIRONMENT: "development", DEV_ACCESS_EMAIL: "handler@example.com", ASSETS: assets };
const prodEnv = { ...env, ENVIRONMENT: "production", DEV_ACCESS_EMAIL: undefined, ASSETS: assets };
const BASE = "https://onboardly.example.com";

const call = (e: object, method: string, path: string, body?: unknown) =>
  app.request(
    `${BASE}${path}`,
    { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
    e,
  );
const admin = (method: string, path: string, body?: unknown) => call(devEnv, method, `/api/admin${path}`, body);
const student = (token: string, method: string, path: string, body?: unknown) =>
  call(prodEnv, method, `/api/student/${token}${path}`, body);
const answer = (token: string, questionId: string, a: unknown) => student(token, "POST", "/answers", { questionId, answer: a });

const input: PlacementInput = {
  studentName: "Maja", studentEmail: "maja@example.com", startDate: "2026-01-12", endDate: "2099-03-20",
  project: "P", learningGoals: "G", studentInfo: "I", school: "S", programme: "Pr",
};

async function create(name = "Maja") {
  const res = await admin("POST", "/placements", { ...input, studentName: name });
  const { placement, link } = (await res.json()) as { placement: PlacementDto; link: string };
  return { placement, token: link.split("/s/")[1]! };
}

const onboarding = (): OnboardingContent => ({
  categories: [
    {
      id: "c1", title: "Welcome", steps: [
        {
          id: "s1", title: "Who", body: "B", questions: [
            { id: "q1", type: "choice", prompt: "Pick B", options: [{ id: "o1", text: "A" }, { id: "o2", text: "B" }], correctOptionId: "o2", explanation: "E" },
            { id: "q2", type: "text", prompt: "Say hi" },
          ],
        },
        { id: "s2", title: "Read", body: "B", questions: [] },
        { id: "s3", title: "Last", body: "B", questions: [] },
      ],
    },
  ],
});
const template = (o = onboarding()): TemplateDto => ({
  companyName: "Acme", companyInfo: "", companyWebsite: "", resources: [], contactName: "Sam", contactEmail: "sam@acme.example",
  contactPhone: "", locationType: "onsite", address: "", schedule: "", supervisorInfo: "", preboardingInfo: "", firstDayInfo: "",
  firstWeekInfo: "", ongoingInfo: "", glossary: "", faq: [], checklist: [], onboarding: o,
});
const putTemplate = async (t: TemplateDto) => expect((await admin("PUT", "/template", t)).status).toBe(200);
const onboardingOf = async (id: number) => (await (await admin("GET", `/placements/${id}/onboarding`)).json()) as AdminOnboardingDto;

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM placements").run();
  await putTemplate(template());
});

describe("GET /api/admin/placements/:id/onboarding", () => {
  it("returns answers incl. attempts, triesUsedUp and first-try flag", async () => {
    const { placement, token } = await create();
    await answer(token, "q1", { optionId: "o2" }); // correct first try
    await answer(token, "q2", { text: "Hello" });
    const d = await onboardingOf(placement.id);
    expect(d.answers).toEqual([
      { questionId: "q1", stepId: "s1", stepTitle: "Who", type: "choice", prompt: "Pick B", attempts: 1, correct: true, triesUsedUp: false, firstTryCorrect: true, answer: { optionId: "o2" } },
      { questionId: "q2", stepId: "s1", stepTitle: "Who", type: "text", prompt: "Say hi", attempts: 1, correct: true, triesUsedUp: false, firstTryCorrect: null, answer: { text: "Hello" } },
    ]);
    expect(d.notes).toBe("");
    expect(d.completedStepIds).toEqual([]);
    expect(d.byHandlerStepIds).toEqual([]);
  });

  it("marks a question as triesUsedUp after 3 wrong tries and not first-try correct", async () => {
    const { placement, token } = await create();
    for (let i = 0; i < 3; i++) await answer(token, "q1", { optionId: "o1" });
    const q1 = (await onboardingOf(placement.id)).answers.find((a) => a.questionId === "q1")!;
    expect(q1).toMatchObject({ attempts: 3, correct: false, triesUsedUp: true, firstTryCorrect: false });
  });

  it("firstTryCorrect is false when correct only on a later try", async () => {
    const { placement, token } = await create();
    await answer(token, "q1", { optionId: "o1" });
    await answer(token, "q1", { optionId: "o2" });
    expect((await onboardingOf(placement.id)).answers[0]).toMatchObject({ attempts: 2, correct: true, triesUsedUp: false, firstTryCorrect: false });
  });

  it("omits answers for questions no longer in the template", async () => {
    const { placement, token } = await create();
    await answer(token, "q1", { optionId: "o2" });
    const o = onboarding();
    o.categories[0]!.steps[0]!.questions = o.categories[0]!.steps[0]!.questions.filter((q) => q.id !== "q1");
    await putTemplate(template(o));
    expect((await onboardingOf(placement.id)).answers).toEqual([]);
  });

  it("includes notes", async () => {
    const { placement, token } = await create();
    await student(token, "PUT", "/notes", { text: "my notes" });
    expect((await onboardingOf(placement.id)).notes).toBe("my notes");
  });

  it("404 for unknown or invalid placement", async () => {
    expect((await admin("GET", "/placements/99999/onboarding")).status).toBe(404);
    expect((await admin("GET", "/placements/abc/onboarding")).status).toBe(404);
  });
});

describe("POST /api/admin/placements/:id/steps/:stepId/complete", () => {
  it("unlocks the next step for the student and is marked by_handler", async () => {
    const { placement, token } = await create();
    // s2 is locked before s1 is done.
    expect((await student(token, "POST", "/steps/s2/complete")).status).toBe(409);
    expect((await admin("POST", `/placements/${placement.id}/steps/s1/complete`)).status).toBe(204);
    expect((await student(token, "POST", "/steps/s2/complete")).status).toBe(204);
    const d = await onboardingOf(placement.id);
    expect(d.completedStepIds).toEqual(["s1", "s2"]);
    expect(d.byHandlerStepIds).toEqual(["s1"]);
    const v = (await (await student(token, "GET", "")).json()) as StudentViewDto;
    expect(v.progress.completedStepIds).toContain("s1");
  });

  it("is idempotent", async () => {
    const { placement } = await create();
    expect((await admin("POST", `/placements/${placement.id}/steps/s1/complete`)).status).toBe(204);
    expect((await admin("POST", `/placements/${placement.id}/steps/s1/complete`)).status).toBe(204);
    expect((await onboardingOf(placement.id)).completedStepIds).toEqual(["s1"]);
  });

  it("404 for unknown step or placement", async () => {
    const { placement } = await create();
    expect((await admin("POST", `/placements/${placement.id}/steps/nope/complete`)).status).toBe(404);
    expect((await admin("POST", "/placements/99999/steps/s1/complete")).status).toBe(404);
    expect((await admin("POST", "/placements/abc/steps/s1/complete")).status).toBe(404);
  });
});

describe("GET /api/admin/question-stats", () => {
  it("counts students and first-try correct per question in the live template", async () => {
    const a = await create("A");
    const b = await create("B");
    await answer(a.token, "q1", { optionId: "o2" }); // first try
    await answer(b.token, "q1", { optionId: "o1" });
    await answer(b.token, "q1", { optionId: "o2" }); // later try
    await answer(a.token, "q2", { text: "x" });
    const res = await admin("GET", "/question-stats");
    expect(res.status).toBe(200);
    expect((await res.json()) as QuestionStat[]).toEqual([
      { questionId: "q1", stepTitle: "Who", prompt: "Pick B", students: 2, firstTryCorrect: 1 },
      { questionId: "q2", stepTitle: "Who", prompt: "Say hi", students: 1, firstTryCorrect: 0 },
    ]);
  });

  it("lists questions nobody answered with zeros, and omits removed questions", async () => {
    await create();
    const stats = (await (await admin("GET", "/question-stats")).json()) as QuestionStat[];
    expect(stats.map((s) => [s.questionId, s.students, s.firstTryCorrect])).toEqual([["q1", 0, 0], ["q2", 0, 0]]);
  });
});

describe("placements stepsDone/stepsTotal", () => {
  it("list and get include stepsDone/stepsTotal counted against the current template", async () => {
    const { placement } = await create();
    expect(placement).toMatchObject({ stepsDone: 0, stepsTotal: 3 });
    await admin("POST", `/placements/${placement.id}/steps/s1/complete`);
    await admin("POST", `/placements/${placement.id}/steps/s2/complete`);
    const list = (await (await admin("GET", "/placements")).json()) as PlacementDto[];
    expect(list.find((p) => p.id === placement.id)).toMatchObject({ stepsDone: 2, stepsTotal: 3 });
    // Removing s2 from the template: done count follows the live template.
    const o = onboarding();
    o.categories[0]!.steps = o.categories[0]!.steps.filter((s) => s.id !== "s2");
    await putTemplate(template(o));
    const got = (await (await admin("GET", `/placements/${placement.id}`)).json()) as PlacementDto;
    expect(got).toMatchObject({ stepsDone: 1, stepsTotal: 2 });
  });

  it("PATCH still works with the new fields present on the stored placement", async () => {
    const { placement } = await create();
    const res = await admin("PATCH", `/placements/${placement.id}`, { school: "New" });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ school: "New", stepsTotal: 3 });
  });
});

describe("auth", () => {
  it("all new routes require Access auth (no devEnv → 401)", async () => {
    const { placement } = await create();
    for (const [m, p] of [
      ["GET", `/api/admin/placements/${placement.id}/onboarding`],
      ["POST", `/api/admin/placements/${placement.id}/steps/s1/complete`],
      ["GET", "/api/admin/question-stats"],
    ] as const) {
      expect((await call(prodEnv, m, p)).status).toBe(401);
    }
  });
});
