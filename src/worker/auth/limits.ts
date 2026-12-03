export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;

/** True if ANY of the keys has `max` (default MAX_FAILURES) or more failures within the window. */
export async function isLockedOut(db: D1Database, keys: string[], now: Date, max = MAX_FAILURES): Promise<boolean> {
  const since = new Date(now.getTime() - WINDOW_MS).toISOString();
  for (const key of keys) {
    const row = await db
      .prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE key = ? AND at > ?")
      .bind(key, since)
      .first<{ n: number }>();
    if ((row?.n ?? 0) >= max) return true;
  }
  return false;
}

export async function recordFailure(db: D1Database, keys: string[], now: Date): Promise<void> {
  const at = now.toISOString();
  const since = new Date(now.getTime() - WINDOW_MS).toISOString();
  await db.batch([
    ...keys.map((key) => db.prepare("INSERT INTO login_attempts (key, at) VALUES (?, ?)").bind(key, at)),
    // Prune rows outside the window so the table stays small.
    // Demo-start rows (`demo:<ip>`) have a longer window and are pruned by demo/limits.ts.
    db.prepare("DELETE FROM login_attempts WHERE at <= ? AND key NOT LIKE 'demo:%'").bind(since),
  ]);
}

export function clientIp(req: Request): string {
  return req.headers.get("CF-Connecting-IP") || "local";
}

/** Removes one attempt per key recorded at exactly `now` (undoes a recordFailure made for an attempt that succeeded). */
export async function forgetAttempt(db: D1Database, keys: string[], now: Date): Promise<void> {
  const at = now.toISOString();
  await db.batch(
    keys.map((key) =>
      db
        .prepare("DELETE FROM login_attempts WHERE rowid IN (SELECT rowid FROM login_attempts WHERE key = ? AND at = ? LIMIT 1)")
        .bind(key, at),
    ),
  );
}
