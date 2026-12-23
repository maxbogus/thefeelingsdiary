import { test, expect } from '@playwright/test';

/**
 * Приватность и офлайн (TFD-1.13, закрывает приёмку TFD-1.9/TFD-1.10).
 *
 * «0 cross-origin» перехватывает ВСЕ запросы страницы и падает на любом чужом
 * origin. Офлайн-старт проверяет precache service worker: после установки SW
 * перезагрузка без сети поднимает приложение, и запись создаётся локально.
 */

test('0 cross-origin: ни одного запроса к чужому origin', async ({ page, baseURL }) => {
  const foreign: string[] = [];
  const expectedOrigin = new URL(baseURL ?? 'http://127.0.0.1:4173').origin;

  page.on('request', (request) => {
    const url = request.url();
    if (!/^https?:/i.test(url)) return;
    if (new URL(url).origin !== expectedOrigin) foreign.push(url);
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Записи' })).toBeVisible();
  // Дать загрузиться шрифтам/чанкам, прежде чем утверждать, что чужих нет.
  await page.waitForTimeout(600);

  expect(foreign, `внешние запросы: ${foreign.join(', ')}`).toEqual([]);
});

test('офлайн-старт: приложение поднимается без сети и пишет запись', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();

  // Установка SW и precache: `ready` резолвится после активации.
  await page.evaluate(async () => {
    if ('serviceWorker' in navigator) await navigator.serviceWorker.ready;
  });
  // Первая перезагрузка — уже под контролем SW (он отдаёт precached shell).
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();

  // Создание записи офлайн — чисто локальная операция (IndexedDB). Таб
  // «Новая запись» сразу создаёт запись (список по умолчанию открыт на весь экран).
  await page.getByRole('tab', { name: 'Новая запись' }).click();
  await expect(page.getByRole('region', { name: 'Редактор записи' })).toBeVisible();
  await expect(page.getByTestId('entry')).toHaveCount(1);

  await context.setOffline(false);
});
