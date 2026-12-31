import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/server/**", "src/lib/**", "src/stores/**"],
      exclude: ["src/**/*.test.ts", "src/**/*.test.tsx", "src/types/**"],
      reporter: ["text"],
      thresholds: {
        lines: 72,
        statements: 70,
        branches: 66,
        functions: 45,
        "src/server/**": {
          lines: 85,
          branches: 70,
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(root, "./src"),
    },
  },
});
