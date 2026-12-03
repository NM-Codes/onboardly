// Create (or replace the password of) an owner account in workspace 1.
//
//   npm run user:create -- <username> [--remote] [--persist-to <dir>]
//
// Prompts for the password (hidden input) and a confirmation, hashes it with the same
// format as src/worker/auth/password.ts, and writes it with `wrangler d1 execute`.
// The password and the hash are never printed.

const ITERATIONS = 100000;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
export const MIN_PASSWORD_LENGTH = 12;

function toB64Url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Same format as hashPassword in src/worker/auth/password.ts. Uses only globals, so it runs in Node and workerd. */
export async function hashPassword(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    key,
    KEY_BYTES * 8,
  );
  return `pbkdf2-sha256$${ITERATIONS}$${toB64Url(salt)}$${toB64Url(new Uint8Array(bits))}`;
}

export function validateUsername(u) {
  return typeof u === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(u);
}

/** SQL string literal: single quotes doubled. Inputs are also restricted by validation. */
export function sqlString(s) {
  return `'${String(s).replaceAll("'", "''")}'`;
}

export function upsertSql(username, hash) {
  return (
    `INSERT INTO users (username, password_hash, workspace_id) VALUES (${sqlString(username)}, ${sqlString(hash)}, 1) ` +
    `ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash;`
  );
}

async function main() {
  const { spawn } = await import("node:child_process");
  const readline = await import("node:readline");

  const USAGE = "Usage: npm run user:create -- <username> [--remote] [--persist-to <dir>]\nUsername: 1-64 characters from A-Z a-z 0-9 . _ -";
  const args = process.argv.slice(2);
  let remote = false;
  let persistTo;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--remote") remote = true;
    else if (a === "--persist-to") {
      persistTo = args[++i];
      if (!persistTo || persistTo.startsWith("-")) fail("--persist-to needs a directory.\n" + USAGE);
    } else if (a.startsWith("-")) fail(`Unknown or unsupported option: ${a.split("=")[0]}${a.includes("=") ? " (the --flag=value form is not supported)" : ""}\n${USAGE}`);
    else positional.push(a);
  }
  if (persistTo && remote) fail("--persist-to cannot be combined with --remote.");
  const username = positional[0];
  if (positional.length !== 1 || !validateUsername(username)) fail(USAGE);

  const target = remote ? "--remote" : "--local";
  const baseArgs = ["wrangler", "d1", "execute", "onboardly", target, ...(persistTo ? ["--persist-to", persistTo] : [])];
  /** Runs wrangler without a shell; resolves { code, stdout }. */
  const runWrangler = (extra, captureStdout) =>
    new Promise((resolve) => {
      const child = spawn("npx", [...baseArgs, ...extra], { stdio: ["ignore", captureStdout ? "pipe" : "ignore", "inherit"] });
      let stdout = "";
      child.stdout?.on("data", (d) => (stdout += d));
      child.on("error", () => resolve({ code: 1, stdout }));
      child.on("close", (c) => resolve({ code: c ?? 1, stdout }));
    });

  // Look up whether the account exists BEFORE asking for any confirmation.
  const check = await runWrangler(
    ["--json", "--command", `SELECT COUNT(*) AS c FROM users WHERE username = ${sqlString(username)};`],
    true,
  );
  let exists;
  try {
    exists = JSON.parse(check.stdout.slice(check.stdout.indexOf("[")))[0].results[0].c > 0;
  } catch {
    exists = undefined;
  }
  if (check.code !== 0 || exists === undefined) fail("Could not check whether the account exists; nothing was written.");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  const lines = [];
  let waiting = null;
  let closed = false;
  rl.on("line", (l) => (waiting ? waiting(l) : lines.push(l)));
  rl.on("close", () => {
    closed = true;
    waiting?.(null);
  });
  const next = () =>
    new Promise((resolve) => {
      if (lines.length) return resolve(lines.shift());
      if (closed) return resolve(null);
      waiting = (l) => {
        waiting = null;
        resolve(l);
      };
    });

  /** Prompt; with hidden = true the typed characters are not echoed (TTY only). */
  async function ask(question, hidden = false) {
    process.stdout.write(question);
    const muted = hidden && process.stdin.isTTY;
    const origWrite = rl._writeToOutput;
    if (muted) rl._writeToOutput = () => {};
    const answer = await next();
    if (muted) {
      rl._writeToOutput = origWrite;
      process.stdout.write("\n");
    }
    return answer;
  }

  console.log(remote ? "WARNING: This writes to the PRODUCTION database." : "Target: local database.");
  console.log(
    exists
      ? `Replaces the password of existing account "${username}" (workspace 1).`
      : `Creates new account "${username}" (workspace 1).`,
  );
  const ok = await ask(remote ? "Type yes to continue: " : "Continue (yes/no)? ");
  if (ok?.trim() !== "yes") fail("Aborted.");

  const pw = await ask(`Password (min ${MIN_PASSWORD_LENGTH} characters): `, true);
  if (pw === null || pw.length < MIN_PASSWORD_LENGTH) fail(`The password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  const again = await ask("Repeat the password: ", true);
  if (again !== pw) fail("The passwords do not match.");
  rl.close();

  const hash = await hashPassword(pw);
  const { code } = await runWrangler(["--command", upsertSql(username, hash)], false);
  if (code !== 0) fail("wrangler failed; the account was not saved.");
  console.log(`Done: "${username}" can now log in${remote ? " in production" : " locally"}.`);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

// Run main() only when executed directly (not when imported by a test).
if (typeof process !== "undefined" && process.argv?.[1]) {
  const { pathToFileURL } = await import("node:url");
  if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
}
