import { describe, expect, it } from 'vitest';
import { mergeTagKeys } from '@/entities/tag/merge';

describe('mergeTagKeys (Фаза 5)', () => {
  it('заменяет fromKey на toKey, сохраняя порядок и убирая дубли', () => {
    expect(mergeTagKeys(['маша', 'работа'], 'маша', 'мария')).toEqual(['мария', 'работа']);
    expect(mergeTagKeys(['маша', 'мария'], 'маша', 'мария')).toEqual(['мария']);
    expect(mergeTagKeys(['работа'], 'маша', 'мария')).toEqual(['работа']);
  });
});
