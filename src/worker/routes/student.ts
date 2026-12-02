import { Hono } from "hono";
import type { StudentViewDto } from "../../shared/types";
import { getPlacement } from "../db/placements";
import type { Env } from "../env";
import { hashToken } from "../token";

/** Links keep working this many days after the placement's end date. */
const GRACE_DAYS = 7;
const MAX_TOKEN_LENGTH = 64;
const DAY_MS = 86_400_000;

const utcDay = (d: Date) => d.toISOString().slice(0, 10);

/** Last UTC day (YYYY-MM-DD) on which a link for a placement ending on `endDate` still works. */
function lastValidDay(endDate: string): string {
  return utcDay(new Date(Date.parse(`${endDate}T00:00:00Z`) + GRACE_DAYS * DAY_MS));
}

/**
 * Looks a placement up by its token. Returns null for unknown, revoked or expired links
 * (callers must not tell these apart). `now` is injected so tests control the clock.
 */
export async function findPlacementByToken(db: D1Database, token: string, now: Date): Promise<StudentViewDto | null> {
  if (token.length === 0 || token.length > MAX_TOKEN_LENGTH) return null;
  const row = await db
    .prepare("SELECT id, link_revoked_at FROM placements WHERE token_hash = ?")
    .bind(await hashToken(token))
    .first<{ id: number; link_revoked_at: string | null }>();
  if (!row || row.link_revoked_at !== null) return null;

  const p = await getPlacement(db, row.id);
  if (!p || utcDay(now) > lastValidDay(p.endDate)) return null;

  // Explicit allow-list copy: nothing internal (id, e-mail, who ticked) can leak by accident.
  return {
    companyName: p.companyName, companyInfo: p.companyInfo, companyWebsite: p.companyWebsite, resources: p.resources,
    contactName: p.contactName, contactEmail: p.contactEmail, contactPhone: p.contactPhone,
    locationType: p.locationType, address: p.address, schedule: p.schedule,
    supervisorInfo: p.supervisorInfo, preboardingInfo: p.preboardingInfo, firstDayInfo: p.firstDayInfo,
    firstWeekInfo: p.firstWeekInfo, ongoingInfo: p.ongoingInfo, glossary: p.glossary, faq: p.faq,
    studentName: p.studentName, startDate: p.startDate, endDate: p.endDate,
    project: p.project, learningGoals: p.learningGoals, studentInfo: p.studentInfo,
    school: p.school, programme: p.programme,
    checklist: p.checklist.map(({ id, label, description, position, doneAt }) => ({ id, label, description, position, doneAt })),
  };
}

export const student = new Hono<{ Bindings: Env }>();

student.get("/:token", async (c) => {
  const view = await findPlacementByToken(c.env.DB, c.req.param("token"), new Date());
  // One fixed body for every failure reason, so the response reveals nothing about the link.
  return view ? c.json(view) : c.body('{"error":"link_invalid"}', 404, { "Content-Type": "application/json" });
});
