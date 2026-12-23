import { expect, test } from '@playwright/test';
import { openDiary, openNewEntry, saveStatus } from './helpers';

/**
 * Сценарии дневника (TFD-1.13): реальный бандл, IndexedDB и автосейв.
 *
 * Селекторы — по доступным именам (роли/aria-label), а не по CSS-классам, чтобы
 * тест ломался при смене разметки, а не при смене оформления.
 *
 * Миграция вынесена в `migration.spec.ts`, узкий каркас — в `small.spec.ts`.
 */

test('создаёт, редактирует и переживает reload (CRUD)', async ({ page }) => {
  const editor = await openNewEntry(page);

  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Первый день');
  await editor.getByRole('button', { name: 'Хорошо', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Текст записи' }).click();
  await page.keyboard.type('Сегодня хороший день');
  await expect(saveStatus(editor)).toContainText('Сохранено');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();
  await expect(page.getByTestId('entry-title').filter({ hasText: 'Первый день' })).toBeVisible();
});

test('удаляет запись', async ({ page }) => {
  await openNewEntry(page);

  // Карточка живёт в списке — возвращаемся на таб «Дневник», чтобы удалить.
  await page.getByRole('tab', { name: 'Дневник' }).click();
  await expect(page.getByTestId('entry')).toHaveCount(1);

  await page
    .getByRole('button', { name: /Удалить запись/ })
    .first()
    .click();
  await expect(page.getByText('Запись удалена')).toBeVisible();
  await expect(page.getByTestId('entry')).toHaveCount(0);
});

test('поиск находит запись по слову из тела', async ({ page }) => {
  const editor = await openNewEntry(page);

  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Кошка');
  await editor.getByRole('textbox', { name: 'Текст записи' }).click();
  await page.keyboard.type('мурлычет под окном');
  await expect(saveStatus(editor)).toContainText('Сохранено');

  await page.getByRole('tab', { name: 'Дневник' }).click();
  const list = page.getByRole('region', { name: 'Записи' });
  await list.getByRole('searchbox', { name: 'Поиск по записям' }).fill('мурлычет');
  await expect(list.getByText('Найдено: 1')).toBeVisible();
  await expect(page.getByTestId('entry-title').filter({ hasText: 'Кошка' })).toBeVisible();
});

test('поле «Ссылки» убрано, URL в теле становится ссылкой', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Новая запись' }).click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor).toBeVisible();

  // Отдельного поля «Ссылки» в редакторе больше нет.
  await expect(editor.getByRole('textbox', { name: 'Добавить ссылку' })).toHaveCount(0);

  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Со ссылкой');
  await editor.getByRole('textbox', { name: 'Текст записи' }).click();
  await page.keyboard.type('Смотри https://example.com дальше ');
  await expect(
    editor.getByRole('textbox', { name: 'Текст записи' }).locator('a[href="https://example.com"]'),
  ).toHaveCount(1);
});
