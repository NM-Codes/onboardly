import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type {
  AnswerResult, OnboardingContent, PlacementDto, PlacementInput, StudentViewDto, TemplateDto,
} from "../../src/shared/types";
import { MAX_TRIES } from "../../src/shared/steps";
import { completeStep, MAX_ATTEMPTS } from "../../src/worker/db/progress";
import app from "../../src/worker/index";
import { buildStudentView, resolvePlacementId } from "../../src/worker/routes/student";

const assets = { fetch: async () => new Response("<!doctype html><title>spa</title>", { headers: { "Content-Type": "text/html" } }) };
const devEnv = { ...env, ENVIRONMENT: "development", DEV_ACCESS_EMAIL: "handler@example.com", ASSETS: assets };
// Explicitly production: must not depend on a local .dev.vars file.
const prodEnv = { ...env, ENVIRONMENT: "production", DEV_ACCESS_EMAIL: undefined, ASSETS: assets };
const BASE = "https://onboardly.example.com";

const admin = (method: string, path: string, body?: unknown) =>
  app.request(
    `${BASE}/api/admin${path}`,
    { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) },
    devEnv,
  );
const student = (token: string) => app.request(`${BASE}/api/student/${token}`, {}, prodEnv);
const send = (method: string, path: string, body?: unknown, raw?: string) =>
  app.request(
    `${BASE}/api/student/${path}`,
    { method, headers: { "Content-Type": "application/json" }, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)) },
    prodEnv,
  );
const answer = (token: string, questionId: string, a: unknown) => send("POST", `${token}/answers`, { questionId, answer: a });
const complete = (token: string, stepId: string) => send("POST", `${token}/steps/${stepId}/complete`);
const putNotes = (token: string, text: unknown) => send("PUT", `${token}/notes`, { text });
const view = async (token: string) => (await (await student(token)).json()) as StudentViewDto;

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

// c1: s1 (choice q1 + text q2), s2 (order q3 + match q4), s3 (no questions); c2: s4 (choice q5).
const onboarding = (): OnboardingContent => ({
  categories: [
    {
      id: "c1", title: "Welcome", steps: [
        {
          id: "s1", title: "Who are we?", body: "Body 1", questions: [
            { id: "q1", type: "choice", prompt: "Pick B", options: [{ id: "o1", text: "A" }, { id: "o2", text: "B" }], correctOptionId: "o2", explanation: "EXPL-Q1" },
            { id: "q2", type: "text", prompt: "Say hi" },
          ],
        },
        {
          id: "s2", title: "Order", body: "Body 2", questions: [
            { id: "q3", type: "order", prompt: "Sort", items: [{ id: "i1", text: "First" }, { id: "i2", text: "Second" }, { id: "i3", text: "Third" }], explanation: "EXPL-Q3" },
            {
              id: "q4", type: "match", prompt: "Match",
              pairs: [{ id: "p1", left: "L1", right: "RIGHT-ONE", rightId: "r1x" }, { id: "p2", left: "L2", right: "RIGHT-TWO", rightId: "r2x" }],
              explanation: "EXPL-Q4",
            },
          ],
        },
        { id: "s3", title: "Read only", body: "Just read", questions: [] },
      ],
    },
    {
      id: "c2", title: "Later", steps: [
        {
          id: "s4", title: "Last", body: "Body 4", questions: [
            { id: "q5", type: "choice", prompt: "Pick A", options: [{ id: "o3", text: "A" }, { id: "o4", text: "B" }], correctOptionId: "o3", explanation: "EXPL-Q5" },
          ],
        },
      ],
    },
  ],
});

const template = (over: Partial<TemplateDto> = {}): TemplateDto => ({
  companyName: "Acme", companyInfo: "About Acme", companyWebsite: "https://acme.example", resources: [], contactName: "Sam",
  contactEmail: "sam@acme.example", contactPhone: "", locationType: "onsite", address: "Street 1", schedule: "9-17",
  firstDayInfo: "Come at 9", glossary: "", faq: [],
  checklist: [{ label: "One", description: "" }],
  onboarding: onboarding(),
  ...over,
});
const putTemplate = async (t: TemplateDto) => expect((await admin("PUT", "/template", t)).status).toBe(200);

