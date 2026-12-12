import { describe, expect, it } from 'vitest';
import { GOLDEN_HARD } from '@/ml/rules/__fixtures__/golden-hard';
import { evaluateT0 } from '@/ml/rules/t0';

/**
 * Golden-гейт T0 на хард-кейсах: отрицание, супплетивы, интенсификаторы, формы,
 * идиомы, нейтральные маркеры. Защищает от регрессий лексикона и стеммера.
 */
describe('T0 golden rules: hard cases (регрессионный гейт)', () => {
  it('accuracy ≥ 0.90 на хард-наборе', () => {
    const misses: string[] = [];
    let correct = 0;
    for (const sample of GOLDEN_HARD) {
      const got = evaluateT0(sample.text).mood;
      if (got === sample.mood) correct += 1;
      else misses.push(`«${sample.text}»: ${String(got)} ≠ ${sample.mood}`);
    }
    expect(correct / GOLDEN_HARD.length).toBeGreaterThanOrEqual(0.9);
    // Не больше 2 промахов (известные: «Уставшая», «Более-менее»).
    expect(misses.length).toBeLessThanOrEqual(2);
  });
});
