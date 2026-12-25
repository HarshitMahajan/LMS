import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "node", include: ["tests/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
    // Room for a busy machine: some files hash passwords on purpose slowly, screen hundreds of messages or start a Postgres.
    testTimeout: 30_000, hookTimeout: 120_000,
  },
});
