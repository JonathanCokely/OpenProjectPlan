import { defineConfig, devices } from "@playwright/test";

// End-to-end tests drive a real browser through the core flow.
// Uses your installed Google Chrome; set CHROME_PATH to point at another binary,
// and E2E_BASE_URL to test an already running server instead of starting one.
const executablePath = process.env.CHROME_PATH;

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chrome",
      use: {
        ...devices["Desktop Chrome"],
        ...(executablePath ? { launchOptions: { executablePath } } : { channel: "chrome" }),
      },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:3000",
        reuseExistingServer: true,
        timeout: 120_000,
        // Stop the dev server politely so the embedded database can flush to disk.
        // Playwright's default (SIGKILL) can leave .data/pglite unable to start.
        gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
      },
});
