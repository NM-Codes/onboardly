import { SELF } from "cloudflare:test";
import { expect, it } from "vitest";

it("GET /api/health svarar 200 med {ok:true}", async () => {
  const res = await SELF.fetch("https://example.com/api/health");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ ok: true });
});
