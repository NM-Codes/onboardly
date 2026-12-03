import { describe, expect, it } from "vitest";
import { validateOnboarding } from "../../src/worker/onboardingValidation";

type Json = Record<string, unknown>;

const choice = (id = "q1"): Json => ({
  id,
  type: "choice",
  prompt: "Pick one",
  options: [
    { id: `${id}-a`, text: "A" },
    { id: `${id}-b`, text: "B" },
  ],
  correctOptionId: `${id}-a`,
  explanation: "Because",
});
const text = (id = "q2"): Json => ({ id, type: "text", prompt: "Reflect" });
const match = (id = "q3"): Json => ({
  id,
  type: "match",
  prompt: "Match",
  pairs: [
    { id: `${id}-p1`, left: "L1", right: "R1", rightId: `${id}-k9x2` },
    { id: `${id}-p2`, left: "L2", right: "R2", rightId: `${id}-m3q7` },
  ],
  explanation: "",
});
const order = (id = "q4"): Json => ({
  id,
  type: "order",
  prompt: "Order",
  items: [
    { id: `${id}-i1`, text: "First" },
    { id: `${id}-i2`, text: "Second" },
    { id: `${id}-i3`, text: "Third" },
  ],
  explanation: "",
});
const step = (questions: Json[] = [], id = "s1", extra: Json = {}): Json => ({
  id,
  title: "Step",
  body: "Body",
  questions,
  ...extra,
});
const cat = (steps: Json[] = [step()], id = "c1"): Json => ({ id, title: "Cat", steps });
const doc = (categories: Json[] = [cat()]): Json => ({ categories });

const rows = (n: number, key: string, mk: (i: number) => Json) =>
  Array.from({ length: n }, (_, i) => ({ id: `${key}${i}`, ...mk(i) }));

