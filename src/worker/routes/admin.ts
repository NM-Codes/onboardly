import { Hono } from "hono";
import type { Context } from "hono";
import {
  addChecklistItem, createPlacement, deleteChecklistItem, deletePlacement, getPlacement,
  listPlacements, regenerateToken, revokeLink, updateChecklistItem, updatePlacement,
} from "../db/placements";
import { MAX_TRIES } from "../../shared/steps";
import type { AdminAnswerRow, AdminOnboardingDto, QuestionStat } from "../../shared/types";
import { completeStep, getAdminProgress, getNotes, getQuestionCounts } from "../db/progress";
import { getTemplate, saveTemplate } from "../db/template";
import type { Env } from "../env";
import {
  validateChecklistEntry, validateChecklistPatch, validateOnboardingInfo,
  validatePlacementInput, validateTemplate,
} from "../validation";

export type AdminApp = { Bindings: Env; Variables: { userEmail: string } };

export const admin = new Hono<AdminApp>();

type Ctx = Context<AdminApp>;
const notFound = (c: Ctx) => c.json({ error: "not_found" }, 404);
/** Upper bound for the stored onboarding JSON (characters). */
const MAX_ONBOARDING_CHARS = 1_000_000;
const invalid = (c: Ctx, message: string) => c.json({ error: "validation_failed", message }, 400);
const linkFor = (c: Ctx, token: string) => `${new URL(c.req.url).origin}/s/${token}`;

/** Path ids must be positive integers; anything else is simply "not found". */
const parseId = (s: string | undefined): number | null => (s !== undefined && /^[1-9]\d{0,9}$/.test(s) ? Number(s) : null);

async function readJson(c: Ctx): Promise<{ ok: true; body: unknown } | { ok: false; res: Response }> {
  try {
    return { ok: true, body: await c.req.json() };
  } catch {
    return { ok: false, res: c.json({ error: "invalid_json" }, 400) };
  }
}

admin.get("/template", async (c) => c.json(await getTemplate(c.env.DB)));

admin.put("/template", async (c) => {
  const b = await readJson(c);
  if (!b.ok) return b.res;
  const t = validateTemplate(b.body);
  if (typeof t === "string") return invalid(c, t);
  if (JSON.stringify(t.onboarding).length > MAX_ONBOARDING_CHARS) return invalid(c, "Onboarding content is too large");
  return c.json(await saveTemplate(c.env.DB, t));
});

admin.get("/placements", async (c) => c.json(await listPlacements(c.env.DB)));

admin.post("/placements", async (c) => {
  const b = await readJson(c);
  if (!b.ok) return b.res;
  const input = validatePlacementInput(b.body);
  if (typeof input === "string") return invalid(c, input);
  const { placement, token } = await createPlacement(c.env.DB, input);
  return c.json({ placement, link: linkFor(c, token) }, 201);
});

admin.get("/placements/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const p = id && (await getPlacement(c.env.DB, id));
  return p ? c.json(p) : notFound(c);
});

admin.patch("/placements/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  const existing = id ? await getPlacement(c.env.DB, id) : null;
  if (!id || !existing) return notFound(c);
  const b = await readJson(c);
  if (!b.ok) return b.res;
  if (typeof b.body !== "object" || b.body === null || Array.isArray(b.body)) return invalid(c, "body must be an object");

  // Merge the patch over the stored values, then validate the whole result.
  const { id: _id, linkRevokedAt: _r, checklist: _c, stepsDone: _d, stepsTotal: _t, ...current } = existing;
  const merged = { ...current, ...(b.body as object) };
  const info = validateOnboardingInfo(merged);
  if (typeof info === "string") return invalid(c, info);
  const input = validatePlacementInput(merged);
  if (typeof input === "string") return invalid(c, input);

  const updated = await updatePlacement(c.env.DB, id, { ...info, ...input });
  return updated ? c.json(updated) : notFound(c);
});

admin.delete("/placements/:id", async (c) => {
  const id = parseId(c.req.param("id"));
  return id && (await deletePlacement(c.env.DB, id)) ? c.body(null, 204) : notFound(c);
});

