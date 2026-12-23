import { test, expect, type Locator, type Page } from '@playwright/test';

/**
 * Теги (ADR-008): единое поле, автокомплит, ghost-чипсы, группы/мерж,
 * legacy-импорт и доступность. Сценарии гоняют реальный бандл (`dist/`),
 * IndexedDB и словарь тегов. `@axe-core/playwright` в проекте не подключён,
 * поэтому доступность проверяем ролями, доступными именами (aria-label) и
 * клавиатурной навигацией — тем же приёмом, что и остальные e2e.
 */

async function openDiary(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();
}

async function openNewEntry(page: Page): Promise<Locator> {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Новая запись' }).click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor).toBeVisible();
  return editor;
}

function tagsInput(editor: Locator): Locator {
  return editor.getByRole('textbox', { name: 'Теги', exact: true });
}

test('поле тегов: добавление по Enter, чипс, reload и удаление', async ({ page }) => {
  const editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Запись с тегом');

  const input = tagsInput(editor);
  await input.fill('#Маша');
  await input.press('Enter');

  // Префикс # задаёт kind person и стрипается из display.
  await expect(editor.getByRole('button', { name: 'Убрать Маша' })).toBeVisible();
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();

  await page.getByRole('button', { name: /^Открыть запись «Запись с тегом/ }).click();
  const reopened = page.getByRole('region', { name: 'Редактор записи' });
  await expect(reopened).toBeVisible();
  await expect(reopened.getByRole('button', { name: 'Убрать Маша' })).toBeVisible();

  await reopened.getByRole('button', { name: 'Убрать Маша' }).click();
  await expect(reopened.getByRole('button', { name: 'Убрать Маша' })).toHaveCount(0);
});

test('автокомплит: подсказки из истории, клавиатура и выбор', async ({ page }) => {
  let editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Первая');
  let input = tagsInput(editor);
  await input.fill('работа');
  await input.press('Enter');
  await expect(editor.getByRole('button', { name: 'Убрать работа' })).toBeVisible();
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  // Новая запись из редактора: `key` у EntryEditor — новый id, поля пустые.
  await editor.getByRole('button', { name: 'Создать новую запись' }).click();
  editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor.getByRole('textbox', { name: 'Заголовок записи' })).toHaveValue('');
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Вторая');

  input = tagsInput(editor);
  await input.fill('раб');

  const listbox = editor.getByRole('listbox', { name: 'Подсказки тегов' });
  await expect(listbox).toBeVisible();
  await expect(input).toHaveAttribute('aria-expanded', 'true');

  // Escape закрывает поповер (aria-expanded сбрасывается).
  await input.press('Escape');
  await expect(listbox).toHaveCount(0);
  await expect(input).toHaveAttribute('aria-expanded', 'false');

  // Повторно открываем и выбираем подсказку клавиатурой: ArrowDown + Enter.
  // Сначала очищаем поле: повторный fill того же значения не шлёт onChange,
  // и сброшенный Escape-ом dismissed остался бы true.
  await input.fill('');
  await input.fill('раб');
  await expect(listbox).toBeVisible();
  const option = listbox.getByRole('option', { name: 'работа' });
  await expect(option).toBeVisible();
  await input.press('ArrowDown');
  await expect(option).toHaveAttribute('aria-selected', 'true');
  await input.press('Enter');

  await expect(editor.getByRole('button', { name: 'Убрать работа' })).toBeVisible();
});

test('ghost-чипсы: подсказка из тела, без клика тег не добавляется', async ({ page }) => {
  const editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Призрак');
  await editor.locator('.prose').click();
  await page.keyboard.type('Вчера встретил #Маша в парке');
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  // Извлечение дебаунсится ~600 мс после сохранения текста в запись.
  const ghost = editor.getByRole('button', { name: 'Добавить тег Маша' });
  await expect(ghost).toBeVisible({ timeout: 10_000 });

  // Авто-добавления нет: без клика тег в записи не появляется (блокирующее).
  await expect(editor.getByRole('button', { name: 'Убрать Маша' })).toHaveCount(0);

  await ghost.click();
  await expect(editor.getByRole('button', { name: 'Убрать Маша' })).toBeVisible();
  await expect(ghost).toHaveCount(0);
});

