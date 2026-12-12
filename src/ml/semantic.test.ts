import { describe, expect, it } from 'vitest';
import {
  SEMANTIC_MIN_CHARS,
  cosineSimilarity,
  isSemanticEligible,
  rankSimilar,
  type SimilarCandidate,
} from '@/ml/semantic';

const cand = (id: string, text: string, embedding: number[]): SimilarCandidate => ({
  id,
  text,
  embedding,
});

describe('SEMANTIC_MIN_CHARS / isSemanticEligible', () => {
  it('порог — 200 символов (TFD-2.7)', () => {
    expect(SEMANTIC_MIN_CHARS).toBe(200);
  });

  it('короткие записи не подключаются к семантике', () => {
    expect(isSemanticEligible('a'.repeat(199))).toBe(false);
    expect(isSemanticEligible('a'.repeat(200))).toBe(true);
    expect(isSemanticEligible('a'.repeat(201))).toBe(true);
    expect(isSemanticEligible('')).toBe(false);
  });

  it('длина считается в code points (суррогатные пары считаются за один)', () => {
    expect(isSemanticEligible('😀'.repeat(200))).toBe(true);
    expect(isSemanticEligible('😀'.repeat(199))).toBe(false);
  });
});

describe('cosineSimilarity', () => {
  it('идентичные векторы → 1', () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 10);
  });

  it('ортогональные векторы → 0', () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 10);
  });

  it('противоположные векторы → -1', () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1, 10);
  });

  it('нулевой вектор или разная длина → 0', () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(cosineSimilarity([1, 2], [1, 2, 3])).toBe(0);
    expect(cosineSimilarity([], [])).toBe(0);
  });
});

describe('rankSimilar', () => {
  const long = 'x'.repeat(200);

  it('ранжирует по косинусу и берёт top-k', () => {
    const query = [1, 0];
    const candidates = [
      cand('a', long, [1, 0]),
      cand('b', long, [0.9, 0.1]),
      cand('c', long, [0, 1]),
    ];
    const result = rankSimilar(query, candidates, { k: 2, minScore: 0.5 });
    expect(result.map((item) => item.id)).toEqual(['a', 'b']);
    expect(result[0]?.score).toBeCloseTo(1, 10);
  });

  it('короткие записи не предлагаются (гейт по длине)', () => {
    const query = [1, 0];
    const candidates = [cand('short', 'x'.repeat(199), [1, 0])];
    expect(rankSimilar(query, candidates, { minScore: 0.5 })).toEqual([]);
  });

  it('отсекает score ниже minScore', () => {
    const query = [1, 0];
    const candidates = [cand('orthogonal', long, [0, 1])];
    expect(rankSimilar(query, candidates, { minScore: 0.5 })).toEqual([]);
  });

  it('пустой ввод или k=0 → пусто', () => {
    expect(rankSimilar([1, 0], [], {})).toEqual([]);
    expect(rankSimilar([1, 0], [cand('a', long, [1, 0])], { k: 0 })).toEqual([]);
  });
});
