import { fromB64Url, toB64Url } from "./b64";

// 100000 is the maximum iteration count Workers' WebCrypto PBKDF2 supports.
const ITERATIONS = 100000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;

async function derive(pw: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    key,
    KEY_BYTES * 8,
  );
  return new Uint8Array(bits);
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const hash = await derive(pw, salt, ITERATIONS);
  return `pbkdf2-sha256$${ITERATIONS}$${toB64Url(salt)}$${toB64Url(hash)}`;
}

/** Constant-time compare of byte arrays. */
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  try {
    const [alg, iterStr, saltStr, hashStr, ...rest] = stored.split("$");
    if (alg !== "pbkdf2-sha256" || rest.length > 0) return false;
    if (iterStr === undefined || saltStr === undefined || hashStr === undefined) return false;
    if (!/^\d+$/.test(iterStr)) return false;
    const iterations = Number(iterStr);
    if (!Number.isSafeInteger(iterations) || iterations < 1 || iterations > ITERATIONS) return false;
    const salt = fromB64Url(saltStr);
    const expected = fromB64Url(hashStr);
    if (salt.length === 0 || expected.length !== KEY_BYTES) return false;
    return timingSafeEqual(await derive(pw, salt, iterations), expected);
  } catch {
    return false;
  }
}
