import { expect, test } from '@playwright/test';
import { openDiary } from './helpers';

/**
 * Тема оформления: светлая по умолчанию, тёмная и «как в системе» — опции;
 * выбор переживает reload (`html[data-theme]`). Гоняется на всей матрице
 * устройств.
 */

test('тема: выбор светлая/тёмная/системная и сохранение после reload', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Настройки' }).click();

  const panel = page.getByRole('region', { name: 'Тема оформления' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Включена светлая тема')).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Светлая' })).toBeChecked();

  // Радио визуально скрыт (clip) — кликаем по видимой опции-лейблу.
  await panel.locator('.theme-picker__option', { hasText: 'Тёмная' }).click();
  await expect(panel.getByText('Включена тёмная тема')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('tab', { name: 'Настройки' }).click();
  const settingsPanel = page.getByRole('region', { name: 'Тема оформления' });
  await expect(settingsPanel.getByRole('radio', { name: 'Тёмная' })).toBeChecked();

  // Системная тема: в headless-браузере prefers-color-scheme по умолчанию светлая,
  // поэтому data-theme разрешается в light, а сам выбор сохраняется как system.
  await settingsPanel.locator('.theme-picker__option', { hasText: 'Как в системе' }).click();
  await expect(settingsPanel.getByText('Тема следует настройкам устройства')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  await page.reload();
  await page.getByRole('tab', { name: 'Настройки' }).click();
  await expect(
    page
      .getByRole('region', { name: 'Тема оформления' })
      .getByRole('radio', { name: 'Как в системе' }),
  ).toBeChecked();
});
