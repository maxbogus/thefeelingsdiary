import { groupByDay, groupByMonth, monthKey } from '@/entities/entry/group';
import type { DayGroup } from '@/entities/entry/group';
import type { Entry } from '@/entities/entry/schema';

/**
 * Порция бесконечной ленты (TFD-1.32).
 *
 * 50 строк ≈ 4 экрана мобильного скролла: IntersectionObserver с `rootMargin`
 * 600px успевает подгрузить следующую порцию до того, как пользователь увидит
 * низ списка.
 */
export const PAGE_SIZE = 50;

export interface FeedMonth {
  /** Ключ сортировки: `2026-12`. */
  readonly key: string;
  /** Подпись заголовка: `Декабрь 2026`. */
  readonly label: string;
  /** Всего записей месяца ПОСЛЕ фильтра — включая ещё не загруженные. */
  readonly total: number;
  readonly days: readonly DayGroup[];
}

export interface Feed {
  readonly months: readonly FeedMonth[];
  /** Сколько записей попало в окно отрисовки. */
  readonly shown: number;
  /** Сколько записей прошло фильтр. */
  readonly total: number;
}

function monthKeyOf(entry: Entry): string {
  const date = new Date(entry.createdAt);
  return Number.isNaN(date.getTime()) ? 'unknown' : monthKey(date);
}

/** Счётчики месяца считаются по полному набору, а не по загруженному окну. */
function countByMonth(entries: readonly Entry[]): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    const key = monthKeyOf(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/**
 * Собирает видимую часть ленты: окно отфильтрованных записей → месяцы → дни.
 *
 * Срез делается по глобальному индексу, а не по месяцу: прежний лимит
 * `INITIAL_VISIBLE` на месяц оставлял записи №31+ недостижимыми вовсе.
 */
export function buildFeed(entries: readonly Entry[], limit: number, now: Date = new Date()): Feed {
  const total = entries.length;
  const safeLimit = Math.max(0, Math.min(limit, total));
  const visible = entries.slice(0, safeLimit);
  const totals = countByMonth(entries);

  const months: FeedMonth[] = groupByMonth(visible).map((group) => ({
    key: group.key,
    label: group.label,
    total: totals.get(group.key) ?? group.entries.length,
    days: groupByDay(group.entries, now),
  }));

  return { months, shown: visible.length, total };
}
