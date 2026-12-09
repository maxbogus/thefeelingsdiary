import { describe, expect, it } from 'vitest';
import { macroAgreement, type LabeledPrediction } from '@/ml/rules/calibration';
import { evaluateT0 } from '@/ml/rules/t0';
import { LABELED_SAMPLES } from '@/ml/rules/__fixtures__/labeled';

describe('T0: правила вместо модели (TFD-1.11)', () => {
  it('short-text: «Устал» → terrible, «Норм» → normal', () => {
    expect(evaluateT0('Устал').mood).toBe('terrible');
    expect(evaluateT0('Норм').mood).toBe('normal');
  });

  it('нет подсказки на коротком тексте без лексиконного попадания', () => {
    const result = evaluateT0('ок');
    expect(result.mood).toBeNull();
    expect(result.matched).toBe('none');
  });

  it('prior сдвигает нейтральный текст к прошлым оценкам', () => {
    const neutral = 'спокойный ровный день';
    expect(evaluateT0(neutral).mood).toBe('normal');
    expect(evaluateT0(neutral, { priorScores: [1, 1, 1] }).mood).toBe('good');
  });

  it('порог θ_hi гасит слабый сигнал до «normal»', () => {
    expect(evaluateT0('радость день').mood).toBe('good');
    expect(evaluateT0('радость день', { thresholds: { hi: 0.6, lo: -0.6 } }).mood).toBe('normal');
  });

  it('гистерезис держит прошлое настроение у границы', () => {
    const result = evaluateT0('радость день', {
      thresholds: { hi: 0.45, lo: -0.45 },
      previousMood: 'terrible',
    });
    expect(result.mood).toBe('terrible');
  });

  it('согласие ≥ 0.70 macro на 60 размеченных записях, подсказка на всех', () => {
    const pairs: LabeledPrediction[] = LABELED_SAMPLES.map((sample) => ({
      actual: sample.mood,
      predicted: evaluateT0(sample.text).mood,
    }));

    const hinted = pairs.filter((pair) => pair.predicted !== null).length;
    const agreement = macroAgreement(pairs);

    expect(pairs).toHaveLength(60);
    expect(hinted).toBe(60);
    expect(agreement).toBeGreaterThanOrEqual(0.7);
  });
});
