import { describe, expect, it } from 'vitest';
import { TagSchema, isTag, parseTagInput, tagFromInput } from '@/entities/tag/schema';

describe('parseTagInput (ASCII-префиксы kind)', () => {
  it('«#» → person, префикс снимается из display', () => {
    expect(parseTagInput('#Маша')).toEqual({ kind: 'person', display: 'Маша' });
  });

  it('«>» → goal, префикс снимается из display', () => {
    expect(parseTagInput('> бег')).toEqual({ kind: 'goal', display: 'бег' });
  });

  it('без префикса → kind: null', () => {
    expect(parseTagInput('работа')).toEqual({ kind: null, display: 'работа' });
  });
});

describe('tagFromInput', () => {
  it('собирает ключ через normalizeTag и сохраняет kind', () => {
    expect(tagFromInput('# Маша ', 1000)).toEqual({
      key: 'маша',
      display: 'Маша',
      group: null,
      kind: 'person',
      createdAt: 1000,
    });
  });

  it('возвращает null для пустого ввода или одного префикса', () => {
    expect(tagFromInput('   ', 1)).toBeNull();
    expect(tagFromInput('#', 1)).toBeNull();
    expect(tagFromInput('>', 1)).toBeNull();
  });
});

describe('TagSchema', () => {
  it('принимает валидный тег и отвергает пустой ключ или неизвестный kind', () => {
    expect(isTag({ key: 'маша', display: 'Маша', group: null, kind: 'person', createdAt: 1 })).toBe(
      true,
    );
    expect(isTag({ key: '', display: 'Маша', group: null, kind: null, createdAt: 1 })).toBe(false);
    expect(
      TagSchema.safeParse({ key: 'a', display: 'A', group: null, kind: 'nope', createdAt: 1 })
        .success,
    ).toBe(false);
  });
});
