/**
 * Client-side session helpers. The session itself is an HttpOnly cookie the page cannot read; the client only learns
 * that it has ended when an admin API call answers 401.
 */

const SESSION_ENDED = "onboardly:session-ended";

/** Announces that the server no longer accepts the session (called by the API layer on a 401 from an admin call). */
export function announceSessionEnded() {
  window.dispatchEvent(new Event(SESSION_ENDED));
}

/** Calls `listener` whenever the session has ended; returns a function that stops listening. */
export function onSessionEnded(listener: () => void): () => void {
  window.addEventListener(SESSION_ENDED, listener);
  return () => window.removeEventListener(SESSION_ENDED, listener);
}

/** Where the app sends the handler when the session has ended; the login page shows "Your session has ended." */
export const SESSION_ENDED_PATH = "/login?ended=1";

/** Whole hours left until `expiresAt`, rounded up and never below 1 (the workspace is gone once it reaches 0). */
export function hoursLeft(expiresAt: string, now: number = Date.now()): number {
  const ms = new Date(expiresAt).getTime() - now;
  return Number.isFinite(ms) ? Math.max(1, Math.ceil(ms / 3_600_000)) : 1;
}
