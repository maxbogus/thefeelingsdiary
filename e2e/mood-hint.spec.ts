import { expect, test, type Locator, type Page } from '@playwright/test';
import { openDiary, openNewEntry, saveStatus } from './helpers';

/**
 * US-8 (SPEC §2, TFD-2.4): подсказка настроения. Без согласия работает ступень
 * T0 (правила), веса не грузятся; подсказка помечена источником, применяется
 * только по кнопке и не перезаписывает ручной выбор.
 */

const HAPPY_TEXT = 'Сегодня прекрасный отличный день, я счастлив и рад, всё получилось';

async function typeAndWaitHint(page: Page, editor: Locator): Promise<Locator> {
  await editor.getByRole('textbox', { name: 'Текст записи' }).click();
  await page.keyboard.type(HAPPY_TEXT);
  await expect(saveStatus(editor)).toContainText('Сохранено');

  const hint = editor.getByTestId('mood-hint');
  // Пауза idle + T0-анализ: ждём с запасом (IDLE_DELAY_MS = 2000).
  await expect(hint).toBeVisible({ timeout: 10_000 });
  return hint;
}

test('US-8: подсказка T0 (правила) появляется без согласия и применяется по кнопке', async ({
  page,
}) => {
  const editor = await openNewEntry(page);
  const hint = await typeAndWaitHint(page, editor);

  await expect(hint).toContainText('Похоже на «');
  await expect(hint).toContainText('правила');

  const group = editor.getByRole('group', { name: 'Настроение' });
  const none = group.getByRole('button', { name: 'Без настроения', exact: true });
  // Авто-применения нет: без клика настроение не выбрано.
  await expect(none).toHaveAttribute('aria-pressed', 'true');

  await hint.getByRole('button', { name: 'Применить' }).click();
  await expect(none).toHaveAttribute('aria-pressed', 'false');
  // Ровно один чип настроения стал активным.
  await expect(group.locator('button[aria-pressed="true"]')).toHaveCount(1);
});

test('US-8: ручной выбор не перезаписывается, показывается дельта', async ({ page }) => {
  const editor = await openNewEntry(page);
  const hint = await typeAndWaitHint(page, editor);
  await expect(hint.getByRole('button', { name: 'Применить' })).toBeVisible();

  const group = editor.getByRole('group', { name: 'Настроение' });
  const terrible = group.getByRole('button', { name: 'Плохо', exact: true });
  await terrible.click();

  // Выбор пользователя остаётся; подсказка превращается в дельту без «Применить».
  await expect(terrible).toHaveAttribute('aria-pressed', 'true');
  await expect(hint.getByRole('button', { name: 'Применить' })).toHaveCount(0);
  await expect(hint).toContainText(/Вы выбрали|Совпало/);
});

test('US-8: режим «не предлагать» отключает подсказку', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Настройки' }).click();
  await page.getByRole('checkbox', { name: 'Не предлагать настроение автоматически' }).check();

  await page.getByRole('tab', { name: 'Новая запись' }).click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor).toBeVisible();

  await editor.getByRole('textbox', { name: 'Текст записи' }).click();
  await page.keyboard.type(HAPPY_TEXT);
  await expect(saveStatus(editor)).toContainText('Сохранено');

  // Даём пройти idle-паузе (2 с) — подсказка не должна появиться.
  await page.waitForTimeout(3500);
  await expect(editor.getByTestId('mood-hint')).toHaveCount(0);
});
