import { expect, test } from '@playwright/test';
import { importDiaryJson, makeSeedEntry } from './helpers';

/**
 * US-4 (SPEC §2): поиск по заголовку и телу, подсветка совпадения, регистр и
 * «ё/е», пустой результат со сбросом. Гоняется на всей матрице устройств.
 */

test('US-4: поиск по заголовку, подсветка, регистр и «ё/е»', async ({ page }) => {
  await importDiaryJson(page, [
    makeSeedEntry({ id: 'cat', title: 'Кошка Мурлычет', text: 'спит на окне' }),
    makeSeedEntry({ id: 'hedgehog', title: 'Ёжик', text: 'в тумане' }),
  ]);
  await page.getByRole('tab', { name: 'Дневник' }).click();

  const search = page.getByRole('searchbox', { name: 'Поиск по записям' });

  // Регистр не важен; совпадение подсвечено <mark> с исходным регистром.
  await search.fill('кошка');
  await expect(page.getByText('Найдено: 1')).toBeVisible();
  await expect(page.getByTestId('search-hit')).toHaveText('Кошка');

  // «ё» и «е» эквивалентны.
  await search.fill('ежик');
  await expect(page.getByText('Найдено: 1')).toBeVisible();
  await expect(page.getByTestId('search-hit')).toHaveText('Ёжик');
});

test('US-4: пустой результат и «Сбросить поиск»', async ({ page }) => {
  await importDiaryJson(page, [makeSeedEntry({ id: 'a', title: 'Заметка', text: 'про погоду' })]);
  await page.getByRole('tab', { name: 'Дневник' }).click();

  const search = page.getByRole('searchbox', { name: 'Поиск по записям' });
  await search.fill('зебра');

  await expect(page.getByText('Ничего не найдено по запросу «зебра».')).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить поиск' }).click();
  await expect(page.getByTestId('entry')).toHaveCount(1);
});
