import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'http://127.0.0.1:4311';
const WEB = 'http://127.0.0.1:4310';

export default defineConfig({
  testDir: path.join(ROOT, 'e2e', 'tests'),
  globalTeardown: path.join(ROOT, 'e2e', 'global-teardown.mjs'),
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1, // one disposable database and one API instance
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: path.join(ROOT, 'e2e', 'report', 'html'), open: 'never' }],
    ['json', { outputFile: path.join(ROOT, 'e2e', 'report', 'results.json') }],
  ],
  use: {
    baseURL: WEB,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15_000,
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: `node e2e/start-api.mjs`,
      cwd: ROOT,
      url: `${API}/health`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: 'pipe',
      stderr: 'pipe',
      env: {
        E2E_API_PORT: '4311',
        E2E_WEB_ORIGIN: WEB,
      },
    },
    {
      command: `npm run dev --workspace frontend -- --host 127.0.0.1 --port 4310 --strictPort`,
      cwd: ROOT,
      url: WEB,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_API_PROXY_TARGET: API,
      },
    },
  ],
});
