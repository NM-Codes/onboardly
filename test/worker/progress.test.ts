import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import type { PlacementInput } from "../../src/shared/types";
import { createPlacement, deletePlacement } from "../../src/worker/db/placements";
import { MAX_TRIES } from "../../src/shared/steps";
import {
  completeStep, getNotes, getStudentProgress, MAX_ATTEMPTS, recordAnswer, saveNotes, TooManyAttempts,
} from "../../src/worker/db/progress";

const input: PlacementInput = {
  studentName: "Maja", studentEmail: "maja@example.com", startDate: "2026-01-12", endDate: "2099-03-20",
  project: "P", learningGoals: "", studentInfo: "", school: "S", programme: "Prog",
};
const now = new Date("2026-02-01T10:00:00.000Z");
let pid: number;

const row = (q: string) =>
  env.DB.prepare("SELECT * FROM step_answers WHERE placement_id = ? AND question_id = ?").bind(pid, q).first<Record<string, unknown>>();

const seed = (q: string, attempts: number, correctAt: string | null = null) =>
  env.DB.prepare(
    "INSERT INTO step_answers (placement_id, question_id, value, attempts, correct_at, updated_at) VALUES (?, ?, '{\"optionId\":\"x\"}', ?, ?, 'x')",
  ).bind(pid, q, attempts, correctAt).run();

beforeEach(async () => {
  await env.DB.prepare("DELETE FROM placements").run();
  pid = (await createPlacement(env.DB, 1, input)).placement.id;
});

describe("recordAnswer", () => {
  it("wrong first, then correct: attempts 2, first_try_correct 0", async () => {
    expect(await recordAnswer(env.DB, pid, "q1", { optionId: "b" }, false, now)).toEqual({ attempts: 1, alreadyCorrect: false });
    expect((await row("q1"))!.correct_at).toBeNull();
    expect(await recordAnswer(env.DB, pid, "q1", { optionId: "a" }, true, now)).toEqual({ attempts: 2, alreadyCorrect: false });
    const r = (await row("q1"))!;
    expect(r.correct_at).toBe(now.toISOString());
    expect(r.first_try_correct).toBe(0);
    expect(r.value).toBe(JSON.stringify({ optionId: "a" }));
  });

  it("correct immediately: first_try_correct 1", async () => {
    await recordAnswer(env.DB, pid, "q1", { optionId: "a" }, true, now);
    expect((await row("q1"))!.first_try_correct).toBe(1);
  });

  it("answer after correct changes nothing", async () => {
    await recordAnswer(env.DB, pid, "q1", { optionId: "a" }, true, now);
    const res = await recordAnswer(env.DB, pid, "q1", { optionId: "b" }, false, new Date("2026-03-01"));
    expect(res).toEqual({ attempts: 1, alreadyCorrect: true });
    const r = (await row("q1"))!;
    expect(r.value).toBe(JSON.stringify({ optionId: "a" }));
    expect(r.attempts).toBe(1);
    expect(r.updated_at).toBe(now.toISOString());
  });

  it("free text can be rewritten and counts attempts", async () => {
    await recordAnswer(env.DB, pid, "t", { text: "one" }, true, now);
    const res = await recordAnswer(env.DB, pid, "t", { text: "two" }, true, now);
    expect(res).toEqual({ attempts: 2, alreadyCorrect: false });
    const r = (await row("t"))!;
    expect(r.value).toBe(JSON.stringify({ text: "two" }));
    expect(r.first_try_correct).toBe(1);
    expect(r.correct_at).toBe(now.toISOString());
  });

  it("free text rewrite keeps the first correct_at", async () => {
    await recordAnswer(env.DB, pid, "t", { text: "one" }, true, now);
    await recordAnswer(env.DB, pid, "t", { text: "two" }, true, new Date("2027-01-01"));
    expect((await row("t"))!.correct_at).toBe(now.toISOString());
  });

  it("free text wrong then rewrite: correct_at set, first_try_correct 0", async () => {
    await recordAnswer(env.DB, pid, "t", { text: "" }, false, now);
    expect((await row("t"))!.correct_at).toBeNull();
    const later = new Date("2026-03-01T00:00:00.000Z");
    await recordAnswer(env.DB, pid, "t", { text: "real" }, true, later);
    const r = (await row("t"))!;
    expect(r.correct_at).toBe(later.toISOString());
    expect(r.first_try_correct).toBe(0);
    expect(r.attempts).toBe(2);
  });

  it("concurrent wrong answers both count", async () => {
    await Promise.all([
      recordAnswer(env.DB, pid, "q1", { optionId: "b" }, false, now),
      recordAnswer(env.DB, pid, "q1", { optionId: "c" }, false, now),
    ]);
    expect((await row("q1"))!.attempts).toBe(2);
  });

  it("attempt 200 succeeds, 201 throws and saves nothing", async () => {
    await seed("q1", MAX_ATTEMPTS - 1);
    expect(await recordAnswer(env.DB, pid, "q1", { optionId: "y" }, false, now)).toEqual({ attempts: MAX_ATTEMPTS, alreadyCorrect: false });
    await expect(recordAnswer(env.DB, pid, "q1", { optionId: "z" }, false, now)).rejects.toBeInstanceOf(TooManyAttempts);
    const r = (await row("q1"))!;
    expect(r.attempts).toBe(MAX_ATTEMPTS);
    expect(r.value).toBe('{"optionId":"y"}');
  });

  it("correct free text at the limit throws TooManyAttempts, not alreadyCorrect", async () => {
    await seed("t", MAX_ATTEMPTS, now.toISOString());
    await expect(recordAnswer(env.DB, pid, "t", { text: "new" }, true, now)).rejects.toBeInstanceOf(TooManyAttempts);
    expect((await row("t"))!.value).toBe('{"optionId":"x"}');
  });

  it("over MAX_ATTEMPTS throws TooManyAttempts and saves nothing", async () => {
    await env.DB.prepare(
      "INSERT INTO step_answers (placement_id, question_id, value, attempts, updated_at) VALUES (?, 'q1', '{\"optionId\":\"x\"}', ?, 'x')",
    ).bind(pid, MAX_ATTEMPTS).run();
    await expect(recordAnswer(env.DB, pid, "q1", { optionId: "y" }, false, now)).rejects.toBeInstanceOf(TooManyAttempts);
    const r = (await row("q1"))!;
    expect(r.attempts).toBe(MAX_ATTEMPTS);
    expect(r.value).toBe('{"optionId":"x"}');
  });
});

