import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Общие шаги e2e (TFD-1.13) для матрицы устройств mobile/tablet/desktop.
 *
 * Селекторы — по доступным именам (роли/aria-label), а не по CSS-классам
 * разметки: тест ломается при смене поведения, а не при смене оформления.
 */

/** Открывает приложение и ждёт заголовок бренда. */
export async function openDiary(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Feelings diary' })).toBeVisible();
}

/** Создаёт запись через таб «Новая запись» (работает на всех ширинах). */
export async function openNewEntry(page: Page): Promise<Locator> {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Новая запись' }).click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor).toBeVisible();
  return editor;
}

/** Поле тегов редактора (единое поле, ADR-008). */
export function tagsInput(editor: Locator): Locator {
  return editor.getByRole('textbox', { name: 'Теги', exact: true });
}

/**
 * Статус автосейва редактора (`.editor__status`).
 *
 * Не `getByRole('status')`: роль `status` есть ещё у подсказки настроения и
 * счётчика поиска, поэтому точечный локатор не ловит strict-mode конфликт.
 */
export function saveStatus(editor: Locator): Locator {
  return editor.getByTestId('save-status');
}

/** Экранирует спецсимволы регулярки, чтобы заголовок безопасно шёл в RegExp. */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Открывает запись по заголовку из списка (таб «Дневник»). */
export async function openEntryByTitle(page: Page, title: string): Promise<Locator> {
  await page.getByRole('tab', { name: 'Дневник' }).click();
  await page
    .getByRole('button', { name: new RegExp(`^Открыть запись «${escapeRegex(title)}`) })
    .click();
  const editor = page.getByRole('region', { name: 'Редактор записи' });
  await expect(editor).toBeVisible();
  return editor;
}

export interface SeedEntryInput {
  readonly id: string;
  readonly title?: string;
  readonly text?: string;
  readonly mood?: 'good' | 'normal' | 'terrible' | null;
  readonly createdAt?: string;
}

/** Собирает запись для JSON-дампа (совместимо с `EntrySchema`). */
export function makeSeedEntry(input: SeedEntryInput): Record<string, unknown> {
  const createdAt = input.createdAt ?? '2026-06-15T12:00:00.000Z';
  const text = input.text ?? '';
  return {
    id: input.id,
    createdAt,
    updatedAt: createdAt,
    title: input.title ?? '',
    mood: input.mood ?? null,
    doc: {
      type: 'doc',
      content: [
        text === ''
          ? { type: 'paragraph' }
          : { type: 'paragraph', content: [{ type: 'text', text }] },
      ],
    },
    text,
  };
}

/** Конверт экспорт/импорт-дампа (совместим с `src/features/backup/import.ts`). */
export function makeDiaryExport(
  entries: readonly unknown[],
  tags: readonly unknown[] = [],
): Record<string, unknown> {
  return {
    app: 'thefeelingsdiary',
    schemaVersion: 2,
    exportedAt: '2026-12-23T10:00:00.000Z',
    entries,
    tags,
  };
}

/**
 * Сеет записи публичным путём импорта: таб «Данные» → «Импорт JSON».
 * Тесты не лезут во внутреннюю схему IndexedDB, а проверяют реальный контракт.
 */
export async function importDiaryJson(page: Page, entries: readonly unknown[]): Promise<void> {
  await openDiary(page);
  await page.getByRole('tab', { name: 'Данные' }).click();
  await page.getByTestId('import-file').setInputFiles({
    name: 'seed.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(makeDiaryExport(entries)), 'utf8'),
  });
  await expect(page.getByText(/Импорт: добавлено/)).toBeVisible();
}
