import { defineConfig, devices } from "@playwright/test";

const PORT = 3210;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    ...devices["Desktop Chrome"],
    channel: "chrome",
    actionTimeout: 15_000,
    // Players hear the game; let autoplay through in the test browser.
    launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] },
  },
  // The game with its stand-in database: no account and no keys needed.
  webServer: {
    command: `npm run demo -- ${PORT}`,
    url: `http://localhost:${PORT}/setup`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