describe("recordAnswer with a try limit (graded questions)", () => {
  it("allows MAX_TRIES wrong tries, then throws and saves nothing", async () => {
    for (let i = 1; i <= MAX_TRIES; i++) {
      expect(await recordAnswer(env.DB, pid, "q1", { optionId: `w${i}` }, false, now, MAX_TRIES)).toEqual({ attempts: i, alreadyCorrect: false });
    }
    await expect(recordAnswer(env.DB, pid, "q1", { optionId: "a" }, true, now, MAX_TRIES)).rejects.toBeInstanceOf(TooManyAttempts);
    const r = (await row("q1"))!;
    expect(r.attempts).toBe(MAX_TRIES);
    expect(r.correct_at).toBeNull();
    expect(r.value).toBe(JSON.stringify({ optionId: `w${MAX_TRIES}` }));
  });

  it("concurrent tries cannot exceed the limit", async () => {
    await seed("q1", MAX_TRIES - 1);
    const results = await Promise.allSettled([
      recordAnswer(env.DB, pid, "q1", { optionId: "b" }, false, now, MAX_TRIES),
      recordAnswer(env.DB, pid, "q1", { optionId: "c" }, false, now, MAX_TRIES),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await row("q1"))!.attempts).toBe(MAX_TRIES);
  });

  it("correct on the last try counts; a later submission reports alreadyCorrect", async () => {
    await seed("q1", MAX_TRIES - 1);
    expect(await recordAnswer(env.DB, pid, "q1", { optionId: "a" }, true, now, MAX_TRIES)).toEqual({ attempts: MAX_TRIES, alreadyCorrect: false });
    expect(await recordAnswer(env.DB, pid, "q1", { optionId: "b" }, false, now, MAX_TRIES)).toEqual({ attempts: MAX_TRIES, alreadyCorrect: true });
  });
});

describe("completeStep", () => {
  it("is idempotent", async () => {
    await completeStep(env.DB, pid, "s1", false, now);
    await completeStep(env.DB, pid, "s1", false, new Date("2027-01-01"));
    const { results } = await env.DB.prepare("SELECT * FROM step_completions WHERE placement_id = ?").bind(pid).all();
    expect(results).toHaveLength(1);
    expect(results[0]!.completed_at).toBe(now.toISOString());
    expect(results[0]!.by_handler).toBe(0);
  });
  it("byHandler sets by_handler = 1", async () => {
    await completeStep(env.DB, pid, "s1", true, now);
    expect((await env.DB.prepare("SELECT by_handler FROM step_completions").first<{ by_handler: number }>())!.by_handler).toBe(1);
  });
});

describe("getStudentProgress", () => {
  it("returns completedStepIds and per-question state", async () => {
    await recordAnswer(env.DB, pid, "q1", { optionId: "b" }, false, now);
    await recordAnswer(env.DB, pid, "q2", { order: ["x", "y"] }, true, now);
    await completeStep(env.DB, pid, "s1", false, now);
    expect(await getStudentProgress(env.DB, pid)).toEqual({
      questions: {
        q1: { attempts: 1, correct: false, answer: { optionId: "b" }, solution: null, explanation: "" },
        q2: { attempts: 1, correct: true, answer: { order: ["x", "y"] }, solution: null, explanation: "" },
      },
      completedStepIds: ["s1"],
    });
  });
  it("corrupt stored value gives answer null instead of throwing", async () => {
    await env.DB.prepare(
      "INSERT INTO step_answers (placement_id, question_id, value, attempts, correct_at, updated_at) VALUES (?, 'bad', '{bad', 3, 'x', 'x')",
    ).bind(pid).run();
    expect((await getStudentProgress(env.DB, pid)).questions.bad).toEqual({ attempts: 3, correct: true, answer: null, solution: null, explanation: "" });
  });
  it("is empty for a fresh placement", async () => {
    expect(await getStudentProgress(env.DB, pid)).toEqual({ questions: {}, completedStepIds: [] });
  });
});

describe("notes", () => {
  it("saveNotes replaces", async () => {
    expect(await getNotes(env.DB, pid)).toBe("");
    await saveNotes(env.DB, pid, "first");
    await saveNotes(env.DB, pid, "second");
    expect(await getNotes(env.DB, pid)).toBe("second");
  });
});

describe("cascade", () => {
  it("deleting the placement removes answers and completions", async () => {
    await recordAnswer(env.DB, pid, "q1", { optionId: "a" }, true, now);
    await completeStep(env.DB, pid, "s1", false, now);
    await deletePlacement(env.DB, 1, pid);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM step_answers").first<{ n: number }>())!.n).toBe(0);
    expect((await env.DB.prepare("SELECT COUNT(*) AS n FROM step_completions").first<{ n: number }>())!.n).toBe(0);
  });
});
