import { describe, expect, it } from 'vitest';
import {
  groupByDay,
  groupByMonth,
  groupByYear,
  monthKey,
  monthLabel,
  yearKey,
  yearLabel,
} from '@/entities/entry/group';
import { emptyDoc, type Entry } from '@/entities/entry/schema';

function makeEntry(id: string, createdAt: string): Entry {
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    title: id,
    mood: 'good',
    doc: emptyDoc(),
    text: '',
  };
}

/** Локальная дата: группировка обязана совпадать с поведением старого сайта. */
const localIso = (year: number, monthIndex: number, day: number): string =>
  new Date(year, monthIndex, day, 12, 0, 0).toISOString();

describe('monthKey / monthLabel', () => {
  it('строит ключ и русскую подпись по локальной дате', () => {
    const date = new Date(2026, 11, 7);
    expect(monthKey(date)).toBe('2026-12');
    expect(monthLabel(date)).toBe('Декабрь 2026');
  });

  it('дополняет месяц нулём и работает с январём', () => {
    const january = new Date(2026, 0, 15);
    expect(monthKey(january)).toBe('2026-01');
    expect(monthLabel(january)).toBe('Январь 2026');
  });
});

describe('groupByMonth', () => {
  it('группирует по месяцам, сохраняя порядок входа (новые сверху)', () => {
    const entries = [
      makeEntry('dec', localIso(2026, 11, 7)),
      makeEntry('nov-2', localIso(2026, 10, 20)),
      makeEntry('nov-1', localIso(2026, 10, 3)),
      makeEntry('sep', localIso(2026, 8, 1)),
    ];

    const groups = groupByMonth(entries);

    expect(groups.map((group) => group.key)).toEqual(['2026-12', '2026-11', '2026-09']);
    expect(groups[1]?.entries.map((entry) => entry.id)).toEqual(['nov-2', 'nov-1']);
    expect(groups[0]?.label).toBe('Декабрь 2026');
  });

  it('складывает записи с некорректной датой в группу «Без даты»', () => {
    const groups = groupByMonth([makeEntry('broken', 'не дата')]);

    expect(groups).toEqual([
      { key: 'unknown', label: 'Без даты', entries: [expect.objectContaining({ id: 'broken' })] },
    ]);
  });

  it('«Без даты» всегда последняя группа (TFD-1.30)', () => {
    const groups = groupByMonth([
      makeEntry('broken', 'не дата'),
      makeEntry('dec', localIso(2026, 11, 7)),
      makeEntry('nov', localIso(2026, 10, 2)),
    ]);

    expect(groups.map((group) => group.key)).toEqual(['2026-12', '2026-11', 'unknown']);
    expect(groups.at(-1)?.label).toBe('Без даты');
  });

  it('пустой список даёт пустой результат', () => {
    expect(groupByMonth([])).toEqual([]);
  });
});

describe('groupByDay', () => {
  const now = new Date(2026, 11, 7, 18, 0, 0);

  it('помечает сегодня и вчера, остальные дни — датой (TFD-1.23)', () => {
    const groups = groupByDay(
      [
        makeEntry('today', localIso(2026, 11, 7)),
        makeEntry('yesterday', localIso(2026, 11, 6)),
        makeEntry('older', localIso(2026, 11, 3)),
      ],
      now,
    );

    expect(groups.map((group) => group.label)).toEqual(['Сегодня', 'Вчера', '3 декабря']);
    expect(groups.map((group) => group.key)).toEqual(['2026-12-07', '2026-12-06', '2026-12-03']);
  });

  it('складывает записи одного дня в одну группу, сохраняя порядок', () => {
    const groups = groupByDay(
      [makeEntry('a', localIso(2026, 11, 7)), makeEntry('b', localIso(2026, 11, 7))],
      now,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]?.entries.map((entry) => entry.id)).toEqual(['a', 'b']);
  });

  it('«Вчера» не ломается на границе месяца и года', () => {
    const groups = groupByDay([makeEntry('ny', localIso(2026, 0, 1))], new Date(2026, 0, 2, 9));
    expect(groups[0]?.label).toBe('Вчера');
  });

  it('некорректная дата попадает в «Без даты»', () => {
    expect(groupByDay([makeEntry('broken', 'не дата')], now)[0]?.label).toBe('Без даты');
  });
});

describe('yearKey / yearLabel / groupByYear (TFD-2.13)', () => {
  it('строит ключ и подпись года по локальной дате', () => {
    const date = new Date(2026, 11, 7);
    expect(yearKey(date)).toBe('2026');
    expect(yearLabel(date)).toBe('2026');
  });

  it('группирует по годам, сохраняя порядок входа', () => {
    const groups = groupByYear([
      makeEntry('d26', localIso(2026, 11, 7)),
      makeEntry('n26', localIso(2026, 0, 3)),
      makeEntry('d25', localIso(2025, 8, 1)),
    ]);

    expect(groups.map((group) => group.key)).toEqual(['2026', '2025']);
    expect(groups[0]?.entries.map((entry) => entry.id)).toEqual(['d26', 'n26']);
    expect(groups[0]?.label).toBe('2026');
  });

  it('«Без даты» всегда последняя группа', () => {
    const groups = groupByYear([
      makeEntry('broken', 'не дата'),
      makeEntry('d26', localIso(2026, 11, 7)),
    ]);

    expect(groups.map((group) => group.key)).toEqual(['2026', 'unknown']);
    expect(groups.at(-1)?.label).toBe('Без даты');
  });

  it('пустой список даёт пустой результат', () => {
    expect(groupByYear([])).toEqual([]);
  });
});
