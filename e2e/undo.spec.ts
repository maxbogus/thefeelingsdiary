import { expect, test } from '@playwright/test';
import { openNewEntry, saveStatus } from './helpers';

/**
 * Удаление с отменой (TFD-1.22): тост «Запись удалена» даёт окно возможностей,
 * «Отменить» возвращает запись с тем же id и сразу открывает её.
 */

test('удаление записи и «Отменить» возвращает её', async ({ page }) => {
  const editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Временная');
  await expect(saveStatus(editor)).toContainText('Сохранено');

  await page.getByRole('tab', { name: 'Дневник' }).click();
  await expect(page.getByTestId('entry')).toHaveCount(1);

  await page
    .getByRole('button', { name: /Удалить запись/ })
    .first()
    .click();
  const toast = page.getByTestId('toast');
  await expect(toast).toBeVisible();
  await expect(toast.getByText('Запись удалена')).toBeVisible();
  await expect(page.getByTestId('entry')).toHaveCount(0);

  await toast.getByRole('button', { name: 'Отменить' }).click();
  const reopened = page.getByRole('region', { name: 'Редактор записи' });
  await expect(reopened).toBeVisible();
  await expect(reopened.getByRole('textbox', { name: 'Заголовок записи' })).toHaveValue(
    'Временная',
  );
  await expect(page.getByTestId('entry')).toHaveCount(1);
});
