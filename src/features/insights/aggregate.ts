import type { Entry, Mood } from '@/entities/entry/schema';
import { groupByDay, groupByMonth, groupByYear } from '@/entities/entry/group';
import { getLocale } from '@/i18n/locale';

/**
 * Агрегация настроения по периодам (TFD-2.13).
 *
 * Итоговое настроение месяца/года — доминирующее среди записей периода:
 * записи без настроения (`null`) не участвуют в подсчёте, при равенстве
 * голосов приоритет `good > normal > terrible` (более позитивное выигрывает
 * ничью). Если все записи без настроения — итог `null`. Ядро чистое, без сети
 * и ML: числа считаются по уже сохранённым `entry.mood`.
 */

export interface MoodCounts {
  readonly good: number;
  readonly normal: number;
  readonly terrible: number;
  readonly unset: number;
}

/** Приоритет при ничьей: более позитивное настроение выигрывает. */
const MOOD_PRIORITY: readonly Mood[] = ['good', 'normal', 'terrible'];

/** Счётчики настроений по записям (включая «без настроения»). */
export function moodCounts(entries: readonly Entry[]): MoodCounts {
  const counts = { good: 0, normal: 0, terrible: 0, unset: 0 };
  for (const entry of entries) {
    if (entry.mood === null) counts.unset += 1;
    else counts[entry.mood] += 1;
  }
  return counts;
}

/**
 * Доминирующее настроение по счётчикам.
 *
 * Максимум среди `good/normal/terrible`; ничья разрешается порядком
 * `MOOD_PRIORITY` (строгое `>` оставляет первое из равных). Все нули — `null`.
 */
export function dominantMood(counts: MoodCounts): Mood | null {
  let best: Mood | null = null;
  let bestCount = 0;
  for (const mood of MOOD_PRIORITY) {
    if (counts[mood] > bestCount) {
      best = mood;
      bestCount = counts[mood];
    }
  }
  return best;
}

/** Агрегат настроения за период (месяц или год). */
export interface PeriodMood {
  /** Ключ периода: `2026-12` для месяца, `2026` для года. */
  readonly key: string;
  /** Подпись: `Декабрь 2026` или `2026`. */
  readonly label: string;
  /** Доминирующее настроение; `null`, если все записи без настроения. */
  readonly mood: Mood | null;
  readonly counts: MoodCounts;
  /** Всего записей в периоде (включая записи без настроения). */
  readonly total: number;
}

function toPeriodMood(key: string, label: string, entries: readonly Entry[]): PeriodMood {
  const counts = moodCounts(entries);
  return { key, label, mood: dominantMood(counts), counts, total: entries.length };
}

/**
 * Настроение по месяцам. Порядок периодов — как у `groupByMonth`: по порядку
 * входа (в сторе записи идут новыми сверху), «Без даты» — последней.
 */
export function monthlyMood(entries: readonly Entry[]): PeriodMood[] {
  return groupByMonth(entries).map((group) => toPeriodMood(group.key, group.label, group.entries));
}

/** Настроение по годам. Порядок периодов — как у `groupByYear`. */
export function yearlyMood(entries: readonly Entry[]): PeriodMood[] {
  return groupByYear(entries).map((group) => toPeriodMood(group.key, group.label, group.entries));
}

/** Агрегат по свободному тегу (человек/ситуация/цель). */
export interface TagMood {
  readonly tag: string;
  readonly mood: Mood | null;
  readonly counts: MoodCounts;
  readonly total: number;
}

/** Селектор тегов из записи: `Entry.tags` (ключи) или подмножество. */
export type TagSelector = (entry: Entry) => readonly string[] | undefined;

/**
 * Настроение по тегам (люди/ситуации/цели).
 *
 * Для каждого тега — доминирующее настроение и счётчики среди записей, где он
 * встречается. Один и тот же тег внутри записи не считается дважды. Сортировка:
 * по числу записей (убыв.), затем по алфавиту (ru). Записи без тегов не участвуют.
 */
export function moodByTag(entries: readonly Entry[], select: TagSelector): TagMood[] {
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    const tags = select(entry);
    if (tags === undefined) continue;
    const seen = new Set<string>();
    for (const raw of tags) {
      const tag = raw.trim();
      if (tag === '' || seen.has(tag)) continue;
      seen.add(tag);
      const bucket = groups.get(tag);
      if (bucket === undefined) groups.set(tag, [entry]);
      else bucket.push(entry);
    }
  }

  return [...groups.entries()]
    .map(([tag, group]) => {
      const counts = moodCounts(group);
      return { tag, mood: dominantMood(counts), counts, total: group.length };
    })
    .sort(
      (left, right) => right.total - left.total || left.tag.localeCompare(right.tag, getLocale()),
    );
}

/** Настроение по дню (для календаря и «года в пикселях»). */
export interface DayMood {
  /** `YYYY-MM-DD` по локальной дате. */
  readonly key: string;
  readonly mood: Mood | null;
  readonly counts: MoodCounts;
  readonly total: number;
}

/**
 * Настроение по дням. Записи с некорректной датой (`unknown`) пропускаются —
 * для сетки календаря у них нет клетки.
 */
export function dailyMood(entries: readonly Entry[]): DayMood[] {
  return groupByDay(entries)
    .filter((group) => group.key !== 'unknown')
    .map((group) => {
      const counts = moodCounts(group.entries);
      return { key: group.key, mood: dominantMood(counts), counts, total: group.entries.length };
    });
}

const WEEKDAYS: Record<'ru' | 'en', readonly string[]> = {
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
};

/** Настроение по дню недели (понедельник → воскресенье). */
export interface WeekdayMood {
  /** 0 — понедельник … 6 — воскресенье. */
  readonly weekday: number;
  readonly label: string;
  readonly mood: Mood | null;
  readonly counts: MoodCounts;
  readonly total: number;
}

/** Распределение настроения по дню недели (локальная дата; Пн = 0). */
export function weekdayMood(entries: readonly Entry[]): WeekdayMood[] {
  const buckets: Entry[][] = Array.from({ length: 7 }, () => []);
  for (const entry of entries) {
    const when = new Date(entry.createdAt);
    if (Number.isNaN(when.getTime())) continue;
    // JS: 0 = воскресенье; сдвигаем к Пн = 0.
    const index = (when.getDay() + 6) % 7;
    buckets[index]?.push(entry);
  }

  return buckets.map((group, weekday) => {
    const counts = moodCounts(group);
    return {
      weekday,
      label: WEEKDAYS[getLocale()][weekday] ?? '',
      mood: dominantMood(counts),
      counts,
      total: group.length,
    };
  });
}

/**
 * Записи в диапазоне [from, to] включительно по локальной дате. Некорректные
 * даты отбрасываются. Используется гибкой аналитикой по произвольному периоду.
 */
export function filterByPeriod(entries: readonly Entry[], from: Date, to: Date): Entry[] {
  return entries.filter((entry) => {
    const when = new Date(entry.createdAt);
    const time = when.getTime();
    return !Number.isNaN(time) && when >= from && when <= to;
  });
}
