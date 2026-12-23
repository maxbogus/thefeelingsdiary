import { expect, test } from '@playwright/test';
import { openDiary, saveStatus } from './helpers';

/**
 * Узкий каркас ≤860px (TFD-1.40): кнопка «Создать запись» в шапке списка и
 * возврат «← К списку». На широком (>860px) каркасе кнопка скрыта CSS, поэтому
 * спеку гоняют только на mobile и планшете-портрете (см. `playwright.config.ts`).
 */

test.describe('узкий каркас (≤860px)', () => {
  test('создаёт запись кнопкой «Создать запись» и возвращается к списку', async ({ page }) => {
    await openDiary(page);

    await page.getByRole('button', { name: 'Создать запись', exact: true }).click();
    const editor = page.getByRole('region', { name: 'Редактор записи' });
    await expect(editor).toBeVisible();
    await expect(page.getByTestId('entry')).toHaveCount(1);

    await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Мобильная');
    await expect(saveStatus(editor)).toContainText('Сохранено');

    await editor.getByRole('button', { name: '← К списку' }).click();
    await expect(page.getByRole('region', { name: 'Записи' })).toBeVisible();
    await expect(page.getByTestId('entry')).toHaveCount(1);
    await expect(page.getByTestId('entry-title').filter({ hasText: 'Мобильная' })).toBeVisible();
  });
});
