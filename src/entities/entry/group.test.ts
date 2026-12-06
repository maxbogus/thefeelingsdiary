import { describe, expect, it } from 'vitest';
import { groupByMonth, monthKey, monthLabel } from '@/entities/entry/group';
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

  it('пустой список даёт пустой результат', () => {
    expect(groupByMonth([])).toEqual([]);
  });
});