describe("validateOnboarding", () => {
  it("accepts an empty onboarding", () => {
    expect(validateOnboarding({ categories: [] })).toEqual({ categories: [] });
  });

  it("accepts all four question types", () => {
    const input = doc([cat([step([choice(), text(), match(), order()])])]);
    expect(validateOnboarding(input)).toEqual(input);
  });

  it("trims nothing silently", () => {
    const input = doc([
      { id: "c1", title: "  Padded  ", steps: [step([], "s1", { body: "\n body \n" })] },
    ]);
    expect(validateOnboarding(input)).toEqual(input);
  });

  it("rejects a choice question without exactly one correct option", () => {
    const q = { ...choice(), correctOptionId: "missing" };
    expect(typeof validateOnboarding(doc([cat([step([q])])]))).toBe("string");
  });

  it("rejects a choice question with fewer than 2 options", () => {
    const q = { ...choice(), options: [{ id: "only", text: "A" }], correctOptionId: "only" };
    expect(typeof validateOnboarding(doc([cat([step([q])])]))).toBe("string");
  });

  it("rejects match/order with fewer than 2 rows", () => {
    const m = { ...match(), pairs: [{ id: "p", left: "a", right: "b", rightId: "r" }] };
    const o = { ...order(), items: [{ id: "i", text: "a" }] };
    expect(typeof validateOnboarding(doc([cat([step([m])])]))).toBe("string");
    expect(typeof validateOnboarding(doc([cat([step([o])])]))).toBe("string");
  });

  it("rejects order questions with fewer than 3 items", () => {
    const two = { ...order(), items: [{ id: "i1", text: "a" }, { id: "i2", text: "b" }] };
    const r = validateOnboarding(doc([cat([step([two])])]));
    expect(r).toBeTypeOf("string");
    expect(r).toContain("at least 3 items");
    expect(validateOnboarding(doc([cat([step([order()])])]))).not.toBeTypeOf("string");
  });

  it("rejects duplicate ids anywhere in the document", () => {
    // step id equals category id
    expect(typeof validateOnboarding(doc([cat([step([], "c1")], "c1")]))).toBe("string");
    // option id equals question id
    const q = choice("q1");
    q.options = [
      { id: "q1", text: "A" },
      { id: "x", text: "B" },
    ];
    q.correctOptionId = "x";
    expect(typeof validateOnboarding(doc([cat([step([q])])]))).toBe("string");
    // same pair id across two questions
    const m1 = match("m1");
    const m2 = match("m2");
    m2.pairs = m1.pairs;
    expect(typeof validateOnboarding(doc([cat([step([m1, m2])])]))).toBe("string");
    // same category id twice
    expect(typeof validateOnboarding(doc([cat([], "c1"), cat([], "c1")]))).toBe("string");
  });

  it("rejects a match pair with a missing, invalid or duplicate rightId", () => {
    const withPairs = (pairs: Json[]) => doc([cat([step([{ ...match(), pairs }])])]);
    const ok = { id: "p2", left: "l", right: "r", rightId: "m3q7" };
    // missing
    expect(typeof validateOnboarding(withPairs([{ id: "p1", left: "l", right: "r" }, ok]))).toBe("string");
    // invalid: wrong type, illegal characters, too long, empty
    for (const bad of [5, null, "a b", "x".repeat(41), "", "å"]) {
      expect(typeof validateOnboarding(withPairs([{ id: "p1", left: "l", right: "r", rightId: bad }, ok]))).toBe("string");
    }
    // duplicate within the question
    expect(typeof validateOnboarding(withPairs([{ id: "p1", left: "l", right: "r", rightId: "m3q7" }, ok]))).toBe("string");
    // equal to its own pair id
    expect(typeof validateOnboarding(withPairs([{ id: "p1", left: "l", right: "r", rightId: "p1" }, ok]))).toBe("string");
    // equal to another id elsewhere in the document (step id)
    expect(typeof validateOnboarding(withPairs([{ id: "p1", left: "l", right: "r", rightId: "s1" }, ok]))).toBe("string");
    // duplicate across two questions
    const m1 = match("m1");
    const m2 = { ...match("m2"), pairs: [{ id: "m2-p1", left: "l", right: "r", rightId: "m1-k9x2" }, { id: "m2-p2", left: "l", right: "r", rightId: "w4h6" }] };
    expect(typeof validateOnboarding(doc([cat([step([m1, m2])])]))).toBe("string");
    // valid
    expect(validateOnboarding(withPairs([{ id: "p1", left: "l", right: "r", rightId: "k9x2" }, ok]))).not.toBeTypeOf("string");
  });

  it("rejects an id with illegal characters", () => {
    for (const bad of ["", "a b", "a/b", "x".repeat(41), "å", "_notes", "-x"]) {
      expect(typeof validateOnboarding(doc([cat([], bad)]))).toBe("string");
    }
    expect(validateOnboarding(doc([cat([], "x".repeat(40))]))).not.toBeTypeOf("string");
    expect(validateOnboarding(doc([cat([], "A_b-9")]))).not.toBeTypeOf("string");
  });

  it("rejects empty titles, prompts and option texts (after trim)", () => {
    const bad: Json[] = [
      doc([{ id: "c1", title: "  ", steps: [] }]),
      doc([cat([step([], "s1", { title: "" })])]),
      doc([cat([step([{ ...text(), prompt: "   " }])])]),
      doc([cat([step([{ ...choice(), options: [{ id: "a", text: " " }, { id: "b", text: "B" }], correctOptionId: "b" }])])]),
      doc([cat([step([{ ...match(), pairs: [{ id: "p1", left: "", right: "r", rightId: "k9x2" }, { id: "p2", left: "l", right: "r", rightId: "m3q7" }] }])])]),
      doc([cat([step([{ ...match(), pairs: [{ id: "p1", left: "l", right: " ", rightId: "k9x2" }, { id: "p2", left: "l", right: "r", rightId: "m3q7" }] }])])]),
      doc([cat([step([{ ...order(), items: [{ id: "i1", text: " " }, { id: "i2", text: "t" }, { id: "i3", text: "t" }] }])])]),
    ];
    for (const b of bad) expect(typeof validateOnboarding(b)).toBe("string");
  });

  it("allows an empty body and empty explanation", () => {
    const q = { ...choice(), explanation: "" };
    expect(typeof validateOnboarding(doc([cat([step([q], "s1", { body: "" })])]))).not.toBe("string");
  });

  it("rejects too many categories/steps/questions/options/rows", () => {
    const n = (k: number, key: string) => Array.from({ length: k }, (_, i) => cat([], `${key}${i}`));
    expect(validateOnboarding(doc(n(20, "c")))).not.toBeTypeOf("string");
    expect(typeof validateOnboarding(doc(n(21, "c")))).toBe("string");

    const steps = (k: number) => Array.from({ length: k }, (_, i) => step([], `s${i}`));
    expect(validateOnboarding(doc([cat(steps(30))]))).not.toBeTypeOf("string");
    expect(typeof validateOnboarding(doc([cat(steps(31))]))).toBe("string");

    const qs = (k: number) => Array.from({ length: k }, (_, i) => ({ id: `q${i}`, type: "text", prompt: "P" }));
    expect(validateOnboarding(doc([cat([step(qs(20))])]))).not.toBeTypeOf("string");
    expect(typeof validateOnboarding(doc([cat([step(qs(21))])]))).toBe("string");

    const withOptions = (k: number) => ({
      ...choice(),
      options: rows(k, "o", () => ({ text: "T" })),
      correctOptionId: "o0",
    });
    expect(validateOnboarding(doc([cat([step([withOptions(10)])])]))).not.toBeTypeOf("string");
    expect(typeof validateOnboarding(doc([cat([step([withOptions(11)])])]))).toBe("string");

    const withPairs = (k: number) => ({ ...match(), pairs: rows(k, "p", (i) => ({ left: "l", right: "r", rightId: `x${(i * 7919) % 97}k${i}` })) });
    expect(validateOnboarding(doc([cat([step([withPairs(12)])])]))).not.toBeTypeOf("string");
    expect(typeof validateOnboarding(doc([cat([step([withPairs(13)])])]))).toBe("string");

    const withItems = (k: number) => ({ ...order(), items: rows(k, "i", () => ({ text: "t" })) });
    expect(validateOnboarding(doc([cat([step([withItems(12)])])]))).not.toBeTypeOf("string");
    expect(typeof validateOnboarding(doc([cat([step([withItems(13)])])]))).toBe("string");
  });

  it("rejects a body longer than 10000", () => {
    const ok = doc([cat([step([], "s1", { body: "x".repeat(10_000) })])]);
    const bad = doc([cat([step([], "s1", { body: "x".repeat(10_001) })])]);
    expect(validateOnboarding(ok)).not.toBeTypeOf("string");
    expect(typeof validateOnboarding(bad)).toBe("string");
  });

  it("rejects texts longer than 500", () => {
    const long = "x".repeat(501);
    const bad: Json[] = [
      doc([{ id: "c1", title: long, steps: [] }]),
      doc([cat([step([], "s1", { title: long })])]),
      doc([cat([step([{ ...text(), prompt: long }])])]),
      doc([cat([step([{ ...choice(), explanation: long }])])]),
      doc([cat([step([{ ...choice(), options: [{ id: "a", text: long }, { id: "b", text: "B" }], correctOptionId: "b" }])])]),
      doc([cat([step([{ ...match(), pairs: [{ id: "p1", left: long, right: "r", rightId: "k9x2" }, { id: "p2", left: "l", right: "r", rightId: "m3q7" }] }])])]),
      doc([cat([step([{ ...order(), items: [{ id: "i1", text: long }, { id: "i2", text: "t" }, { id: "i3", text: "t" }] }])])]),
    ];
    for (const b of bad) expect(typeof validateOnboarding(b)).toBe("string");
  });

  it("rejects unknown question type", () => {
    const q = { id: "q1", type: "essay", prompt: "P" };
    expect(typeof validateOnboarding(doc([cat([step([q])])]))).toBe("string");
  });

  it("rejects non-object input and missing fields without throwing", () => {
    const bad: unknown[] = [
      null, undefined, 5, "x", [], {}, { categories: "x" }, { categories: [null] },
      { categories: [{ id: "c1", title: "T" }] },
      { categories: [{ id: "c1", title: "T", steps: [{ id: "s1", title: "T", body: "B" }] }] },
      { categories: [{ id: "c1", title: "T", steps: [{ id: "s1", title: "T", body: "B", questions: [null] }] }] },
      doc([cat([step([{ id: "q1", type: "choice", prompt: "P" }])])]),
      doc([cat([step([{ id: "q1", type: "match", prompt: "P", explanation: "" }])])]),
      doc([cat([step([{ id: "q1", type: "order", prompt: "P", items: [null, null, null], explanation: "" }])])]),
      doc([cat([step([{ ...choice(), options: [null, null] }])])]),
    ];
    for (const b of bad) {
      expect(() => validateOnboarding(b)).not.toThrow();
      expect(typeof validateOnboarding(b)).toBe("string");
    }
  });
});
