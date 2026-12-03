import { Hono } from "hono";
import type { Context } from "hono";
import { computeUnlocked, flattenStepIds, MAX_TRIES, stepIsReady } from "../../shared/steps";
import type { AnswerResult, OnboardingContent, Question, Step, StudentProgress, StudentViewDto } from "../../shared/types";
import { getPlacement, getPlacementWorkspaceId } from "../db/placements";
import {
  completeStep, getNotes, getStudentProgress, MAX_ATTEMPTS, recordAnswer, saveNotes, TooManyAttempts,
} from "../db/progress";
import { getTemplateOrNull } from "../db/template";
import type { Env } from "../env";
import { grade, parseAnswer, solutionFor, toPublicOnboarding } from "../grading";
import { hashToken } from "../token";

/** Links keep working this many days after the placement's end date. */
const GRACE_DAYS = 7;
const MAX_TOKEN_LENGTH = 64;
const DAY_MS = 86_400_000;
/** Request bodies are read as text and rejected above this many characters, before JSON.parse. */
const MAX_BODY_CHARS = 65_000;
const MAX_NOTES = 10_000;

const utcDay = (d: Date) => d.toISOString().slice(0, 10);

/** Last UTC day (YYYY-MM-DD) on which a link for a placement ending on `endDate` still works. */
function lastValidDay(endDate: string): string {
  return utcDay(new Date(Date.parse(`${endDate}T00:00:00Z`) + GRACE_DAYS * DAY_MS));
}

/**
 * Looks a placement id up by its token. Returns null for unknown, revoked or expired links
 * (callers must not tell these apart). `now` is injected so tests control the clock.
 */
export async function resolvePlacementId(db: D1Database, token: string, now: Date): Promise<number | null> {
  if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null;
  const row = await db
    .prepare("SELECT id, end_date, link_revoked_at FROM placements WHERE token_hash = ?")
    .bind(await hashToken(token))
    .first<{ id: number; end_date: string; link_revoked_at: string | null }>();
  if (!row || row.link_revoked_at !== null) return null;
  if (utcDay(now) > lastValidDay(row.end_date)) return null;
  return row.id;
}

/**
 * Per-student shuffle seed. Must not be guessable from what the student sees (a known seed would let
 * the shuffle be undone and reveal match pairings), so it is derived from stored values that are never
 * sent to the student, and is stable across requests.
 */
