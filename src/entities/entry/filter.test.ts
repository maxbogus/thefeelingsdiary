import { describe, expect, it } from 'vitest';
import {
  EMPTY_FILTER,
  filterEntries,
  isFilterActive,
  type EntryFilter,
} from '@/entities/entry/filter';
import { emptyDoc, type Entry, type Mood } from '@/entities/entry/schema';

function makeEntry(id: string, overrides: Partial<Entry> = {}): Entry {
  const createdAt = new Date(2026, 11, 7, 12, 0, 0).toISOString();
  return {
    id,
    createdAt,
    updatedAt: createdAt,
    title: id,
    mood: 'good',
    doc: emptyDoc(),
    text: '',
    ...overrides,
  };
}

/** Локальная дата — фильтр обязан совпадать с группировкой по месяцам. */
const localIso = (year: number, monthIndex: number, day: number): string =>
  new Date(year, monthIndex, day, 12, 0, 0).toISOString();

const onlyMoods = (...moods: readonly (Mood | 'none')[]): EntryFilter => ({
  moods,
  period: 'all',
});

describe('isFilterActive', () => {
  it('пустой фильтр неактивен, любой выбранный параметр — активен', () => {
    expect(isFilterActive(EMPTY_FILTER)).toBe(false);
    expect(isFilterActive(onlyMoods('good'))).toBe(true);
    expect(isFilterActive({ moods: [], period: 'month' })).toBe(true);
  });
});

describe('filterEntries', () => {
  const entries = [
    makeEntry('good', { mood: 'good' }),
    makeEntry('normal', { mood: 'normal' }),
    makeEntry('terrible', { mood: 'terrible' }),
    makeEntry('unset', { mood: null }),
  ];

  it('без фильтра возвращает тот же массив (идентичность важна для memo)', () => {
    expect(filterEntries(entries, EMPTY_FILTER)).toBe(entries);
  });

  it('фильтрует по одному настроению', () => {
    expect(filterEntries(entries, onlyMoods('terrible')).map((entry) => entry.id)).toEqual([
      'terrible',
    ]);
  });

  it('поддерживает мультивыбор настроений', () => {
    expect(filterEntries(entries, onlyMoods('good', 'normal')).map((entry) => entry.id)).toEqual([
      'good',
      'normal',
    ]);
  });

  it('значение «none» ловит записи без выбранного настроения', () => {
    expect(filterEntries(entries, onlyMoods('none')).map((entry) => entry.id)).toEqual(['unset']);
  });

  it('фильтр без настроений, но с периодом не выбрасывает записи с любым настроением', () => {
    const now = new Date(2026, 11, 7, 18, 0, 0);
    const filtered = filterEntries(entries, { moods: [], period: 'month' }, now);

    expect(filtered).toHaveLength(4);
  });

  it('«Этот месяц» оставляет только текущий календарный месяц', () => {
    const now = new Date(2026, 11, 7, 18, 0, 0);
    const mixed = [
      makeEntry('dec', { createdAt: localIso(2026, 11, 7) }),
      makeEntry('nov', { createdAt: localIso(2026, 10, 30) }),
      makeEntry('dec-previous-year', { createdAt: localIso(2025, 11, 7) }),
    ];

    const filtered = filterEntries(mixed, { moods: [], period: 'month' }, now);

    expect(filtered.map((entry) => entry.id)).toEqual(['dec']);
  });

  it('«Этот год» не пускает прошлые годы, но пускает любой месяц текущего', () => {
    const now = new Date(2026, 11, 7, 18, 0, 0);
    const mixed = [
      makeEntry('jan', { createdAt: localIso(2026, 0, 10) }),
      makeEntry('dec', { createdAt: localIso(2026, 11, 7) }),
      makeEntry('old', { createdAt: localIso(2025, 5, 1) }),
    ];

    const filtered = filterEntries(mixed, { moods: [], period: 'year' }, now);

    expect(filtered.map((entry) => entry.id)).toEqual(['jan', 'dec']);
  });

  it('запись с некорректной датой не проходит период, но видна в «Всё время»', () => {
    const broken = makeEntry('broken', { createdAt: 'не дата' });

    expect(filterEntries([broken], { moods: [], period: 'year' }, new Date(2026, 11, 7))).toEqual(
      [],
    );
    expect(filterEntries([broken], onlyMoods('good'))).toEqual([broken]);
  });

  it('настроение и период применяются вместе', () => {
    const now = new Date(2026, 11, 7, 18, 0, 0);
    const mixed = [
      makeEntry('dec-good', { createdAt: localIso(2026, 11, 7), mood: 'good' }),
      makeEntry('dec-bad', { createdAt: localIso(2026, 11, 6), mood: 'terrible' }),
      makeEntry('nov-good', { createdAt: localIso(2026, 10, 1), mood: 'good' }),
    ];

    const filtered = filterEntries(mixed, { moods: ['good'], period: 'month' }, now);

    expect(filtered.map((entry) => entry.id)).toEqual(['dec-good']);
  });
});

