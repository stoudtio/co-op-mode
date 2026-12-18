import { defineConfig, devices } from '@playwright/test';

// Chromium removed its automatic SwiftShader fallback, so headless CI must opt
// in to software WebGL (#27). The ?headless smoke test needs no WebGL at all.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Desktop Chrome'],
    launchOptions: {
      args: ['--use-angle=swiftshader-webgl', '--use-gl=angle', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: [
    {
      command: 'npm run build:console && npx vite preview dist-console --outDir . --port 4174 --strictPort',
      url: 'http://localhost:4174',
      timeout: 120_000,
    },
    {
      command: 'npm run build && npm run preview',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'npx vite --port 5173 --strictPort',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