async function shuffleSeed(db: D1Database, placementId: number): Promise<string> {
  const r = await db
    .prepare("SELECT token_hash, created_at FROM placements WHERE id = ?")
    .bind(placementId)
    .first<{ token_hash: string; created_at: string }>();
  const material = `${r?.token_hash ?? ""}:${placementId}:${r?.created_at ?? ""}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Builds the student's view. Personal data from the placement, `company` and `onboarding` from the live
 * template. Explicit allow-list copy: nothing internal (id, e-mail, who ticked, answer keys) can leak by accident.
 * The only answer keys included are `progress.questions[id].solution` (and its explanation) for exhausted, not-correct questions.
 * Returns null when the placement no longer exists (e.g. deleted between the token check and this read).
 */
export async function buildStudentView(db: D1Database, placementId: number): Promise<StudentViewDto | null> {
  // The template is the one of the placement's own workspace.
  const workspaceId = await getPlacementWorkspaceId(db, placementId);
  if (workspaceId === null) return null;
  const [p, t, progress, notes, seed] = await Promise.all([
    getPlacement(db, workspaceId, placementId),
    getTemplateOrNull(db, workspaceId),
    getStudentProgress(db, placementId),
    getNotes(db, placementId),
    shuffleSeed(db, placementId),
  ]);
  if (!p || !t) return null;
  return {
    studentName: p.studentName, startDate: p.startDate, endDate: p.endDate, school: p.school, programme: p.programme,
    internship: {
      contactName: p.contactName, contactEmail: p.contactEmail, contactPhone: p.contactPhone,
      locationType: p.locationType, address: p.address, schedule: p.schedule, firstDayInfo: p.firstDayInfo,
      project: p.project, learningGoals: p.learningGoals, studentInfo: p.studentInfo,
      checklist: p.checklist.map(({ id, label, description, position, doneAt }) => ({ id, label, description, position, doneAt })),
    },
    company: {
      name: t.companyName, info: t.companyInfo, website: t.companyWebsite,
      resources: t.resources.map(({ kind, title, description, url }) => ({ kind, title, description, url })),
      glossary: t.glossary,
      faq: t.faq.map(({ question, answer }) => ({ question, answer })),
    },
    onboarding: toPublicOnboarding(t.onboarding, seed),
    progress: withSolutions(t.onboarding, progress),
    notes,
  };
}

const isGradable = (q: Question) => q.type !== "text";
const triesExhausted = (q: Question, p: { attempts: number; correct: boolean } | undefined) =>
  isGradable(q) && p !== undefined && !p.correct && p.attempts >= MAX_TRIES;

/**
 * Copies progress and adds the solution and explanation only for gradable questions whose tries are used up
 * without a correct answer (the same the third try's AnswerResult revealed).
 */
function withSolutions(content: OnboardingContent, progress: StudentProgress): StudentProgress {
  const questions: StudentProgress["questions"] = {};
  for (const [id, p] of Object.entries(progress.questions)) {
    questions[id] = { attempts: p.attempts, correct: p.correct, answer: p.answer, solution: null, explanation: "" };
  }
  for (const c of content.categories)
    for (const s of c.steps)
      for (const q of s.questions) {
        const p = Object.hasOwn(questions, q.id) ? questions[q.id] : undefined;
        // The q.type check narrows the type (text questions have no explanation); triesExhausted covers gradability at runtime.
        if (p && q.type !== "text" && triesExhausted(q, p)) {
          p.solution = solutionFor(q);
          p.explanation = q.explanation;
        }
      }
  return { questions, completedStepIds: [...progress.completedStepIds] };
}

function findStep(content: OnboardingContent, stepId: string): Step | undefined {
  for (const c of content.categories) for (const s of c.steps) if (s.id === stepId) return s;
  return undefined;
}

function findQuestion(content: OnboardingContent, questionId: string): { step: Step; question: Question } | undefined {
  for (const c of content.categories)
    for (const s of c.steps) for (const q of s.questions) if (q.id === questionId) return { step: s, question: q };
  return undefined;
}

/** Whether `stepId` is unlocked for this student against the live template. */
function isUnlocked(content: OnboardingContent, completedStepIds: string[], stepId: string): boolean {
  return computeUnlocked(flattenStepIds(content), new Set(completedStepIds)).unlocked.has(stepId);
}

type Ctx = Context<{ Bindings: Env }>;
type Parsed = { ok: true; value: Record<string, unknown> } | { ok: false; res: Response };

const error = (c: Ctx, status: 400 | 404 | 409 | 413 | 429, code: string) => c.json({ error: code }, status);

/** Reads the body as text, rejects oversize bodies before parsing, and requires a JSON object. */
async function readJsonObject(c: Ctx): Promise<Parsed> {
  const text = await c.req.text();
  if (text.length > MAX_BODY_CHARS) return { ok: false, res: error(c, 413, "too_large") };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, res: error(c, 400, "invalid_json") };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, res: error(c, 400, "invalid_body") };
  }
  return { ok: true, value: value as Record<string, unknown> };
}

/** The template of the placement's own workspace; null if the placement vanished meanwhile. */
async function templateOfPlacement(db: D1Database, placementId: number) {
  const workspaceId = await getPlacementWorkspaceId(db, placementId);
  return workspaceId === null ? null : getTemplateOrNull(db, workspaceId);
}

/** One fixed body for every link failure reason, so the response reveals nothing about the link. */
const linkInvalid = (c: Ctx) => c.body('{"error":"link_invalid"}', 404, { "Content-Type": "application/json" });

export const student = new Hono<{ Bindings: Env }>();

student.get("/:token", async (c) => {
  const id = await resolvePlacementId(c.env.DB, c.req.param("token"), new Date());
  if (id === null) return linkInvalid(c);
  const view = await buildStudentView(c.env.DB, id);
  return view ? c.json(view) : linkInvalid(c);
});

student.post("/:token/answers", async (c) => {
  const db = c.env.DB;
  const now = new Date();
  // The link is checked before the body is read, so every link failure gets the same response.
  const id = await resolvePlacementId(db, c.req.param("token"), now);
  if (id === null) return linkInvalid(c);

  const body = await readJsonObject(c);
  if (!body.ok) return body.res;
  const { questionId, answer: raw } = body.value;
  if (typeof questionId !== "string" || !("answer" in body.value)) return error(c, 400, "invalid_body");

  const t = await templateOfPlacement(db, id);
  if (!t) return linkInvalid(c);
  const found = findQuestion(t.onboarding, questionId);
  if (!found) return error(c, 400, "unknown_question");

  const progress = await getStudentProgress(db, id);
  if (!isUnlocked(t.onboarding, progress.completedStepIds, found.step.id)) return error(c, 409, "step_locked");
  const q = found.question;
  const stored = Object.hasOwn(progress.questions, questionId) ? progress.questions[questionId] : undefined;
  if (triesExhausted(q, stored)) return error(c, 409, "tries_exhausted");

  // Parsed against the question's own type: an answer of another shape is rejected here, before anything is stored.
  const answer = parseAnswer(q, raw);
  if (!answer) return error(c, 400, "invalid_answer");

  const graded = grade(q, answer);
  const limit = isGradable(q) ? MAX_TRIES : MAX_ATTEMPTS;
  let recorded: { attempts: number; alreadyCorrect: boolean };
  try {
    // The limit is also enforced atomically in the upsert, so a race cannot create an extra try.
    recorded = await recordAnswer(db, id, questionId, answer, graded.correct, now, limit);
  } catch (e) {
    if (e instanceof TooManyAttempts) {
      return isGradable(q) ? error(c, 409, "tries_exhausted") : error(c, 429, "too_many_attempts");
    }
    throw e;
  }
  // An already-correct answer stays correct, so the result reflects the stored state.
  const correct = recorded.alreadyCorrect || graded.correct;
  const exhausted = triesExhausted(q, { attempts: recorded.attempts, correct });
  // The explanation is revealed after a correct answer or once the tries are used up; the solution only then.
  const explanation = q.type !== "text" && (correct || exhausted) ? q.explanation : "";
  const result: AnswerResult = {
    correct,
    wrong: recorded.alreadyCorrect ? [] : graded.wrong,
    explanation,
    attempts: recorded.attempts,
    attemptsLeft: Math.max(0, limit - recorded.attempts),
    solution: exhausted ? solutionFor(q) : null,
  };
  return c.json(result);
});

student.post("/:token/steps/:stepId/complete", async (c) => {
  const db = c.env.DB;
  const now = new Date();
  const id = await resolvePlacementId(db, c.req.param("token"), now);
  if (id === null) return linkInvalid(c);

  const stepId = c.req.param("stepId");
  const t = await templateOfPlacement(db, id);
  if (!t) return linkInvalid(c);
  const step = findStep(t.onboarding, stepId);
  if (!step) return error(c, 404, "unknown_step");

  const progress = await getStudentProgress(db, id);
  // A completed step stays completed, even if its questions changed since.
  if (progress.completedStepIds.includes(stepId)) return c.body(null, 204);
  if (!isUnlocked(t.onboarding, progress.completedStepIds, stepId)) return error(c, 409, "step_locked");
  if (!stepIsReady(step.questions, progress.questions)) return error(c, 409, "step_not_ready");

  await completeStep(db, id, stepId, false, now);
  return c.body(null, 204);
});

student.put("/:token/notes", async (c) => {
  const db = c.env.DB;
  const id = await resolvePlacementId(db, c.req.param("token"), new Date());
  if (id === null) return linkInvalid(c);

  const body = await readJsonObject(c);
  if (!body.ok) return body.res;
  const keys = Object.keys(body.value);
  const text = body.value.text;
  if (keys.length !== 1 || typeof text !== "string") return error(c, 400, "invalid_body");
  if (text.length > MAX_NOTES) return error(c, 400, "notes_too_long");

  await saveNotes(db, id, text);
  return c.body(null, 204);
});
