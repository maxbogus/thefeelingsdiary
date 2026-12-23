import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${String(PORT)}`;

/**
 * Core-сценарии (приватность/согласие/офлайн/saveData/миграция) не зависят от
 * вьюпорта и чувствительны к жизненному циклу service worker, поэтому гоняются
 * один раз — на десктопе, а не на каждом устройстве матрицы.
 */
const CORE_ONLY = /(privacy|consent|savedata|migration)\.spec\.ts$/;

/** Сценарии узкого каркаса (≤860px) — только на mobile и планшете-портрете. */
const SMALL_ONLY = /small\.spec\.ts$/;

/**
 * E2E-конфигурация (TFD-1.13).
 *
 * Гоняет собранный бандл (`vite preview` над `dist/`), а не dev-сервер: важны
 * service worker, CSP и реальный precache. Один воркер — потому что SW/офлайн
 * чувствительны к параллельным контекстам; трейс пишется при падении.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    // Десктоп: все сценарии, кроме специфичных для узкого (≤860px) каркаса.
    {
      name: 'desktop',
      testIgnore: SMALL_ONLY,
      use: { ...devices['Desktop Chrome'] },
    },
    // Планшет портрет (810×1080 ≤860px): одноколоночный каркас + тач.
    {
      name: 'tablet',
      testIgnore: CORE_ONLY,
      use: { ...devices['iPad (gen 7)'], defaultBrowserType: 'chromium' },
    },
    // Планшет ландшафт (1080×810 >860px): многоколоночный каркас + тач.
    {
      name: 'tablet-landscape',
      testIgnore: [CORE_ONLY, SMALL_ONLY],
      use: { ...devices['iPad (gen 7) landscape'], defaultBrowserType: 'chromium' },
    },
    // Телефон (Pixel 7, 412×915 ≤860px): мобильный каркас + touch + isMobile.
    {
      name: 'mobile',
      testIgnore: CORE_ONLY,
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: `yarn vite preview --port ${String(PORT)} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