admin.post("/placements/:id/regenerate-link", async (c) => {
  const id = parseId(c.req.param("id"));
  const token = id ? await regenerateToken(c.env.DB, id) : null;
  return token ? c.json({ link: linkFor(c, token) }) : notFound(c);
});

admin.post("/placements/:id/revoke-link", async (c) => {
  const id = parseId(c.req.param("id"));
  return id && (await revokeLink(c.env.DB, id)) ? c.body(null, 204) : notFound(c);
});

admin.post("/placements/:id/checklist", async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id) return notFound(c);
  const b = await readJson(c);
  if (!b.ok) return b.res;
  const entry = validateChecklistEntry(b.body);
  if (typeof entry === "string") return invalid(c, entry);
  const item = await addChecklistItem(c.env.DB, id, entry);
  return item ? c.json(item, 201) : notFound(c);
});

admin.patch("/placements/:id/checklist/:itemId", async (c) => {
  const id = parseId(c.req.param("id"));
  const itemId = parseId(c.req.param("itemId"));
  if (!id || !itemId) return notFound(c);
  const b = await readJson(c);
  if (!b.ok) return b.res;
  const patch = validateChecklistPatch(b.body);
  if (typeof patch === "string") return invalid(c, patch);
  const item = await updateChecklistItem(c.env.DB, id, itemId, patch, c.get("userEmail"));
  return item ? c.json(item) : notFound(c);
});

admin.delete("/placements/:id/checklist/:itemId", async (c) => {
  const id = parseId(c.req.param("id"));
  const itemId = parseId(c.req.param("itemId"));
  return id && itemId && (await deleteChecklistItem(c.env.DB, id, itemId)) ? c.body(null, 204) : notFound(c);
});

admin.get("/placements/:id/onboarding", async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id || !(await getPlacement(c.env.DB, id))) return notFound(c);
  const [t, progress, notes] = await Promise.all([getTemplate(c.env.DB), getAdminProgress(c.env.DB, id), getNotes(c.env.DB, id)]);
  const stored = new Map(progress.answers.map((a) => [a.questionId, a]));
  const answers: AdminAnswerRow[] = [];
  // Template order; answers for questions that are no longer in the template are omitted.
  for (const cat of t.onboarding.categories)
    for (const s of cat.steps)
      for (const q of s.questions) {
        const a = stored.get(q.id);
        if (!a) continue;
        const gradable = q.type !== "text";
        answers.push({
          questionId: q.id, stepId: s.id, stepTitle: s.title, type: q.type, prompt: q.prompt,
          attempts: a.attempts, correct: a.correct,
          triesUsedUp: gradable && !a.correct && a.attempts >= MAX_TRIES,
          firstTryCorrect: gradable ? a.firstTryCorrect : null,
          answer: a.answer,
        });
      }
  const dto: AdminOnboardingDto = { notes, completedStepIds: progress.completedStepIds, byHandlerStepIds: progress.byHandlerStepIds, answers };
  return c.json(dto);
});

admin.post("/placements/:id/steps/:stepId/complete", async (c) => {
  const id = parseId(c.req.param("id"));
  if (!id || !(await getPlacement(c.env.DB, id))) return notFound(c);
  const stepId = c.req.param("stepId");
  const t = await getTemplate(c.env.DB);
  if (!t.onboarding.categories.some((cat) => cat.steps.some((s) => s.id === stepId))) return notFound(c);
  await completeStep(c.env.DB, id, stepId, true, new Date());
  return c.body(null, 204);
});

admin.get("/question-stats", async (c) => {
  const [t, counts] = await Promise.all([getTemplate(c.env.DB), getQuestionCounts(c.env.DB)]);
  const stats: QuestionStat[] = [];
  for (const cat of t.onboarding.categories)
    for (const s of cat.steps)
      for (const q of s.questions) {
        const n = counts.get(q.id);
        stats.push({ questionId: q.id, stepTitle: s.title, prompt: q.prompt, students: n?.students ?? 0, firstTryCorrect: q.type === "text" ? 0 : (n?.firstTryCorrect ?? 0) });
      }
  return c.json(stats);
});
