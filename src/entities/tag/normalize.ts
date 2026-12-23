/**
 * Нормализация тега — IMMUTABLE контракт (ADR-008).
 *
 * trim → lowercase → «ё» → «е» → схлопнуть повторные пробелы в один.
 * `key = normalizeTag(display)` — первичный ключ тега; менять функцию задним
 * числом нельзя, иначе существующие ключи перестанут совпадать с записями.
 *
 * Не путать с `normalizeSearchText` (entities/entry/search.ts): там только
 * lowerCase + ё→е, без trim и схлопывания пробелов — у поиска другой инвариант
 * (посимвольная замена 1:1 для подсветки). Объединять эти функции нельзя.
 */
export function normalizeTag(raw: string): string {
  return raw.trim().toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ');
}
