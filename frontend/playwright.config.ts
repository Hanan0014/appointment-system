import { mkdirSync, rmSync } from 'node:fs'
import { defineConfig } from '@playwright/test'

// Separate ports, database and build, so a running development app is never touched.
const work = `${import.meta.dirname}/node_modules/.e2e`
const API = 'http://localhost:8771'
const APP = 'http://localhost:5311'

mkdirSync(work, { recursive: true })
// Playwright loads this file again in each worker. Clear old records only once.
if (!process.env.TEST_WORKER_INDEX) rmSync(`${work}/controls.jsonl`, { force: true })

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  outputDir: `${work}/results`,
  globalTeardown: './e2e/teardown.ts',
  workers: 1, // the tests share one database
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: 'list',
  use: {
    baseURL: APP,
    channel: 'chrome',
    timezoneId: 'Asia/Colombo', // not the clinic's, on purpose
    actionTimeout: 5_000,
    screenshot: 'only-on-failure',
    // A fake microphone that plays a tone, so voice input can be tested.
    permissions: ['microphone'],
    launchOptions: {
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
    },
  },
  webServer: [
    {
      command:
        '.venv/bin/python -m uvicorn e2e_app:app --app-dir ../frontend/e2e --port 8771',
      cwd: '../backend',
      env: {
        PYTHONPATH: '.',
        DATABASE_URL: `sqlite:///${work}/e2e.db`,
        FRONTEND_ORIGIN: APP,
        APP_ENV: 'dev',
      },
      url: `${API}/health`,
      reuseExistingServer: false,
    },
    {
      command: `npx vite build --outDir ${work}/dist --emptyOutDir && npx vite preview --outDir ${work}/dist --port 5311 --strictPort`,
      env: { VITE_API_URL: API },
      url: APP,
      reuseExistingServer: false,
    },
  ],
})
