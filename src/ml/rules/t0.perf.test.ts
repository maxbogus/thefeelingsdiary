import { describe, expect, it } from 'vitest';
import { evaluateT0 } from '@/ml/rules/t0';

/**
 * Производительность T0 (TFD-1.11): гейт ADR-002 — p95 < 20 мс на 5 000
 * записей. T0 обязан считать всё синхронно на слабых устройствах.
 */
describe('T0: производительность', () => {
  it('p95 на 5 000 записей < 20 мс', () => {
    const emotional = 'Очень устал, но всё-таки рад, что день закончился! 😊';
    const neutral = 'обычный спокойный день без особых событий';
    const texts: string[] = [];
    for (let index = 0; index < 5000; index += 1) {
      texts.push(index % 2 === 0 ? emotional : neutral);
    }

    const durations: number[] = [];
    for (const text of texts) {
      const start = performance.now();
      evaluateT0(text);
      durations.push(performance.now() - start);
    }

    durations.sort((left, right) => left - right);
    const p95 = durations[Math.floor(durations.length * 0.95)] ?? 0;

    expect(p95).toBeLessThan(20);
  });
});
