import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: process.env.VEYRA_WEB_URL || 'http://localhost:3000',
    // Web Push uses Chromium's notification service, absent in the minimal headless shell.
    channel: process.env.CHROMIUM_PATH ? undefined : 'chromium',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  timeout: 35000,
  workers: 1,
})
