import { defineConfig, devices } from "@playwright/test";

const SEED_USER =
  "INSERT INTO users (username, password_hash, workspace_id) VALUES ('e2e-handler', 'pbkdf2-sha256$100000$lrBtxj5HVeDAKvLjjQ-prg$66ABVMwUtOHUvifppNm8XurBOOWQN-E-oJVk9AeGois', 1)";
const PORT = 5199; // not the dev server's 5173, so both can run at once

export default defineConfig({
  testDir: "./e2e",
  // The tests build on each other (template -> student -> link), so they run in order.
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Fresh local D1 in .wrangler/e2e-state on every run, with a test-only account (username "e2e-handler", password
    // "e2e-password-123", see e2e/helpers.ts) seeded after the migrations. The hash was made with hashPassword from
    // scripts/create-user.mjs. EMAIL_FROM is empty locally, so email sending is simulated as "not configured".
    command: [
      "rm -rf .wrangler/e2e-state",
      "([ -f .dev.vars ] || cp .dev.vars.example .dev.vars)",
      "npx wrangler d1 migrations apply onboardly --local --persist-to .wrangler/e2e-state",
      `npx wrangler d1 execute onboardly --local --persist-to .wrangler/e2e-state --command "${SEED_USER.replaceAll("$", "\\$")}"`,
      `E2E=1 npx vite --port ${PORT} --strictPort --bypass-lock`,
    ].join(" && "),
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
