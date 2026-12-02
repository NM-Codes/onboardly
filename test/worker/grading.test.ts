import { describe, expect, it } from "vitest";
import type {
  ChoiceQuestion,
  MatchQuestion,
  OnboardingContent,
  OrderQuestion,
  PublicQuestion,
  TextQuestion,
} from "../../src/shared/types";
import { grade, parseAnswer, solutionFor, toPublicOnboarding } from "../../src/worker/grading";

const choice: ChoiceQuestion = {
  id: "q1",
  type: "choice",
  prompt: "Pick one",
  options: [
    { id: "q1-a", text: "A" },
    { id: "q1-b", text: "B" },
  ],
  correctOptionId: "q1-a",
  explanation: "SECRET-CHOICE-EXPLANATION",
};
const text: TextQuestion = { id: "q2", type: "text", prompt: "Reflect" };
const match: MatchQuestion = {
  id: "q3",
  type: "match",
  prompt: "Match",
  pairs: [
    { id: "p1", left: "Left one", right: "Right one", rightId: "k9x2" },
    { id: "p2", left: "Left two", right: "Right two", rightId: "m3q7" },
    { id: "p3", left: "Left three", right: "Right three", rightId: "b8w1" },
  ],
  explanation: "SECRET-MATCH-EXPLANATION",
};
const order: OrderQuestion = {
  id: "q4",
  type: "order",
  prompt: "Order",
  items: [
    { id: "i1", text: "First" },
    { id: "i2", text: "Second" },
    { id: "i3", text: "Third" },
  ],
  explanation: "SECRET-ORDER-EXPLANATION",
};
const order2: OrderQuestion = {
  id: "q5",
  type: "order",
  prompt: "Two items",
  items: [
    { id: "o1", text: "One" },
    { id: "o2", text: "Two" },
  ],
  explanation: "",
};

const content: OnboardingContent = {
  categories: [
    {
      id: "c1",
      title: "Category",
      steps: [
        { id: "s1", title: "Step 1", body: "Body", questions: [choice, text] },
        { id: "s2", title: "Step 2", body: "", questions: [match, order, order2] },
      ],
    },
  ],
};

function findQuestion(pub: ReturnType<typeof toPublicOnboarding>, id: string): PublicQuestion {
  for (const c of pub.categories) {
    for (const s of c.steps) {
      for (const q of s.questions) if (q.id === id) return q;
    }
  }
  throw new Error(`question ${id} not found`);
}

