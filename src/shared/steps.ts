// Step ordering helpers shared by the worker and the web client.
// Must not import anything from src/worker/.
import type { Answer, QuestionType, StudentProgress } from "./types";

/** Tries per gradable question (choice/match/order). After that the student may continue anyway. */
export const MAX_TRIES = 3;

/** True when a stored answer has the shape that belongs to the question type. */
function answerMatchesType(type: QuestionType, a: Answer | null): boolean {
  if (a === null) return false;
  switch (type) {
    case "choice":
      return "optionId" in a;
    case "text":
      return "text" in a;
    case "match":
      return "pairs" in a;
    case "order":
      return "order" in a;
  }
}

/** All step ids in display order: categories in order, steps in order within each category. */
export function flattenStepIds(c: { categories: { steps: { id: string }[] }[] }): string[] {
  return c.categories.flatMap((cat) => cat.steps.map((s) => s.id));
}

/**
 * Step i is unlocked when every step before it is completed.
 * The current step is the first step that is not completed (null when all are done).
 */
export function computeUnlocked(
  stepIds: string[],
  completed: ReadonlySet<string>,
): { unlocked: Set<string>; currentStepId: string | null } {
  const unlocked = new Set<string>();
  for (const id of stepIds) {
    unlocked.add(id);
    if (!completed.has(id)) return { unlocked, currentStepId: id };
  }
  return { unlocked, currentStepId: null };
}

/**
 * A step is ready to be completed when every graded question (choice/match/order) is correct
 * or has used up its MAX_TRIES tries, and every text question has an answer. The stored answer must also have the shape of the
 * question type (e.g. a question whose type changed in the template is not ready).
 * A step without questions is always ready.
 */
export function stepIsReady(
  questions: { id: string; type: QuestionType }[],
  progress: StudentProgress["questions"],
): boolean {
  return questions.every((q) => {
    if (!Object.hasOwn(progress, q.id)) return false;
    const p = progress[q.id];
    if (!p) return false;
    if (!answerMatchesType(q.type, p.answer)) return false;
    return q.type === "text" || p.correct || p.attempts >= MAX_TRIES;
  });
}
