import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Körs utanför per-fil-isolering; applyD1Migrations kör bara ännu ej körda migrationer.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
