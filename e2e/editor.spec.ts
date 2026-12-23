import { expect, test } from '@playwright/test';
import { openNewEntry, openEntryByTitle, saveStatus } from './helpers';

/**
 * US-1 / US-3 (SPEC §2): автосейв, форматирование тулбара и настроение одним
 * касанием. Гоняется на всей матрице устройств (desktop/tablet/mobile).
 */

test('US-1: заголовок и цитата переживают reload', async ({ page }) => {
  const editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Форматирование');

  const body = editor.getByRole('textbox', { name: 'Текст записи' });
  await body.click();
  await editor.getByRole('combobox', { name: 'Уровень заголовка' }).selectOption('2');
  await expect(body).toBeFocused();
  await page.keyboard.type('Раздел', { delay: 20 });
  await expect(body.locator('h2')).toContainText('Раздел');

  // Enter из заголовка → новый абзац; кнопка «Цитата».
  await page.keyboard.press('Enter');
  await editor.getByRole('button', { name: 'Цитата' }).click();
  await expect(body).toBeFocused();
  await page.keyboard.type('цитата', { delay: 20 });
  await expect(body.locator('blockquote')).toContainText('цитата');

  await expect(saveStatus(editor)).toContainText('Сохранено');
  await page.reload();
  const reopened = await openEntryByTitle(page, 'Форматирование');
  await expect(reopened.getByRole('textbox', { name: 'Текст записи' }).locator('h2')).toContainText(
    'Раздел',
  );
  await expect(
    reopened.getByRole('textbox', { name: 'Текст записи' }).locator('blockquote'),
  ).toContainText('цитата');
});

test('US-1: жирный (B) переживает reload', async ({ page }) => {
  const editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Жирный');

  const body = editor.getByRole('textbox', { name: 'Текст записи' });
  await body.click();
  // Печатаем слово, выделяем (Shift+Home) и применяем кнопкой тулбара.
  // Enter после выделения не жмём: на mobile выделение не схлопывается и
  // Enter удалил бы слово — отдельный тест на жирный этого избегает.
  await page.keyboard.type('жирный');
  await page.keyboard.press('Shift+Home');
  await editor.getByRole('button', { name: 'Жирный' }).click();
  await expect(body.locator('strong', { hasText: 'жирный' })).toBeVisible();

  await expect(saveStatus(editor)).toContainText('Сохранено');
  await page.reload();
  const reopened = await openEntryByTitle(page, 'Жирный');
  await expect(
    reopened
      .getByRole('textbox', { name: 'Текст записи' })
      .locator('strong', { hasText: 'жирный' }),
  ).toBeVisible();
});

test('US-1: курсив, код в строке и маркированный список', async ({ page }) => {
  const editor = await openNewEntry(page);
  const body = editor.getByRole('textbox', { name: 'Текст записи' });
  await body.click();

  await editor.getByRole('button', { name: 'Курсив' }).click();
  await expect(body).toBeFocused();
  await page.keyboard.type('курсив', { delay: 20 });
  await expect(body.locator('em', { hasText: 'курсив' })).toBeVisible();

  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await editor.getByRole('button', { name: 'Код в строке' }).click();
  await expect(body).toBeFocused();
  await page.keyboard.type('код', { delay: 20 });
  await expect(body.locator('code', { hasText: 'код' })).toBeVisible();

  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await editor.getByRole('button', { name: 'Маркированный список' }).click();
  // Дожидаемся, пока абзац перестроится в список, иначе первый символ теряется.
  await expect(body.locator('ul')).toBeVisible();
  await page.keyboard.type('пункт', { delay: 20 });
  await expect(body.locator('ul li')).toContainText('пункт');
});

test('US-3: настроение одним касанием без текста и переживает reload', async ({ page }) => {
  const editor = await openNewEntry(page);
  const group = editor.getByRole('group', { name: 'Настроение' });
  const none = group.getByRole('button', { name: 'Без настроения', exact: true });
  const good = group.getByRole('button', { name: 'Хорошо', exact: true });
  const normal = group.getByRole('button', { name: 'Нормально', exact: true });
  const terrible = group.getByRole('button', { name: 'Плохо', exact: true });

  // На старте настроение не выбрано.
  await expect(none).toHaveAttribute('aria-pressed', 'true');

  await good.click();
  await expect(good).toHaveAttribute('aria-pressed', 'true');
  await expect(none).toHaveAttribute('aria-pressed', 'false');

  await normal.click();
  await expect(normal).toHaveAttribute('aria-pressed', 'true');
  await expect(good).toHaveAttribute('aria-pressed', 'false');

  // Повторный тап по активному чипу снимает выбор → «Без настроения».
  await normal.click();
  await expect(none).toHaveAttribute('aria-pressed', 'true');
  await expect(normal).toHaveAttribute('aria-pressed', 'false');

  await terrible.click();
  await expect(terrible).toHaveAttribute('aria-pressed', 'true');
  await expect(saveStatus(editor)).toContainText('Сохранено');

  // Запись без текста сохраняется: карточка в ленте несёт настроение «Плохо».
  await page.reload();
  await expect(
    page.getByRole('button', { name: /Открыть запись без названия\. Настроение: Плохо/ }),
  ).toBeVisible();
});

test('пустой неиспользованный черновик удаляется при выходе', async ({ page }) => {
  const editor = await openNewEntry(page);
  await expect(page.getByTestId('entry')).toHaveCount(1);

  await editor.getByRole('button', { name: '← К списку' }).click();
  await expect(page.getByRole('region', { name: 'Записи' })).toBeVisible();
  await expect(page.getByTestId('entry')).toHaveCount(0);
});
