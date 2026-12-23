import { normalizeTag } from '@/entities/tag/normalize';
import { parseTagInput, type Tag } from '@/entities/tag/schema';
import type { TagUsage } from '@/entities/tag/usage';

/** Тег может нести выведенное использование (`withUsage`), но не обязан. */
export type SuggestableTag = Tag & Partial<TagUsage>;

/** Сколько подсказок показываем по умолчанию (Фаза 2). */
export const SUGGESTION_LIMIT = 5;

/**
 * Автокомплит тегов из истории (Фаза 2, ADR-008).
 *
 * Префиксный матч (startsWith) по `key` и нормализованному `display`: ввод
 * «маш» → теги на «маш». Явный префикс kind (`#`/`>`) сужает выдачу до тегов
 * этого kind. Сортировка: `useCount` desc → `lastUsedAt` desc → `display` (ru).
 * Пустой запрос (или один префикс) → `[]`.
 */
export function suggestTags(
  query: string,
  tags: readonly SuggestableTag[],
  limit: number = SUGGESTION_LIMIT,
): SuggestableTag[] {
  const { kind, display } = parseTagInput(query);
  const needle = normalizeTag(display);
  if (needle === '') return [];

  const matched = tags.filter((tag) => {
    if (kind !== null && tag.kind !== kind) return false;
    return tag.key.startsWith(needle) || normalizeTag(tag.display).startsWith(needle);
  });

  matched.sort(
    (left, right) =>
      (right.useCount ?? 0) - (left.useCount ?? 0) ||
      (right.lastUsedAt ?? 0) - (left.lastUsedAt ?? 0) ||
      left.display.localeCompare(right.display, 'ru'),
  );

  return matched.slice(0, limit);
}
