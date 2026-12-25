/** The server and operations tests again, on Postgres (PGlite) instead of memory. */
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@/server/store/memory": fileURLToPath(new URL("./tests/db/support/memory-on-postgres.ts", import.meta.url)), "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node", include: ["tests/server/**/*.test.ts", "tests/ops/**/*.test.ts", "tests/authoring/**/*.test.ts"],
    setupFiles: ["tests/db/support/setup.ts"],
    testTimeout: 60_000, hookTimeout: 120_000,
    // Every file starts its own Postgres, which takes a whole core.
    maxWorkers: 3,
  },
});
