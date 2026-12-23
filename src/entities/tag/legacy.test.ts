import { describe, expect, it } from 'vitest';
import { convertLegacyTags, hasLegacyTagFields } from '@/entities/tag/legacy';

describe('convertLegacyTags (ADR-008)', () => {
  it('переносит people/situations/goals в ключи и словарь с kind', () => {
    const raw = {
      people: ['Аня', 'аня'],
      situations: ['Работа'],
      goals: ['Спорт'],
      tags: ['бег'],
    };
    const result = convertLegacyTags(raw, 1000);

    expect(result.keys).toEqual(['аня', 'работа', 'спорт', 'бег']);
    expect(result.tags).toEqual([
      { key: 'аня', display: 'Аня', group: null, kind: 'person', createdAt: 1000 },
      { key: 'работа', display: 'Работа', group: null, kind: 'situation', createdAt: 1000 },
      { key: 'спорт', display: 'Спорт', group: null, kind: 'goal', createdAt: 1000 },
    ]);
  });

  it('hasLegacyTagFields — по наличию legacy-полей', () => {
    expect(hasLegacyTagFields({ people: [] })).toBe(true);
    expect(hasLegacyTagFields({ tags: ['аня'] })).toBe(false);
  });
});
