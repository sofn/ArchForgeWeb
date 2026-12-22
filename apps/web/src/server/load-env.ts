import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Loads .env.local and .env into process.env. Real environment variables win,
 * and values already loaded from .env.local are not overwritten by .env.
 */
export function loadEnvFiles(dir: string = process.cwd()): void {
  for (const name of [".env.local", ".env"]) {
    const file = path.join(dir, name);
    if (existsSync(file)) process.loadEnvFile(file);
  }
}

loadEnvFiles();
