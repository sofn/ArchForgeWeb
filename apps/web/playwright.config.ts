import { defineConfig, devices } from "@playwright/test";
import { loadEnvFiles } from "./src/server/load-env";

loadEnvFiles();

const port = Number.parseInt(process.env.E2E_PORT ?? "3000", 10);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL,
    trace: "on-first-retry",
    ...devices["Desktop Chrome"],
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "pnpm build && pnpm start",
    url: `${baseURL}/healthz`,
    env: {
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
  },
});
