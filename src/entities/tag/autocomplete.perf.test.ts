import { describe, expect, it } from 'vitest';
import { suggestTags } from '@/entities/tag/autocomplete';
import type { TagWithUsage } from '@/entities/tag/usage';

/**
 * Гейт производительности автокомплита (Фаза 2): 1000 тегов, p95 < 5 мс.
 * Порог широкий (jsdom/CI шумят) — ловит регрессию на порядок.
 */
function makeTags(count: number): TagWithUsage[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `тег${String(index)}`,
    display: `Тег ${String(index)}`,
    group: null,
    kind: null,
    createdAt: 1,
    useCount: index % 7,
    lastUsedAt: index,
  }));
}

describe('автокомплит тегов: производительность (Фаза 2)', () => {
  it('1000 тегов: p95 < 5 мс', () => {
    const tags = makeTags(1000);
    suggestTags('тег', tags); // прогрев

    const samples: number[] = [];
    for (let run = 0; run < 50; run += 1) {
      const started = performance.now();
      suggestTags('тег1', tags);
      samples.push(performance.now() - started);
    }
    samples.sort((left, right) => left - right);
    const p95 = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))] ?? 0;
    console.log(`[bench] autocomplete 1000 тегов: p95=${p95.toFixed(3)} мс`);

    expect(p95).toBeLessThan(5);
  });
});
