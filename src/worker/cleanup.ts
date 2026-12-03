/**
 * Hourly housekeeping (Cron Trigger). All timestamps are ISO strings bound as parameters.
 * Only kind = 'demo' workspaces are ever deleted; the owner workspace is never touched.
 * Deleting a workspace cascades to everything it owns (placements, template, users, sessions, ...).
 */
export async function cleanup(db: D1Database, now: Date): Promise<{ workspaces: number }> {
  const iso = (ms: number) => new Date(now.getTime() + ms).toISOString();
  const DAY = 24 * 60 * 60 * 1000;
  const [, ws] = await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now.toISOString()),
    db.prepare("DELETE FROM workspaces WHERE kind = 'demo' AND expires_at IS NOT NULL AND expires_at < ?").bind(now.toISOString()),
    db.prepare("DELETE FROM login_attempts WHERE at < ?").bind(iso(-DAY)),
    db.prepare("DELETE FROM email_log WHERE at < ?").bind(iso(-2 * DAY)),
  ]);
  return { workspaces: ws!.meta.changes };
}
