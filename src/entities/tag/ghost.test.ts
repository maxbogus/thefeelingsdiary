import { describe, expect, it } from 'vitest';
import { matchGhostTags } from '@/entities/tag/ghost';
import type { RawTag, Tag } from '@/entities/tag/schema';

function tag(overrides: Partial<Tag> = {}): Tag {
  return {
    key: 'маша',
    display: 'Маша',
    group: null,
    kind: 'person',
    createdAt: 1,
    ...overrides,
  };
}

describe('matchGhostTags (O(1) по словарю)', () => {
  it('известный тег → канонический display/kind, isNew=false', () => {
    const raw: RawTag[] = [{ raw: 'маша', start: 0, end: 4, kind: null }];
    expect(matchGhostTags(raw, [tag()])).toEqual([
      { raw: 'маша', key: 'маша', display: 'Маша', kind: 'person', isNew: false, start: 0, end: 4 },
    ]);
  });

  it('неизвестный тег → display=raw, isNew=true, kind из rawTag', () => {
    const raw: RawTag[] = [{ raw: 'Бег', start: 5, end: 8, kind: 'goal' }];
    expect(matchGhostTags(raw, [])).toEqual([
      { raw: 'Бег', key: 'бег', display: 'Бег', kind: 'goal', isNew: true, start: 5, end: 8 },
    ]);
  });

  it('дедуп по ключу', () => {
    const raw: RawTag[] = [
      { raw: 'Маша', start: 0, end: 4, kind: null },
      { raw: 'маша', start: 10, end: 14, kind: null },
    ];
    expect(matchGhostTags(raw, [])).toHaveLength(1);
  });

  it('резолвит алиас слияния к каноническому тегу (Фаза 5)', () => {
    const dict = [tag({ key: 'мария', display: 'Мария', kind: 'person' })];
    const raw: RawTag[] = [{ raw: 'Маша', start: 0, end: 4, kind: 'person' }];

    expect(matchGhostTags(raw, dict, { маша: 'мария' })).toEqual([
      {
        raw: 'Маша',
        key: 'мария',
        display: 'Мария',
        kind: 'person',
        isNew: false,
        start: 0,
        end: 4,
      },
    ]);
  });
});
