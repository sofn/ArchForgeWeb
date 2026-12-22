import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadEnvFiles } from "./load-env";

const KEYS = ["ARCHFORGE_LOAD_ENV_A", "ARCHFORGE_LOAD_ENV_B", "ARCHFORGE_LOAD_ENV_C"];

function cleanupEnv(): void {
  for (const key of KEYS) delete process.env[key];
}

afterEach(() => {
  cleanupEnv();
});

describe("loadEnvFiles", () => {
  it("loads .env.local before .env and fills missing variables", () => {
    cleanupEnv();
    const dir = mkdtempSync(path.join(tmpdir(), "archforge-env-"));
    try {
      writeFileSync(
        path.join(dir, ".env.local"),
        "ARCHFORGE_LOAD_ENV_A=local\nARCHFORGE_LOAD_ENV_B=local\n"
      );
      writeFileSync(
        path.join(dir, ".env"),
        "ARCHFORGE_LOAD_ENV_A=env\nARCHFORGE_LOAD_ENV_C=file\n"
      );
      loadEnvFiles(dir);
      expect(process.env.ARCHFORGE_LOAD_ENV_A).toBe("local");
      expect(process.env.ARCHFORGE_LOAD_ENV_B).toBe("local");
      expect(process.env.ARCHFORGE_LOAD_ENV_C).toBe("file");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps real environment variables over file values", () => {
    cleanupEnv();
    process.env.ARCHFORGE_LOAD_ENV_A = "real";
    const dir = mkdtempSync(path.join(tmpdir(), "archforge-env-"));
    try {
      writeFileSync(path.join(dir, ".env.local"), "ARCHFORGE_LOAD_ENV_A=local\n");
      loadEnvFiles(dir);
      expect(process.env.ARCHFORGE_LOAD_ENV_A).toBe("real");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
