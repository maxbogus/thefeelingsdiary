import { describe, expect, it } from 'vitest';
import { addAlias, resolveTagKey } from '@/entities/tag/aliases';

describe('resolveTagKey (Фаза 5)', () => {
  it('разворачивает цепочку алиасов и не зацикливается', () => {
    expect(resolveTagKey('маша', {})).toBe('маша');
    expect(resolveTagKey('маша', { маша: 'мария' })).toBe('мария');
    expect(resolveTagKey('маша', { маша: 'м', м: 'мария' })).toBe('мария');
    expect(resolveTagKey('а', { а: 'б', б: 'а' })).toBe('а');
  });
});

describe('addAlias', () => {
  it('добавляет алиас и перенацеливает тех, кто указывал на источник', () => {
    expect(addAlias({}, 'маша', 'мария')).toEqual({ маша: 'мария' });
    expect(addAlias({ ира: 'маша' }, 'маша', 'мария')).toEqual({
      ира: 'мария',
      маша: 'мария',
    });
  });
});
