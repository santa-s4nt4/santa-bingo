import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:5173/santa-bingo/',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'Chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.PLAYWRIGHT_CHROME_CHANNEL || undefined,
      },
    },
    {
      name: 'iPhone WebKit',
      use: { ...devices['iPhone 13'], defaultBrowserType: 'webkit' },
    },
  ],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173/santa-bingo/',
    reuseExistingServer: !process.env.CI,
  },
})
