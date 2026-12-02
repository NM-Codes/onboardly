import { Hono } from "hono";
import { requireAccess } from "./access";
import type { Env } from "./env";
import { admin } from "./routes/admin";

const app = new Hono<{ Bindings: Env }>();

app.get("/api/health", (c) => c.json({ ok: true }));

// Everything under /api/admin requires a verified Cloudflare Access JWT.
app.use("/api/admin/*", requireAccess);
app.route("/api/admin", admin);

export default app;
