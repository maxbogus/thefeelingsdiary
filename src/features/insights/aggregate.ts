import type { Entry, Mood } from '@/entities/entry/schema';
import { groupByMonth, groupByYear } from '@/entities/entry/group';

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
