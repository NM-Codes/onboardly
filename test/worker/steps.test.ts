import { describe, expect, it } from "vitest";
import { computeUnlocked, flattenStepIds, MAX_TRIES, stepIsReady } from "../../src/shared/steps";
import type { Answer, QuestionType, StudentProgress } from "../../src/shared/types";

const content = {
  categories: [
    { steps: [{ id: "a" }, { id: "b" }] },
    { steps: [] },
    { steps: [{ id: "c" }] },
  ],
};

describe("flattenStepIds", () => {
  it("returns step ids in category order, then step order", () => {
    expect(flattenStepIds(content)).toEqual(["a", "b", "c"]);
  });
  it("returns an empty list for no categories", () => {
    expect(flattenStepIds({ categories: [] })).toEqual([]);
  });
});

describe("computeUnlocked", () => {
  const ids = ["a", "b", "c"];
  it("unlocks only the first step when nothing is completed", () => {
    const r = computeUnlocked(ids, new Set());
    expect([...r.unlocked]).toEqual(["a"]);
    expect(r.currentStepId).toBe("a");
  });
  it("unlocks completed steps and the next one", () => {
    const r = computeUnlocked(ids, new Set(["a"]));
    expect([...r.unlocked].sort()).toEqual(["a", "b"]);
    expect(r.currentStepId).toBe("b");
  });
  it("does not unlock a step after a gap, even if it is completed", () => {
    const r = computeUnlocked(ids, new Set(["a", "c"]));
    expect([...r.unlocked].sort()).toEqual(["a", "b"]);
    expect(r.currentStepId).toBe("b");
  });
  it("returns null as current step when everything is completed", () => {
    const r = computeUnlocked(ids, new Set(["a", "b", "c"]));
    expect([...r.unlocked].sort()).toEqual(["a", "b", "c"]);
    expect(r.currentStepId).toBeNull();
  });
  it("ignores completed ids that are not steps", () => {
    const r = computeUnlocked(ids, new Set(["zzz"]));
    expect(r.currentStepId).toBe("a");
  });
  it("handles no steps", () => {
    const r = computeUnlocked([], new Set());
    expect(r.unlocked.size).toBe(0);
    expect(r.currentStepId).toBeNull();
  });
});

describe("stepIsReady", () => {
  const q = (id: string, type: QuestionType) => ({ id, type });
  const progress = (entries: StudentProgress["questions"]): StudentProgress["questions"] => entries;

  it("is ready for a step without questions", () => {
    expect(stepIsReady([], {})).toBe(true);
  });
  const shaped: Record<QuestionType, Answer> = {
    choice: { optionId: "o" },
    text: { text: "Hi" },
    match: { pairs: { p: "k9x2" } },
    order: { order: ["i2", "i1", "i3"] },
  };
  for (const type of ["choice", "match", "order"] as const) {
    it(`requires ${type} questions to be correct`, () => {
      expect(stepIsReady([q("x", type)], {})).toBe(false);
      expect(
        stepIsReady([q("x", type)], progress({ x: { attempts: 2, correct: false, answer: shaped[type], solution: null, explanation: "" } })),
      ).toBe(false);
      expect(
        stepIsReady([q("x", type)], progress({ x: { attempts: 1, correct: true, answer: shaped[type], solution: null, explanation: "" } })),
      ).toBe(true);
    });
  }
  for (const type of ["choice", "match", "order"] as const) {
    it(`lets a wrong ${type} question through after MAX_TRIES tries`, () => {
      expect(MAX_TRIES).toBe(3);
      const at = (attempts: number, answer: Answer | null = shaped[type]) =>
        stepIsReady([q("x", type)], progress({ x: { attempts, correct: false, answer, solution: null, explanation: "" } }));
      expect(at(MAX_TRIES - 1)).toBe(false);
      expect(at(MAX_TRIES)).toBe(true);
      expect(at(MAX_TRIES + 5)).toBe(true);
      // The stored answer must still have the question's shape.
      expect(at(MAX_TRIES, null)).toBe(false);
      expect(at(MAX_TRIES, { text: "Hi" })).toBe(false);
    });
  }
  it("does not let text through on tries alone", () => {
    expect(stepIsReady([q("t", "text")], progress({ t: { attempts: MAX_TRIES, correct: false, answer: null, solution: null, explanation: "" } }))).toBe(false);
  });
  it("is not ready when the stored answer shape does not match the question type", () => {
    const types: QuestionType[] = ["choice", "text", "match", "order"];
    for (const type of types) {
      expect(stepIsReady([q("x", type)], progress({ x: { attempts: 1, correct: true, answer: null, solution: null, explanation: "" } }))).toBe(false);
      for (const other of types) {
        if (other === type) continue;
        expect(
          stepIsReady([q("x", type)], progress({ x: { attempts: 1, correct: true, answer: shaped[other], solution: null, explanation: "" } })),
        ).toBe(false);
      }
    }
  });
  it("requires text questions to have an answer", () => {
    expect(stepIsReady([q("t", "text")], {})).toBe(false);
    expect(stepIsReady([q("t", "text")], progress({ t: { attempts: 0, correct: false, answer: null, solution: null, explanation: "" } }))).toBe(false);
    expect(
      stepIsReady([q("t", "text")], progress({ t: { attempts: 1, correct: true, answer: { text: "Hi" }, solution: null, explanation: "" } })),
    ).toBe(true);
  });
  it("requires all questions in the step", () => {
    const qs = [q("x", "choice"), q("t", "text")];
    const p = progress({ x: { attempts: 1, correct: true, answer: { optionId: "o" }, solution: null, explanation: "" } });
    expect(stepIsReady(qs, p)).toBe(false);
  });
  it("does not treat inherited properties as progress", () => {
    expect(stepIsReady([q("toString", "choice")], {})).toBe(false);
    expect(stepIsReady([q("__proto__", "text")], {})).toBe(false);
  });
});
