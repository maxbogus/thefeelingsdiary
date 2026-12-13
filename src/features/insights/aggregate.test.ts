import { describe, expect, it } from 'vitest';
import { emptyDoc, type Entry, type Mood } from '@/entities/entry/schema';
import { dominantMood, monthlyMood, moodCounts, yearlyMood } from '@/features/insights/aggregate';

function makeEntry(id: string, createdAt: string, mood: Mood | null): Entry {
  return { id, createdAt, updatedAt: createdAt, title: id, mood, doc: emptyDoc(), text: '' };
}

/** Локальная дата: агрегация обязана совпадать с `groupByMonth`/`groupByYear`. */
const localIso = (year: number, monthIndex: number, day: number): string =>
  new Date(year, monthIndex, day, 12, 0, 0).toISOString();

describe('moodCounts', () => {
  it('считает настроения по записям, включая «без настроения»', () => {
    const entries = [
      makeEntry('a', localIso(2026, 11, 1), 'good'),
      makeEntry('b', localIso(2026, 11, 2), 'good'),
      makeEntry('c', localIso(2026, 11, 3), 'terrible'),
      makeEntry('d', localIso(2026, 11, 4), null),
    ];
    expect(moodCounts(entries)).toEqual({ good: 2, normal: 0, terrible: 1, unset: 1 });
  });

  it('пустой список даёт нули', () => {
    expect(moodCounts([])).toEqual({ good: 0, normal: 0, terrible: 0, unset: 0 });
  });
});

describe('dominantMood (TFD-2.13)', () => {
  it('выбирает самое частое настроение, null не участвует', () => {
    expect(dominantMood({ good: 1, normal: 3, terrible: 2, unset: 10 })).toBe('normal');
  });

  it('при ничьей приоритет good > normal > terrible', () => {
    expect(dominantMood({ good: 2, normal: 2, terrible: 1, unset: 0 })).toBe('good');
    expect(dominantMood({ good: 0, normal: 2, terrible: 2, unset: 0 })).toBe('normal');
    expect(dominantMood({ good: 1, normal: 1, terrible: 1, unset: 0 })).toBe('good');
  });

  it('все записи без настроения → null', () => {
    expect(dominantMood({ good: 0, normal: 0, terrible: 0, unset: 5 })).toBe(null);
  });

  it('пустые счётчики → null', () => {
    expect(dominantMood({ good: 0, normal: 0, terrible: 0, unset: 0 })).toBe(null);
  });
});

describe('monthlyMood / yearlyMood (TFD-2.13)', () => {
  const entries = [
    makeEntry('dec-1', localIso(2026, 11, 7), 'good'),
    makeEntry('dec-2', localIso(2026, 11, 3), 'good'),
    makeEntry('dec-3', localIso(2026, 11, 1), 'terrible'),
    makeEntry('nov', localIso(2026, 10, 20), 'normal'),
    makeEntry('old', localIso(2025, 5, 1), null),
  ];

  it('итожит доминирующее настроение по месяцам (новые сверху)', () => {
    const periods = monthlyMood(entries);

    expect(periods.map((period) => period.key)).toEqual(['2026-12', '2026-11', '2025-06']);
    expect(periods[0]).toEqual({
      key: '2026-12',
      label: 'Декабрь 2026',
      mood: 'good',
      counts: { good: 2, normal: 0, terrible: 1, unset: 0 },
      total: 3,
    });
    expect(periods[1]?.mood).toBe('normal');
    // Месяц только из записей без настроения → итог null.
    expect(periods[2]?.mood).toBe(null);
    expect(periods[2]?.total).toBe(1);
  });

  it('итожит доминирующее настроение по годам (новые сверху)', () => {
    const periods = yearlyMood(entries);

    expect(periods.map((period) => period.key)).toEqual(['2026', '2025']);
    expect(periods[0]).toEqual({
      key: '2026',
      label: '2026',
      mood: 'good',
      counts: { good: 2, normal: 1, terrible: 1, unset: 0 },
      total: 4,
    });
    expect(periods[1]?.mood).toBe(null);
    expect(periods[1]?.total).toBe(1);
  });

  it('пустой дневник даёт пустые списки периодов', () => {
    expect(monthlyMood([])).toEqual([]);
    expect(yearlyMood([])).toEqual([]);
  });
});
