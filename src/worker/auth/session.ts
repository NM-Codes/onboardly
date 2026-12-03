import { hashToken } from "../token";
import { toB64Url } from "./b64";

export const SESSION_COOKIE = "onboardly_session";

export type SessionInfo = {
  workspaceId: number;
  userId: number | null;
  kind: "owner" | "demo";
  expiresAt: string;
};

/** Creates a session; returns the raw id (cookie value). Only its SHA-256 hex is stored. */
export async function createSession(
  db: D1Database,
  workspaceId: number,
  userId: number | null,
  expiresAt: Date,
): Promise<string> {
  const rawId = toB64Url(crypto.getRandomValues(new Uint8Array(32)));
  await db
    .prepare("INSERT INTO sessions (id_hash, workspace_id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await hashToken(rawId), workspaceId, userId, new Date().toISOString(), expiresAt.toISOString())
    .run();
  return rawId;
}

export async function readSession(db: D1Database, rawId: string, now: Date): Promise<SessionInfo | null> {
  const nowIso = now.toISOString();
  const row = await db
    .prepare(
      `SELECT s.workspace_id AS workspaceId, s.user_id AS userId, w.kind AS kind, s.expires_at AS expiresAt
       FROM sessions s JOIN workspaces w ON w.id = s.workspace_id
       WHERE s.id_hash = ? AND s.expires_at > ? AND (w.expires_at IS NULL OR w.expires_at > ?)`,
    )
    .bind(await hashToken(rawId), nowIso, nowIso)
    .first<SessionInfo>();
  return row ?? null;
}

export async function deleteSession(db: D1Database, rawId: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE id_hash = ?").bind(await hashToken(rawId)).run();
}

export function sessionCookie(rawId: string, expiresAt: Date): string {
  const maxAge = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
  return `${SESSION_COOKIE}=${rawId}; HttpOnly; Secure; SameSite=Strict; Path=/; Expires=${expiresAt.toUTCString()}; Max-Age=${maxAge}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0`;
}

export function readSessionCookie(header: string | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i === -1) continue;
    if (part.slice(0, i).trim() === SESSION_COOKIE) {
      const v = part.slice(i + 1).trim();
      return v === "" ? null : v;
    }
  }
  return null;
}
