import { describe, expect, it } from 'vitest';
import type { Entry } from '@/entities/entry/schema';
import { dailyMood, filterByPeriod, moodByTag, weekdayMood } from '@/features/insights/aggregate';

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'id',
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
    title: '',
    mood: null,
    doc: { type: 'doc', content: [{ type: 'paragraph' }] },
    text: '',
    ...overrides,
  };
}

describe('moodByTag', () => {
  it('агрегирует по тегу и сортирует по частоте, затем по алфавиту', () => {
    const entries = [
      makeEntry({ id: 'e1', mood: 'good', people: ['Аня'] }),
      makeEntry({ id: 'e2', mood: 'terrible', people: ['Аня', 'Борис'] }),
      makeEntry({ id: 'e3', mood: 'terrible', people: ['Борис'] }),
    ];

    const result = moodByTag(entries, (entry) => entry.people);
    expect(result.map((item) => item.tag)).toEqual(['Аня', 'Борис']);
    // Аня: good 1, terrible 1 → ничья → good (приоритет позитивного).
    expect(result[0]).toMatchObject({ tag: 'Аня', mood: 'good', total: 2 });
    expect(result[1]).toMatchObject({ tag: 'Борис', mood: 'terrible', total: 2 });
  });

  it('не считает один и тот же тег внутри записи дважды', () => {
    const entries = [makeEntry({ people: ['Аня', 'Аня'] })];
    expect(moodByTag(entries, (entry) => entry.people)).toHaveLength(1);
    expect(moodByTag(entries, (entry) => entry.people)[0]?.total).toBe(1);
  });

  it('пропускает записи без тегов', () => {
    const entries = [makeEntry({ id: 'a' }), makeEntry({ id: 'b', situations: ['дорога'] })];
    expect(moodByTag(entries, (entry) => entry.situations).map((item) => item.tag)).toEqual([
      'дорога',
    ]);
  });
});

describe('dailyMood', () => {
  it('сводит записи одного дня в один агрегат по доминирующему настроению', () => {
    const day = new Date(2024, 0, 15, 10);
    const entries = [
      makeEntry({ id: 'a', createdAt: day.toISOString(), mood: 'good' }),
      makeEntry({ id: 'b', createdAt: new Date(2024, 0, 15, 20).toISOString(), mood: 'good' }),
      makeEntry({ id: 'c', createdAt: new Date(2024, 0, 16, 9).toISOString(), mood: 'terrible' }),
    ];

    const result = dailyMood(entries);
    expect(result).toHaveLength(2);
    const first = result.find((item) => item.key === '2024-01-15');
    expect(first).toMatchObject({ mood: 'good', total: 2 });
  });

  it('пропускает записи с некорректной датой', () => {
    const entries = [makeEntry({ createdAt: 'не дата' })];
    expect(dailyMood(entries)).toEqual([]);
  });
});

describe('weekdayMood', () => {
  it('раскладывает по дням недели (Пн = 0)', () => {
    const monday = new Date(2024, 0, 1, 12).toISOString(); // понедельник
    const sunday = new Date(2024, 0, 7, 12).toISOString(); // воскресенье
    const entries = [
      makeEntry({ id: 'mon', createdAt: monday }),
      makeEntry({ id: 'sun', createdAt: sunday }),
    ];

    const result = weekdayMood(entries);
    expect(result[0]).toMatchObject({ weekday: 0, label: 'Пн', total: 1 });
    expect(result[6]).toMatchObject({ weekday: 6, label: 'Вс', total: 1 });
  });
});

describe('filterByPeriod', () => {
  it('оставляет записи в диапазоне включительно и отбрасывает некорректные даты', () => {
    const entries = [
      makeEntry({ id: 'jan', createdAt: new Date(2024, 0, 10, 12).toISOString() }),
      makeEntry({ id: 'jun', createdAt: new Date(2024, 5, 10, 12).toISOString() }),
      makeEntry({ id: 'bad', createdAt: 'не дата' }),
    ];

    const result = filterByPeriod(entries, new Date(2024, 0, 1), new Date(2024, 0, 31, 23, 59));
    expect(result.map((entry) => entry.id)).toEqual(['jan']);
  });
});
