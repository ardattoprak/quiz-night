import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    // Each database file starts its own Postgres and runs setup.sql;
    // on a busy computer that takes longer than the default 10 seconds.
    hookTimeout: 60_000,
    include: ["tests/unit/**/*.test.ts", "tests/db/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    pool: "threads",
  },
});
