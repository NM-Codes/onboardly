import type { Answer, QuestionProgress, StudentProgress } from "../../shared/types";

/** Upper bound on free-text rewrites, so a script cannot bloat a row. Graded questions pass a lower `maxAttempts` (MAX_TRIES). */
export const MAX_ATTEMPTS = 200;

export class TooManyAttempts extends Error {
  constructor() {
    super("too_many_attempts");
    this.name = "TooManyAttempts";
  }
}

/**
 * Records one submission as a single atomic upsert (no read-modify-write race).
 * - Already-correct questions are left untouched, except free text which may be rewritten.
 * - first_try_correct is only set on insert (the first attempt) and never changed afterwards.
 * - At `maxAttempts` (default MAX_ATTEMPTS) nothing is saved and TooManyAttempts is thrown.
 *   The limit is part of the upsert's WHERE, so concurrent requests cannot exceed it.
 */
export async function recordAnswer(
  db: D1Database,
  placementId: number,
  questionId: string,
  answer: Answer,
  correct: boolean,
  now: Date,
  maxAttempts: number = MAX_ATTEMPTS,
): Promise<{ attempts: number; alreadyCorrect: boolean }> {
  const ts = now.toISOString();
  const rewritable = "text" in answer;
  const upserted = await db
    .prepare(
      `INSERT INTO step_answers (placement_id, question_id, value, attempts, correct_at, first_try_correct, updated_at)
       VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6)
       ON CONFLICT(placement_id, question_id) DO UPDATE SET
         value = excluded.value,
         attempts = attempts + 1,
         correct_at = COALESCE(correct_at, excluded.correct_at),
         updated_at = excluded.updated_at
       WHERE attempts < ?7 AND (correct_at IS NULL OR ?8 = 1)
       RETURNING attempts`,
    )
    .bind(placementId, questionId, JSON.stringify(answer), correct ? ts : null, correct ? 1 : 0, ts, maxAttempts, rewritable ? 1 : 0)
    .first<{ attempts: number }>();
  if (upserted) return { attempts: upserted.attempts, alreadyCorrect: false };

  // The WHERE guard rejected the write (no row returned): already correct, or at the attempt limit.
  const row = await db
    .prepare("SELECT attempts, correct_at FROM step_answers WHERE placement_id = ? AND question_id = ?")
    .bind(placementId, questionId)
    .first<{ attempts: number; correct_at: string | null }>();
  if (row && row.correct_at !== null && !rewritable) return { attempts: row.attempts, alreadyCorrect: true };
  throw new TooManyAttempts();
}

/** A corrupt stored value must never break the whole progress read. */
function parseValue(value: string): Answer | null {
  try {
    return JSON.parse(value) as Answer;
  } catch {
    return null;
  }
}

export async function getStudentProgress(db: D1Database, placementId: number): Promise<StudentProgress> {
  const [answers, steps] = await db.batch([
    db.prepare("SELECT question_id, value, attempts, correct_at FROM step_answers WHERE placement_id = ?").bind(placementId),
    db.prepare("SELECT step_id FROM step_completions WHERE placement_id = ? ORDER BY completed_at, step_id").bind(placementId),
  ]);
  const questions: Record<string, QuestionProgress> = {};
  for (const r of answers!.results as { question_id: string; value: string; attempts: number; correct_at: string | null }[]) {
    questions[r.question_id] = { attempts: r.attempts, correct: r.correct_at !== null, answer: parseValue(r.value), solution: null };
  }
  return { questions, completedStepIds: (steps!.results as { step_id: string }[]).map((r) => r.step_id) };
}

/** Idempotent: the first completion (time and by_handler) is kept. */
export async function completeStep(
  db: D1Database,
  placementId: number,
  stepId: string,
  byHandler: boolean,
  now: Date,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO step_completions (placement_id, step_id, completed_at, by_handler) VALUES (?, ?, ?, ?)
       ON CONFLICT(placement_id, step_id) DO NOTHING`,
    )
    .bind(placementId, stepId, now.toISOString(), byHandler ? 1 : 0)
    .run();
}

export async function getNotes(db: D1Database, placementId: number): Promise<string> {
  const r = await db.prepare("SELECT student_notes FROM placements WHERE id = ?").bind(placementId).first<{ student_notes: string }>();
  return r?.student_notes ?? "";
}

export async function saveNotes(db: D1Database, placementId: number, text: string): Promise<void> {
  await db.prepare("UPDATE placements SET student_notes = ? WHERE id = ?").bind(text, placementId).run();
}
