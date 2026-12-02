import { Hono } from "hono";
import { requireAccess } from "./access";
import type { Env } from "./env";
import { admin } from "./routes/admin";
import { student } from "./routes/student";

const app = new Hono<{ Bindings: Env }>();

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

// Everything under /api/admin and the admin pages requires a verified Cloudflare Access JWT.
app.use("/api/admin/*", requireAccess);
app.route("/api/admin", admin);
app.use("/admin/*", requireAccess);

app.route("/api/student", student);

// The Worker runs first for these paths (see run_worker_first); serve the SPA shell from assets.
const spa: import("hono").Handler<{ Bindings: Env }> = (c) =>
  c.env.ASSETS.fetch(new Request(new URL("/", c.req.url)));
app.get("/s/*", spa);
app.get("/admin/*", spa);

export default app;
