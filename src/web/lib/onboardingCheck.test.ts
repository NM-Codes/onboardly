import type { OnboardingContent, Question } from "@shared/types";
import { describe, expect, it } from "vitest";
import { checkOnboarding, fieldId, stepOfField } from "./onboardingCheck";

const doc = (questions: Question[], over: { title?: string; stepTitle?: string } = {}): OnboardingContent => ({
  categories: [{ id: "c7k2", title: over.title ?? "Start", steps: [{ id: "s9x1", title: over.stepTitle ?? "Welcome", body: "", questions }] }],
});
const choice = (over: Partial<Extract<Question, { type: "choice" }>> = {}): Question => ({
  id: "q4m8", type: "choice", prompt: "Which?",
  options: [{ id: "o3a1", text: "A" }, { id: "o8b2", text: "B" }], correctOptionId: "o8b2", explanation: "", ...over,
});

describe("checkOnboarding", () => {
  it("accepts an empty document and a complete one", () => {
    expect(checkOnboarding({ categories: [] })).toEqual([]);
    expect(
      checkOnboarding(
        doc([
          choice(),
          { id: "q1t5", type: "text", prompt: "Why?" },
          { id: "q2r6", type: "match", prompt: "Pair", explanation: "", pairs: [
            { id: "p5z1", left: "a", right: "1", rightId: "r0w2" }, { id: "p6y3", left: "b", right: "2", rightId: "r9v7" }] },
          { id: "q3s7", type: "order", prompt: "Order", explanation: "", items: [
            { id: "i1k4", text: "x" }, { id: "i2j5", text: "y" }, { id: "i3h6", text: "z" }] },
        ]),
      ),
    ).toEqual([]);
  });

  it("reports empty titles and prompts (after trim) at the field", () => {
    const problems = checkOnboarding(doc([choice({ prompt: "  " })], { title: " ", stepTitle: "" }));
    expect(problems.map((p) => p.fieldId)).toEqual([
      fieldId("c7k2", "title"), fieldId("s9x1", "title"), fieldId("q4m8", "prompt"),
    ]);
    expect(problems[0]!.message).toMatch(/category 1/i);
    expect(problems[1]!.message).toMatch(/step 1\.1/i);
    expect(problems[2]!.message).toMatch(/question 1 in step 1\.1/i);
  });

  it("choice: needs 2 options with text and exactly one marked correct", () => {
    expect(checkOnboarding(doc([choice({ options: [{ id: "o3a1", text: "A" }], correctOptionId: "o3a1" })]))[0]!.message).toMatch(/at least 2/i);
    expect(checkOnboarding(doc([choice({ correctOptionId: "" })]))[0]).toMatchObject({ fieldId: fieldId("q4m8", "correct") });
    expect(checkOnboarding(doc([choice({ correctOptionId: "gone" })]))[0]!.message).toMatch(/correct answer/i);
    expect(checkOnboarding(doc([choice({ options: [{ id: "o3a1", text: "A" }, { id: "o8b2", text: " " }] })]))[0]).toMatchObject({
      fieldId: fieldId("o8b2", "text"),
    });
  });

  it("match needs 2 pairs, order needs 3 items", () => {
    const m: Question = { id: "q2r6", type: "match", prompt: "P", explanation: "", pairs: [{ id: "p5z1", left: "a", right: "1", rightId: "r0w2" }] };
    expect(checkOnboarding(doc([m]))[0]!.message).toMatch(/at least 2 pairs/i);
    const o: Question = { id: "q3s7", type: "order", prompt: "O", explanation: "", items: [{ id: "i1k4", text: "x" }, { id: "i2j5", text: "y" }] };
    expect(checkOnboarding(doc([o]))[0]!.message).toMatch(/at least 3 items/i);
  });

  it("reports texts over the server's limits", () => {
    expect(checkOnboarding(doc([], { stepTitle: "x".repeat(501) }))[0]!.message).toMatch(/too long/i);
    const long: OnboardingContent = { categories: [{ id: "c7k2", title: "T", steps: [{ id: "s9x1", title: "S", body: "b".repeat(10_001), questions: [] }] }] };
    expect(checkOnboarding(long)[0]).toMatchObject({ fieldId: fieldId("s9x1", "body") });
  });

  it("reports duplicate or invalid ids", () => {
    const dup = doc([choice({ id: "s9x1" })]);
    expect(checkOnboarding(dup).some((p) => /id/i.test(p.message))).toBe(true);
    expect(checkOnboarding(doc([choice({ id: "_bad" })])).some((p) => /id/i.test(p.message))).toBe(true);
  });
});

describe("stepOfField", () => {
  const d = doc([choice(), { id: "q2r6", type: "match", prompt: "Pair", explanation: "", pairs: [{ id: "p5z1", left: "a", right: "1", rightId: "r0w2" }] }]);
  it("finds the step a field belongs to, also for options and pairs", () => {
    expect(stepOfField(d, fieldId("s9x1", "title"))).toBe("s9x1");
    expect(stepOfField(d, fieldId("q4m8", "correct"))).toBe("s9x1");
    expect(stepOfField(d, fieldId("o8b2", "text"))).toBe("s9x1");
    expect(stepOfField(d, fieldId("p5z1", "right"))).toBe("s9x1");
  });
  it("returns null for category fields and undefined for unknown ones", () => {
    expect(stepOfField(d, fieldId("c7k2", "title"))).toBeNull();
    expect(stepOfField(d, fieldId("categories", "add"))).toBeNull();
    expect(stepOfField(d, "ob-nope-title")).toBeUndefined();
  });
});
