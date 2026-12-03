// Demo sandbox limits. Start attempts reuse login_attempts with the key `demo:<ip>` and a longer window.
export const DEMO_MAX_PER_IP = 5;
export const DEMO_WINDOW_MS = 60 * 60 * 1000;
export const DEMO_MAX_ACTIVE = 300;

export async function recordDemoStart(db: D1Database, ip: string, now: Date): Promise<void> {
  await db.batch([
    db.prepare("INSERT INTO login_attempts (key, at) VALUES (?, ?)").bind(`demo:${ip}`, now.toISOString()),
    db
      .prepare("DELETE FROM login_attempts WHERE key LIKE 'demo:%' AND at <= ?")
      .bind(new Date(now.getTime() - DEMO_WINDOW_MS).toISOString()),
  ]);
}

export async function demoStartsFromIp(db: D1Database, ip: string, now: Date): Promise<number> {
  const since = new Date(now.getTime() - DEMO_WINDOW_MS).toISOString();
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > ?")
    .bind(`demo:${ip}`, since)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

export async function activeDemoCount(db: D1Database, now: Date): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM workspaces WHERE kind = 'demo' AND expires_at > ?")
    .bind(now.toISOString())
    .first<{ n: number }>();
  return row?.n ?? 0;
}
