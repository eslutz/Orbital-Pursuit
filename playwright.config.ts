import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  globalSetup: "./tests/server.ts",
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: "http://localhost:31781",
    launchOptions: {
      executablePath: process.env.CHROME_BIN,
      args: ["--enable-unsafe-swiftshader"],
    },
    trace: "retain-on-failure",
  },
});
