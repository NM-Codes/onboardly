import type { Category, OnboardingContent, Question, Step } from "../shared/types";

const MAX_CATEGORIES = 20;
const MAX_STEPS_PER_CATEGORY = 30;
const MAX_QUESTIONS_PER_STEP = 20;
const MAX_OPTIONS = 10;
const MAX_ROWS = 12;
const MAX_BODY = 10_000;
const MAX_SHORT = 500;
// Must not start with "_": those ids are reserved for the student pages (/_internship, /_notes, …).
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

type Obj = Record<string, unknown>;
type Result<T> = { value: T } | { error: string };
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);

/** Text field: must be a string within the limit. Returned exactly as sent (no trimming). */
function text(o: Obj, key: string, label: string, max: number, required: boolean): Result<string> {
  const v = o[key];
  if (typeof v !== "string") return { error: `${label} ${key} must be a string` };
  if (v.length > max) return { error: `${label} ${key} is too long` };
  if (required && v.trim() === "") return { error: `${label} ${key} is required` };
  return { value: v };
}

/** Id field: must match the pattern and be unique across the whole document. */
function id(o: Obj, label: string, seen: Set<string>, key = "id"): Result<string> {
  const v = o[key];
  if (typeof v !== "string" || !ID_PATTERN.test(v)) return { error: `${label} ${key} is invalid` };
  if (seen.has(v)) return { error: `${label} ${key} "${v}" is not unique` };
  seen.add(v);
  return { value: v };
}

function list(o: Obj, key: string, label: string, min: number, max: number): Result<unknown[]> {
  const v = o[key];
  if (!Array.isArray(v)) return { error: `${label} ${key} must be a list` };
  if (v.length > max) return { error: `${label} has too many ${key}` };
  if (v.length < min) return { error: `${label} needs at least ${min} ${key}` };
  return { value: v };
}

function validateQuestion(x: unknown, seen: Set<string>): Result<Question> {
  if (!isObj(x)) return { error: "question must be an object" };
  const qid = id(x, "question", seen);
  if ("error" in qid) return qid;
  const prompt = text(x, "prompt", "question", MAX_SHORT, true);
  if ("error" in prompt) return prompt;
  const base = { id: qid.value, prompt: prompt.value };

  switch (x.type) {
    case "text":
      return { value: { ...base, type: "text" } };

    case "choice": {
      const opts = list(x, "options", "question", 2, MAX_OPTIONS);
      if ("error" in opts) return opts;
      const options: { id: string; text: string }[] = [];
      for (const o of opts.value) {
        if (!isObj(o)) return { error: "option must be an object" };
        const oid = id(o, "option", seen);
        if ("error" in oid) return oid;
        const t = text(o, "text", "option", MAX_SHORT, true);
        if ("error" in t) return t;
        options.push({ id: oid.value, text: t.value });
      }
      const correct = x.correctOptionId;
      if (typeof correct !== "string" || options.filter((o) => o.id === correct).length !== 1) {
        return { error: "correctOptionId must match exactly one option" };
      }
      const explanation = text(x, "explanation", "question", MAX_SHORT, false);
      if ("error" in explanation) return explanation;
      return { value: { ...base, type: "choice", options, correctOptionId: correct, explanation: explanation.value } };
    }

    case "match": {
      const rows = list(x, "pairs", "question", 2, MAX_ROWS);
      if ("error" in rows) return rows;
      const pairs: { id: string; left: string; right: string; rightId: string }[] = [];
      for (const p of rows.value) {
        if (!isObj(p)) return { error: "pair must be an object" };
        const pid = id(p, "pair", seen);
        if ("error" in pid) return pid;
        const left = text(p, "left", "pair", MAX_SHORT, true);
        if ("error" in left) return left;
        const right = text(p, "right", "pair", MAX_SHORT, true);
        if ("error" in right) return right;
        const rid = id(p, "pair", seen, "rightId");
        if ("error" in rid) return rid;
        pairs.push({ id: pid.value, left: left.value, right: right.value, rightId: rid.value });
      }
      const explanation = text(x, "explanation", "question", MAX_SHORT, false);
      if ("error" in explanation) return explanation;
      return { value: { ...base, type: "match", pairs, explanation: explanation.value } };
    }

    case "order": {
      // At least 3 items: with 2, the shuffled (never-correct) order would reveal the answer.
      const rows = list(x, "items", "question", 3, MAX_ROWS);
      if ("error" in rows) return rows;
      const items: { id: string; text: string }[] = [];
      for (const it of rows.value) {
        if (!isObj(it)) return { error: "item must be an object" };
        const iid = id(it, "item", seen);
        if ("error" in iid) return iid;
        const t = text(it, "text", "item", MAX_SHORT, true);
        if ("error" in t) return t;
        items.push({ id: iid.value, text: t.value });
      }
      const explanation = text(x, "explanation", "question", MAX_SHORT, false);
      if ("error" in explanation) return explanation;
      return { value: { ...base, type: "order", items, explanation: explanation.value } };
    }

    default:
      return { error: "question type is invalid" };
  }
}

function validateStep(x: unknown, seen: Set<string>): Result<Step> {
  if (!isObj(x)) return { error: "step must be an object" };
  const sid = id(x, "step", seen);
  if ("error" in sid) return sid;
  const title = text(x, "title", "step", MAX_SHORT, true);
  if ("error" in title) return title;
  const body = text(x, "body", "step", MAX_BODY, false);
  if ("error" in body) return body;
  const qs = list(x, "questions", "step", 0, MAX_QUESTIONS_PER_STEP);
  if ("error" in qs) return qs;
  const questions: Question[] = [];
  for (const q of qs.value) {
    const r = validateQuestion(q, seen);
    if ("error" in r) return r;
    questions.push(r.value);
  }
  return { value: { id: sid.value, title: title.value, body: body.value, questions } };
}

function validateCategory(x: unknown, seen: Set<string>): Result<Category> {
  if (!isObj(x)) return { error: "category must be an object" };
  const cid = id(x, "category", seen);
  if ("error" in cid) return cid;
  const title = text(x, "title", "category", MAX_SHORT, true);
  if ("error" in title) return title;
  const ss = list(x, "steps", "category", 0, MAX_STEPS_PER_CATEGORY);
  if ("error" in ss) return ss;
  const steps: Step[] = [];
  for (const s of ss.value) {
    const r = validateStep(s, seen);
    if ("error" in r) return r;
    steps.push(r.value);
  }
  return { value: { id: cid.value, title: title.value, steps } };
}

/** Validates guided-onboarding content. Returns the clean object or an error message; never throws. */
export function validateOnboarding(x: unknown): OnboardingContent | string {
  if (!isObj(x)) return "onboarding must be an object";
  const cs = list(x, "categories", "onboarding", 0, MAX_CATEGORIES);
  if ("error" in cs) return cs.error;
  const seen = new Set<string>();
  const categories: Category[] = [];
  for (const c of cs.value) {
    const r = validateCategory(c, seen);
    if ("error" in r) return r.error;
    categories.push(r.value);
  }
  return { categories };
}
