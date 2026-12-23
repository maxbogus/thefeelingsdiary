import { entryMatchesQuery, normalizeQuery } from '@/entities/entry/search';
import type { Entry, Mood } from '@/entities/entry/schema';
import { t } from '@/i18n';

/**
 * Фильтр списка записей (TFD-1.31).
 *
 * Период считается по ЛОКАЛЬНОЙ дате, ровно как группировка в `group.ts`:
 * иначе на границе месяца фильтр «Этот месяц» и заголовок месяца показывали бы
 * разные наборы записей (ADR-004 — та же причина, что и у месячной группы).
 */

/** Значение фильтра настроения: `'none'` — записи, где настроение не выбрано. */
export type MoodFilter = Mood | 'none';

/** Период: всё время, текущий календарный месяц или текущий год. */
export type PeriodFilter = 'all' | 'month' | 'year';

export interface EntryFilter {
  /** Пустой массив — без ограничения по настроению. */
  readonly moods: readonly MoodFilter[];
  readonly period: PeriodFilter;
  /**
   * Поисковый запрос по заголовку и телу (TFD-1.7). Пусто/пробелы — без поиска.
   * Опционален: фильтр настроения и периода остаётся валидным без поиска,
   * а пока пользователь не ввёл запрос, в объекте фильтра нет лишнего ключа.
   */
  readonly query?: string;
  /**
   * Ключи тегов (`normalizeTag`): запись проходит, если имеет хотя бы один из
   * выбранных (OR, как и у настроений, ADR-008). Пусто/нет — без ограничения.
   */
  readonly tags?: readonly string[];
}

/** Фильтр без ограничений: «Сбросить» возвращает именно этот объект. */
export const EMPTY_FILTER: EntryFilter = { moods: [], period: 'all' };

const PERIOD_KEYS: Readonly<
  Record<PeriodFilter, 'filter.period.all' | 'filter.period.month' | 'filter.period.year'>
> = {
  all: 'filter.period.all',
  month: 'filter.period.month',
  year: 'filter.period.year',
};

/** Подпись периода фильтра по текущей локали. */
export function periodLabel(period: PeriodFilter): string {
  return t(PERIOD_KEYS[period]);
}

/**
 * Активен ли фильтр.
 *
 * Нужен, чтобы отличить «записей нет» от «под фильтр ничего не подошло» и
 * не показывать «Сбросить» на пустом фильтре.
 */
export function isFilterActive(filter: EntryFilter): boolean {
  return (
    filter.moods.length > 0 ||
    filter.period !== 'all' ||
    (filter.tags?.length ?? 0) > 0 ||
    normalizeQuery(filter.query ?? '') !== ''
  );
}

function inPeriod(createdAt: string, period: PeriodFilter, now: Date): boolean {
  if (period === 'all') return true;

  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return false;
  if (date.getFullYear() !== now.getFullYear()) return false;

  return period === 'year' || date.getMonth() === now.getMonth();
}

/**
 * Отбирает записи по настроению и периоду, сохраняя порядок входа (новые сверху).
 *
 * При неактивном фильтре возвращается тот же массив: `useMemo` в ленте не
 * пересобирает группы, пока фильтр не тронут.
 */
export function filterEntries(
  entries: readonly Entry[],
  filter: EntryFilter,
  now: Date = new Date(),
): readonly Entry[] {
  if (!isFilterActive(filter)) return entries;

  const query = normalizeQuery(filter.query ?? '');

  return entries.filter((entry) => {
    if (!inPeriod(entry.createdAt, filter.period, now)) return false;

    if (filter.moods.length > 0) {
      const mood: MoodFilter = entry.mood ?? 'none';
      if (!filter.moods.includes(mood)) return false;
    }

    const tags = filter.tags ?? [];
    if (tags.length > 0) {
      const entryTags = entry.tags ?? [];
      if (!tags.some((key) => entryTags.includes(key))) return false;
    }

    return entryMatchesQuery(entry, query);
  });
}
