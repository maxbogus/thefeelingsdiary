import { describe, expect, it } from 'vitest';
import {
  entryMatchesQuery,
  highlightSegments,
  normalizeQuery,
  normalizeSearchText,
} from '@/entities/entry/search';
import { emptyDoc, type Entry } from '@/entities/entry/schema';

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  const createdAt = new Date(2026, 11, 7, 12, 0, 0).toISOString();
  return {
    id: 'id',
    createdAt,
    updatedAt: createdAt,
    title: '',
    mood: null,
    doc: emptyDoc(),
    text: '',
    ...overrides,
  };
}

describe('normalizeSearchText / normalizeQuery', () => {
  it('приводит регистр и «ё» к «е»', () => {
    expect(normalizeSearchText('Ёлка')).toBe('елка');
    expect(normalizeSearchText('ПРИВЕТ')).toBe('привет');
  });

  it('обрезает пробелы в запросе, пустой запрос → пустая строка', () => {
    expect(normalizeQuery('  ЁЖ  ')).toBe('еж');
    expect(normalizeQuery('   ')).toBe('');
  });
});

describe('entryMatchesQuery', () => {
  it('ищет по заголовку и телу без учёта регистра и «ё/е»', () => {
    const entry = makeEntry({ title: 'Ёжик', text: 'Сегодня был хороший день' });

    expect(entryMatchesQuery(entry, 'ежик')).toBe(true);
    expect(entryMatchesQuery(entry, 'хороший')).toBe(true);
    expect(entryMatchesQuery(entry, 'день')).toBe(true);
  });

  it('пустой запрос совпадает с любой записью', () => {
    expect(entryMatchesQuery(makeEntry({ title: 'x' }), '')).toBe(true);
  });

  it('не находит отсутствующее слово', () => {
    expect(entryMatchesQuery(makeEntry({ title: 'привет', text: 'мир' }), 'звезда')).toBe(false);
  });

  it('полностью пустая запись (без названия и текста) не находится по непустому запросу', () => {
    const empty = makeEntry({ title: '', text: '' });

    expect(entryMatchesQuery(empty, 'слово')).toBe(false);
    expect(entryMatchesQuery(empty, '')).toBe(true);
  });

  it('находит запись по ключу тега (ADR-008)', () => {
    const entry = makeEntry({ title: 'Без слова в тексте', text: '', tags: ['работа'] });

    expect(entryMatchesQuery(entry, 'работ')).toBe(true);
    expect(entryMatchesQuery(entry, 'звезда')).toBe(false);
  });
});

describe('highlightSegments', () => {
  it('помечает все вхождения и сохраняет исходный регистр', () => {
    expect(highlightSegments('Ёлка и елка', 'елка')).toEqual([
      { text: 'Ёлка', match: true },
      { text: ' и ', match: false },
      { text: 'елка', match: true },
    ]);
  });

  it('без совпадений возвращает один сегмент', () => {
    expect(highlightSegments('привет', 'мир')).toEqual([{ text: 'привет', match: false }]);
  });

  it('пустой запрос — весь текст без подсветки', () => {
    expect(highlightSegments('привет', '')).toEqual([{ text: 'привет', match: false }]);
  });
});
