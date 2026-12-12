import { describe, expect, it } from 'vitest';
import { STEM_EXCEPTIONS, stemRu } from '@/ml/rules/stem-ru';

describe('stemRu: русская основа (упрощённый Porter-RU)', () => {
  it('схлопывает словоизменительные формы прилагательных', () => {
    expect(stemRu('прекрасный')).toBe(stemRu('прекрасное'));
    expect(stemRu('прекрасная')).toBe(stemRu('прекрасно'));
    expect(stemRu('счастливые')).toBe(stemRu('счастливый'));
    expect(stemRu('грустный')).toBe(stemRu('грустно'));
  });

  it('схлопывает падежные формы существительных/прилагательных', () => {
    expect(stemRu('радости')).toBe(stemRu('радость'));
    expect(stemRu('обиды')).toBe(stemRu('обида'));
    expect(stemRu('тревожный')).toBe(stemRu('тревожно'));
  });

  it('супплетивы → общая основа через исключения', () => {
    expect(stemRu('хуже')).toBe('плох');
    expect(stemRu('плохо')).toBe('плох');
    expect(stemRu('плохой')).toBe('плох');
    expect(stemRu('лучше')).toBe('хорош');
    expect(stemRu('хорошо')).toBe('хорош');
    expect(STEM_EXCEPTIONS['худший']).toBe('плох');
  });

  it('нормализует регистр и ё→е', () => {
    expect(stemRu('ВЕСЕЛО')).toBe(stemRu('весело'));
    expect(stemRu('весёлый')).toBe(stemRu('веселый'));
  });

  it('не режет короткие слова и детерминирован', () => {
    expect(stemRu('дом')).toBe('дом');
    expect(stemRu('я')).toBe('я');
    expect(stemRu('радость')).toBe(stemRu('радость'));
  });

  it('не склеивает семантически разные слова (боль vs большой)', () => {
    expect(stemRu('боль')).not.toBe(stemRu('большой'));
  });
});
