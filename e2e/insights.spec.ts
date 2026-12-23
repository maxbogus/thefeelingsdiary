import { expect, test } from '@playwright/test';
import { importDiaryJson, makeSeedEntry } from './helpers';

/**
 * US-10 (SPEC §2, TFD-2.13): таб «Анализ» — доминирующее настроение по годам
 * и месяцам из вложенных записей. Ничья → good > normal > terrible; записи без
 * настроения не голосуют. Гоняется на всей матрице устройств.
 */

test('US-10: ничья good ↔ normal даёт «Хорошо» в годе', async ({ page }) => {
  const now = new Date().toISOString();
  await importDiaryJson(page, [
    makeSeedEntry({ id: 'g', title: 'Хорошая', mood: 'good', createdAt: now }),
    makeSeedEntry({ id: 'n', title: 'Нормальная', mood: 'normal', createdAt: now }),
  ]);
  await page.getByRole('tab', { name: 'Анализ' }).click();

  const panel = page.getByRole('region', { name: 'Анализ настроения' });
  await expect(panel).toBeVisible();

  const byYear = panel.getByTestId('insights-years');
  await expect(byYear.locator('[data-mood="good"]')).toBeVisible();
  await expect(byYear.locator('[data-mood="normal"]')).toHaveCount(0);
});

test('US-10: только записи без настроения → «Без настроения»', async ({ page }) => {
  await importDiaryJson(page, [
    makeSeedEntry({
      id: 'none',
      title: 'Без настроения',
      mood: null,
      createdAt: new Date().toISOString(),
    }),
  ]);
  await page.getByRole('tab', { name: 'Анализ' }).click();

  const panel = page.getByRole('region', { name: 'Анализ настроения' });
  const byYear = panel.getByTestId('insights-years');
  await expect(byYear.locator('[data-mood="none"]')).toContainText('Без настроения');
  await expect(byYear.locator('[data-mood="good"]')).toHaveCount(0);
});

test('US-10: пустой дневник показывает заглушку «Анализа»', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();
  await page.getByRole('tab', { name: 'Анализ' }).click();

  await expect(page.getByText(/Записей пока нет/)).toBeVisible();
});
