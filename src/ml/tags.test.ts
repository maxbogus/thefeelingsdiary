import { describe, expect, it } from 'vitest';
import type { Tag } from '@/entities/tag/schema';
import { collectRawTags, extractRawTags, scanDictionary } from '@/ml/tags';

function tag(overrides: Partial<Tag> = {}): Tag {
  return {
    key: 'аня',
    display: 'Аня',
    group: null,
    kind: 'person',
    createdAt: 1,
    ...overrides,
  };
}

describe('extractRawTags (Фаза 3): явные префиксы', () => {
  it('находит «#слово» (person) и «>слово» (goal), спаны указывают на текст', () => {
    const text = 'Встретил #Маша и решил >бег';
    const raw = extractRawTags(text);

    expect(raw.map((item) => ({ raw: item.raw, kind: item.kind }))).toEqual([
      { raw: 'Маша', kind: 'person' },
      { raw: 'бег', kind: 'goal' },
    ]);
    for (const item of raw) expect(item.raw).toBe(text.slice(item.start, item.end));
  });

  it('не ловит «#»/«>» внутри слова и без слова', () => {
    expect(extractRawTags('C# и 2>1 и просто >')).toEqual([]);
  });
});

describe('scanDictionary (Фаза 3): словарь в тексте', () => {
  it('находит тег по display с границами слова (регистр и ё/е игнорируются)', () => {
    const dict = [tag({ key: 'елка', display: 'Ёлка' })];
    const raw = scanDictionary('На улице ёлка, а рядом ёлками пахнет', dict);

    expect(raw.map((item) => item.raw)).toEqual(['ёлка']);
    expect(raw[0]?.kind).toBe('person');
  });

  it('не матчит тег внутри другого слова', () => {
    const dict = [tag({ key: 'дом', display: 'Дом' })];
    expect(scanDictionary('дом и домовой', dict).map((item) => item.raw)).toEqual(['дом']);
  });
});

describe('collectRawTags (Фаза 3)', () => {
  it('объединяет префиксы и словарь, дедуп по ключу, порядок по позиции', () => {
    const dict = [tag({ key: 'аня', display: 'Аня' })];
    expect(collectRawTags('Аня встретила #Маша', dict).map((item) => item.raw)).toEqual([
      'Аня',
      'Маша',
    ]);
  });
});
