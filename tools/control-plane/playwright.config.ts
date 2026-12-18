import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.pw.ts',
  use: {
    baseURL: 'http://127.0.0.1:14180',
    channel: process.env.CI ? 'chromium' : 'chrome',
  },
  webServer: {
    command: 'node fixture-server.ts',
    url: 'http://127.0.0.1:14180',
    reuseExistingServer: false,
  },
})