describe('filterEntries — поиск (TFD-1.7)', () => {
  const entries = [
    makeEntry('елка', { title: 'Ёлка', text: '' }),
    makeEntry('день', { title: 'Что-то', text: 'хороший день' }),
    makeEntry('пусто', { title: 'Ничего', text: 'никак' }),
  ];

  it('находит по заголовку и телу без учёта регистра и «ё/е»', () => {
    expect(
      filterEntries(entries, { moods: [], period: 'all', query: 'елка' }).map((entry) => entry.id),
    ).toEqual(['елка']);
    expect(
      filterEntries(entries, { moods: [], period: 'all', query: 'ДЕНЬ' }).map((entry) => entry.id),
    ).toEqual(['день']);
  });

  it('query входит в isFilterActive, пробелы — нет', () => {
    expect(isFilterActive({ moods: [], period: 'all', query: '   ' })).toBe(false);
    expect(isFilterActive({ moods: [], period: 'all', query: 'день' })).toBe(true);
  });

  it('поиск и настроение применяются вместе', () => {
    const mixed = [
      makeEntry('good-day', { mood: 'good', text: 'день' }),
      makeEntry('bad-day', { mood: 'terrible', text: 'день' }),
    ];

    expect(
      filterEntries(mixed, { moods: ['good'], period: 'all', query: 'день' }).map(
        (entry) => entry.id,
      ),
    ).toEqual(['good-day']);
  });
});

describe('filterEntries — теги (ADR-008)', () => {
  const entries = [
    makeEntry('маша', { tags: ['маша'] }),
    makeEntry('работа', { tags: ['работа'] }),
    makeEntry('оба', { tags: ['маша', 'работа'] }),
    makeEntry('нет', {}),
  ];

  it('фильтрует по одному тегу', () => {
    const filtered = filterEntries(entries, { moods: [], period: 'all', tags: ['маша'] });
    expect(filtered.map((entry) => entry.id)).toEqual(['маша', 'оба']);
  });

  it('мультивыбор тегов работает как OR', () => {
    const filtered = filterEntries(entries, { moods: [], period: 'all', tags: ['работа'] });
    expect(filtered.map((entry) => entry.id)).toEqual(['работа', 'оба']);
  });

  it('тег входит в isFilterActive; пустой список — нет', () => {
    expect(isFilterActive({ moods: [], period: 'all', tags: ['маша'] })).toBe(true);
    expect(isFilterActive({ moods: [], period: 'all', tags: [] })).toBe(false);
  });

  it('теги и настроение применяются вместе', () => {
    const mixed = [
      makeEntry('good-tag', { mood: 'good', tags: ['работа'] }),
      makeEntry('bad-tag', { mood: 'terrible', tags: ['работа'] }),
    ];
    const filtered = filterEntries(mixed, { moods: ['good'], period: 'all', tags: ['работа'] });
    expect(filtered.map((entry) => entry.id)).toEqual(['good-tag']);
  });
});
