import { defineConfig, devices } from '@playwright/test';

const PORT = 5173;
const BASE_URL = `http://127.0.0.1:${String(PORT)}`;

/**
 * Конфиг браузерного бенча инференса (TFD-2.5.2).
 *
 * В отличие от e2e (`playwright.config.ts`, prod-preview :4173), гоняем dev-сервер
 * :5173: там есть COOP/COEP для WASM-потоков и dev-хуки `window.__tfdBench`.
 * Один воркер и длинный таймаут — загрузка весов (29–58 МБ) и прогрев ORT.
 */
export default defineConfig({
  testDir: './benchmarks/browser',
  fullyParallel: false,
  workers: 1,
  timeout: 300_000,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `yarn vite --port ${String(PORT)} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
