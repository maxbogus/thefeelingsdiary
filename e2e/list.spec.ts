import { expect, test } from '@playwright/test';
import { importDiaryJson, makeSeedEntry, openEntryByTitle } from './helpers';

/**
 * US-5 (SPEC §2): лента — липкие заголовки дат, фильтры настроения и периода,
 * окно бесконечной прокрутки «Показать ещё» и системная «назад» (TFD-1.33).
 * Гоняется на всей матрице устройств.
 */

test('US-5: заголовки месяца и дня липкие', async ({ page }) => {
  await importDiaryJson(page, [
    makeSeedEntry({ id: 'a', title: 'Сегодня', createdAt: new Date().toISOString() }),
    makeSeedEntry({
      id: 'b',
      title: 'Позапрошлый год',
      createdAt: new Date(new Date().getFullYear() - 2, 5, 15, 12).toISOString(),
    }),
  ]);
  await page.getByRole('tab', { name: 'Дневник' }).click();

  const monthTitle = page.getByTestId('month-title').first();
  const dayTitle = page.getByTestId('day-title').first();
  await expect(monthTitle).toBeVisible();
  await expect(dayTitle).toBeVisible();

  // Позиция из CSS-контракта: оба заголовка — position: sticky.
  expect(await monthTitle.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
  expect(await dayTitle.evaluate((el) => getComputedStyle(el).position)).toBe('sticky');
  await expect(page.getByTestId('month')).toHaveCount(2);
});

test('US-5: фильтр по настроению отбирает записи и сбрасывается', async ({ page }) => {
  await importDiaryJson(page, [
    makeSeedEntry({ id: 'g', title: 'Хорошая', mood: 'good' }),
    makeSeedEntry({ id: 't', title: 'Плохая', mood: 'terrible' }),
    makeSeedEntry({ id: 'n', title: 'Без настроения', mood: null }),
  ]);
  await page.getByRole('tab', { name: 'Дневник' }).click();
  await expect(page.getByTestId('entry')).toHaveCount(3);

  await page.getByRole('button', { name: 'Фильтры' }).click();
  await page.getByRole('button', { name: 'Фильтр: Хорошо' }).click();

  await expect(page.getByTestId('entry')).toHaveCount(1);
  await expect(page.getByText('Записей: 1')).toBeVisible();
  await expect(page.getByRole('button', { name: /Открыть запись «Хорошая/ })).toBeVisible();

  await page.getByRole('button', { name: 'Сбросить' }).click();
  await expect(page.getByTestId('entry')).toHaveCount(3);
});

test('US-5: фильтр по периоду — «Этот месяц» / «Этот год»', async ({ page }) => {
  const now = new Date();
  const old = new Date(now.getFullYear() - 2, 0, 15, 12);
  await importDiaryJson(page, [
    makeSeedEntry({ id: 'now', title: 'Свежая', createdAt: now.toISOString() }),
    makeSeedEntry({ id: 'old', title: 'Старая', createdAt: old.toISOString() }),
  ]);
  await page.getByRole('tab', { name: 'Дневник' }).click();
  await expect(page.getByTestId('entry')).toHaveCount(2);

  await page.getByRole('button', { name: 'Фильтры' }).click();
  const period = page.getByRole('combobox', { name: 'Период' });

  await period.selectOption('year');
  await expect(page.getByTestId('entry')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /Открыть запись «Свежая/ })).toBeVisible();

  await period.selectOption('month');
  await expect(page.getByTestId('entry')).toHaveCount(1);

  await period.selectOption('all');
  await expect(page.getByTestId('entry')).toHaveCount(2);
});

test('US-5: «Показать ещё» догружает окно ленты (PAGE_SIZE = 50)', async ({ page }) => {
  const base = Date.now();
  const entries = Array.from({ length: 60 }, (_, index) =>
    makeSeedEntry({
      id: `bulk-${String(index)}`,
      title: `Запись ${String(index)}`,
      createdAt: new Date(base - index * 1000).toISOString(),
    }),
  );
  await importDiaryJson(page, entries);
  await page.getByRole('tab', { name: 'Дневник' }).click();

  // Первое окно — 50 записей из 60.
  await expect(page.getByText('Показано 50 из 60')).toBeVisible();

  const more = page.getByRole('button', { name: /Показать ещё/ });
  await more.scrollIntoViewIfNeeded();
  // IntersectionObserver может догрузить сам; если кнопка ещё на месте — кликаем.
  if ((await more.count()) > 0) {
    await more.click({ timeout: 3000 }).catch(() => undefined);
  }
  await expect(page.getByText('Записей: 60')).toBeVisible();
});

test('TFD-1.33: системная «назад» закрывает запись и возвращает к списку', async ({ page }) => {
  await importDiaryJson(page, [makeSeedEntry({ id: 'a', title: 'Открытая', mood: 'good' })]);
  await openEntryByTitle(page, 'Открытая');

  await page.evaluate(() => {
    window.history.back();
  });

  await expect(page.getByRole('region', { name: 'Записи' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Редактор записи' })).toHaveCount(0);
});
