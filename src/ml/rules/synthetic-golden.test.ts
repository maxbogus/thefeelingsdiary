import { describe, expect, it } from 'vitest';
import { macroAgreement, type LabeledPrediction } from '@/ml/rules/calibration';
import { evaluateT0 } from '@/ml/rules/t0';
import { SYNTHETIC_GOLDEN } from '@/ml/rules/__fixtures__/synthetic-golden';

/**
 * Сбалансированный синтетический эталон (qwen3:8b, 20/20/20).
 * Симметричен `labeled.ts` по порогу (macro ≥ 0.70), но тексты свежие и
 * покрывают все бакеты длины — проверяет T0 на длинных записях.
 * Замер 2026-12-12: macro = accuracy = 0.917, подсказка на 60/60.
 */
describe('T0 synthetic golden: сбалансированный эталон (qwen3:8b)', () => {
  it('20/20/20, macro-согласие ≥ 0.70', () => {
    const counts = { good: 0, normal: 0, terrible: 0 };
    const pairs: LabeledPrediction[] = SYNTHETIC_GOLDEN.map((sample) => {
      counts[sample.mood] += 1;
      return { actual: sample.mood, predicted: evaluateT0(sample.text).mood };
    });
    const agreement = macroAgreement(pairs);
    const hinted = pairs.filter((pair) => pair.predicted !== null).length;
    const correct = pairs.filter((pair) => pair.predicted === pair.actual).length;

    expect(SYNTHETIC_GOLDEN).toHaveLength(60);
    expect(counts).toEqual({ good: 20, normal: 20, terrible: 20 });
    expect(agreement).toBeGreaterThanOrEqual(0.7);
    expect(correct / pairs.length).toBeGreaterThanOrEqual(0.85);
    expect(hinted).toBeGreaterThanOrEqual(56);
  });
});
