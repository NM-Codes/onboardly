import { Hono } from "hono";
import { beforeAll, describe, expect, it } from "vitest";
import { createRequireAccess, verifyAccessJwt } from "../../src/worker/access";
import type { Env } from "../../src/worker/env";

const TEAM = "team.cloudflareaccess.com";
const AUD = "test-aud";
const ISS = `https://${TEAM}`;

const baseEnv = {
  ENVIRONMENT: "production",
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
} as Env;

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

async function makeKey(kid: string) {
  const pair = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  );
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid, alg: "RS256", use: "sig" };
  return { privateKey: pair.privateKey, jwk };
}

async function sign(privateKey: CryptoKey, kid: string, claims: Record<string, unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { iss: ISS, aud: [AUD], email: "handler@example.com", iat: now - 10, exp: now + 3600, ...claims };
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid }));
  const body = b64url(JSON.stringify(payload));
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(sig)}`;
}

let good: Awaited<ReturnType<typeof makeKey>>;
let other: Awaited<ReturnType<typeof makeKey>>;
let fetchJwks: typeof fetch;

beforeAll(async () => {
  good = await makeKey("kid-1");
  other = await makeKey("kid-1"); // samma kid, annan nyckel
  fetchJwks = (async () => Response.json({ keys: [good.jwk] })) as unknown as typeof fetch;
});

function appWith(env: Env) {
  const app = new Hono<{ Bindings: Env; Variables: { userEmail: string } }>();
  app.use("/api/admin/*", createRequireAccess(() => fetchJwks));
  app.get("/api/admin/whoami", (c) => c.json({ email: c.get("userEmail") }));
  return (headers?: Record<string, string>) => app.request("/api/admin/whoami", { headers }, env);
}

describe("verifyAccessJwt", () => {
  it("godkänner giltig JWT och returnerar e-post", async () => {
    const jwt = await sign(good.privateKey, "kid-1", {});
    expect(await verifyAccessJwt(jwt, baseEnv, fetchJwks)).toEqual({ email: "handler@example.com" });
  });

  it("avvisar fel aud, fel iss, utgången och fel nyckel", async () => {
    const now = Math.floor(Date.now() / 1000);
    const bad = [
      await sign(good.privateKey, "kid-1", { aud: ["annan"] }),
      await sign(good.privateKey, "kid-1", { iss: "https://evil.example.com" }),
      await sign(good.privateKey, "kid-1", { iat: now - 7200, exp: now - 3600 }),
      await sign(other.privateKey, "kid-1", {}),
    ];
    for (const jwt of bad) await expect(verifyAccessJwt(jwt, baseEnv, fetchJwks)).rejects.toThrow();
  });

  it("avvisar JWT utan e-postclaim", async () => {
    const jwt = await sign(good.privateKey, "kid-1", { email: undefined });
    await expect(verifyAccessJwt(jwt, baseEnv, fetchJwks)).rejects.toThrow();
  });
});

describe("requireAccess", () => {
  it("giltig JWT → 200 och userEmail satt", async () => {
    const res = await appWith(baseEnv)({ "Cf-Access-Jwt-Assertion": await sign(good.privateKey, "kid-1", {}) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: "handler@example.com" });
  });

  it("saknad header → 401", async () => {
    expect((await appWith(baseEnv)()).status).toBe(401);
  });

  it("fel aud / utgången / annan nyckel → 401", async () => {
    const now = Math.floor(Date.now() / 1000);
    for (const jwt of [
      await sign(good.privateKey, "kid-1", { aud: ["annan"] }),
      await sign(good.privateKey, "kid-1", { iat: now - 7200, exp: now - 3600 }),
      await sign(other.privateKey, "kid-1", {}),
    ]) {
      expect((await appWith(baseEnv)({ "Cf-Access-Jwt-Assertion": jwt })).status).toBe(401);
    }
  });

  it("DEV_ACCESS_EMAIL + ENVIRONMENT=development släpper igenom utan JWT", async () => {
    const env = { ...baseEnv, ENVIRONMENT: "development", DEV_ACCESS_EMAIL: "dev@example.com" } as Env;
    const res = await appWith(env)();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ email: "dev@example.com" });
  });

  it("DEV_ACCESS_EMAIL ignoreras när ENVIRONMENT=production → 401", async () => {
    const env = { ...baseEnv, DEV_ACCESS_EMAIL: "dev@example.com" } as Env;
    expect((await appWith(env)()).status).toBe(401);
  });

  it("ofullständig Access-konfiguration (tom aud) → 401 även med JWT", async () => {
    const env = { ...baseEnv, ACCESS_AUD: "" } as Env;
    const jwt = await sign(good.privateKey, "kid-1", { aud: [""] });
    expect((await appWith(env)({ "Cf-Access-Jwt-Assertion": jwt })).status).toBe(401);
  });
});
