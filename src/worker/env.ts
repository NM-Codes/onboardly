export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ENVIRONMENT: string;
  /** Cloudflare Email Service binding (added in wrangler.jsonc once a sending domain exists). */
  EMAIL?: SendEmail;
  /** Sender address; empty means no email is sent. */
  EMAIL_FROM: string;
}
