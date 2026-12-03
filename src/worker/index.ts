import { Hono } from "hono";
import {
  type AppEnv, redirectIfSession, requireApiSession, requirePageSession, requireSameOrigin,
} from "./auth/middleware";
import { cleanup } from "./cleanup";
import type { Env } from "./env";
import { admin } from "./routes/admin";
import { auth } from "./routes/auth";
import { student } from "./routes/student";

export const app = new Hono<AppEnv>();

/** Student links are secrets: never cache, never leak them via Referer, never index. */
app.use("/api/student/*", privacyHeaders());
app.use("/s/*", privacyHeaders());

function privacyHeaders(): import("hono").MiddlewareHandler {
  return async (c, next) => {
    await next();
    // Copy first: responses from ASSETS have immutable headers.
    const res = new Response(c.res.body, c.res);
    res.headers.set("Cache-Control", "no-store");
    res.headers.set("Referrer-Policy", "no-referrer");
    res.headers.set("X-Robots-Tag", "noindex");
    c.res = res;
  };
}

app.get("/api/health", (c) => c.json({ ok: true }));

// Login/logout: mutating calls must come from our own origin (CSRF defence on top of SameSite=Strict).
app.use("/api/auth/*", requireSameOrigin);
app.route("/api/auth", auth);

// Everything under /api/admin and the admin pages requires a valid session cookie.
app.use("/api/admin/*", requireApiSession, requireSameOrigin);
app.route("/api/admin", admin);
app.use("/admin/*", requirePageSession); // also matches bare /admin

app.route("/api/student", student);

// The Worker runs first for these paths (see run_worker_first); serve the SPA shell from assets.
const spa: import("hono").Handler<AppEnv> = (c) =>
  c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
app.get("/s/*", spa);
// The site root has no page of its own: /admin/students sends visitors without a session on to /login.
app.get("/", (c) => c.redirect("/admin/students", 302));
// Bare /admin has no page of its own: the session check above has already sent visitors without one to /login.
app.get("/admin", (c) => c.redirect("/admin/students", 302));
app.get("/admin/*", spa);
// Already logged in → /admin/students; otherwise the SPA renders the login page.
app.get("/login", redirectIfSession, spa);

export default {
  fetch: app.fetch,
  scheduled(controller, env, ctx) {
    ctx.waitUntil(cleanup(env.DB, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
