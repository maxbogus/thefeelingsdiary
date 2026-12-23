import { describe, expect, it } from 'vitest';
import { normalizeTag } from '@/entities/tag/normalize';

describe('normalizeTag (immutable contract, ADR-008)', () => {
  it('схлопывает регистр в один ключ', () => {
    expect(normalizeTag('Маша')).toBe('маша');
    expect(normalizeTag(' МАША ')).toBe('маша');
    expect(normalizeTag('маша')).toBe('маша');
  });

  it('заменяет «ё» на «е»', () => {
    expect(normalizeTag('Ёлка')).toBe('елка');
    expect(normalizeTag('елка')).toBe('елка');
  });

  it('схлопывает повторяющиеся пробелы и обрезает края', () => {
    expect(normalizeTag('  много   пробелов  ')).toBe('много пробелов');
  });
});