describe("parseAnswer", () => {
  it("accepts a valid choice answer", () => {
    expect(parseAnswer(choice, { optionId: "q1-b" })).toEqual({ optionId: "q1-b" });
  });
  it("rejects an unknown option id", () => {
    expect(parseAnswer(choice, { optionId: "nope" })).toBeNull();
  });
  it("rejects wrong shapes and types for choice", () => {
    expect(parseAnswer(choice, null)).toBeNull();
    expect(parseAnswer(choice, "q1-a")).toBeNull();
    expect(parseAnswer(choice, ["q1-a"])).toBeNull();
    expect(parseAnswer(choice, { optionId: 1 })).toBeNull();
    expect(parseAnswer(choice, { text: "q1-a" })).toBeNull();
    expect(parseAnswer(choice, { optionId: "q1-a", extra: true })).toBeNull();
  });

  it("accepts text and trims it", () => {
    expect(parseAnswer(text, { text: "  Hello  " })).toEqual({ text: "Hello" });
  });
  it("rejects empty, whitespace-only, too long or non-string text", () => {
    expect(parseAnswer(text, { text: "" })).toBeNull();
    expect(parseAnswer(text, { text: "   \n\t " })).toBeNull();
    expect(parseAnswer(text, { text: "x".repeat(2001) })).toBeNull();
    expect(parseAnswer(text, { text: 42 })).toBeNull();
    expect(parseAnswer(text, { optionId: "q1-a" })).toBeNull();
  });
  it("accepts text of exactly 2000 characters", () => {
    expect(parseAnswer(text, { text: "x".repeat(2000) })).toEqual({ text: "x".repeat(2000) });
  });

  it("accepts a complete match answer, even a wrong one", () => {
    const pairs = { p1: "m3q7", p2: "k9x2", p3: "b8w1" };
    expect(parseAnswer(match, { pairs })).toEqual({ pairs });
  });
  it("rejects match answers with unknown rows, unknown pair ids or missing rows", () => {
    expect(parseAnswer(match, { pairs: { p1: "k9x2", p2: "m3q7", p3: "zzz" } })).toBeNull();
    expect(parseAnswer(match, { pairs: { p1: "k9x2", p2: "m3q7", zz: "b8w1" } })).toBeNull();
    expect(parseAnswer(match, { pairs: { p1: "k9x2", p2: "m3q7" } })).toBeNull();
    expect(parseAnswer(match, { pairs: { p1: "k9x2", p2: "m3q7", p3: "b8w1", p4: "k9x2" } })).toBeNull();
    expect(parseAnswer(match, { pairs: { p1: "k9x2", p2: "m3q7", p3: 3 } })).toBeNull();
    // choice ids are rightIds, never pair ids; rows are pair ids, never rightIds
    expect(parseAnswer(match, { pairs: { p1: "p1", p2: "p2", p3: "p3" } })).toBeNull();
    expect(parseAnswer(match, { pairs: { k9x2: "k9x2", m3q7: "m3q7", b8w1: "b8w1" } })).toBeNull();
    expect(parseAnswer(match, { pairs: ["p1", "p2", "p3"] })).toBeNull();
    expect(parseAnswer(match, { pairs: null })).toBeNull();
  });
  it("does not crash or pollute prototypes on __proto__/constructor keys", () => {
    const raw: unknown = JSON.parse('{"pairs":{"__proto__":"k9x2","p2":"m3q7","p3":"b8w1"}}');
    expect(parseAnswer(match, raw)).toBeNull();
    expect(parseAnswer(match, { pairs: { constructor: "k9x2", p2: "m3q7", p3: "b8w1" } })).toBeNull();
    expect(parseAnswer(match, { pairs: { p1: "constructor", p2: "toString", p3: "__proto__" } })).toBeNull();
    expect(parseAnswer(choice, { optionId: "constructor" })).toBeNull();
    expect(parseAnswer(order, { order: ["i1", "i2", "__proto__"] })).toBeNull();
    expect(({} as Record<string, unknown>).p1).toBeUndefined();
  });
  it("handles a question whose pair id is literally __proto__", () => {
    const tricky: MatchQuestion = {
      ...match,
      pairs: [
        { id: "__proto__", left: "L", right: "R", rightId: "constructor_" },
        { id: "constructor", left: "L2", right: "R2", rightId: "hasOwnProperty" },
      ],
    };
    const raw: unknown = JSON.parse('{"pairs":{"__proto__":"constructor_","constructor":"hasOwnProperty"}}');
    const parsed = parseAnswer(tricky, raw);
    expect(parsed).not.toBeNull();
    expect(grade(tricky, parsed!)).toEqual({ correct: true, wrong: [] });
  });

  it("accepts a full permutation for order and returns a copy of the array", () => {
    const input = ["i3", "i1", "i2"];
    const parsed = parseAnswer(order, { order: input });
    expect(parsed).toEqual({ order: ["i3", "i1", "i2"] });
    if (!parsed || !("order" in parsed)) throw new Error("expected order answer");
    expect(parsed.order).not.toBe(input);
    input[0] = "i1";
    expect(parsed.order).toEqual(["i3", "i1", "i2"]);
  });
  it("rejects duplicated, missing, extra or unknown order entries", () => {
    expect(parseAnswer(order, { order: ["i1", "i1", "i2"] })).toBeNull();
    expect(parseAnswer(order, { order: ["i1", "i2"] })).toBeNull();
    expect(parseAnswer(order, { order: ["i1", "i2", "i3", "i3"] })).toBeNull();
    expect(parseAnswer(order, { order: ["i1", "i2", "x"] })).toBeNull();
    expect(parseAnswer(order, { order: ["i1", "i2", 3] })).toBeNull();
    expect(parseAnswer(order, { order: "i1,i2,i3" })).toBeNull();
  });
});

