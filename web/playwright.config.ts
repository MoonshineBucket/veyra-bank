import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: process.env.VEYRA_WEB_URL || 'http://localhost:3000',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  timeout: 35000,
  workers: 1,
})
