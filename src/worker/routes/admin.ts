import { Hono } from "hono";
import { getTemplate, saveTemplate } from "../db/template";
import type { Env } from "../env";
import { validateTemplate } from "../validation";

export type AdminApp = { Bindings: Env; Variables: { userEmail: string } };

export const admin = new Hono<AdminApp>();

admin.get("/template", async (c) => c.json(await getTemplate(c.env.DB)));

admin.put("/template", async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "invalid_json" }, 400);
  }
  const t = validateTemplate(body);
  if (typeof t === "string") return c.json({ error: "validation_failed", message: t }, 400);
  return c.json(await saveTemplate(c.env.DB, t));
});
