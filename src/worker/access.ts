import type { MiddlewareHandler } from "hono";
import { verifyWithJwks } from "hono/jwt";
import type { Env } from "./env";

type AccessContext = { Bindings: Env; Variables: { userEmail: string } };

/**
 * Verifierar Cloudflare Access-JWT (RS256): signatur mot teamets JWKS, `iss`, `aud` och `exp`.
 * Kastar vid allt som inte är en giltig token. JWKS hämtas via `fetchJwks` (injicerbar för test).
 */
export async function verifyAccessJwt(
  token: string,
  env: Env,
  fetchJwks: typeof fetch = fetch,
): Promise<{ email: string }> {
  // Fail closed: utan konfiguration får ingen token godkännas (tom aud skulle annars kunna matcha).
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new Error("Access is not configured");

  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  const res = await fetchJwks(`${issuer}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("Failed to fetch JWKS");
  const { keys } = (await res.json()) as { keys: Parameters<typeof verifyWithJwks>[1]["keys"] };

  const payload = await verifyWithJwks(token, {
    keys,
    allowedAlgorithms: ["RS256"],
    verification: { iss: issuer, aud: env.ACCESS_AUD, exp: true },
  });

  const email = payload.email;
  if (typeof email !== "string" || email === "") throw new Error("JWT has no email claim");
  return { email };
}

/** `getFetch` finns för att tester ska kunna injicera en JWKS-källa. */
export function createRequireAccess(getFetch: () => typeof fetch = () => fetch): MiddlewareHandler<AccessContext> {
  return async (c, next) => {
    // Endast lokal utveckling: kringgår Access, och aldrig när ENVIRONMENT är något annat än "development".
    if (c.env.ENVIRONMENT === "development" && c.env.DEV_ACCESS_EMAIL) {
      c.set("userEmail", c.env.DEV_ACCESS_EMAIL);
      return next();
    }

    const token = c.req.header("Cf-Access-Jwt-Assertion");
    if (!token) return c.json({ error: "unauthorized" }, 401);

    try {
      const { email } = await verifyAccessJwt(token, c.env, getFetch());
      c.set("userEmail", email);
    } catch {
      return c.json({ error: "unauthorized" }, 401);
    }
    return next();
  };
}

export const requireAccess = createRequireAccess();
