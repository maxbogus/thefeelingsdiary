import { test, expect, type Page } from '@playwright/test';

/**
 * Сценарии дневника (TFD-1.13): реальный бандл, IndexedDB и автосейв.
 *
 * Селекторы — по доступным именам (роли/aria-label), а не по CSS-классам, чтобы
 * тест ломался при смене разметки, а не при смене оформления.
 */

async function openDiary(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();
}

test('создаёт, редактирует и переживает reload (CRUD)', async ({ page }) => {
  await openDiary(page);

  // Список открыт на полный экран; создание стартует из таба «Новая запись».
  await page.getByRole('tab', { name: 'Новая запись' }).click();
  await page.getByRole('button', { name: 'Без настроения', exact: true }).first().click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor).toBeVisible();

  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Первый день');
  await editor.getByRole('button', { name: 'Хорошо' }).click();
  await editor.locator('.prose').click();
  await page.keyboard.type('Сегодня хороший день');
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();
  await expect(page.locator('.entry__title').filter({ hasText: 'Первый день' })).toBeVisible();
});

test('удаляет запись', async ({ page }) => {
  await openDiary(page);

  await page.getByRole('tab', { name: 'Новая запись' }).click();
  await page.getByRole('button', { name: 'Без настроения', exact: true }).first().click();

  // Карточка живёт в списке — возвращаемся на таб «Дневник», чтобы удалить.
  await page.getByRole('tab', { name: 'Дневник' }).click();
  await expect(page.locator('.entry')).toHaveCount(1);

  await page
    .getByRole('button', { name: /Удалить запись/ })
    .first()
    .click();
  await expect(page.getByText('Запись удалена')).toBeVisible();
  await expect(page.locator('.entry')).toHaveCount(0);
});

test('поиск находит запись по слову из тела', async ({ page }) => {
  await openDiary(page);

  await page.getByRole('tab', { name: 'Новая запись' }).click();
  await page.getByRole('button', { name: 'Без настроения', exact: true }).first().click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Кошка');
  await editor.locator('.prose').click();
  await page.keyboard.type('мурлычет под окном');
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  // Поиск живёт в списке — переключаемся на таб «Дневник».
  await page.getByRole('tab', { name: 'Дневник' }).click();
  const list = page.getByRole('region', { name: 'Записи' });
  await list.getByRole('searchbox', { name: 'Поиск по записям' }).fill('мурлычет');
  await expect(list.getByText('Найдено: 1')).toBeVisible();
  await expect(page.locator('.entry__title').filter({ hasText: 'Кошка' })).toBeVisible();
});

test('миграция старого дневника на фикстуре', async ({ page }) => {
  const legacy = JSON.stringify([
    {
      color: 'green',
      id: 0,
      created: 'Mon Dec 07 2026 00:20:04 GMT+0300 (Moscow Standard Time)',
      title: 'Старая запись',
      content: JSON.stringify({
        blocks: [
          {
            key: 'a4cvk',
            text: 'привет из старого дневника',
            type: 'unstyled',
            depth: 0,
            inlineStyleRanges: [],
            entityRanges: [],
            data: {},
          },
        ],
        entityMap: {},
      }),
    },
  ]);

  await page.addInitScript((payload) => {
    window.localStorage.setItem('entries', payload);
  }, legacy);
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Перенос старого дневника' })).toBeVisible();
  await page.getByRole('button', { name: 'Перенести 1' }).click();
  await expect(page.getByText(/Перенесено записей: 1/)).toBeVisible();
  await expect(page.locator('.entry__title').filter({ hasText: 'Старая запись' })).toBeVisible();
});

test.describe('мобильный каркас (≤860px)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('создаёт запись из экрана создания и возвращается к списку (TFD-1.40)', async ({ page }) => {
    await openDiary(page);

    // Вход создания виден в списке (на десктопе он скрыт CSS).
    await page.getByRole('button', { name: 'Создать запись', exact: true }).click();

    // Экран создания: пикер настроения на месте, пустая запись ещё не создана.
    await page.getByRole('button', { name: 'Хорошо', exact: true }).click();

    // Запись создалась и открылся редактор.
    const editor = page.getByRole('region', { name: 'Редактор записи' });
    await expect(editor).toBeVisible();
    await expect(page.locator('.entry')).toHaveCount(1);

    // «← К списку» возвращает к истории.
    await editor.getByRole('button', { name: '← К списку' }).click();
    await expect(page.getByRole('region', { name: 'Записи' })).toBeVisible();
  });
});
