import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const frontend = fileURLToPath(new URL('.', import.meta.url))
const project = resolve(frontend, '..')
const python = process.platform === 'win32' ? '.\\.venv\\Scripts\\python.exe' : '.venv/bin/python'
const apiOrigin = 'http://127.0.0.1:8496'
const baseURL = 'http://127.0.0.1:5427'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: [
    {
      cwd: project,
      command: python + ' -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8496',
      url: apiOrigin + '/health',
      env: { CASTINGIQ_HISTORY_DB: resolve(frontend, 'test-results', 'history.sqlite3') },
    },
    {
      cwd: frontend,
      command: 'npm run preview -- --host 127.0.0.1 --port 5427 --strictPort',
      url: baseURL,
      env: { CASTINGIQ_API_TARGET: apiOrigin },
    },
  ],
})
