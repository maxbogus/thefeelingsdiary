import { test, expect, type Request } from '@playwright/test';

/**
 * TFD-2.9: политика слабых устройств.
 *
 * Под `saveData`/медленной сетью (2G) веса моделей качать нельзя — работают
 * только лёгкие правила T0. Дневник при этом остаётся полностью рабочим:
 * запись создаётся и сохраняется, а запросов к пакам моделей не происходит.
 */

test.describe('политика слабых устройств (TFD-2.9)', () => {
  test('saveData: запись сохраняется, веса моделей не качаются', async ({ page }) => {
    // Любой запрос к весам моделей (паки в /models/, .onnx) — нарушение политики.
    const weightRequests: string[] = [];
    page.on('request', (request: Request) => {
      const url = request.url();
      if (url.includes('/models/') || /\.onnx(\?|$)/.test(url)) weightRequests.push(url);
    });

    // Эмуляция экономии трафика до старта приложения: navigator.connection
    // только для чтения, поэтому подменяем свойство целиком.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        get: () => ({ saveData: true, effectiveType: '2g' }),
      });
    });

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();

    // Список открыт на весь экран; создание — из таба «Новая запись» (сразу редактор).
    await page.getByRole('tab', { name: 'Новая запись' }).click();
    const editor = page.getByRole('region', { name: 'Редактор записи' });
    await expect(editor).toBeVisible();
    await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Экономия трафика');
    await editor.getByRole('textbox', { name: 'Текст записи' }).click();
    await page.keyboard.type('проверка режима экономии трафика');
    await expect(editor.getByTestId('save-status')).toContainText('Сохранено');

    expect(weightRequests).toEqual([]);
  });
});
