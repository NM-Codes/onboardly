import { fileURLToPath } from "node:url";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const migrationsDir = fileURLToPath(new URL("./migrations", import.meta.url));
const sharedDir = fileURLToPath(new URL("./src/shared", import.meta.url));
const webDir = fileURLToPath(new URL("./src/web", import.meta.url));

export default defineConfig(async () => {
  const migrations = await readD1Migrations(migrationsDir);
  return {
    test: {
      projects: [
        {
          // Worker + D1 tests run inside workerd.
          plugins: [
            cloudflareTest({
              wrangler: { configPath: "./wrangler.jsonc" },
              miniflare: { bindings: { TEST_MIGRATIONS: migrations } },
            }),
          ],
          test: {
            name: "worker",
            include: ["test/worker/**/*.test.ts"],
            setupFiles: ["./test/worker/apply-migrations.ts"],
          },
        },
        {
          // React component tests run in jsdom.
          plugins: [react()],
          resolve: { alias: { "@shared": sharedDir, "@": webDir } },
          test: {
            name: "web",
            environment: "jsdom",
            include: ["src/web/**/*.test.{ts,tsx}"],
            setupFiles: ["./src/web/test-setup.ts"],
          },
        },
      ],
    },
  };
});
