import { MAX_TRIES } from "../../shared/steps";
import type { Answer, Question } from "../../shared/types";
import { grade, parseAnswer, solutionFor } from "../grading";
import { insertPlacementStatements } from "../db/placements";
import { createTemplate } from "../db/template";
import { generateToken, hashToken } from "../token";
import { sampleFreeTextAnswer, sampleStudents, sampleTemplate } from "./sample";

export const DEMO_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * A deliberately wrong (but well-formed) answer for a gradable question, or null when none exists
 * (e.g. a choice question with a single option, or a one-pair match).
 */
function wrongAnswer(q: Question): unknown {
  switch (q.type) {
    case "choice": {
      const wrong = q.options.find((o) => o.id !== q.correctOptionId);
      return wrong ? { optionId: wrong.id } : null;
    }
    case "match": {
      // Rotate the choices so no row keeps its own.
      if (q.pairs.length < 2) return null;
      const ids = q.pairs.map((p) => p.rightId);
      return { pairs: Object.fromEntries(q.pairs.map((p, i) => [p.id, ids[(i + 1) % ids.length]!])) };
    }
    case "order":
      return q.items.length < 2 ? null : { order: q.items.map((i) => i.id).reverse() };
    case "text":
      return null;
  }
}

/** The submissions a sample student makes for one question, in order. */
function submissionsFor(q: Question, allWrong: boolean): unknown[] {
  if (allWrong && q.type !== "text") {
    const wrong = wrongAnswer(q);
    // MAX_TRIES wrong answers: the admin sees "Used all 3 tries" and the step is still ready (stepIsReady).
    if (wrong !== null) return Array.from({ length: MAX_TRIES }, () => wrong);
  }
  const correct: Answer | null = q.type === "text" ? { text: sampleFreeTextAnswer } : solutionFor(q);
  return [correct];
}

/** Creates a demo workspace (24 h) with the sample template and 3 sample students. Returns its id. */
export async function createDemoWorkspace(db: D1Database, now: Date): Promise<number> {
  const ts = now.toISOString();
  const expiresAt = new Date(now.getTime() + DEMO_TTL_MS).toISOString();
  const ws = await db
    .prepare("INSERT INTO workspaces (kind, name, created_at, expires_at) VALUES ('demo', 'Demo workspace', ?, ?) RETURNING id")
    .bind(ts, expiresAt)
    .first<{ id: number }>();
  const workspaceId = ws!.id;
  try {
    await createTemplate(db, workspaceId, sampleTemplate);
    const start = ts.slice(0, 10);
    const end = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const steps = sampleTemplate.onboarding.categories.flatMap((c) => c.steps);

    // One db.batch per student (a batch is a single D1 query; Workers Free allows 50 queries per request).
    // Every answer goes through the real parseAnswer/grade; the step_answers row written is what recordAnswer
    // would have left after the same submissions (attempts, first correct time, first_try_correct, last value).
    for (const s of sampleStudents) {
      // The raw link token is dropped on purpose: only its hash is stored, nobody can open these links.
      const tokenHash = await hashToken(generateToken());
      const byToken = "(SELECT id FROM placements WHERE token_hash = ?1)";
      const stmts = insertPlacementStatements(
        db, workspaceId, sampleTemplate,
        {
          studentName: s.studentName, studentEmail: s.studentEmail, startDate: start, endDate: end,
          project: s.project, learningGoals: s.learningGoals, studentInfo: "", school: s.school, programme: s.programme,
        },
        tokenHash,
      );
      for (const [i, step] of steps.entries()) {
        if (i >= s.stepsDone && step.id !== s.startedStepId) continue;
        for (const q of step.questions) {
          let attempts = 0;
          let correctAt: string | null = null;
          let firstTry = 0;
          let last: Answer | null = null;
          for (const raw of submissionsFor(q, step.id === s.usedAllTriesOn)) {
            const answer = parseAnswer(q, raw);
            if (!answer) throw new Error(`sample answer for ${q.id} does not parse`);
            const correct = grade(q, answer).correct;
            attempts++;
            if (attempts === 1 && correct) firstTry = 1;
            if (correct && correctAt === null) correctAt = ts;
            last = answer;
          }
          stmts.push(
            db
              .prepare(
                `INSERT INTO step_answers (placement_id, question_id, value, attempts, correct_at, first_try_correct, updated_at)
                 VALUES (${byToken}, ?2, ?3, ?4, ?5, ?6, ?7)`,
              )
              .bind(tokenHash, q.id, JSON.stringify(last), attempts, correctAt, firstTry, ts),
          );
        }
        if (i < s.stepsDone) {
          stmts.push(
            db
              .prepare(`INSERT INTO step_completions (placement_id, step_id, completed_at, by_handler) VALUES (${byToken}, ?2, ?3, 0)`)
              .bind(tokenHash, step.id, ts),
          );
        }
      }
      if (s.note) stmts.push(db.prepare("UPDATE placements SET student_notes = ? WHERE token_hash = ?").bind(s.note, tokenHash));
      await db.batch(stmts);
    }
  } catch (e) {
    await deleteDemoWorkspace(db, workspaceId);
    throw e;
  }
  return workspaceId;
}

/**
 * Best effort: cascade removes everything created so far. Never throws, so the caller can rethrow the ORIGINAL error.
 * If this fails too, workspaces.expires_at (24 h) plus the hourly cleanup cron is the backstop.
 */
export async function deleteDemoWorkspace(db: D1Database, workspaceId: number): Promise<void> {
  try {
    await db.prepare("DELETE FROM workspaces WHERE id = ?").bind(workspaceId).run();
  } catch {
    // see above
  }
}
