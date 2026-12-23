import { describe, expect, it } from 'vitest';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import type { Tag } from '@/entities/tag/schema';
import {
  entriesWithTag,
  ghostAcceptance,
  tagCoverage,
  tagUsage,
  topTags,
  withUsage,
} from '@/entities/tag/usage';

function entry(id: string, tags: string[], updatedAt: string): Entry {
  return {
    id,
    createdAt: updatedAt,
    updatedAt,
    title: '',
    mood: null,
    doc: emptyDoc(),
    text: '',
    tags,
  };
}

describe('tagUsage (ADR-008)', () => {
  it('считает useCount и максимальный lastUsedAt по записям', () => {
    const entries = [
      entry('a', ['аня', 'работа'], '2026-12-01T00:00:00.000Z'),
      entry('b', ['аня'], '2026-12-10T00:00:00.000Z'),
      entry('c', ['аня', 'аня'], '2026-12-05T00:00:00.000Z'),
    ];

    const usage = tagUsage(entries);
    expect(usage.get('аня')).toEqual({
      useCount: 3,
      lastUsedAt: Date.parse('2026-12-10T00:00:00.000Z'),
    });
    expect(usage.get('работа')).toEqual({
      useCount: 1,
      lastUsedAt: Date.parse('2026-12-01T00:00:00.000Z'),
    });
  });

  it('withUsage добавляет useCount/lastUsedAt и 0 для неиспользованных', () => {
    const tags: Tag[] = [
      { key: 'аня', display: 'Аня', group: null, kind: 'person', createdAt: 1 },
      { key: 'новый', display: 'Новый', group: null, kind: null, createdAt: 1 },
    ];

    const result = withUsage(tags, [entry('a', ['аня'], '2026-12-01T00:00:00.000Z')]);
    expect(result[0]).toMatchObject({ key: 'аня', useCount: 1 });
    expect(result[1]).toMatchObject({ key: 'новый', useCount: 0, lastUsedAt: 0 });
  });
});

describe('аналитика тегов (Фаза 6)', () => {
  const at = '2026-12-01T00:00:00.000Z';

  it('topTags сортирует по числу записей', () => {
    const entries = [entry('a', ['аня', 'работа'], at), entry('b', ['аня'], at)];
    expect(topTags(entries)).toEqual([
      { key: 'аня', useCount: 2 },
      { key: 'работа', useCount: 1 },
    ]);
  });

  it('entriesWithTag отдаёт записи с тегом', () => {
    const entries = [entry('a', ['аня'], at), entry('b', ['работа'], at), entry('c', [], at)];
    expect(entriesWithTag(entries, 'аня').map((item) => item.id)).toEqual(['a']);
  });

  it('tagCoverage считает долю записей с тегом', () => {
    const entries = [entry('a', ['аня'], at), entry('b', [], at), entry('c', ['работа'], at)];
    expect(tagCoverage(entries)).toEqual({ total: 3, withTags: 2 });
  });

  it('ghostAcceptance считает долю подтверждённых и null без подсказок', () => {
    expect(ghostAcceptance(3, 1)).toBe(0.75);
    expect(ghostAcceptance(0, 0)).toBeNull();
  });
});
