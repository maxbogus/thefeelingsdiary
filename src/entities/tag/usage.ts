import type { Entry } from '@/entities/entry/schema';
import type { Tag } from '@/entities/tag/schema';

/**
 * Использование тега в дневнике (Фаза 2, ADR-008): сколько записей содержат
 * тег и когда он использовался последний раз (epoch ms). В словаре `tags` не
 * хранится — выводится из записей, чтобы счётчики не расходились.
 */
export interface TagUsage {
  readonly useCount: number;
  readonly lastUsedAt: number;
}

/** Тег вместе со сведённым использованием. */
export type TagWithUsage = Tag & TagUsage;

/**
 * Считает использование каждого ключа по записям.
 *
 * Тег внутри одной записи учитывается один раз; `lastUsedAt` — максимальный
 * `updatedAt` среди записей с этим тегом (правка записи = «тег применили»).
 */
export function tagUsage(entries: readonly Entry[]): ReadonlyMap<string, TagUsage> {
  const usage = new Map<string, TagUsage>();
  for (const entry of entries) {
    const when = Date.parse(entry.updatedAt);
    const at = Number.isNaN(when) ? 0 : when;
    const seen = new Set<string>();
    for (const key of entry.tags ?? []) {
      if (seen.has(key)) continue;
      seen.add(key);
      const current = usage.get(key);
      if (current === undefined) {
        usage.set(key, { useCount: 1, lastUsedAt: at });
      } else {
        usage.set(key, {
          useCount: current.useCount + 1,
          lastUsedAt: Math.max(current.lastUsedAt, at),
        });
      }
    }
  }
  return usage;
}

/** Сливает словарь с выведенным использованием; неиспользованные теги — 0/0. */
export function withUsage(tags: readonly Tag[], entries: readonly Entry[]): TagWithUsage[] {
  const usage = tagUsage(entries);
  return tags.map((tag) => {
    const item = usage.get(tag.key);
    return { ...tag, useCount: item?.useCount ?? 0, lastUsedAt: item?.lastUsedAt ?? 0 };
  });
}

/** Запись с тегом `key` — ответ на запрос «записи с тегом X» (Фаза 6). */
export function entriesWithTag(entries: readonly Entry[], key: string): Entry[] {
  return entries.filter((entry) => (entry.tags ?? []).includes(key));
}

/** Тег и число записей с ним (для «топ тегов», Фаза 6). */
export interface TagCount {
  readonly key: string;
  readonly useCount: number;
}

/** Топ тегов по числу записей (Фаза 6): по убыванию, затем по ключу (ru). */
export function topTags(entries: readonly Entry[], limit = 5): TagCount[] {
  return [...tagUsage(entries).entries()]
    .map(([key, item]) => ({ key, useCount: item.useCount }))
    .sort(
      (left, right) => right.useCount - left.useCount || left.key.localeCompare(right.key, 'ru'),
    )
    .slice(0, limit);
}

/** Покрытие тегами: сколько записей имеют хотя бы один тег (Фаза 6, метрики). */
export interface TagCoverage {
  readonly total: number;
  readonly withTags: number;
}

export function tagCoverage(entries: readonly Entry[]): TagCoverage {
  let withTags = 0;
  for (const entry of entries) if ((entry.tags?.length ?? 0) > 0) withTags += 1;
  return { total: entries.length, withTags };
}

/** Счётчики ghost-подсказок за сессию (Фаза 6, метрики). */
export interface GhostStats {
  readonly confirmed: number;
  readonly rejected: number;
}

/**
 * Доля подтверждённых ghost-чипсов: `confirmed / (confirmed + rejected)`.
 * `null` — подсказок ещё не было (знаменатель ноль).
 */
export function ghostAcceptance(confirmed: number, rejected: number): number | null {
  const total = confirmed + rejected;
  if (total === 0) return null;
  return confirmed / total;
}
