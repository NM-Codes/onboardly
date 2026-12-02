// Server-side grading and answer-key protection. Pure functions, no I/O.
// The answer key (correctOptionId, explanations, match pairings, correct order) never leaves this module
// through toPublicOnboarding. Match answers map row id (pair.id) -> choice id (pair.rightId).
import type {
  Answer,
  MatchQuestion,
  OnboardingContent,
  OrderQuestion,
  PublicOnboarding,
  PublicQuestion,
  Question,
} from "../shared/types";

const MAX_TEXT_ANSWER = 2000;

type Obj = Record<string, unknown>;

function isPlainObject(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Exactly one own key, named `key`. Extra keys are rejected. */
function singleKey(raw: unknown, key: string): unknown {
  if (!isPlainObject(raw)) return undefined;
  const keys = Object.keys(raw);
  if (keys.length !== 1 || keys[0] !== key) return undefined;
  return raw[key];
}

/**
 * Validates a student's raw answer against the question's shape.
 * Returns null for anything malformed: wrong keys or types, unknown ids, wrong counts,
 * duplicates in `order`, empty/whitespace-only text or text over 2000 characters.
 */
export function parseAnswer(q: Question, raw: unknown): Answer | null {
  switch (q.type) {
    case "choice": {
      const optionId = singleKey(raw, "optionId");
      if (typeof optionId !== "string") return null;
      return q.options.some((o) => o.id === optionId) ? { optionId } : null;
    }
    case "text": {
      const text = singleKey(raw, "text");
      if (typeof text !== "string" || text.length > MAX_TEXT_ANSWER) return null;
      const trimmed = text.trim();
      return trimmed === "" ? null : { text: trimmed };
    }
    case "match": {
      const pairs = singleKey(raw, "pairs");
      if (!isPlainObject(pairs)) return null;
      const rowIds = new Set(q.pairs.map((p) => p.id));
      const choiceIds = new Set(q.pairs.map((p) => p.rightId));
      const entries = Object.entries(pairs);
      if (entries.length !== rowIds.size) return null;
      for (const [rowId, choiceId] of entries) {
        if (!rowIds.has(rowId) || typeof choiceId !== "string" || !choiceIds.has(choiceId)) return null;
      }
      // Every row is present (count matches and all keys are known, own keys are unique).
      // Object.fromEntries defines own data properties, so a "__proto__" key cannot touch the prototype.
      return { pairs: Object.fromEntries(entries as [string, string][]) };
    }
    case "order": {
      const order = singleKey(raw, "order");
      if (!Array.isArray(order) || order.length !== q.items.length) return null;
      const ids = new Set(q.items.map((i) => i.id));
      const seen = new Set<string>();
      for (const id of order) {
        if (typeof id !== "string" || !ids.has(id) || seen.has(id)) return null;
        seen.add(id);
      }
      return { order: [...(order as string[])] };
    }
  }
}

/**
 * Grades a parsed answer. `wrong` lists the match rows / order items that are wrong
 * (always empty for `choice`). `text` is always correct.
 * An answer of the wrong shape for the question is graded as incorrect.
 */
export function grade(q: Question, a: Answer): { correct: boolean; wrong: string[] } {
  switch (q.type) {
    case "choice":
      return { correct: "optionId" in a && a.optionId === q.correctOptionId, wrong: [] };
    case "text":
      return { correct: true, wrong: [] };
    case "match": {
      if (!("pairs" in a)) return { correct: false, wrong: q.pairs.map((p) => p.id) };
      const wrong = q.pairs
        .filter((p) => !(Object.hasOwn(a.pairs, p.id) && a.pairs[p.id] === p.rightId))
        .map((p) => p.id);
      return { correct: wrong.length === 0, wrong };
    }
    case "order": {
      if (!("order" in a)) return { correct: false, wrong: q.items.map((i) => i.id) };
      const wrong: string[] = [];
      a.order.forEach((id, i) => {
        if (q.items[i]?.id !== id) wrong.push(id);
      });
      const correct = wrong.length === 0 && a.order.length === q.items.length;
      return { correct, wrong };
    }
  }
}

/**
 * The correct answer of a gradable question, in the same shape a student submits.
 * Only for questions whose tries are used up; text has no solution (null).
 */
export function solutionFor(q: Question): Answer | null {
  switch (q.type) {
    case "choice":
      return { optionId: q.correctOptionId };
    case "match":
      return { pairs: Object.fromEntries(q.pairs.map((p) => [p.id, p.rightId])) };
    case "order":
      return { order: q.items.map((i) => i.id) };
    case "text":
      return null;
  }
}

// --- Deterministic shuffling -------------------------------------------------

/** 32-bit FNV-1a hash of a string, used to seed the PRNG. */
function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, seeded PRNG returning floats in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fisherYates<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

const MAX_RESHUFFLES = 20;

/**
 * Deterministic shuffle (same seed → same order) that never returns the original order
 * when there are at least two items with distinct ids. Re-shuffles with the same PRNG stream
 * until the order differs; as a last resort (practically unreachable) it rotates by one.
 */
function shuffleAwayFromOriginal<T extends { id: string }>(items: readonly T[], seed: string): T[] {
  const original = items.map((i) => i.id).join("\u0000");
  const differs = (xs: T[]) => xs.map((i) => i.id).join("\u0000") !== original;
  if (new Set(items.map((i) => i.id)).size < 2) return [...items];
  const rand = mulberry32(hashSeed(seed));
  for (let attempt = 0; attempt < MAX_RESHUFFLES; attempt++) {
    const shuffled = fisherYates(items, rand);
    if (differs(shuffled)) return shuffled;
  }
  const rotated = [...items.slice(1), ...items.slice(0, 1)];
  return differs(rotated) ? rotated : [...items];
}

/**
 * Rows are exposed by pair id, choices by rightId (an independent id), so nothing in the
 * payload links a row to its correct choice by id. Choices use a plain seeded shuffle on purpose:
 * excluding the original order would itself leak information (with 2 pairs it would always
 * reveal the mapping). Every permutation, including the original, is possible.
 */
function publicMatch(q: MatchQuestion, seed: string): PublicQuestion {
  const choices = q.pairs.map((p) => ({ id: p.rightId, text: p.right }));
  return {
    id: q.id,
    type: "match",
    prompt: q.prompt,
    rows: q.pairs.map((p) => ({ id: p.id, left: p.left })),
    choices: fisherYates(choices, mulberry32(hashSeed(seed))),
  };
}

function publicOrder(q: OrderQuestion, seed: string): PublicQuestion {
  return {
    id: q.id,
    type: "order",
    prompt: q.prompt,
    items: shuffleAwayFromOriginal(q.items, seed).map((i) => ({ id: i.id, text: i.text })),
  };
}

function toPublicQuestion(q: Question, seed: string): PublicQuestion {
  switch (q.type) {
    case "choice":
      return { id: q.id, type: "choice", prompt: q.prompt, options: q.options.map((o) => ({ id: o.id, text: o.text })) };
    case "text":
      return { id: q.id, type: "text", prompt: q.prompt };
    case "match":
      return publicMatch(q, seed);
    case "order":
      return publicOrder(q, seed);
  }
}

/**
 * Builds the student-facing onboarding: strips every answer key and explanation and shuffles
 * match choices and order items deterministically per question with `${seed}:${questionId}`
 * (order items are never left in the correct order; match choices may be, see publicMatch)
 * (pass the placement id as `seed`). Fields are copied explicitly, so unknown/extra fields never leak.
 */
export function toPublicOnboarding(content: OnboardingContent, seed: string): PublicOnboarding {
  return {
    categories: content.categories.map((c) => ({
      id: c.id,
      title: c.title,
      steps: c.steps.map((s) => ({
        id: s.id,
        title: s.title,
        body: s.body,
        questions: s.questions.map((q) => toPublicQuestion(q, `${seed}:${q.id}`)),
      })),
    })),
  };
}