const count = async (table: "step_answers" | "step_completions") =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const attemptsOf = async (placementId: number, q: string) =>
  (await env.DB.prepare("SELECT attempts FROM step_answers WHERE placement_id = ? AND question_id = ?").bind(placementId, q).first<{ attempts: number }>())?.attempts;

/** Completes step s1 through the API (q1 correct, q2 answered). */
async function finishS1(token: string) {
  expect((await answer(token, "q1", { optionId: "o2" })).status).toBe(200);
  expect((await answer(token, "q2", { text: "Hello" })).status).toBe(200);
  expect((await complete(token, "s1")).status).toBe(204);
}

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM placements").run();
  await putTemplate(template());
});

describe("GET /api/student/:token", () => {
  it("GET returns company data from the live template (a template edit is visible to an existing student)", async () => {
    const { token } = await create();
    const before = await view(token);
    expect(before.company).toEqual({ name: "Acme", info: "About Acme", website: "https://acme.example", resources: [], glossary: "", faq: [] });
    expect(before.internship.contactName).toBe("Sam");
    expect(before.internship.firstDayInfo).toBe("Come at 9");

    await putTemplate(template({
      companyName: "Acme 2", companyInfo: "New info", glossary: "API: interface",
      faq: [{ question: "Q?", answer: "A." }], contactName: "Template only",
    }));
    const after = await view(token);
    expect(after.company.name).toBe("Acme 2");
    expect(after.company.info).toBe("New info");
    expect(after.company.glossary).toBe("API: interface");
    expect(after.company.faq).toEqual([{ question: "Q?", answer: "A." }]);
    // Personal data is the placement's own copy and does not follow the template.
    expect(after.internship.contactName).toBe("Sam");
  });

  it("GET returns personal data, the public onboarding, progress and notes", async () => {
    const { token } = await create();
    const v = await view(token);
    expect(v.studentName).toBe("Maja");
    expect(v.school).toBe("Chas Academy");
    expect(v.programme).toBe("Fullstack JavaScript");
    expect(v.internship.project).toBe("Proj");
    expect(v.onboarding.categories.map((c) => c.steps.map((s) => s.id))).toEqual([["s1", "s2", "s3"], ["s4"]]);
    expect(v.progress).toEqual({ questions: {}, completedStepIds: [] });
    expect(v.notes).toBe("");
  });

  it("GET never contains correctOptionId, explanation or the order of an order question", async () => {
    const { token } = await create();
    const res = await student(token);
    const raw = await res.text();
    for (const leaked of ["correctOptionId", "explanation", "EXPL-", "rightId", "\"right\""]) expect(raw).not.toContain(leaked);
    const v = JSON.parse(raw) as StudentViewDto;
    const q3 = v.onboarding.categories[0]!.steps[1]!.questions[0]!;
    expect(q3.type).toBe("order");
    if (q3.type !== "order") throw new Error("expected order");
    expect(q3.items.map((i) => i.id)).not.toEqual(["i1", "i2", "i3"]);
    const q4 = v.onboarding.categories[0]!.steps[1]!.questions[1]!;
    if (q4.type !== "match") throw new Error("expected match");
    for (const row of q4.rows) expect(Object.keys(row).sort()).toEqual(["id", "left"]);
    // Deterministic per student: the same shuffle on every request.
    expect(await (await student(token)).text()).toBe(raw);
  });

  it("GET response has no studentEmail, id, doneBy", async () => {
    const { placement, token } = await create();
    await admin("PATCH", `/placements/${placement.id}/checklist/${placement.checklist[0]!.id}`, { done: true });
    const res = await student(token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as StudentViewDto;
    expect(body.internship.checklist[0]!.doneAt).not.toBeNull();
    const raw = JSON.stringify(body);
    for (const leaked of ["studentEmail", "secret-maja", "linkRevokedAt", "doneBy", "handler@example.com", "token_hash", "tokenHash"]) {
      expect(raw).not.toContain(leaked);
    }
    expect(body).not.toHaveProperty("id");
    expect(Object.keys(body).sort()).toEqual(
      ["company", "endDate", "internship", "notes", "onboarding", "programme", "progress", "school", "startDate", "studentName"],
    );
  });

  it("reload GET shows a solution only for the exhausted question", async () => {
    const { token } = await create();
    await finishS1(token); // q1 correct, q2 answered
    for (let i = 0; i < MAX_TRIES; i++) await answer(token, "q3", { order: ["i3", "i2", "i1"] });
    await answer(token, "q4", { pairs: { p1: "r2x", p2: "r1x" } }); // wrong once, not exhausted
    const raw = await (await student(token)).text();
    const v = JSON.parse(raw) as StudentViewDto;
    expect(v.progress.questions.q3!.solution).toEqual({ order: ["i1", "i2", "i3"] });
    // The explanation comes back with the solution, so a reload shows the same as the third try did.
    expect(v.progress.questions.q3!.explanation).toBe("EXPL-Q3");
    for (const q of ["q1", "q2", "q4"]) {
      expect(v.progress.questions[q]!.solution, q).toBeNull();
      expect(v.progress.questions[q]!.explanation, q).toBe("");
    }
    // The match key (row → choice mapping) of the non-exhausted question never appears.
    expect(raw).not.toContain('"p1":"r1x"');
    expect(raw).not.toContain('"p2":"r2x"');
    for (const leaked of ["correctOptionId", "EXPL-Q1", "EXPL-Q4", "EXPL-Q5", "rightId"]) expect(raw).not.toContain(leaked);
  });

  it("buildStudentView returns null (not a throw) when the placement has vanished", async () => {
    const { placement } = await create();
    await env.DB.prepare("DELETE FROM placements WHERE id = ?").bind(placement.id).run();
    expect(await buildStudentView(env.DB, placement.id)).toBeNull();
  });

  it("cannot reach admin data through /api/student", async () => {
    const { placement } = await create();
    for (const p of [`/api/student/${placement.id}`, "/api/student/placements", "/api/student/admin/placements", "/api/student/template"]) {
      const res = await app.request(`${BASE}${p}`, {}, prodEnv);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain("Maja");
    }
  });
});

describe("POST /api/student/:token/answers", () => {
  it("POST answers: wrong choice → correct:false, attempts 1; correct → correct:true with the explanation", async () => {
    const { token } = await create();
    const wrong = await answer(token, "q1", { optionId: "o1" });
    expect(wrong.status).toBe(200);
    expect(await wrong.json()).toEqual({ correct: false, wrong: [], explanation: "", attempts: 1, attemptsLeft: 2, solution: null } satisfies AnswerResult);

    const right = await answer(token, "q1", { optionId: "o2" });
    expect(await right.json()).toEqual({ correct: true, wrong: [], explanation: "EXPL-Q1", attempts: 2, attemptsLeft: 1, solution: null } satisfies AnswerResult);

    const text = await answer(token, "q2", { text: "  Hello  " });
    expect(await text.json()).toEqual({ correct: true, wrong: [], explanation: "", attempts: 1, attemptsLeft: MAX_ATTEMPTS - 1, solution: null } satisfies AnswerResult);

    const v = await view(token);
    expect(v.progress.questions.q1).toEqual({ attempts: 2, correct: true, answer: { optionId: "o2" }, solution: null, explanation: "" });
    expect(v.progress.questions.q2).toEqual({ attempts: 1, correct: true, answer: { text: "Hello" }, solution: null, explanation: "" });
  });

  it("grades match and order and lists the wrong rows/items", async () => {
    const { token } = await create();
    await finishS1(token);
    const order = (await (await answer(token, "q3", { order: ["i2", "i1", "i3"] })).json()) as AnswerResult;
    expect(order).toEqual({ correct: false, wrong: ["i2", "i1"], explanation: "", attempts: 1, attemptsLeft: 2, solution: null });
    const match = (await (await answer(token, "q4", { pairs: { p1: "r2x", p2: "r1x" } })).json()) as AnswerResult;
    expect(match).toEqual({ correct: false, wrong: ["p1", "p2"], explanation: "", attempts: 1, attemptsLeft: 2, solution: null });
    const okMatch = (await (await answer(token, "q4", { pairs: { p1: "r1x", p2: "r2x" } })).json()) as AnswerResult;
    expect(okMatch).toEqual({ correct: true, wrong: [], explanation: "EXPL-Q4", attempts: 2, attemptsLeft: 1, solution: null });
  });

  it("POST answers on a locked step → 409 and nothing stored", async () => {
    const { placement, token } = await create();
    for (const [q, a] of [["q3", { order: ["i1", "i2", "i3"] }], ["q5", { optionId: "o3" }]] as const) {
      const res = await answer(token, q, a);
      expect(res.status).toBe(409);
      expect(await attemptsOf(placement.id, q)).toBeUndefined();
    }
    expect(await count("step_answers")).toBe(0);
  });

  it("POST answers malformed → 400 and attempts unchanged", async () => {
    const { placement, token } = await create();
    await answer(token, "q1", { optionId: "o1" });
    await answer(token, "q2", { text: "First" });
    const bad: [string, unknown][] = [
      ["unknown", { optionId: "o1" }], // unknown questionId
      ["q1", { optionId: "nope" }], // unknown optionId
      ["q1", { text: "an answer of the wrong shape" }], // text sent to a choice question
      ["q1", { optionId: "o1", extra: 1 }],
      ["q1", null],
      ["q2", { text: "   " }], // empty text
      ["q2", { text: "x".repeat(2001) }], // text > 2000
      ["q2", { optionId: "o1" }],
    ];
    for (const [q, a] of bad) {
      const res = await answer(token, q, a);
      expect(res.status, `${q} ${JSON.stringify(a)?.slice(0, 40)}`).toBe(400);
    }
    for (const raw of ["{not json", "[]", "null", '{"answer":{"optionId":"o1"}}', '{"questionId":5,"answer":{}}']) {
      expect((await send("POST", `${token}/answers`, undefined, raw)).status, raw).toBe(400);
    }
    const codeOf = async (q: string, a: unknown) => ((await (await answer(token, q, a)).json()) as { error: string }).error;
    expect(await codeOf("unknown", { optionId: "o1" })).toBe("unknown_question");
    expect(await codeOf("q1", { optionId: "nope" })).toBe("invalid_answer");
    const huge = await send("POST", `${token}/answers`, { questionId: "q2", answer: { text: "x".repeat(65_001) } });
    expect(huge.status).toBe(413);
    expect(await attemptsOf(placement.id, "q1")).toBe(1);
    expect(await attemptsOf(placement.id, "q2")).toBe(1);
    expect((await view(token)).progress.questions.q2!.answer).toEqual({ text: "First" });
    expect(await count("step_answers")).toBe(2);
  });

  it("POST answers over MAX_ATTEMPTS → 429 (free-text rewrites)", async () => {
    const { placement, token } = await create();
    await env.DB.prepare(
      "INSERT INTO step_answers (placement_id, question_id, value, attempts, correct_at, updated_at) VALUES (?, 'q2', '{\"text\":\"old\"}', ?, 'x', 'x')",
    ).bind(placement.id, MAX_ATTEMPTS).run();
    const res = await answer(token, "q2", { text: "new" });
    expect(res.status).toBe(429);
    expect(await attemptsOf(placement.id, "q2")).toBe(MAX_ATTEMPTS);
    expect((await view(token)).progress.questions.q2!.answer).toEqual({ text: "old" });
  });

  it("3 wrong tries: the 3rd response has attemptsLeft 0, the explanation and the solution; a 4th → 409 and attempts stays 3", async () => {
    const { placement, token } = await create();
    const first = (await (await answer(token, "q1", { optionId: "o1" })).json()) as AnswerResult;
    expect(first).toEqual({ correct: false, wrong: [], explanation: "", attempts: 1, attemptsLeft: 2, solution: null });
    const second = (await (await answer(token, "q1", { optionId: "o1" })).json()) as AnswerResult;
    expect(second).toEqual({ correct: false, wrong: [], explanation: "", attempts: 2, attemptsLeft: 1, solution: null });
    const third = (await (await answer(token, "q1", { optionId: "o1" })).json()) as AnswerResult;
    expect(third).toEqual({ correct: false, wrong: [], explanation: "EXPL-Q1", attempts: MAX_TRIES, attemptsLeft: 0, solution: { optionId: "o2" } });

    for (const a of [{ optionId: "o2" }, { optionId: "o1" }]) {
      const fourth = await answer(token, "q1", a);
      expect(fourth.status).toBe(409);
      expect(await fourth.json()).toEqual({ error: "tries_exhausted" });
    }
    expect(await attemptsOf(placement.id, "q1")).toBe(MAX_TRIES);
    expect((await view(token)).progress.questions.q1!.correct).toBe(false);
  });

  it("3 wrong tries on match and order reveal the full solution", async () => {
    const { token } = await create();
    await finishS1(token);
    let last: AnswerResult | undefined;
    for (let i = 0; i < MAX_TRIES; i++) last = (await (await answer(token, "q4", { pairs: { p1: "r2x", p2: "r1x" } })).json()) as AnswerResult;
    expect(last).toMatchObject({ correct: false, attemptsLeft: 0, explanation: "EXPL-Q4", solution: { pairs: { p1: "r1x", p2: "r2x" } } });
    for (let i = 0; i < MAX_TRIES; i++) last = (await (await answer(token, "q3", { order: ["i3", "i2", "i1"] })).json()) as AnswerResult;
    expect(last).toMatchObject({ correct: false, attemptsLeft: 0, explanation: "EXPL-Q3", solution: { order: ["i1", "i2", "i3"] } });
    expect((await complete(token, "s2")).status).toBe(204);
  });

  it("a wrong resubmission after a correct answer returns correct:true and attempts unchanged", async () => {
    const { placement, token } = await create();
    await answer(token, "q1", { optionId: "o2" });
    const res = (await (await answer(token, "q1", { optionId: "o1" })).json()) as AnswerResult;
    expect(res).toEqual({ correct: true, wrong: [], explanation: "EXPL-Q1", attempts: 1, attemptsLeft: MAX_TRIES - 1, solution: null });
    expect(await attemptsOf(placement.id, "q1")).toBe(1);
    expect((await view(token)).progress.questions.q1!.answer).toEqual({ optionId: "o2" });
  });

  it("a question that was answered correctly stays correct after its text changes", async () => {
    const { token } = await create();
    await answer(token, "q1", { optionId: "o2" });
    const t = onboarding();
    const q1 = t.categories[0]!.steps[0]!.questions[0]!;
    if (q1.type !== "choice") throw new Error("expected choice");
    q1.prompt = "Reworded prompt";
    q1.options = [{ id: "o1", text: "Reworded A" }, { id: "o2", text: "Reworded B" }];
    q1.correctOptionId = "o1"; // even the key changes: a registered correct answer stays correct
    await putTemplate(template({ onboarding: t }));

    expect((await view(token)).progress.questions.q1).toEqual({ attempts: 1, correct: true, answer: { optionId: "o2" }, solution: null, explanation: "" });
    // A later (now wrong) submission does not undo it.
    const again = (await (await answer(token, "q1", { optionId: "o2" })).json()) as AnswerResult;
    expect(again.correct).toBe(true);
    expect((await view(token)).progress.questions.q1!.correct).toBe(true);
  });
});

describe("POST /api/student/:token/steps/:stepId/complete", () => {
  it("complete: 409 until all gradable questions are correct and text answered; 204 then; idempotent; unlocks next step", async () => {
    const { token } = await create();
    expect((await complete(token, "s1")).status).toBe(409);
    expect((await complete(token, "s2")).status).toBe(409); // locked
    await answer(token, "q1", { optionId: "o1" });
    expect((await complete(token, "s1")).status).toBe(409); // wrong
    await answer(token, "q1", { optionId: "o2" });
    expect((await complete(token, "s1")).status).toBe(409); // text not answered
    await answer(token, "q2", { text: "Hi" });
    expect((await complete(token, "s1")).status).toBe(204);
    expect((await complete(token, "s1")).status).toBe(204);
    expect((await view(token)).progress.completedStepIds).toEqual(["s1"]);
    expect(await count("step_completions")).toBe(1);
    // s2 is unlocked now.
    expect((await answer(token, "q3", { order: ["i1", "i2", "i3"] })).status).toBe(200);
  });

  it("complete succeeds after 3 wrong tries", async () => {
    const { token } = await create();
    for (let i = 0; i < MAX_TRIES; i++) await answer(token, "q1", { optionId: "o1" });
    expect((await complete(token, "s1")).status).toBe(409); // text still unanswered
    await answer(token, "q2", { text: "Hi" });
    expect((await complete(token, "s1")).status).toBe(204);
    expect((await view(token)).progress.completedStepIds).toEqual(["s1"]);
  });

  it("complete of a step without questions → 204", async () => {
    const { placement, token } = await create();
    const now = new Date();
    await completeStep(env.DB, placement.id, "s1", false, now);
    await completeStep(env.DB, placement.id, "s2", false, now);
    const res = await complete(token, "s3");
    expect(res.status).toBe(204);
    expect((await view(token)).progress.completedStepIds).toContain("s3");
  });

  it("unknown stepId → 404 and nothing written", async () => {
    const { token } = await create();
    const res = await complete(token, "nope");
    expect(res.status).toBe(404);
    expect(await res.text()).not.toBe(NEUTRAL);
    expect(await count("step_completions")).toBe(0);
  });

  it("a completed step stays completed after its questions are removed from the template", async () => {
    const { token } = await create();
    await finishS1(token);
    const t = onboarding();
    // q1 and q2 removed, a new unanswered question added.
    t.categories[0]!.steps[0]!.questions = [{ id: "q9", type: "text", prompt: "New question" }];
    await putTemplate(template({ onboarding: t }));

    const v = await view(token);
    expect(v.progress.completedStepIds).toEqual(["s1"]);
    expect((await complete(token, "s1")).status).toBe(204);
    expect((await answer(token, "q3", { order: ["i1", "i2", "i3"] })).status).toBe(200); // s2 still unlocked
  });
});

describe("PUT /api/student/:token/notes", () => {
  it("notes: PUT saves, GET returns, > 10000 → 400", async () => {
    const { token } = await create();
    expect((await putNotes(token, "My notes\nline 2")).status).toBe(204);
    expect((await view(token)).notes).toBe("My notes\nline 2");
    expect((await putNotes(token, "x".repeat(10_000))).status).toBe(204);
    expect((await putNotes(token, "y".repeat(10_001))).status).toBe(400);
    expect((await putNotes(token, 42)).status).toBe(400);
    expect((await send("PUT", `${token}/notes`, undefined, "{bad")).status).toBe(400);
    expect((await send("PUT", `${token}/notes`, { text: "a", extra: 1 })).status).toBe(400);
    expect((await view(token)).notes).toBe("x".repeat(10_000));
  });
});

describe("link failures and isolation", () => {
  it("revoked/unknown/expired token → identical neutral 404 on GET, POST answers, POST complete and PUT notes, and nothing is written", async () => {
    const revoked = await create();
    await admin("POST", `/placements/${revoked.placement.id}/revoke-link`);
    const expired = await create({ startDate: "2020-01-01", endDate: "2020-02-01" });
    const old = await create();
    await admin("POST", `/placements/${old.placement.id}/regenerate-link`);

    const tokens = ["does-not-exist", revoked.token, expired.token, old.token, "x".repeat(5000)];
    for (const token of tokens) {
      const responses = [
        await student(token),
        await answer(token, "q1", { optionId: "o2" }),
        await answer(token, "q2", { text: "x".repeat(30_000) }),
        await complete(token, "s1"),
        await complete(token, "s3"),
        await putNotes(token, "hacked"),
      ];
      for (const res of responses) {
        expect(res.status).toBe(404);
        expect(await res.text()).toBe(NEUTRAL);
        expect(res.headers.get("Content-Type")).toContain("application/json");
      }
    }
    expect(await count("step_answers")).toBe(0);
    expect(await count("step_completions")).toBe(0);
    const notes = await env.DB.prepare("SELECT student_notes FROM placements").all<{ student_notes: string }>();
    expect(notes.results.every((r) => r.student_notes === "")).toBe(true);
  });

  it("student A's token cannot read or write student B's progress", async () => {
    const a = await create({ studentName: "Anna" });
    const b = await create({ studentName: "Bo" });
    await finishS1(a.token);
    await putNotes(a.token, "A's notes");

    const vb = await view(b.token);
    expect(vb.studentName).toBe("Bo");
    expect(vb.progress).toEqual({ questions: {}, completedStepIds: [] });
    expect(vb.notes).toBe("");
    // B is not ready for s1 and is locked out of s2, regardless of A's progress.
    expect((await complete(b.token, "s1")).status).toBe(409);
    expect((await answer(b.token, "q3", { order: ["i1", "i2", "i3"] })).status).toBe(409);
    await answer(b.token, "q1", { optionId: "o1" });
    await putNotes(b.token, "B's notes");

    const va = await view(a.token);
    expect(va.progress.questions.q1).toEqual({ attempts: 1, correct: true, answer: { optionId: "o2" }, solution: null, explanation: "" });
    expect(va.notes).toBe("A's notes");
    expect(await attemptsOf(b.placement.id, "q1")).toBe(1);
    expect((await view(b.token)).progress.completedStepIds).toEqual([]);
  });

  it("headers no-store, no-referrer and noindex on all four routes, on success and on errors", async () => {
    const { token } = await create();
    const responses = [
      await student(token), await student("unknown"),
      await answer(token, "q1", { optionId: "o1" }), await answer("unknown", "q1", { optionId: "o1" }),
      await answer(token, "q5", { optionId: "o3" }), // 409
      await complete(token, "s1"), await complete("unknown", "s1"),
      await putNotes(token, "n"), await putNotes("unknown", "n"),
    ];
    for (const res of responses) {
      expect(res.headers.get("Cache-Control")).toBe("no-store");
      expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    }
  });
});

describe("resolvePlacementId expiry (UTC day, end date + 7 days)", () => {
  it("works through end date + 7 days, fails from + 8 days", async () => {
    const { placement, token } = await create({ startDate: "2026-03-01", endDate: "2026-03-20" });
    const at = (iso: string) => resolvePlacementId(env.DB, token, new Date(iso));
    expect(await at("2026-03-20T12:00:00Z")).toBe(placement.id);
    expect(await at("2026-03-27T23:59:59Z")).toBe(placement.id); // + 7 days: last working moment
    expect(await at("2026-03-28T00:00:00Z")).toBeNull(); // + 8 days
    expect(await at("2026-04-15T00:00:00Z")).toBeNull();
  });

  it("handles month and year boundaries", async () => {
    const { token } = await create({ startDate: "2026-12-01", endDate: "2026-12-28" });
    const at = (iso: string) => resolvePlacementId(env.DB, token, new Date(iso));
    expect(await at("2027-01-04T23:59:59Z")).not.toBeNull();
    expect(await at("2027-01-05T00:00:00Z")).toBeNull();
  });

  it("revoked and unknown tokens → null", async () => {
    const { placement, token } = await create();
    expect(await resolvePlacementId(env.DB, "unknown", new Date())).toBeNull();
    expect(await resolvePlacementId(env.DB, "", new Date())).toBeNull();
    await admin("POST", `/placements/${placement.id}/revoke-link`);
    expect(await resolvePlacementId(env.DB, token, new Date())).toBeNull();
  });
});

describe("/s/:token routing", () => {
  it("serves the SPA with the privacy headers", async () => {
    const res = await app.request(`${BASE}/s/abc123`, {}, prodEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("spa");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
  });
});

describe("/admin/* routing", () => {
  it("requires Access for the admin SPA pages (401 without JWT)", async () => {
    const res = await app.request(`${BASE}/admin/students`, {}, prodEnv);
    expect(res.status).toBe(401);
  });

  it("serves the SPA for an authenticated handler", async () => {
    const res = await app.request(`${BASE}/admin/students`, {}, devEnv);
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("spa");
  });
});
