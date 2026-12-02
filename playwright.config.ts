import { defineConfig, devices } from "@playwright/test";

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
    // Fresh local D1 in .wrangler/e2e-state on every run. .dev.vars (ENVIRONMENT=development and
    // DEV_ACCESS_EMAIL) is what lets the handler pages work without Cloudflare Access locally.
    command: [
      "rm -rf .wrangler/e2e-state",
      "([ -f .dev.vars ] || cp .dev.vars.example .dev.vars)",
      "npx wrangler d1 migrations apply onboardly --local --persist-to .wrangler/e2e-state",
      `E2E=1 npx vite --port ${PORT} --strictPort --bypass-lock`,
    ].join(" && "),
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
