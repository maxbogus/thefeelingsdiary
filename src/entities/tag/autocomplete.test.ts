import { describe, expect, it } from 'vitest';
import { suggestTags } from '@/entities/tag/autocomplete';
import type { TagWithUsage } from '@/entities/tag/usage';

function tag(overrides: Partial<TagWithUsage> = {}): TagWithUsage {
  return {
    key: 'маша',
    display: 'Маша',
    group: null,
    kind: null,
    createdAt: 1,
    useCount: 0,
    lastUsedAt: 0,
    ...overrides,
  };
}

describe('suggestTags (Фаза 2)', () => {
  it('префиксный матч по display и key без учёта регистра', () => {
    const tags = [tag({ key: 'маша', display: 'Маша' }), tag({ key: 'максим', display: 'Максим' })];

    expect(suggestTags('маш', tags).map((item) => item.display)).toEqual(['Маша']);
    expect(suggestTags('МАШ', tags).map((item) => item.display)).toEqual(['Маша']);
  });

  it('пустой запрос и один префикс → пусто', () => {
    const tags = [tag()];
    expect(suggestTags('', tags)).toEqual([]);
    expect(suggestTags('#', tags)).toEqual([]);
  });

  it('сортирует по useCount, затем lastUsedAt, затем display', () => {
    const tags = [
      tag({ key: 'а1', display: 'А1', useCount: 1, lastUsedAt: 100 }),
      tag({ key: 'а2', display: 'А2', useCount: 5, lastUsedAt: 50 }),
      tag({ key: 'а3', display: 'А3', useCount: 5, lastUsedAt: 200 }),
    ];

    expect(suggestTags('а', tags).map((item) => item.display)).toEqual(['А3', 'А2', 'А1']);
  });

  it('ограничивает выдачу (limit, по умолчанию 5)', () => {
    const tags = Array.from({ length: 10 }, (_, index) =>
      tag({ key: `т${String(index)}`, display: `Т${String(index)}` }),
    );

    expect(suggestTags('т', tags)).toHaveLength(5);
    expect(suggestTags('т', tags, 2)).toHaveLength(2);
  });

  it('явный префикс kind сужает выдачу до этого kind', () => {
    const tags = [
      tag({ key: 'маша', display: 'Маша', kind: 'person' }),
      tag({ key: 'мак', display: 'Мак', kind: 'situation' }),
    ];

    expect(suggestTags('#ма', tags).map((item) => item.display)).toEqual(['Маша']);
    expect(
      suggestTags('ма', tags)
        .map((item) => item.display)
        .sort((left, right) => left.localeCompare(right, 'ru')),
    ).toEqual(['Мак', 'Маша']);
  });
});