describe("grade", () => {
  it("grades choice right and wrong with empty wrong list", () => {
    expect(grade(choice, { optionId: "q1-a" })).toEqual({ correct: true, wrong: [] });
    expect(grade(choice, { optionId: "q1-b" })).toEqual({ correct: false, wrong: [] });
  });
  it("marks exactly the wrong match rows", () => {
    expect(grade(match, { pairs: { p1: "k9x2", p2: "m3q7", p3: "b8w1" } })).toEqual({ correct: true, wrong: [] });
    expect(grade(match, { pairs: { p1: "p1", p2: "p2", p3: "p3" } }).correct).toBe(false);
    expect(grade(match, { pairs: { p1: "k9x2", p2: "b8w1", p3: "m3q7" } })).toEqual({
      correct: false,
      wrong: ["p2", "p3"],
    });
  });
  it("marks the order items at a wrong position", () => {
    expect(grade(order, { order: ["i1", "i2", "i3"] })).toEqual({ correct: true, wrong: [] });
    expect(grade(order, { order: ["i1", "i3", "i2"] })).toEqual({ correct: false, wrong: ["i3", "i2"] });
    expect(grade(order, { order: ["i3", "i1", "i2"] })).toEqual({ correct: false, wrong: ["i3", "i1", "i2"] });
  });
  it("treats text as always correct", () => {
    expect(grade(text, { text: "anything" })).toEqual({ correct: true, wrong: [] });
  });
  it("treats a mismatched answer shape as incorrect", () => {
    expect(grade(choice, { text: "q1-a" }).correct).toBe(false);
  });
});

describe("solutionFor", () => {
  it("gives the correct answer for each gradable type, which grades as correct", () => {
    expect(solutionFor(choice)).toEqual({ optionId: "q1-a" });
    expect(solutionFor(match)).toEqual({ pairs: { p1: "k9x2", p2: "m3q7", p3: "b8w1" } });
    expect(solutionFor(order)).toEqual({ order: ["i1", "i2", "i3"] });
    for (const q of [choice, match, order]) expect(grade(q, solutionFor(q)!).correct).toBe(true);
  });
  it("gives no solution for text", () => {
    expect(solutionFor(text)).toBeNull();
  });
});

