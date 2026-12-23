import { expect, test } from '@playwright/test';
import { importDiaryJson, makeDiaryExport, makeSeedEntry, openDiary } from './helpers';

/**
 * US-6 / US-7 (SPEC §2, TFD-1.8): таб «Данные» — статус хранения, экспорт
 * JSON и Markdown, печать в PDF и импорт JSON. Гоняется на всей матрице.
 */

test('US-6: экспорт JSON и Markdown отдаёт файлы', async ({ page }) => {
  await importDiaryJson(page, [makeSeedEntry({ id: 'a', title: 'Копия', mood: 'good' })]);
  await page.getByRole('tab', { name: 'Данные' }).click();

  const [jsonDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Сохранить копию/ }).click(),
  ]);
  expect(jsonDownload.suggestedFilename()).toMatch(/^thefeelingsdiary-\d{4}-\d{2}-\d{2}\.json$/);

  const [mdDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Скачать Markdown' }).click(),
  ]);
  expect(mdDownload.suggestedFilename()).toMatch(/^thefeelingsdiary-\d{4}-\d{2}-\d{2}\.md$/);
});

test('US-6: «Печать в PDF» вызывает диалог печати', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Данные' }).click();

  await page.evaluate(() => {
    const w = window as unknown as { __tfdPrintCalls?: number };
    w.__tfdPrintCalls = 0;
    window.print = () => {
      w.__tfdPrintCalls = (w.__tfdPrintCalls ?? 0) + 1;
    };
  });

  await page.getByRole('button', { name: 'Печать в PDF' }).click();

  const calls = await page.evaluate(
    () => (window as unknown as { __tfdPrintCalls?: number }).__tfdPrintCalls,
  );
  expect(calls).toBe(1);
});

test('US-7: статус хранения на устройстве', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Данные' }).click();
  await expect(page.getByText('Дневник хранится на этом устройстве')).toBeVisible();
});

test('US-6: импорт JSON добавляет записи', async ({ page }) => {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Данные' }).click();
  await page.getByTestId('import-file').setInputFiles({
    name: 'diary.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify(
        makeDiaryExport([
          makeSeedEntry({ id: 'imp-1', title: 'Импорт один' }),
          makeSeedEntry({ id: 'imp-2', title: 'Импорт два' }),
        ]),
      ),
      'utf8',
    ),
  });
  await expect(page.getByText(/Импорт: добавлено 2 из 2/)).toBeVisible();

  await page.getByRole('tab', { name: 'Дневник' }).click();
  await expect(page.getByTestId('entry')).toHaveCount(2);
});
