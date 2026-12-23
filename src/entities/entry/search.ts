import type { Entry } from '@/entities/entry/schema';

/**
 * Поиск по записям (TFD-1.7).
 *
 * Ищет по заголовку и телу (`entry.text` — плейнтекст документа, ADR-004),
 * без индексов и MiniSearch: на 2 000 записей это доли миллисекунды
 * (см. `search.perf.test.ts`, гейт p95 < 20 мс). Регистр и «ё/е» не влияют на
 * результат.
 */

/**
 * Нормализация текста: нижний регистр и «ё» → «е».
 *
 * Замена посимвольная (1:1 по длине) — на этом держится подсветка: индексы
 * в нормализованной строке совпадают с индексами в исходной. Для кириллицы это
 * верно (toLowerCase не меняет длину); редкие латинские лигатуры вне продукта.
 */
export function normalizeSearchText(text: string): string {
  return text.toLowerCase().replaceAll('ё', 'е');
}

/** Запрос в нормализованном виде; пустой или из одних пробелов → `''`. */
export function normalizeQuery(query: string): string {
  return normalizeSearchText(query.trim());
}

/** Совпадает ли запись с запросом по заголовку, телу или ключам тегов. Пустой — все. */
export function entryMatchesQuery(entry: Entry, normalized: string): boolean {
  if (normalized === '') return true;
  if (
    normalizeSearchText(entry.title).includes(normalized) ||
    normalizeSearchText(entry.text).includes(normalized)
  ) {
    return true;
  }
  // Ключи тегов уже нормализованы (`normalizeTag`), но прогоняем тем же
  // `normalizeSearchText`, чтобы «Ё»/регистр в запросе совпадали (ADR-008).
  return (entry.tags ?? []).some((key) => normalizeSearchText(key).includes(normalized));
}

/** Сегмент подсветки: кусок текста и признак совпадения. */
export interface HighlightSegment {
  readonly text: string;
  readonly match: boolean;
}

/**
 * Разбивает текст на сегменты «совпало / нет» для подсветки `<mark>`.
 *
 * Совпадения ищутся в нормализованной копии, но режутся из исходного текста по
 * тем же индексам (1:1, см. `normalizeSearchText`), поэтому регистр и «ё/е»
 * в подсветке остаются как у автора.
 */
export function highlightSegments(text: string, normalized: string): HighlightSegment[] {
  if (normalized === '') return [{ text, match: false }];

  const haystack = normalizeSearchText(text);
  const segments: HighlightSegment[] = [];
  let from = 0;
  let index = haystack.indexOf(normalized);

  while (index !== -1) {
    if (index > from) segments.push({ text: text.slice(from, index), match: false });
    segments.push({ text: text.slice(index, index + normalized.length), match: true });
    from = index + normalized.length;
    index = haystack.indexOf(normalized, from);
  }

  if (from < text.length || segments.length === 0) {
    segments.push({ text: text.slice(from), match: false });
  }

  return segments.filter((segment) => segment.text !== '');
}
