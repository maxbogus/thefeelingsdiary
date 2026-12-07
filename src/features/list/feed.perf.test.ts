import { describe, expect, it } from 'vitest';
import { filterEntries } from '@/entities/entry/filter';
import { emptyDoc, type Entry } from '@/entities/entry/schema';
import { buildFeed, PAGE_SIZE } from '@/features/list/feed';

/**
 * Гейт производительности конвейера ленты (TFD-1.34).
 *
 * Замеряет ровно то, что происходит при смене фильтра на полном наборе:
 * `filterEntries` + `buildFeed`. Порог намеренно широкий (jsdom/CI шумят):
 * он ловит регрессию на порядок, а не микросекунды. Числа печатаются и
 * попадают в `docs/ADR-005-list-rendering.md`.
 */

function makeEntries(count: number): Entry[] {
  return Array.from({ length: count }, (_, index) => {
    const createdAt = new Date(2026, 0, 1, 12, 0, 0);
    createdAt.setMinutes(createdAt.getMinutes() - index * 37);
    const iso = createdAt.toISOString();
    const moods = ['good', 'normal', 'terrible', null] as const;
    return {
      id: `entry-${String(index)}`,
      createdAt: iso,
      updatedAt: iso,
      title: `запись ${String(index)}`,
      mood: moods[index % moods.length] ?? null,
      doc: emptyDoc(),
      text: 'текст записи'.repeat(index % 5),
    };
  });
}

function percentile(sorted: readonly number[], share: number): number {
  const index = Math.min(sorted.length - 1, Math.floor(sorted.length * share));
  return sorted[index] ?? 0;
}

describe('производительность ленты', () => {
  it('фильтр и окно на 2 000 записях укладываются в p95 < 50 мс', () => {
    const entries = makeEntries(2000);
    const filter = { moods: ['good', 'terrible'], period: 'all' } as const;
    const samples: number[] = [];

    for (let run = 0; run < 50; run += 1) {
      const started = performance.now();
      const filtered = filterEntries(entries, filter);
      buildFeed(filtered, PAGE_SIZE);
      samples.push(performance.now() - started);
    }

    samples.sort((left, right) => left - right);
    const p50 = percentile(samples, 0.5);
    const p95 = percentile(samples, 0.95);
    console.log(
      `[bench] 2000 записей, filter+buildFeed: p50=${p50.toFixed(2)} мс, p95=${p95.toFixed(2)} мс`,
    );

    expect(p95).toBeLessThan(50);
  });
});
