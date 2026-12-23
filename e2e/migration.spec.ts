import { expect, test } from '@playwright/test';

/**
 * US-2 (SPEC §2, ADR-004): миграция старого дневника на фикстуре.
 *
 * Viewport-независимый core-сценарий (работает с `localStorage["entries"]`), поэтому
 * гоняется один раз — на десктопе (см. `playwright.config.ts`).
 */

test('миграция старого дневника на фикстуре', async ({ page }) => {
  const legacy = JSON.stringify([
    {
      color: 'green',
      id: 0,
      created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)',
      title: 'Старая запись',
      content: JSON.stringify({
        blocks: [
          {
            key: 'a4cvk',
            text: 'привет из старого дневника',
            type: 'unstyled',
            depth: 0,
            inlineStyleRanges: [],
            entityRanges: [],
            data: {},
          },
        ],
        entityMap: {},
      }),
    },
  ]);

  await page.addInitScript((payload) => {
    window.localStorage.setItem('entries', payload);
  }, legacy);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Перенос старого дневника' })).toBeVisible();
  await page.getByRole('button', { name: 'Перенести 1' }).click();
  await expect(page.getByText(/Перенесено записей: 1/)).toBeVisible();
  await expect(page.getByTestId('entry-title').filter({ hasText: 'Старая запись' })).toBeVisible();
});
