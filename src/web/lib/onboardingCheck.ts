import type { OnboardingContent, Question } from "@shared/types";

// The same rules as the server's validateOnboarding (src/worker/onboardingValidation.ts), which stays the
// authority. Checked here so the editor can point at the field before saving. Keep the limits in sync.
export const LIMITS = {
  categories: 20,
  stepsPerCategory: 30,
  questionsPerStep: 20,
  options: 10,
  rows: 12,
  body: 10_000,
  short: 500,
} as const;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;

export interface Problem {
  /** DOM id of the field (or group) the problem belongs to; see fieldId(). */
  fieldId: string;
  message: string;
}

/** DOM id of an editor field, derived from the item's id (unique in the document) and the field name. */
export const fieldId = (itemId: string, field: string) => `ob-${itemId}-${field}`;

/** Human-readable names used in labels and messages, e.g. "step 1.2" and "question 3 in step 1.2". */
export const stepName = (ci: number, si: number) => `step ${ci + 1}.${si + 1}`;
export const questionName = (ci: number, si: number, qi: number) => `question ${qi + 1} in ${stepName(ci, si)}`;

/**
 * Which step a field (see fieldId()) is in: the step id, null for a field outside the steps (a category's title
 * or "Add step", "Add category"), undefined when no item in the document has it. Used to open the right step.
 */
export function stepOfField(content: OnboardingContent, id: string): string | null | undefined {
  const owns = (itemId: string) => id.startsWith(`ob-${itemId}-`) && /^[a-z]+$/.test(id.slice(`ob-${itemId}-`.length));
  if (owns("categories")) return null;
  for (const cat of content.categories) {
    if (owns(cat.id)) return null;
    for (const step of cat.steps) {
      const ids = [step.id, ...step.questions.flatMap((q) => [q.id, ...questionRowIds(q)])];
      if (ids.some(owns)) return step.id;
    }
  }
  return undefined;
}

function questionRowIds(q: Question): string[] {
  switch (q.type) {
    case "choice":
      return q.options.map((o) => o.id);
    case "match":
      return q.pairs.map((p) => p.id);
    case "order":
      return q.items.map((i) => i.id);
    default:
      return [];
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** All problems in document order; an empty list means the content can be sent. */
export function checkOnboarding(content: OnboardingContent): Problem[] {
  const problems: Problem[] = [];
  const seen = new Set<string>();
  const add = (itemId: string, field: string, message: string) => problems.push({ fieldId: fieldId(itemId, field), message });

  /** Required (or optional) short/long text within the server's limit. */
  const text = (itemId: string, field: string, value: string, where: string, what: string, opts: { required?: boolean; max?: number } = {}) => {
    const { required = true, max = LIMITS.short } = opts;
    if (required && value.trim() === "") add(itemId, field, `${cap(where)}: add ${what}.`);
    else if (value.length > max) add(itemId, field, `${cap(where)}: ${what.replace(/^(a|an|the) /, "")} is too long (max ${max} characters).`);
  };
  const id = (itemId: string, field: string, value: string, where: string) => {
    if (!ID_PATTERN.test(value)) add(itemId, field, `${cap(where)}: the internal id is invalid. Remove it and add it again.`);
    else if (seen.has(value)) add(itemId, field, `${cap(where)}: the internal id is used twice. Remove it and add it again.`);
    seen.add(value);
  };
  const rows = (q: Question, field: string, n: number, min: number, max: number, where: string, what: string) => {
    if (n < min) add(q.id, field, `${cap(where)}: add at least ${min} ${what}.`);
    else if (n > max) add(q.id, field, `${cap(where)}: at most ${max} ${what}.`);
  };

  if (content.categories.length > LIMITS.categories) add("categories", "add", `At most ${LIMITS.categories} categories.`);
  content.categories.forEach((cat, ci) => {
    const catWhere = `category ${ci + 1}`;
    id(cat.id, "title", cat.id, catWhere);
    text(cat.id, "title", cat.title, catWhere, "a title");
    if (cat.steps.length > LIMITS.stepsPerCategory) add(cat.id, "add", `${cap(catWhere)}: at most ${LIMITS.stepsPerCategory} steps.`);

    cat.steps.forEach((step, si) => {
      const where = stepName(ci, si);
      id(step.id, "title", step.id, where);
      text(step.id, "title", step.title, where, "a title");
      text(step.id, "body", step.body, where, "the text", { required: false, max: LIMITS.body });
      if (step.questions.length > LIMITS.questionsPerStep) add(step.id, "add", `${cap(where)}: at most ${LIMITS.questionsPerStep} questions.`);

      step.questions.forEach((q, qi) => {
        const qWhere = questionName(ci, si, qi);
        id(q.id, "prompt", q.id, qWhere);
        text(q.id, "prompt", q.prompt, qWhere, "the question");
        switch (q.type) {
          case "text":
            break;
          case "choice":
            rows(q, "options", q.options.length, 2, LIMITS.options, qWhere, "options");
            q.options.forEach((o, oi) => {
              id(o.id, "text", o.id, `option ${oi + 1} of ${qWhere}`);
              text(o.id, "text", o.text, `option ${oi + 1} of ${qWhere}`, "a text");
            });
            if (q.options.filter((o) => o.id === q.correctOptionId).length !== 1) add(q.id, "correct", `${cap(qWhere)}: mark the correct answer.`);
            text(q.id, "explanation", q.explanation, qWhere, "the explanation", { required: false });
            break;
          case "match":
            rows(q, "pairs", q.pairs.length, 2, LIMITS.rows, qWhere, "pairs");
            q.pairs.forEach((p, pi) => {
              const pWhere = `pair ${pi + 1} of ${qWhere}`;
              id(p.id, "left", p.id, pWhere);
              text(p.id, "left", p.left, pWhere, "the left text");
              text(p.id, "right", p.right, pWhere, "the right text");
              id(p.id, "right", p.rightId, pWhere);
            });
            text(q.id, "explanation", q.explanation, qWhere, "the explanation", { required: false });
            break;
          case "order":
            rows(q, "items", q.items.length, 3, LIMITS.rows, qWhere, "items");
            q.items.forEach((it, ii) => {
              id(it.id, "text", it.id, `item ${ii + 1} of ${qWhere}`);
              text(it.id, "text", it.text, `item ${ii + 1} of ${qWhere}`, "a text");
            });
            text(q.id, "explanation", q.explanation, qWhere, "the explanation", { required: false });
            break;
        }
      });
    });
  });
  return problems;
}