describe("toPublicOnboarding", () => {
  const pub = toPublicOnboarding(content, "placement-7");
  const json = JSON.stringify(pub);

  it("strips every answer key and explanation", () => {
    expect(json).not.toContain("correctOptionId");
    expect(json).not.toContain("explanation");
    expect(json).not.toContain("SECRET");
    expect(json).not.toContain('"right"');
    expect(json).not.toContain('"pairs"');
  });
  it("exposes match rows with only id and left, and choices keyed by rightId", () => {
    const q = findQuestion(pub, "q3");
    if (q.type !== "match") throw new Error("expected match");
    for (const r of q.rows) expect(Object.keys(r).sort()).toEqual(["id", "left"]);
    expect(q.rows.map((r) => r.id)).toEqual(["p1", "p2", "p3"]);
    expect(q.choices).toHaveLength(3);
    expect(new Set(q.choices.map((c) => c.id))).toEqual(new Set(["k9x2", "m3q7", "b8w1"]));
    for (const c of q.choices) expect(Object.keys(c).sort()).toEqual(["id", "text"]);
    expect(q.choices.find((c) => c.id === "k9x2")?.text).toBe("Right one");
  });
  it("contains no mapping from row id to choice id in the public JSON", () => {
    const q = findQuestion(pub, "q3");
    if (q.type !== "match") throw new Error("expected match");
    const rowIds = new Set(q.rows.map((r) => r.id));
    // No choice shares an id with any row, so ids cannot link a row to its answer.
    for (const c of q.choices) expect(rowIds.has(c.id)).toBe(false);
    // No object in the payload carries both a row id and a rightId (no pairing objects).
    const pairObjects: unknown[] = [];
    JSON.parse(json, (_k, v: unknown) => {
      if (typeof v === "object" && v !== null && !Array.isArray(v)) {
        const vals = Object.values(v);
        if (vals.some((x) => x === "p1" || x === "p2" || x === "p3") && vals.some((x) => x === "k9x2" || x === "m3q7" || x === "b8w1")) {
          pairObjects.push(v);
        }
      }
      return v;
    });
    expect(pairObjects).toEqual([]);
    expect(json).not.toContain("rightId");
  });
  it("keeps step and category content", () => {
    expect(pub.categories[0]?.steps[0]?.title).toBe("Step 1");
    expect(pub.categories[0]?.steps[0]?.body).toBe("Body");
    const c = findQuestion(pub, "q1");
    expect(c).toEqual({ id: "q1", type: "choice", prompt: "Pick one", options: choice.options });
    expect(findQuestion(pub, "q2")).toEqual({ id: "q2", type: "text", prompt: "Reflect" });
  });
  it("is deterministic for the same seed", () => {
    expect(toPublicOnboarding(content, "placement-7")).toEqual(pub);
  });
  it("never returns the correct order, also for two items, across many seeds", () => {
    for (let i = 0; i < 200; i++) {
      const p = toPublicOnboarding(content, `seed-${i}`);
      const q4 = findQuestion(p, "q4");
      const q5 = findQuestion(p, "q5");
      const q3 = findQuestion(p, "q3");
      if (q4.type !== "order" || q5.type !== "order" || q3.type !== "match") throw new Error("type");
      expect(new Set(q3.choices.map((x) => x.id))).toEqual(new Set(["k9x2", "m3q7", "b8w1"]));
      expect(q4.items.map((x) => x.id)).not.toEqual(["i1", "i2", "i3"]);
      expect(new Set(q4.items.map((x) => x.id))).toEqual(new Set(["i1", "i2", "i3"]));
      expect(q5.items.map((x) => x.id)).toEqual(["o2", "o1"]);
    }
  });
  it("shuffles match choices without excluding the original order (2 pairs: both orders occur)", () => {
    const twoPairs: MatchQuestion = {
      id: "m2",
      type: "match",
      prompt: "Match two",
      pairs: [
        { id: "a1", left: "L1", right: "R1", rightId: "z7t4" },
        { id: "a2", left: "L2", right: "R2", rightId: "c5n8" },
      ],
      explanation: "",
    };
    const c2: OnboardingContent = {
      categories: [{ id: "c", title: "C", steps: [{ id: "s", title: "S", body: "", questions: [twoPairs] }] }],
    };
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const q = findQuestion(toPublicOnboarding(c2, `seed-${i}`), "m2");
      if (q.type !== "match") throw new Error("expected match");
      seen.add(q.choices.map((c) => c.id).join(","));
    }
    expect(seen).toEqual(new Set(["z7t4,c5n8", "c5n8,z7t4"]));
  });
  it("produces different orders for different seeds", () => {
    const orders = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const q = findQuestion(toPublicOnboarding(content, `s${i}`), "q4");
      if (q.type === "order") orders.add(q.items.map((x) => x.id).join(","));
    }
    expect(orders.size).toBeGreaterThan(1);
  });
  it("does not mutate the input content", () => {
    const before = JSON.stringify(content);
    toPublicOnboarding(content, "x");
    expect(JSON.stringify(content)).toBe(before);
  });
});
