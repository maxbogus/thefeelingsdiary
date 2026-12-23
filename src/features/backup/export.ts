import type { Entry } from '@/entities/entry/schema';
import type { Tag } from '@/entities/tag/schema';

/**
 * Бэкап дневника в JSON (TFD-1.8a, US-6).
 *
 * Экспорт — это контракт с будущим импортом: полный набор полей записи плюс
 * версия схемы и время выгрузки. Формат дампа намеренно повторяет индекс
 * `entries` + служебные ключи, чтобы round-trip «экспорт → импорт» не терял
 * ни `legacyId`, ни `analysis`.
 */

export const EXPORT_SCHEMA_VERSION = 1;

export interface DiaryExport {
  readonly app: 'thefeelingsdiary';
  readonly schemaVersion: number;
  readonly exportedAt: string;
  readonly entries: readonly Entry[];
  /** Словарь тегов (ADR-008): нужен для round-trip display/kind/group. */
  readonly tags: readonly Tag[];
}

/** Собирает полный дамп. Чистая функция: время передаётся явно (тесты). */
export function buildDiaryExport(
  entries: readonly Entry[],
  exportedAt: Date = new Date(),
  tags: readonly Tag[] = [],
): DiaryExport {
  return {
    app: 'thefeelingsdiary',
    schemaVersion: EXPORT_SCHEMA_VERSION,
    exportedAt: exportedAt.toISOString(),
    entries: [...entries],
    tags: [...tags],
  };
}

/** Сериализует дамп в отформатированный JSON (читаемый человеком). */
export function serializeDiaryExport(
  entries: readonly Entry[],
  exportedAt: Date = new Date(),
  tags: readonly Tag[] = [],
): string {
  return JSON.stringify(buildDiaryExport(entries, exportedAt, tags), null, 2);
}

/** Имя файла: `thefeelingsdiary-YYYY-MM-DD.json`. */
export function exportFileName(now: Date = new Date()): string {
  return `thefeelingsdiary-${now.toISOString().slice(0, 10)}.json`;
}

/**
 * Скачивает текст как файл. Браузерный helper: `URL.createObjectURL` +
 * `<a download>`; ссылка и object-URL убираются сразу после клика.
 */
export function downloadTextFile(name: string, text: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Скачивает полный дневник как JSON — действие кнопки «Сохранить копию». */
export function downloadDiaryJson(entries: readonly Entry[], tags: readonly Tag[] = []): void {
  downloadTextFile(exportFileName(), serializeDiaryExport(entries, new Date(), tags));
}
