import { expect, test } from '@playwright/test';
import { openDiary } from './helpers';

/**
 * Язык интерфейса: русский по умолчанию, английский — по переключателю;
 * выбор переживает reload (`html[lang]`). Гоняется на всей матрице устройств.
 */

test('язык: переключение RU/EN и сохранение после reload', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Настройки' }).click();

  const panel = page.getByRole('region', { name: 'Язык' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Включён русский язык')).toBeVisible();

  // Радио визуально скрыт (clip) — кликаем по видимой опции-лейблу.
  await panel.locator('.theme-picker__option', { hasText: 'English' }).click();
  await expect(
    page.getByRole('region', { name: 'Language' }).getByText('English is on'),
  ).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Diary' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Diary' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  // Возвращаем русский и убеждаемся, что переключение работает в обе стороны.
  await page.getByRole('tab', { name: 'Settings' }).click();
  await page
    .getByRole('region', { name: 'Language' })
    .locator('.theme-picker__option', { hasText: 'Русский' })
    .click();
  await expect(page.getByRole('tab', { name: 'Дневник' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
});
