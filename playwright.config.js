import { defineConfig, devices } from "@playwright/test";

const sitePort = Number(process.env.SITE_PORT ?? 4290);
const apiPort = Number(process.env.API_PORT ?? 4291);

// Needs `npm run build:e2e` first (npm run test:e2e does both).
export default defineConfig({
  testDir: "test/e2e",
  testMatch: "*.spec.mjs",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${sitePort}`,
    trace: "retain-on-failure",
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", use: { ...devices["iPhone 15"] } },
  ],
  webServer: [
    {
      command: "node --disable-warning=ExperimentalWarning test/support/api-server.mjs",
      env: { API_PORT: String(apiPort), SITE_PORT: String(sitePort) },
      url: `http://127.0.0.1:${apiPort}/api/library`,
      reuseExistingServer: false,
    },
    {
      command: "node test/support/pages-server.mjs",
      env: { PORT: String(sitePort), DIST_DIR: "dist-e2e" },
      url: `http://127.0.0.1:${sitePort}/`,
      reuseExistingServer: false,
    },
  ],
});