test('настройки: группа тега и ручной мерж', async ({ page }) => {
  const editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Два тега');
  const input = tagsInput(editor);
  await input.fill('Маша');
  await input.press('Enter');
  await input.fill('Мария');
  await input.press('Enter');
  await expect(editor.getByRole('button', { name: 'Убрать Маша' })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Убрать Мария' })).toBeVisible();
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  await page.getByRole('tab', { name: 'Настройки' }).click();
  const panel = page.getByRole('region', { name: 'Теги' });
  await expect(panel).toBeVisible();

  const group = panel.getByLabel('Группа для Маша');
  await group.fill('семья');
  await group.press('Enter');

  // Ручной мерж: Маша → Мария (только по кнопке, не автоматически).
  await panel.getByRole('combobox', { name: 'Объединить тег' }).selectOption({ label: 'Маша' });
  await panel.getByRole('combobox', { name: 'В тег' }).selectOption({ label: 'Мария' });
  await panel.getByRole('button', { name: 'Объединить' }).click();

  await expect(page.getByText('Теги объединены.')).toBeVisible();
  await expect(panel.getByLabel('Группа для Маша')).toHaveCount(0);

  // Запись осталась с каноническим тегом: источник заменён и схлопнут.
  await page.getByRole('tab', { name: 'Дневник' }).click();
  await page.getByRole('button', { name: /^Открыть запись «Два тега/ }).click();
  const reopened = page.getByRole('region', { name: 'Редактор записи' });
  await expect(reopened.getByRole('button', { name: 'Убрать Мария' })).toBeVisible();
  await expect(reopened.getByRole('button', { name: 'Убрать Маша' })).toHaveCount(0);
});

test('legacy-импорт: people/situations/goals превращаются в теги', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Данные' }).click();

  const legacy = {
    app: 'thefeelingsdiary',
    schemaVersion: 1,
    exportedAt: '2026-12-23T10:00:00.000Z',
    entries: [
      {
        id: 'legacy-1',
        createdAt: '2026-12-23T10:00:00.000Z',
        updatedAt: '2026-12-23T10:00:00.000Z',
        title: 'Старая запись',
        mood: null,
        doc: {
          type: 'doc',
          content: [{ type: 'paragraph', content: [{ type: 'text', text: 'текст' }] }],
        },
        text: 'текст',
        people: ['Маша'],
        situations: ['работа'],
        goals: ['спокойствие'],
      },
    ],
  };

  await page.locator('input[type="file"]').setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(legacy), 'utf8'),
  });
  await expect(page.getByText(/Импорт: добавлено 1 из 1/)).toBeVisible();

  await page.getByRole('tab', { name: 'Дневник' }).click();
  await page.getByRole('button', { name: /^Открыть запись «Старая запись/ }).click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Убрать Маша' })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Убрать работа' })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Убрать спокойствие' })).toBeVisible();
});

test('доступность поля тегов: роли, имена и клавиатура', async ({ page }) => {
  const editor = await openNewEntry(page);
  const input = tagsInput(editor);
  await expect(input).toHaveAttribute('aria-label', 'Теги');
  await expect(input).toHaveAttribute('aria-autocomplete', 'list');
  await expect(input).toHaveAttribute('aria-expanded', 'false');

  await input.fill('работа');
  await input.press('Enter');
  await expect(editor.getByRole('button', { name: 'Убрать работа' })).toBeVisible();

  // Ghost-контролы имеют доступные имена (добавить / скрыть подсказку).
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Доступность');
  await editor.locator('.prose').click();
  await page.keyboard.type('#Маша');
  await expect(editor.getByRole('button', { name: 'Добавить тег Маша' })).toBeVisible({
    timeout: 10_000,
  });
  await expect(editor.getByRole('button', { name: 'Скрыть подсказку Маша' })).toBeVisible();
});

test('фильтр ленты по тегу: чип в «Фильтрах» отбирает записи', async ({ page }) => {
  // Запись 1 с тегом «работа».
  let editor = await openNewEntry(page);
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Запись раз');
  let input = tagsInput(editor);
  await input.fill('работа');
  await input.press('Enter');
  await expect(editor.getByRole('button', { name: 'Убрать работа' })).toBeVisible();
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  // Запись 2 с тегом «дом».
  await editor.getByRole('button', { name: 'Создать новую запись' }).click();
  editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor.getByRole('textbox', { name: 'Заголовок записи' })).toHaveValue('');
  await editor.getByRole('textbox', { name: 'Заголовок записи' }).fill('Запись два');
  input = tagsInput(editor);
  await input.fill('дом');
  await input.press('Enter');
  await expect(editor.getByRole('button', { name: 'Убрать дом' })).toBeVisible();
  await expect(editor.getByRole('status')).toContainText('Сохранено');

  await page.getByRole('tab', { name: 'Дневник' }).click();
  await expect(page.getByText('Записей: 2')).toBeVisible();

  // Фильтры свёрнуты по умолчанию — раскрываем и включаем тег.
  await page.getByRole('button', { name: /Фильтры/ }).click();
  await page.getByRole('button', { name: 'Фильтр по тегу: работа' }).click();

  await expect(page.getByText('Записей: 1')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Открыть запись «Запись раз/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Открыть запись «Запись два/ })).toHaveCount(0);
});
