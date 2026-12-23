import { test, expect } from '@playwright/test';

/**
 * Согласие на статистику (ADR-007).
 *
 * Сборка для e2e задаёт `VITE_YM_COUNTER_ID` (см. `make e2e`), поэтому баннер
 * показывается. Проверяем два исхода: отказ не порождает сторонних запросов,
 * согласие — подключает тег Метрики (важен факт подключения, не доставка).
 */

test('отказ от статистики: баннер уходит и сторонних запросов нет', async ({ page, baseURL }) => {
  const foreign: string[] = [];
  const expectedOrigin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;
  page.on('request', (request) => {
    const url = request.url();
    if (!/^https?:/i.test(url)) return;
    if (new URL(url).origin !== expectedOrigin) foreign.push(url);
  });

  await page.goto('/');
  const banner = page.getByRole('region', { name: 'Согласие на статистику' });
  await expect(banner).toBeVisible();

  await banner.getByRole('button', { name: 'Спасибо, без статистики' }).click();
  await expect(banner).toHaveCount(0);
  await page.waitForTimeout(400);

  expect(foreign, `внешние запросы: ${foreign.join(', ')}`).toEqual([]);
});

test('согласие: подключается тег Яндекс.Метрики', async ({ page }) => {
  await page.goto('/');
  const banner = page.getByRole('region', { name: 'Согласие на статистику' });
  await expect(banner).toBeVisible();

  await banner.getByRole('button', { name: 'Разрешить' }).click();
  // В офлайне сам скрипт может не загрузиться — важен факт его подключения.
  await expect(page.locator('script[data-tfd-metrika]')).toHaveCount(1);
});

test('настройки: включение и отключение статистики (ADR-007)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('tab', { name: 'Настройки' }).click();

  const panel = page.getByRole('region', { name: 'Статистика посещений' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(/Выключена/)).toBeVisible();

  await panel.getByRole('button', { name: 'Включить статистику' }).click();
  await expect(panel.getByText(/Включена/)).toBeVisible();
  await expect(page.locator('script[data-tfd-metrika]')).toHaveCount(1);

  await panel.getByRole('button', { name: 'Отключить' }).click();
  await expect(panel.getByText(/Выключена/)).toBeVisible();
  await expect(page.locator('script[data-tfd-metrika]')).toHaveCount(0);
});
