import type { EmailResult } from "../shared/types";
import type { Env } from "./env";

export const DEMO_EMAIL_CAP = 3;
export const DAILY_EMAIL_CAP = 50;
const MAX_NAME = 80;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Same shape check as the client's safeMailto: no whitespace, no header injection characters. */
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export interface StudentLinkMail {
  workspaceId: number;
  kind: "owner" | "demo";
  to: string;
  studentName: string;
  companyName: string;
  /** Always the server-generated student URL. */
  link: string;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
/** Control characters (CR/LF would allow header injection in the subject) become spaces. */
const clip = (s: string) => s.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_NAME);
const SEND_TIMEOUT_MS = 10_000;

/** Visible in Workers logs; deliberately no addresses, names or links. */
function logSendError(workspaceId: number, err: unknown) {
  const e = err as { code?: unknown; message?: unknown } | null;
  console.error("email send failed", { workspaceId, code: typeof e?.code === "string" ? e.code : undefined, message: typeof e?.message === "string" ? e.message : undefined });
}

/**
 * Emails the student link with fixed content. Every attempt that passes the checks is logged in email_log
 * (also failed sends). The slot is reserved with one conditional INSERT, so caps hold under parallel requests.
 */
export async function sendStudentLink(
  env: Env, db: D1Database, m: StudentLinkMail, now = new Date(), timeoutMs = SEND_TIMEOUT_MS,
): Promise<EmailResult> {
  try {
    return await attempt(env, db, m, now, timeoutMs);
  } catch (err) {
    logSendError(m.workspaceId, err);
    // Never throw to the route: the link must still be returned to the handler.
    return { status: "not_sent", reason: "not_allowed" };
  }
}

async function attempt(env: Env, db: D1Database, m: StudentLinkMail, now: Date, timeoutMs: number): Promise<EmailResult> {
  if (!env.EMAIL_FROM || !env.EMAIL) return { status: "not_sent", reason: "not_configured" };
  const to = m.to.trim();
  if (!EMAIL_RE.test(to)) return { status: "not_sent", reason: "not_allowed" };

  const reserve = await db
    .prepare(
      `INSERT INTO email_log (workspace_id, at, ok)
       SELECT ?1, ?2, 0
       WHERE (SELECT COUNT(*) FROM email_log WHERE at >= ?3) < ?4
         AND (?5 = 'owner' OR (SELECT COUNT(*) FROM email_log WHERE workspace_id = ?1) < ?6)`,
    )
    .bind(m.workspaceId, now.toISOString(), new Date(now.getTime() - DAY_MS).toISOString(), DAILY_EMAIL_CAP, m.kind, DEMO_EMAIL_CAP)
    .run();
  if (reserve.meta.changes === 0) return { status: "not_sent", reason: "limit_reached" };
  const logId = reserve.meta.last_row_id;

  const firstName = clip(m.studentName).split(/\s+/)[0] || "there";
  const company = clip(m.companyName) || "your company";
  const text = [
    `Hi ${firstName},`,
    "",
    `Here is your personal link to your onboarding at ${company}:`,
    "",
    m.link,
    "",
    "You don't need an account. Please keep the link to yourself.",
  ].join("\n");
  const html =
    `<p>Hi ${escapeHtml(firstName)},</p>` +
    `<p>Here is your personal link to your onboarding at ${escapeHtml(company)}:</p>` +
    `<p><a href="${escapeHtml(m.link)}">${escapeHtml(m.link)}</a></p>` +
    `<p>You don't need an account. Please keep the link to yourself.</p>`;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      env.EMAIL.send({
        to,
        from: { email: env.EMAIL_FROM, name: "Onboardly" },
        subject: `Your onboarding at ${company}`,
        text,
        html,
      }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("email send timed out")), timeoutMs); }),
    ]);
  } catch (err) {
    logSendError(m.workspaceId, err);
    return { status: "not_sent", reason: "not_allowed" };
  } finally {
    clearTimeout(timer);
  }
  try {
    await db.prepare("UPDATE email_log SET ok = 1 WHERE rowid = ?").bind(logId).run();
  } catch {
    // The mail went out; a failed bookkeeping update must not hide that.
  }
  return { status: "sent" };
}
